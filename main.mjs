import * as THREE from 'three';
import {graphicsPolicy,osakaLight,configureRenderer,createPerson} from './graphics.mjs';
import {createRenderPipeline,createReflectionProbes} from './render-pipeline.mjs';
import {createWorld} from './world.mjs';
import {createControls} from './controls.mjs';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity} from './city-runtime.mjs';
import {animatePerson} from './motion.mjs';

const $=id=>document.getElementById(id);
const view=$('view'), welcome=$('welcome'), help=$('help'), lift=$('lift');
let renderer, room, entered=false, floor=60, lastPose=0,snapshot={players:[],count:0};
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
const remoteGroup=new THREE.Group();scene.add(remoteGroup);
const remotes=new Map(),tempPosition=new THREE.Vector3();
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
    g.position.y=world.floorHeight(p.floor)+animatePerson(g,velocity,dt);
  }
  for(const [id,g] of remotes)if(!seen.has(id)){remoteGroup.remove(g);remotes.delete(id)}
}
function applySnapshot(s){snapshot=s;$('connection').textContent=`● ${s.count}人`}
const active=()=>entered&&!help.open&&!lift.open&&!welcome.open;
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
const hint=$('control-hint');
function updateControlHint(locked){hint.textContent=locked?'WASD：移動　E：エレベーター　M：メニュー　Esc：マウス解除':'WASD：移動　E：エレベーター　M：メニュー　画面クリック：視点操作'}
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:active,onAction:interact,onMenu:()=>openDialog(help),onLockChange:updateControlHint});
function resumeLook(dialog){dialog.close();if(desktop.matches)control.lock()}
control.setView(world.spawnYaw,world.spawnPitch);
const ray=new THREE.Raycaster(),focusPoint=new THREE.Vector2(0,0);
function openDialog(dialog){control.reset();if(!dialog.open)dialog.showModal();control.unlock()}
function findLift(){
  if(!active())return null;
  ray.setFromCamera(focusPoint,camera);
  const lift=world.interactables.find(i=>i.floor===floor);
  if(!lift)return null;
  const hits=ray.intersectObject(lift.mesh,true);
  return hits.length&&hits[0].distance<3.4?lift:null;
}
function updateAction(){
  const action=$('action'),target=findLift();
  action.hidden=!target;
  if(target){const text='エレベーター'+(desktop.matches?' [E]':'');if(action.textContent!==text)action.textContent=text}
}
function setFloor(next){
  floor=next;probes.select(next);world.lightFloor(next);renderer.shadowMap.needsUpdate=true;
  player.copy(world.spawn(next));$('floor').textContent=next===61?'屋上':`${next}F`;
  const v=world.viewForFloor(next);control.setView(v.yaw,v.pitch);sendPose();control.reset();
}
function interact(){if(findLift())openDialog(lift)}
function move(dt){const m=control.move;if(!active()||(!m.x&&!m.z))return;const d=Math.max(1,Math.hypot(m.x,m.z)),speed=3.3;const dx=(Math.cos(control.yaw)*m.x-Math.sin(control.yaw)*m.z)*speed*dt/d,dz=(-Math.sin(control.yaw)*m.x-Math.cos(control.yaw)*m.z)*speed*dt/d;function allowed(x,z){if(!world.walkable(floor,x,z))return false;return !world.colliders.some(c=>c.floor===floor&&x>c.minX-.22&&x<c.maxX+.22&&z>c.minZ-.22&&z<c.maxZ+.22)}if(allowed(player.x+dx,player.z))player.x+=dx;if(allowed(player.x,player.z+dz))player.z+=dz}
function poseState(){return {x:player.x,y:world.floorHeight(floor),z:player.z,yaw:control.yaw,floor}}
function sendPose(){room?.sendPose(poseState())}
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;pipeline.resize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();city.resize()}
addEventListener('resize',resize);resize();
$('enter').addEventListener('click',()=>{
  welcome.close();entered=true;$('control-hint').hidden=false;
  room=connectRoom({onSnapshot:applySnapshot,onStatus(status){
    if(status!=='connected')$('connection').textContent=({connecting:'接続中…',reconnecting:'再接続中…',error:'接続失敗・再入場してください',closed:'オフライン'}[status]||status);
  }});
  control.reset();if(desktop.matches)control.lock();
});
$('menu').addEventListener('click',()=>openDialog(help));$('resume').addEventListener('click',()=>resumeLook(help));$('leave').addEventListener('click',()=>{room?.close();location.reload()});
$('action').addEventListener('click',interact);
$('cancel-lift').addEventListener('click',()=>resumeLook(lift));
for(const button of lift.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>{setFloor(Number(button.dataset.floor));resumeLook(lift)});
addEventListener('pagehide',()=>room?.close());welcome.showModal();
let last=performance.now(),probeRevision=0;
function frame(now){
  const dt=Math.min((now-last)/1000,.05);last=now;
  move(dt);player.y=world.floorHeight(floor);
  camera.position.set(player.x,player.y+1.64,player.z);
  camera.rotation.order='YXZ';camera.rotation.set(control.pitch,control.yaw,0);
  camera.updateMatrixWorld();
  if(entered&&now-lastPose>100){lastPose=now;sendPose()}
  city.setView(floor,player.x,player.z);city.update();
  if(probeRevision!==visualRevision){probeRevision=visualRevision;probes.invalidate?.()}
  probes.update(now);updatePeers(dt);updateAction();pipeline.render(dt);
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
