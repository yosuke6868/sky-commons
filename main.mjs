import * as THREE from 'three';
import {graphicsPolicy,osakaLight,refreshOsakaLight,configureRenderer} from './graphics.mjs';
import {createRenderPipeline,createReflectionProbes} from './render-pipeline.mjs';
import {createWorld} from './world.mjs';
import {createControls} from './controls.mjs?v=18';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity} from './city-runtime.mjs';
import {createPeers} from './peers.mjs';
import {MAPS,initialMap,rememberMap,nextMap} from './maps.mjs';
import {movePlayer} from './movement.mjs';
import {createAmbience} from './ambience.mjs';
import {createBeacons} from './beacons.mjs?v=18';
import {attachLocationSender} from './location-entry.mjs?v=18';

const $=id=>document.getElementById(id);
const view=$('view'), lift=$('lift'), consent=$('location-consent');
const params=new URLSearchParams(location.search);
const map=initialMap(params,globalThis.localStorage);
let renderer, room, floor=map.entryFloor, lastPose=0,snapshot={players:[],count:0};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.06,65000);scene.add(camera);
const quality=graphicsPolicy({mobile:matchMedia('(pointer:coarse)').matches,memory:navigator.deviceMemory||4,cores:navigator.hardwareConcurrency||4,requested:params.get('quality')});
const light=osakaLight(new Date(),params.get('light'),map.site);
document.documentElement.dataset.quality=quality.name;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:quality.name==='high'?'high-performance':'default'});configureRenderer(renderer,quality);view.append(renderer.domElement)}catch(e){$('connection').textContent='3D描画を開始できません';throw e}
const pmrem=new THREE.PMREMGenerator(renderer),environment=new RoomEnvironment();scene.environment=pmrem.fromScene(environment,.06).texture;scene.environmentIntensity=.42+.48*light.daylight;environment.dispose();pmrem.dispose();
const city=createOsakaCity(scene,camera,renderer,{quality,light,onStatus(s){const credits=document.querySelector('.credits');if(credits)credits.firstChild.textContent=(s.failed&&!s.loaded?'大阪の3D景観を取得できません · ':!s.loaded?'大阪の3D景観を読み込み中 · ':'')+'3D都市モデル：国土交通省 PLATEAU（2024年度）・';document.documentElement.dataset.cityTiles=String(s.loaded);document.documentElement.dataset.terrainTiles=String(s.ground)}});
let visualRevision=0;
const world=createWorld(scene,{quality,light,onVisualChange(){visualRevision++;renderer.shadowMap.needsUpdate=true}}),player=world.spawn(floor).clone();
const pipeline=createRenderPipeline(renderer,scene,camera,quality,light),probes=createReflectionProbes(renderer,scene,quality);
const peers=createPeers(scene),beacons=createBeacons(scene,map.site),ambience=createAmbience();
function applySnapshot(s){if(s.mapId&&s.mapId!==map.id)return;snapshot=s;beacons.update(s.locationCells||[]);$('connection').textContent=`● ${s.count}人`}
const active=()=>!lift.open&&!consent.open;
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:active,onAction:interact,lockTarget:view,autoLookOnEntry:desktop.matches});
function resumeLook(dialog){dialog.close();if(desktop.matches)control.lock()}
control.setView(world.spawnYaw,world.spawnPitch);
document.documentElement.dataset.map=map.id;document.title='SKY COMMONS — '+map.name;$('tower').textContent=map.name;rememberMap(map.id,globalThis.localStorage);
$('tower-next').hidden=MAPS.length<2;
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
  player.copy(world.spawn(next));$('floor').textContent=map.label(next);
  const v=world.viewForFloor(next);control.setView(v.yaw,v.pitch);sendPose();control.reset();
}
function interact(){if(findLift())openDialog(lift)}
function move(dt){if(active())movePlayer(player,world.colliders,floor,control.move,control.yaw,dt,map.walkable)}
function poseState(){return {x:player.x,y:world.floorHeight(floor),z:player.z,yaw:control.yaw,floor,mapId:map.id}}
function sendPose(){room?.sendPose(poseState())}
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;pipeline.resize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();city.resize()}
addEventListener('resize',resize);resize();
// Entry consent requests pointer lock; the controls also support immediate
// hover look when the browser denies that request.
room=connectRoom({mapId:map.id,onSnapshot:applySnapshot,onStatus(status){
  if(status!=='connected'){snapshot={players:[],count:0};beacons.update([]);}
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
attachLocationSender(cell=>room?.sendLocation(cell));
addEventListener('pagehide',()=>{ambience.close();room?.close()});
let last=performance.now(),probeRevision=0,lastLight=-Infinity,lastProbeLight=light.daylight,lastAudio=-Infinity;
function frame(now){
  const dt=Math.min((now-last)/1000,.05);last=now;
  if(now-lastLight>5000){
    lastLight=now;refreshOsakaLight(light,new Date(),params.get('light'),map.site);world.updateLight();scene.environmentIntensity=.42+.48*light.daylight;renderer.shadowMap.needsUpdate=true;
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
  probes.update(now);peers.update(snapshot.players,room?.id,dt);updateAction();pipeline.render(dt);
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
