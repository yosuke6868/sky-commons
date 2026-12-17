import * as THREE from 'three';
import {graphicsPolicy,osakaLight,configureRenderer,createPerson} from './graphics.mjs';
import {createRenderPipeline,createReflectionProbes} from './render-pipeline.mjs';
import {createWorld} from './world.mjs';
import {createControls} from './controls.mjs';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity} from './city-runtime.mjs';
import {PROPS,PROP_BY_ID,initialProp} from './sandbox.mjs';
import {animatePerson,createHands} from './motion.mjs';
import {createSandboxVisuals} from './sandbox-visuals.mjs';
import {createSandboxAudio} from './sandbox-audio.mjs';

const $=id=>document.getElementById(id);
const view=$('view'), welcome=$('welcome'), help=$('help'), lift=$('lift'), cafe=$('cafe');
let renderer, room, entered=false, floor=60, seated=false, held=null, served=false, noticeTimer, lastPose=0,seatReturn=null,snapshot={players:[],items:{},count:0};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.06,32000);scene.add(camera);
const params=new URLSearchParams(location.search);
const quality=graphicsPolicy({mobile:matchMedia('(pointer:coarse)').matches,memory:navigator.deviceMemory||4,cores:navigator.hardwareConcurrency||4,requested:params.get('quality')});
const light=osakaLight(new Date(),params.get('light'));
document.documentElement.dataset.quality=quality.name;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:quality.name==='high'?'high-performance':'default'});configureRenderer(renderer,quality);view.append(renderer.domElement)}catch(e){$('connection').textContent='3D描画を開始できません';throw e}
const pmrem=new THREE.PMREMGenerator(renderer),environment=new RoomEnvironment();scene.environment=pmrem.fromScene(environment,.06).texture;scene.environmentIntensity=.42+.48*light.daylight;environment.dispose();pmrem.dispose();
const city=createOsakaCity(scene,camera,renderer,{quality,light,onStatus(s){const e=$('city-status');if(e){e.textContent=s.loaded?'':s.failed?'景観データの取得を再確認中':'大阪の景観を読み込み中…';e.hidden=!!s.loaded}const credits=document.querySelector('.credits');if(credits)credits.firstChild.textContent=(s.failed&&!s.loaded?'大阪の3D景観を取得できません · ':!s.loaded?'大阪の3D景観を読み込み中 · ':'')+'3D都市モデル：国土交通省 PLATEAU（2024年度）・';document.documentElement.dataset.cityTiles=String(s.loaded);document.documentElement.dataset.terrainTiles=String(s.ground)}});
let visualRevision=0;
const world=createWorld(scene,{quality,light,onVisualChange(){visualRevision++;renderer.shadowMap.needsUpdate=true}}),player=world.spawn(floor).clone();
const pipeline=createRenderPipeline(renderer,scene,camera,quality,light),probes=createReflectionProbes(renderer,scene,quality);
const originalItems=new Map(PROPS.map(p=>[p.id,initialProp(p)]));
const itemMeshes=new Map(world.interactables.filter(i=>i.kind==='item').map(i=>[i.id,i]));
const sandboxVisuals=createSandboxVisuals(scene,quality),hands=createHands(camera),audio=createSandboxAudio();
let networkSession=null,actionPending=false,gesture='idle',gestureSeq=0,gestureUntil=0,eyeHeight=1.64,speed=0,turnRate=0,lastYaw=0;
const remoteGroup=new THREE.Group();scene.add(remoteGroup);
const remotes=new Map(),tempPosition=new THREE.Vector3(),tempPrev=new THREE.Vector3();
function signalMotion(kind){gesture=kind;gestureSeq++;gestureUntil=performance.now()+720;sendPose()}
function currentGesture(){return performance.now()<gestureUntil?gesture:seated?'sit':held?'hold':speed>.15?'walk':turnRate>.7?'turn':'idle'}
function updatePeers(dt){
  const seen=new Set();
  for(const p of snapshot.players){
    if(p.id===room?.id)continue;seen.add(p.id);let g=remotes.get(p.id);
    if(!g){g=createPerson();g.position.set(p.x,world.floorHeight(p.floor),p.z);remoteGroup.add(g);remotes.set(p.id,g);g.userData.floor=p.floor}
    const oldX=g.position.x,oldZ=g.position.z;
    tempPosition.set(p.x,world.floorHeight(p.floor),p.z);
    if(g.userData.floor!==p.floor){g.position.copy(tempPosition);g.userData.floor=p.floor}else g.position.lerp(tempPosition,1-Math.exp(-dt*14));
    const velocity=Math.min(4,Math.hypot(g.position.x-oldX,g.position.z-oldZ)/Math.max(dt,.001));
    const delta=Math.atan2(Math.sin(p.yaw-g.rotation.y),Math.cos(p.yaw-g.rotation.y));g.rotation.y+=delta*(1-Math.exp(-dt*18));
    g.position.y=world.floorHeight(p.floor)+animatePerson(g,{gesture:p.gesture||'idle',gestureSeq:p.gestureSeq||0,seated:p.seated,speed:velocity},dt);
  }
  for(const [id,g] of remotes)if(!seen.has(id)){remoteGroup.remove(g);remotes.delete(id)}
}
function applySnapshot(s){
  for(const [id,next] of Object.entries(s.items)){
    const prev=snapshot.items[id];if(!prev||next.floor!==floor)continue;
    const distance=Math.hypot(next.x-player.x,next.z-player.z);
    if(!prev.broken&&next.broken)audio.play('break',distance);
    else if(prev.moving&&!next.moving)audio.play('land',distance);
    else if(!prev.moving&&next.moving)audio.play('throw',distance);
  }
  snapshot=s;$('connection').textContent=`● ${s.count}人`;
  held=null;
  for(const [id,state] of Object.entries(s.items)){
    if(state.owner===room?.id)held=itemMeshes.get(id)||null;
  }
}
const visualStates={};
function updateItems(dt,now){
  for(const [id,i] of itemMeshes){
    const state=snapshot.items[id]||originalItems.get(id);if(!state)continue;
    const a=1-Math.exp(-dt*22),p=i.mesh.position;
    if(state.owner&&state.owner===room?.id){
      hands.itemPosition(tempPosition);
    }else tempPosition.set(state.x,state.y,state.z);
    if(state.broken||i.floor!==state.floor||p.distanceTo(tempPosition)>3)p.copy(tempPosition);
    else p.lerp(tempPosition,a);
    const viewState={...state,x:p.x,y:p.y,z:p.z};
    world.setItem(id,viewState);visualStates[id]=viewState;
  }
  sandboxVisuals.update(visualStates,now/1000);
}
async function doProp(kind,i){
  if(!active()||(!i&&kind!=='order')||actionPending)return false;
  if(!room?.id){showNotice('接続後に操作できます');return false}
  actionPending=true;
  const motion={take:'reach',place:'release',throw:'throw',drink:'drink',order:'reach'}[kind];
  signalMotion(motion);
  try{
    if(kind==='throw'){await new Promise(resolve=>setTimeout(resolve,180));if(!active()||held?.id!==i.id)return false}
    const ok=await room.sendAction({kind,itemId:i?.id},poseState());
    if(!ok)showNotice('今は操作できません');
    return ok;
  }finally{actionPending=false}
}
function throwHeld(){if(held)void doProp('throw',held)}
function drinkHeld(){if(held&&!snapshot.items[held.id]?.drunk)void doProp('drink',held)}
const active=()=>entered&&!help.open&&!lift.open&&!cafe.open&&!welcome.open;
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
const hint=$('control-hint');
function updateControlHint(locked){hint.textContent=locked?'WASD：移動　E：表示中の操作　M：メニュー　Esc：マウス解除':'WASD：移動　E：表示中の操作　M：メニュー　画面クリック：視点操作'}
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:active,onAction:interact,onMenu:()=>openDialog(help),onThrow:throwHeld,onDrink:drinkHeld,onLockChange:updateControlHint});
function resumeLook(dialog){dialog.close();if(desktop.matches)control.lock()}
control.setView(world.spawnYaw,world.spawnPitch);
const ray=new THREE.Raycaster();const focusPoint=new THREE.Vector2(0,0),focusOffset=new THREE.Vector3();let focus=null;
function showNotice(message){$('notice').textContent=message;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').textContent='',2200)}
function openDialog(dialog){control.reset();if(!dialog.open)dialog.showModal();control.unlock()}
function findFocus(){
  if(!active()||seated||held||served)return null;
  ray.setFromCamera(focusPoint,camera);
  const candidates=world.interactables.filter(i=>i.floor===floor&&i.mesh.visible&&!snapshot.items[i.id]?.owner&&!snapshot.items[i.id]?.moving);
  let best=null,dist=3.4,near=null,nearScore=Infinity;
  for(const i of candidates){
    const hits=ray.intersectObject(i.mesh,true);
    if(hits.length&&hits[0].distance<dist){dist=hits[0].distance;best=i}
    if(i.kind!=='item')continue;
    focusOffset.copy(i.mesh.position).sub(camera.position);
    focusOffset.y+=.055;
    const range=focusOffset.length(),angle=focusOffset.angleTo(ray.ray.direction);
    // Give small nearby props a forgiving aim zone, without a permanent crosshair.
    if(range<=2.5&&angle<.44&&angle+.035*range<nearScore){nearScore=angle+.035*range;near=i}
  }
  return best||near;
}
function updateAction(){
  focus=findFocus();const action=$('action'),pc=desktop.matches;
  const key=(name,k)=>pc?name+' ['+k+']':name;
  const text=seated?key('立つ','E'):served?key('飲む','E'):held?key(held.label+'を置く','E'):
    focus?key(focus.label+'：'+({seat:'座る',lift:'使う',cafe:'注文する',item:'取る'}[focus.kind]||'操作'),'E'):'';
  action.hidden=!active()||!text;
  if(action.textContent!==text)action.textContent=text;
  $('held-actions').hidden=!active()||!held;
  const canDrink=held&&!snapshot.items[held.id]?.drunk;
  $('drink-button').hidden=!canDrink;
  const throwLabel=key('投げる','F'),drinkLabel=key('飲む','R');
  if($('throw-button').textContent!==throwLabel)$('throw-button').textContent=throwLabel;
  if($('drink-button').textContent!==drinkLabel)$('drink-button').textContent=drinkLabel;
}
function setFloor(next){floor=next;probes.select(next);world.lightFloor(next);renderer.shadowMap.needsUpdate=true;player.copy(world.spawn(next));seated=false;held=null;served=false;gesture='idle';gestureUntil=0;$('floor').textContent=next===61?'屋上':`${next}F`;const v=world.viewForFloor(next);control.setView(v.yaw,v.pitch);sendPose();control.reset()}
function interact(){
  if(!active()||actionPending)return;
  if(seated){seated=false;if(seatReturn)player.copy(seatReturn);seatReturn=null;signalMotion('stand');return}
  if(served){served=false;signalMotion('drink');showNotice('コーヒーを飲んだ');return}
  if(held){void doProp('place',held);return}
  const i=findFocus();if(!i)return;
  if(i.kind==='seat'){seatReturn=player.clone();seated=true;player.x=i.mesh.position.x;player.z=i.mesh.position.z;control.setView(i.mesh.rotation.y||0);signalMotion('sit')}
  else if(i.kind==='lift')openDialog(lift);
  else if(i.kind==='cafe')openDialog(cafe);
  else if(i.kind==='item')void doProp('take',i);
  else showNotice(i.label||'設備');
}
function move(dt){const m=control.move;if(seated||!active()||(!m.x&&!m.z))return;const d=Math.max(1,Math.hypot(m.x,m.z)),speed=3.3;const dx=(Math.cos(control.yaw)*m.x-Math.sin(control.yaw)*m.z)*speed*dt/d,dz=(-Math.sin(control.yaw)*m.x-Math.cos(control.yaw)*m.z)*speed*dt/d;function allowed(x,z){if(!world.walkable(floor,x,z))return false;return !world.colliders.some(c=>c.floor===floor&&x>c.minX-.22&&x<c.maxX+.22&&z>c.minZ-.22&&z<c.maxZ+.22)}if(allowed(player.x+dx,player.z))player.x+=dx;if(allowed(player.x,player.z+dz))player.z+=dz}
function poseState(){return {x:player.x,y:world.floorHeight(floor),z:player.z,yaw:control.yaw,pitch:control.pitch,floor,seated,gesture:currentGesture(),gestureSeq}}
function sendPose(){room?.sendPose(poseState())}
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;pipeline.resize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();city.resize()}
addEventListener('resize',resize);resize();
$('enter').addEventListener('click',()=>{
  welcome.close();entered=true;audio.start();$('control-hint').hidden=false;
  room=connectRoom({onSnapshot:applySnapshot,onStatus(status){
    if(status==='connected'&&room?.id!==networkSession){
      networkSession=room?.id;held=null;actionPending=false;
      for(const [id,initial] of originalItems)world.setItem(id,initial);
    }
    if(status!=='connected')$('connection').textContent=({connecting:'接続中…',reconnecting:'再接続中…',error:'接続失敗・再入場してください',closed:'オフライン'}[status]||status);
  }});
  control.reset();if(desktop.matches)control.lock();
});
$('menu').addEventListener('click',()=>openDialog(help));$('resume').addEventListener('click',()=>resumeLook(help));$('leave').addEventListener('click',()=>{room?.close();location.reload()});
$('action').addEventListener('click',interact);$('throw-button').addEventListener('click',throwHeld);$('drink-button').addEventListener('click',drinkHeld);
$('cancel-lift').addEventListener('click',()=>resumeLook(lift));
for(const button of lift.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>{setFloor(Number(button.dataset.floor));resumeLook(lift)});
$('cancel-cafe').addEventListener('click',()=>resumeLook(cafe));$('coffee').addEventListener('click',()=>{resumeLook(cafe);void doProp('order',null).then(ok=>{if(ok)showNotice('コーヒーを受け取った')})});
addEventListener('pagehide',()=>room?.close());welcome.showModal();
let last=performance.now(),probeRevision=0;
function frame(now){
  const dt=Math.min((now-last)/1000,.05);last=now;
  tempPrev.copy(player);move(dt);player.y=world.floorHeight(floor);speed=Math.min(4,player.distanceTo(tempPrev)/Math.max(dt,.001));
  eyeHeight+=( (seated?1.17:1.64)-eyeHeight)*(1-Math.exp(-dt*12));
  turnRate=Math.abs(Math.atan2(Math.sin(control.yaw-lastYaw),Math.cos(control.yaw-lastYaw)))/Math.max(dt,.001);lastYaw=control.yaw;
  camera.position.set(player.x,player.y+eyeHeight,player.z);
  camera.rotation.order='YXZ';camera.rotation.set(control.pitch,control.yaw,0);
  camera.updateMatrixWorld();
  hands.update({gesture:currentGesture(),gestureSeq,held:!!held,served},dt);updateItems(dt,now);
  if(entered&&now-lastPose>100){lastPose=now;sendPose()}
  city.setView(floor,player.x,player.z);city.update();
  if(probeRevision!==visualRevision){probeRevision=visualRevision;probes.invalidate?.()}
  probes.update(now);world.update(now/1000,dt);updatePeers(dt);updateAction();pipeline.render(dt);
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
