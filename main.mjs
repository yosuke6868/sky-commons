import * as THREE from 'three';
import {graphicsPolicy,osakaLight,refreshOsakaLight,configureRenderer,createPerson} from './graphics.mjs';
import {createRenderPipeline,createReflectionProbes} from './render-pipeline.mjs';
import {createWorld} from './world.mjs';
import {createControls} from './controls.mjs';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity} from './city-runtime.mjs';
import {animatePerson} from './motion.mjs';
import {createAmbience} from './ambience.mjs';
import {createBeacons} from './beacons.mjs';
import {locationCell} from './presence.mjs';

const $=id=>document.getElementById(id);
const view=$('view'), lift=$('lift'), consent=$('location-consent');
let renderer, room, floor=60, lastPose=0,snapshot={players:[],count:0};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.06,32000);scene.add(camera);
const params=new URLSearchParams(location.search);
const quality=graphicsPolicy({mobile:matchMedia('(pointer:coarse)').matches,memory:navigator.deviceMemory||4,cores:navigator.hardwareConcurrency||4,requested:params.get('quality')});
const light=osakaLight(new Date(),params.get('light'));
document.documentElement.dataset.quality=quality.name;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:quality.name==='high'?'high-performance':'default'});configureRenderer(renderer,quality);view.append(renderer.domElement)}catch(e){$('connection').textContent='3D描画を開始できません';throw e}
const pmrem=new THREE.PMREMGenerator(renderer),environment=new RoomEnvironment();scene.environment=pmrem.fromScene(environment,.06).texture;scene.environmentIntensity=.42+.48*light.daylight;environment.dispose();pmrem.dispose();
const city=createOsakaCity(scene,camera,renderer,{quality,light,onStatus(s){const credits=document.querySelector('.credits');if(credits)credits.firstChild.textContent=(s.failed&&!s.loaded?'大阪の3D景観を取得できません · ':!s.loaded?'大阪の3D景観を読み込み中 · ':'')+'3D都市モデル：国土交通省 PLATEAU（2024年度）・';document.documentElement.dataset.cityTiles=String(s.loaded);document.documentElement.dataset.terrainTiles=String(s.ground)}});
let visualRevision=0;
const world=createWorld(scene,{quality,light,onVisualChange(){visualRevision++;renderer.shadowMap.needsUpdate=true}}),player=world.spawn(floor).clone();
const pipeline=createRenderPipeline(renderer,scene,camera,quality,light),probes=createReflectionProbes(renderer,scene,quality);
const remoteGroup=new THREE.Group();scene.add(remoteGroup);
const remotes=new Map(),tempPosition=new THREE.Vector3();
const beacons=createBeacons(scene),ambience=createAmbience();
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
function applySnapshot(s){snapshot=s;beacons.update(s.locationCells||[]);$('connection').textContent=`● ${s.count}人`}
const active=()=>!lift.open&&!consent.open;
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
const hint=$('control-hint');
function updateControlHint(locked){hint.textContent=locked?'WASD：移動　Esc：マウス解除':'WASD：移動　画面クリック：視点操作'}
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:active,onAction:interact,onLockChange:updateControlHint});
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
// Open the observation room as soon as the page is ready. Pointer lock is
// acquired on the first canvas click (browser user-activation requirement).
room=connectRoom({onSnapshot:applySnapshot,onStatus(status){
  if(status!=='connected')beacons.update([]);
  if(status!=='connected')$('connection').textContent=({connecting:'接続中…',reconnecting:'再接続中…',error:'接続失敗・再読み込みしてください',closed:'オフライン'}[status]||status);
}});
$('action').addEventListener('click',interact);
// Click/tap outside the floor selector to cancel without an extra button.
lift.addEventListener('click',event=>{
  if(event.target!==lift)return;
  const box=lift.getBoundingClientRect();
  if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)resumeLook(lift);
});
for(const button of lift.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>{setFloor(Number(button.dataset.floor));resumeLook(lift)});
// Always enable ambience. Browsers may defer unmuted audio until a real
// gesture; retry on touch release, mouse clicks and keyboard input.
function ensureAmbience(){if(!ambience.running)ambience.start()}
ensureAmbience();
for(const event of ['pointerdown','pointerup','touchend','click','keydown'])document.addEventListener(event,ensureAmbience,{passive:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)ensureAmbience()});
const share=$('share-location'),locationStatus=$('location-status');
let sharing=false,watch=null,epoch=0,decided=false;
function status(message=''){
  locationStatus.textContent=message;locationStatus.hidden=!message;
}
function stopSharing(message=''){
  sharing=false;epoch++;if(watch!==null)navigator.geolocation?.clearWatch(watch);watch=null;
  room?.sendLocation(null);share.hidden=true;status(message);
}
function decide(allow){
  if(decided)return;decided=true;
  if(consent.open)consent.close();control.reset();
  if(!allow)return;
  // Only explicit consent to public sharing permits the permission request.
  if(!navigator.geolocation){status('位置情報利用不可');return}
  sharing=true;const generation=++epoch;share.hidden=false;status('位置取得中…');
  try{watch=navigator.geolocation.watchPosition(position=>{
    if(!sharing||generation!==epoch)return;
    const cell=locationCell(position.coords.latitude,position.coords.longitude);
    if(cell){room?.sendLocation(cell);status()}
  },()=>{if(generation===epoch)stopSharing('位置情報は未共有')},{enableHighAccuracy:false,maximumAge:60000,timeout:15000})}
  catch{stopSharing('位置情報利用不可')}
}
$('location-accept').addEventListener('click',()=>decide(true));
$('location-decline').addEventListener('click',()=>decide(false));
consent.addEventListener('cancel',event=>{event.preventDefault();decide(false)});
share.addEventListener('click',()=>stopSharing());
if(navigator.geolocation)openDialog(consent);
else {decided=true;status('位置情報利用不可')}
addEventListener('pagehide',()=>{stopSharing();ambience.close();room?.close()});
let last=performance.now(),probeRevision=0,lastLight=-Infinity,lastProbeLight=light.daylight,lastAudio=-Infinity;
function frame(now){
  const dt=Math.min((now-last)/1000,.05);last=now;
  if(now-lastLight>5000){
    lastLight=now;refreshOsakaLight(light,new Date(),params.get('light'));world.updateLight();scene.environmentIntensity=.42+.48*light.daylight;renderer.shadowMap.needsUpdate=true;
    if(Math.abs(light.daylight-lastProbeLight)>.025){lastProbeLight=light.daylight;visualRevision++}
  }
  if(now-lastAudio>200){lastAudio=now;ambience.update(floor,light.daylight,now/1000)}
  move(dt);player.y=world.floorHeight(floor);
  camera.position.set(player.x,player.y+1.64,player.z);
  camera.rotation.order='YXZ';camera.rotation.set(control.pitch,control.yaw,0);
  camera.updateMatrixWorld();
  if(now-lastPose>100){lastPose=now;sendPose()}
  city.setView(floor,player.x,player.z);city.update();
  if(probeRevision!==visualRevision){probeRevision=visualRevision;probes.invalidate?.()}
  probes.update(now);updatePeers(dt);updateAction();pipeline.render(dt);
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
