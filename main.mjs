import * as THREE from 'three';
import {graphicsPolicy,osakaLight,refreshOsakaLight,configureRenderer} from './graphics.mjs';
import {replaceTowerContext,createArrival,journey,arrivalDeadline} from './tower-transition.mjs?v=3';
import {createAdaptiveQuality,createFramePacer} from './adaptive-quality.mjs';
import {createRenderPipeline,createReflectionProbes,createEntryPass} from './render-pipeline.mjs?v=3';
import {createWorld} from './world.mjs?v=2';
import {createTokyoWorld} from './tokyo-world.mjs';
import {createControls} from './controls.mjs?v=26';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity,createTokyoCity,createRegionalCity} from './city-runtime.mjs?v=2';
import {createPeers} from './peers.mjs';
import {MAPS,initialMap,rememberMap,nextMap} from './maps.mjs';
import {movePlayer} from './movement.mjs';
import {createAmbience,ambienceExposure} from './ambience.mjs';
import {createCityGuide} from './city-guide-view.mjs?v=7';
import {beaconEntryPose,withOwnBeacon} from './beacon-entry.mjs';
import {beaconPlacement,createBeacons} from './beacons.mjs?v=19';
import {attachLocationSender,isSkyShortcut,labelDesktopShortcut} from './location-entry.mjs?v=19';

import {allowsMapWarmup,mapWarmup,packetFor} from './warm-map-assets.mjs';

const $=id=>document.getElementById(id);
const view=$('view'),lift=$('lift'),consent=$('location-consent'),nextButton=$('tower-next');
const params=new URLSearchParams(location.search);
let storage;try{storage=globalThis.localStorage}catch{}
let map=initialMap(params,storage),room,floor=map.entryFloor,lastPose=0,snapshot={players:[],count:0},lastCells=[],ownCell=null;
let entering=true,entryFailed=false,cancelEntry;
let switching=false,renderer,context,visualRevision=0,probeRevision=0,lastLight=-Infinity,lastAudio=-Infinity,lastProbeLight=0;
const quality=graphicsPolicy({mobile:matchMedia('(pointer:coarse)').matches,memory:navigator.deviceMemory||4,cores:navigator.hardwareConcurrency||4,requested:params.get('quality')});
const touch=matchMedia('(pointer:coarse)').matches;
const adaptive=createAdaptiveQuality({touch,maximum:Math.min(devicePixelRatio||1,quality.pixelRatio),enabled:!['low','medium','high'].includes(params.get('quality'))});
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
document.documentElement.dataset.quality=quality.name;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:quality.name==='high'?'high-performance':'default'});configureRenderer(renderer,quality);view.append(renderer.domElement)}catch(e){$('connection').textContent='3D描画を開始できません';throw e}
const pacer=createFramePacer(renderer.getContext());
const pmrem=new THREE.PMREMGenerator(renderer),environment=new RoomEnvironment(),environmentTarget=pmrem.fromScene(environment,.04);
environment.dispose();pmrem.dispose();

function creditsFor(target,s={loaded:0,ground:0,failed:0}){
  const credits=document.querySelector('.credits'),isOsaka=target.id==='osaka',yokohama=['yokohama','shinyokohama'].includes(target.region);
  const seoul=target.region==='seoul',source=credits?.querySelector('a');
  if(source){source.href=seoul?'https://www.openstreetmap.org/copyright':'https://maps.gsi.go.jp/development/ichiran.html';source.textContent=seoul?'© OpenStreetMap contributors':'国土地理院タイル'}
  if(credits)credits.firstChild.textContent=(s.failed&&!s.loaded?'3D景観の取得に失敗 · ':!s.loaded?'3D景観を読み込み中 · ':'')+(seoul?'建物輪郭・推定高さ：':'3D都市モデル：国土交通省 PLATEAU（'+(isOsaka||yokohama?'2024':'2025')+'年度）・');
  if(credits)credits.lastChild.textContent=seoul?' · EOxCloudless / EOX IT Services GmbH（modified Copernicus Sentinel data 2016, CC BY 4.0）・推定夜景・創作展望室':isOsaka?'を加工（SKY COMMONS・推定夜景）':'を加工（展望空間・タワー外観は創作、夜景は推定）';
  document.documentElement.dataset.cityTiles=String(s.loaded||0);document.documentElement.dataset.terrainTiles=String(s.ground||0);
}
function disposeContext(ctx){
  if(!ctx||ctx.disposed)return;ctx.disposed=true;ctx.entryPass?.reset();ctx.arrival?.release();ctx.peers?.update([],null,0);ctx.beacons?.update([]);
  ctx.cityGuide?.dispose();ctx.city?.dispose?.();ctx.probes?.dispose?.();ctx.pipeline?.dispose?.();ctx.world?.dispose?.();
  // De-duplicate materials, geometry and textures shared inside the scene.
  const geometries=new Set(),materials=new Set(),textures=new Set();
  ctx.scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)materials.add(m);o.shadow?.map?.dispose()});
  for(const m of materials){for(const t of Object.values(m))if(t?.isTexture)textures.add(t);m.dispose()}
  for(const t of textures){if(t!==environmentTarget.texture){t.image?.close?.();t.dispose()}}
  for(const g of geometries)g.dispose();
  ctx.scene.clear();renderer.renderLists.dispose();
}
function createContext(target){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.06,65000);scene.add(camera);
  const light=osakaLight(new Date(),params.get('light'),target.site);
  scene.environment=environmentTarget.texture;scene.environmentIntensity=.42+.48*light.daylight;
  const ctx={scene,camera,light,target,disposed:false};
  const onVisualChange=()=>{if(!ctx.disposed&&context===ctx){visualRevision++;renderer.shadowMap.needsUpdate=true}};
  try{
  const world=target.id==='osaka'?createWorld(scene,{quality,light,onVisualChange}):createTokyoWorld(scene,{map:target,quality,light,onVisualChange});
  ctx.world=world;ctx.alignEntry=true;ctx.player=world.spawn(target.entryFloor).clone();
  const cityFactory=target.id==='osaka'?createOsakaCity:target.region?createRegionalCity:createTokyoCity;
  ctx.entryPass=createEntryPass(renderer,scene,camera);
  ctx.arrival=createArrival(camera,{
    osaka:target.id==='osaka',region:target.region,atlasBands:3,
    nearPending:()=>ctx.city?.nearPending
  });
  scene.traverse(mesh=>{
    if(!mesh.isMesh)return;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      if(material?.userData?.arrivalTexture)ctx.arrival.requireSurface(material);
    }
  });
  ctx.city=cityFactory(scene,camera,renderer,{map:target,quality,light,arrival:ctx.arrival,onStatus(s){if(!ctx.disposed&&context===ctx)creditsFor(target,s)}});
  ctx.pipeline=createRenderPipeline(renderer,scene,camera,quality,light);
  ctx.probes=createReflectionProbes(renderer,scene,quality,target);ctx.probes.select(target.entryFloor);
  ctx.peers=createPeers(scene,target.floorHeight);ctx.beacons=createBeacons(scene,target.site);
  ctx.cityGuide=createCityGuide(scene,target,$('city-guide'));
  return ctx;
  }catch(error){disposeContext(ctx);throw error}
}
context=createContext(map);
const ambience=createAmbience();
const active=()=>!entering&&!switching&&!lift.open&&!consent.open;
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:active,onAction:interact,onManualInput:()=>{context.alignEntry=false},lockTarget:view,autoLookOnEntry:desktop.matches});
function resumeLook(dialog){dialog.close();if(desktop.matches)control.lock()}
const ray=new THREE.Raycaster(),focusPoint=new THREE.Vector2(0,0);
function openDialog(dialog){control.reset();if(!dialog.open)dialog.showModal();control.unlock()}
function updateConnection(s){$('connection').textContent='● '+s.count+'人'+(s.total>s.count?' / 全'+s.total+'人':'')}
function updateBeacons(){
  if(context.disposed)return;
  context.cityGuide.setPlayerMarkers(context.beacons.update(withOwnBeacon(lastCells,ownCell)));
}
function alignEntry(){
  if(context.disposed||!context.alignEntry||!ownCell)return;
  context.alignEntry=false;
  const marker=beaconPlacement(ownCell,map.site);
  const pose=marker&&beaconEntryPose(map,floor,context.world,marker.position);
  if(!pose)return;
  const {player}=context;
  player.x=pose.x;player.z=pose.z;
  if(entering)visualRevision++;
  control.setView(pose.yaw,pose.pitch);sendPose();
}
function applySnapshot(s){
  lastCells=s.locationCells||[];updateBeacons();
  if(s.mapId&&s.mapId!==map.id)return;snapshot=s;updateConnection(s);
}
function labelNextTower(){
  labelDesktopShortcut(nextButton,desktop,switching?'移動中…':'タワー移動','T');
  nextButton.title='次：'+nextMap(map.id).name+(desktop.matches?' [T]':'');
  nextButton.setAttribute('aria-label','タワー移動：'+nextMap(map.id).name);
}
function renderMapUI(){
  document.documentElement.dataset.map=map.id;document.title='SKY COMMONS — '+map.name;view.setAttribute('aria-label',map.name+'展望空間');
  $('tower').textContent=map.name;$('floor').textContent=map.label(floor);
  nextButton.hidden=MAPS.length<2;labelNextTower();
  const buttons=map.id==='osaka'?'':[...map.levels].reverse().map(f=>'<button data-floor="'+f+'">'+map.label(f)+'</button>').join('');
  // Osaka's four historical choices are preserved with their original labels.
  lift.querySelector('.floors').innerHTML=buttons||[...map.levels].reverse().map(f=>'<button data-floor="'+f+'">'+map.label(f)+'</button>').join('');
  if(!switching)rememberDestination();
  creditsFor(map,context.city.stats);control.setView(context.world.spawnYaw,context.world.spawnPitch);
}
function rememberDestination(){
  rememberMap(map.id,storage);const url=new URL(location.href);if(map.id==='osaka')url.searchParams.delete('map');else url.searchParams.set('map',map.id);history.replaceState(null,'',url);
}
function findLift(){
  if(!active())return null;
  ray.setFromCamera(focusPoint,context.camera);
  const target=context.world.interactables.find(i=>i.floor===floor);
  if(!target)return null;
  const hits=ray.intersectObject(target.mesh,true);
  return hits.length&&hits[0].distance<3.4?target:null;
}
function updateAction(){
  const action=$('action'),target=findLift();action.hidden=!target;
  if(target){const text='エレベーター'+(desktop.matches?' [E]':'');if(action.textContent!==text)action.textContent=text}
}
function setFloor(next){
  if(!map.levels.includes(next))return;
  const {world,player,probes}=context;context.alignEntry=false;floor=next;probes.select(next);world.lightFloor(next);renderer.shadowMap.needsUpdate=true;
  player.copy(world.spawn(next));$('floor').textContent=map.label(next);
  const v=world.viewForFloor(next);control.setView(v.yaw,v.pitch);sendPose();control.reset();
}
function interact(){if(findLift())openDialog(lift)}
function move(dt,elapsed){
  if(!active())return;
  const axis=control.move;
  if(!axis.x&&!axis.z)return;
  // Keep each collision test within the original 50 ms step.
  const duration=control.walkTime(dt,elapsed),steps=Math.ceil(duration/.05);
  for(let i=0;i<steps;i++)movePlayer(context.player,context.world.colliders,floor,axis,control.yaw,duration/steps,map.walkable);
}
function poseState(){const {player,world}=context;return {x:player.x,y:world.floorHeight(floor),z:player.z,yaw:control.yaw,floor,mapId:map.id}}
function sendPose(){if(!switching)room?.sendPose(poseState())}
function applyResolution(ratio){renderer.setPixelRatio(ratio);context.pipeline.setPixelRatio?.(ratio);context.city.resize();document.documentElement.dataset.renderRatio=ratio.toFixed(2)}
function resize(){if(context.disposed)return;if(entering||switching){visualRevision++;context.entryPass.reset()}const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;const {pipeline,camera,city}=context;pipeline.resize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();city.resize()}
let trip=null;
const panel=$('trip'),statusText=$('trip-status'),actions=$('trip-actions');
function setProgress(message){
  if(statusText.textContent!==message)statusText.textContent=message;
}
function startEntryDeadline(){
  if(entering&&!entryFailed)cancelEntry=arrivalDeadline(context.arrival,failEntry,()=>{
    $('trip-retry').textContent='再読み込み';actions.hidden=false;control.unlock();
  });
}
function failEntry(){
  cancelEntry?.();entryFailed=true;
  control.unlock();
  panel.dataset.failed='true';
  setProgress(map.name+'の景観を読み込めませんでした');
  actions.hidden=false;
  $('trip-retry').textContent='再読み込み';
}
function finishEntry(){
  cancelEntry?.();
  context.entryPass.reset();context.arrival.release();
  entering=false;panel.hidden=true;actions.hidden=true;
  $('trip-retry').textContent='再試行';
  $('trip-back').hidden=false;
  adaptive.reset();
  if(desktop.matches)control.lock();
}
function failTrip(error){
  trip.cancelDeadline?.();
  trip.phase='error';panel.dataset.failed='true';
  console.warn('Tower transition failed',error);
  setProgress('景観を読み込めませんでした');
  actions.hidden=false;
  $('trip-mode').textContent='移動を中断しました';
  $('trip-retry').focus({preventScroll:true});
}
function finishTrip(){
  trip.cancelDeadline?.();
  rememberDestination();
  context.entryPass.reset();context.arrival?.release();
  trip=null;panel.hidden=true;switching=false;nextButton.disabled=false;
  labelNextTower();control.reset();adaptive.reset();sendPose();
  if(desktop.matches)control.lock();
}
async function prepareTrip(back=false){
  const {origin,target,saved}=trip;
  trip.cancelDeadline?.();
  // Before the first swap the original scene is still live and playable.
  if(back&&!trip.swapped)return finishTrip();
  const destination=back?origin:target;
  delete panel.dataset.failed;
  trip.phase='paint';actions.hidden=true;
  // Include both paint frames in the deadline. A retry supersedes any
  // outstanding animation callback, even if it wakes up after the new trip.
  const cancel=trip.cancelDeadline=arrivalDeadline(
    ()=>trip.phase==='drawing'?context.arrival:null,
    ()=>failTrip('timeout'),()=>{actions.hidden=false}
  );
  const {mode,label,route}=journey(origin.id,target.id);
  panel.dataset.mode=mode;
  $('trip-mode').textContent=back?'出発地に戻っています':label+'で移動中';
  $('trip-route').textContent=back?origin.name:route;
  setProgress('街並みを準備中');
  panel.hidden=false;
  try{
    mapWarmup.pause(packetFor(destination));warmReady=false;
    // Let the overlay paint before allocating or releasing WebGL resources.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    if(trip?.cancelDeadline!==cancel||trip.phase!=='paint')return;
    trip.swapped=true;
    const result=replaceTowerContext({previous:context,target:destination,
      capture:()=>({target:origin}),dispose:disposeContext,create:createContext,restore(){}});
    context=result.context;map=context.target;floor=map.entryFloor;
    snapshot={players:[],count:0};$('connection').textContent='接続中…';updateBeacons();
    lastProbeLight=context.light.daylight;lastLight=lastAudio=-Infinity;visualRevision=probeRevision=0;
    if(back||result.restored){
      floor=saved.floor;context.player.copy(saved.position);context.alignEntry=saved.alignEntry;
      context.world.lightFloor(floor);context.probes.select(floor);
    }
    renderMapUI();resize();applyResolution(adaptive.ratio);
    if(back||result.restored)control.setView(saved.yaw,saved.pitch);
    else alignEntry();
    if(result.restored)return failTrip(result.error);
    trip.phase='drawing';
  }catch(error){failTrip(error)}
}
function switchTower(){
  if(!active()||MAPS.length<2)return;
  trip={origin:map,target:nextMap(map.id),saved:{floor,alignEntry:context.alignEntry,
    position:context.player.clone(),yaw:control.yaw,pitch:control.pitch}};
  switching=true;pacer.clear();adaptive.reset();control.reset();control.unlock();nextButton.disabled=true;labelNextTower();
  return prepareTrip();
}
$('trip-retry').onclick=()=>{if(entering&&!actions.hidden)return location.reload();if(trip&&!actions.hidden)void prepareTrip()};
$('trip-back').onclick=()=>{if(trip&&!actions.hidden)void prepareTrip(true)};
nextButton.addEventListener('click',switchTower);
desktop.addEventListener?.('change',labelNextTower);
addEventListener('keydown',event=>{
  if(!desktop.matches||!active()||!isSkyShortcut(event,'KeyT'))return;
  event.preventDefault();
  void switchTower();
});
panel.hidden=!entering;
actions.hidden=true;
$('trip-back').hidden=entering;
if(entering){
  $('trip-route').textContent=map.name;
  if(consent.open)document.addEventListener('sky-entry-look',startEntryDeadline,{once:true});
  else startEntryDeadline();
}
renderMapUI();resize();applyResolution(adaptive.ratio);addEventListener('resize',resize);
// Same transport and location consent across every scene.
room=connectRoom({mapId:map.id,onSnapshot:applySnapshot,onStatus(status){
  if(status!=='connected'){snapshot={players:[],count:0};lastCells=[];updateBeacons()}
  if(status!=='connected')$('connection').textContent=({connecting:'接続中…',reconnecting:'再接続中…',error:'接続失敗・再読み込みしてください',closed:'オフライン'}[status]||status);
}});
$('action').addEventListener('click',interact);
lift.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-floor]');
  if(button){setFloor(Number(button.dataset.floor));resumeLook(lift);return}
  if(event.target!==lift)return;const box=lift.getBoundingClientRect();
  if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)resumeLook(lift);
});
function ensureAmbience(){if(!ambience.running)ambience.start()}
ensureAmbience();
for(const event of ['pointerdown','pointerup','touchend','click','keydown'])document.addEventListener(event,ensureAmbience,{passive:true});
document.addEventListener('visibilitychange',()=>{adaptive.reset();if(document.hidden){mapWarmup.pause(packetFor(map));warmReady=false}else ensureAmbience()});
navigator.connection?.addEventListener?.('change',()=>{
  if(!allowsMapWarmup())mapWarmup.pause();
  warmReady=false;
});
attachLocationSender(cell=>{
  ownCell=cell;room?.sendLocation(cell);
  updateBeacons();alignEntry();
});
addEventListener('pagehide',()=>{cancelEntry?.();trip?.cancelDeadline?.();trip=null;mapWarmup.pause();ambience.close();room?.close();disposeContext(context);pacer.clear();environmentTarget.dispose();renderer.dispose()});
let warmReady=false;
let last=performance.now(), viewWidth=0, viewHeight=0;
const guideSize=new ResizeObserver(([entry])=>{viewWidth=entry.contentRect.width;viewHeight=entry.contentRect.height});
guideSize.observe(view);
function frame(now){
  if(entryFailed)return;
  if(trip&&trip.phase!=='drawing'){requestAnimationFrame(frame);return}
  try{renderFrame(now)}catch(error){
    if(entering){console.warn('Tower entry failed',error);return failEntry()}
    if(!trip)throw error;
    failTrip(error);
  }
  requestAnimationFrame(frame);
}
function renderFrame(now){
  const elapsed=(now-last)/1000,dt=Math.min(elapsed,.05);last=now;
  const {scene,camera,light,world,player,city,pipeline,probes,peers}=context;
  // Let the stick and DOM respond even if the GPU is still drawing.
  move(dt,elapsed);
  if(!trip&&!entering&&pacer.busy(now))return;
  if(now-lastLight>5000){
    lastLight=now;refreshOsakaLight(light,new Date(),params.get('light'),map.site);world.updateLight();scene.environmentIntensity=.42+.48*light.daylight;renderer.shadowMap.needsUpdate=true;
    if(Math.abs(light.daylight-lastProbeLight)>.025){lastProbeLight=light.daylight;visualRevision++}
  }
  if(now-lastAudio>200){lastAudio=now;const deck=map.deck?.(floor);const roof=map.isRoof(floor);ambience.update(roof?61:60,light.daylight,now/1000,ambienceExposure({roof,x:player.x,z:player.z,width:deck?.width??map.width,depth:deck?.depth??map.depth,round:deck?.shape==='round'}))}
  player.y=world.floorHeight(floor);
  camera.position.set(player.x,player.y+1.64,player.z);camera.rotation.order='YXZ';camera.rotation.set(control.pitch,control.yaw,0);camera.updateMatrixWorld();
  context.cityGuide?.update(camera,control.yaw,now,viewWidth,viewHeight,active());
  if(!switching&&now-lastPose>100){lastPose=now;sendPose()}
  city.setView(floor,player.x,player.z);city.update();
  if(probeRevision!==visualRevision){probeRevision=visualRevision;probes.invalidate?.()}
  if(!switching&&!entering&&!document.hidden){const ratio=adaptive.sample(now);if(ratio!==null)applyResolution(ratio)}
  if(!trip&&!entering)probes.update(now);
  peers.update(snapshot.players,room?.id,dt,player,floor);updateAction();
  const arrival=trip||entering?context.arrival:null;
  if(entering&&arrival.failed)return failEntry();
  if(arrival?.failed)return failTrip('initial assets');
  if(arrival){
    const pass=context.entryPass;
    if(arrival.pending){
      pass.reset();
      if(!arrival.shouldRender(now))return setProgress(arrival.phase);
    }else{
      if(document.hidden||renderer.getContext().isContextLost())return;
      probes.update(now,true);
      if(!pass.prepare(visualRevision))return setProgress('周囲の景観を準備中');
      if(pass.submitted){
        if(!pass.complete())return;
        if(entering&&consent.open)return setProgress('準備が整いました');
        // Recheck the actual view after consent or a delayed GPU fence.
        // This also presents a fresh canvas in the reveal frame.
      }
    }
  }
  // A light refresh may request a new shadow map while the final fence
  // is pending. Include that draw in the fence before revealing Osaka.
  const refreshShadow=arrival&&map.id==='osaka'&&renderer.shadowMap.needsUpdate;
  arrival?.begin();
  const restoreDecks=world.cullDecks?.(camera,renderer);
  try{
    pipeline.render(dt);
  }finally{restoreDecks?.()}
  if(arrival){
    const result=arrival.finish(!document.hidden&&!renderer.getContext().isContextLost()&&renderer.info.render.calls>0,performance.now(),visualRevision);
    if(result==='error')return entering?failEntry():failTrip('initial assets');
    if(result==='ready'){
      if(!context.entryPass.submitted||refreshShadow)context.entryPass.submit();
      else if(entering)finishEntry();
      else finishTrip();
    }else{
      if(context.entryPass.submitted)context.entryPass.reset();
      setProgress(result);
    }
  }
  // On low-quality desktop Osaka, fence just the reveal draw. Movement
  // still updates each RAF, but no idle copies queue ahead of the first step.
  if(!trip&&!entering&&(touch||(arrival&&map.id==='osaka'&&quality.name==='low')))pacer.submitted(now);
  if(!warmReady&&active()&&!document.hidden&&!renderer.getContext().isContextLost()&&renderer.info.render.calls>0){
    warmReady=true;
    if(map.id==='osaka')mapWarmup.start();else mapWarmup.resume();
  }
}
requestAnimationFrame(frame);
