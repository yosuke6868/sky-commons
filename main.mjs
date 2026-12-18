import * as THREE from 'three';
import {graphicsPolicy,osakaLight,refreshOsakaLight,configureRenderer} from './graphics.mjs';
import {createOpeningReveal} from './osaka-opening.mjs?v=1';
import {replaceTowerContext} from './tower-transition.mjs';
import {createAdaptiveQuality} from './adaptive-quality.mjs';
import {createRenderPipeline,createReflectionProbes} from './render-pipeline.mjs';
import {createWorld} from './world.mjs';
import {createTokyoWorld} from './tokyo-world.mjs';
import {createControls} from './controls.mjs?v=27';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity,createTokyoCity,createRegionalCity} from './city-runtime.mjs';
import {createPeers} from './peers.mjs';
import {MAPS,initialMap,rememberMap,nextMap} from './maps.mjs';
import {movePlayer} from './movement.mjs';
import {createAmbience,ambienceExposure} from './ambience.mjs';
import {createCityGuide} from './city-guide-view.mjs?v=7';
import {beaconEntryPose,withOwnBeacon} from './beacon-entry.mjs';
import {beaconPlacement,createBeacons} from './beacons.mjs?v=19';
import {attachLocationSender} from './location-entry.mjs?v=18';

const $=id=>document.getElementById(id);
const view=$('view'),lift=$('lift'),consent=$('location-consent'),nextButton=$('tower-next');
const sceneStatus=$('scene-loading'),sceneMessage=$('scene-loading-message'),sceneRetry=$('scene-retry');
const hasOpeningUI=Boolean(sceneStatus&&sceneMessage&&sceneRetry);
sceneRetry?.addEventListener('click',()=>location.reload());
function showOpeningError(){
  document.documentElement.dataset.osakaOpening='error';
  view.removeAttribute('aria-busy');
  sceneMessage.textContent='3D描画を開始できません。再読み込みするか、タワーを切り替えてください。';
  sceneStatus.hidden=false;sceneRetry.hidden=false;
}
function hideOpeningStatus(reason){
  document.documentElement.dataset.osakaOpening=reason;
  view.removeAttribute('aria-busy');sceneStatus.hidden=true;sceneRetry.hidden=true;
}
function showOpeningInitializationError(target){
  if(target.id!=='osaka'||!hasOpeningUI)return;
  showOpeningError();
  const fallback=new URL(location.href);fallback.searchParams.set('map',nextMap(target.id).id);
  nextButton.hidden=false;nextButton.onclick=()=>location.assign(fallback);
}
const params=new URLSearchParams(location.search);
let storage;try{storage=globalThis.localStorage}catch{}
let map=initialMap(params,storage),room,floor=map.entryFloor,lastPose=0,snapshot={players:[],count:0},lastCells=[],ownCell=null;
let switching=false,renderer,context,visualRevision=0,probeRevision=0,lastLight=-Infinity,lastAudio=-Infinity,lastProbeLight=0;
const quality=graphicsPolicy({mobile:matchMedia('(pointer:coarse)').matches,memory:navigator.deviceMemory||4,cores:navigator.hardwareConcurrency||4,requested:params.get('quality')});
const adaptive=createAdaptiveQuality({maximum:Math.min(devicePixelRatio||1,quality.pixelRatio),enabled:!['low','medium','high'].includes(params.get('quality'))});
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
document.documentElement.dataset.quality=quality.name;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:quality.name==='high'?'high-performance':'default'});configureRenderer(renderer,quality);view.append(renderer.domElement)}catch(e){$('connection').textContent='3D描画を開始できません';showOpeningInitializationError(map);throw e}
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
  if(!ctx||ctx.disposed)return;ctx.disposed=true;ctx.peers?.update([],null,0);ctx.beacons?.update([]);
  ctx.cityGuide?.dispose();ctx.city?.dispose?.();ctx.probes?.dispose?.();ctx.pipeline?.dispose?.();ctx.world?.dispose?.();
  // De-duplicate materials, geometry and textures shared inside the scene.
  const geometries=new Set(),materials=new Set(),textures=new Set();
  ctx.scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)materials.add(m);o.shadow?.map?.dispose()});
  for(const m of materials){for(const t of Object.values(m))if(t?.isTexture)textures.add(t);m.dispose()}
  for(const t of textures){if(t!==environmentTarget.texture){t.image?.close?.();t.dispose()}}
  for(const g of geometries)g.dispose();
  ctx.scene.clear();renderer.renderLists.dispose();
}
function createContext(target,{trackOpening=false}={}){
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.06,65000);scene.add(camera);
  const light=osakaLight(new Date(),params.get('light'),target.site);
  scene.environment=environmentTarget.texture;scene.environmentIntensity=.42+.48*light.daylight;
  const ctx={scene,camera,light,target,disposed:false};
  const onVisualChange=()=>{if(!ctx.disposed&&context===ctx){visualRevision++;renderer.shadowMap.needsUpdate=true}};
  try{
  const world=target.id==='osaka'?createWorld(scene,{quality,light,onVisualChange}):createTokyoWorld(scene,{map:target,quality,light,onVisualChange});
  ctx.world=world;ctx.alignEntry=true;ctx.player=world.spawn(target.entryFloor).clone();
  const cityFactory=target.id==='osaka'?createOsakaCity:target.region?createRegionalCity:createTokyoCity;
  ctx.city=cityFactory(scene,camera,renderer,{map:target,quality,light,trackOpening,onStatus(s){if(!ctx.disposed&&context===ctx)creditsFor(target,s)}});
  ctx.pipeline=createRenderPipeline(renderer,scene,camera,quality,light);
  ctx.probes=createReflectionProbes(renderer,scene,quality,target);ctx.probes.select(target.entryFloor);
  ctx.peers=createPeers(scene,target.floorHeight);ctx.beacons=createBeacons(scene,target.site);
  ctx.cityGuide=createCityGuide(scene,target,$('city-guide'));
  return ctx;
  }catch(error){disposeContext(ctx);throw error}
}
try{context=createContext(map,{trackOpening:hasOpeningUI&&map.id==='osaka'})}catch(error){showOpeningInitializationError(map);throw error}
const initialCity=context.city;
let openingFault=false,openingRecovery=false,hideUntilSwitch=false;
const opening=initialCity.openingReady&&createOpeningReveal({onReveal(reason){
  initialCity.endOpeningCapture();adaptive.reset();
  if(reason==='skipped'&&switching){hideUntilSwitch=true;return}
  if(reason==='error'||(reason==='fallback'&&renderer.getContext().isContextLost())){
    openingFault=true;showOpeningError();
  }else hideOpeningStatus(reason);
}});
if(opening){
  document.documentElement.dataset.osakaOpening='pending';
  view.setAttribute('aria-busy','true');sceneStatus.hidden=false;
}
const ambience=createAmbience();
const navigationActive=()=>!switching&&!lift.open&&!consent.open;
const active=()=>navigationActive()&&!opening?.pending&&!openingFault&&!openingRecovery;
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:navigationActive,canInput:active,onAction:interact,onManualInput:()=>{context.alignEntry=false},lockTarget:view,autoLookOnEntry:desktop.matches});
function resumeLook(dialog){dialog.close();if(desktop.matches)control.lock()}
const ray=new THREE.Raycaster(),focusPoint=new THREE.Vector2(0,0);
function openDialog(dialog){control.reset();if(!dialog.open)dialog.showModal();control.unlock()}
function updateConnection(s){$('connection').textContent='● '+s.count+'人'+(s.total>s.count?' / 全'+s.total+'人':'')}
function updateBeacons(){
  context.cityGuide.setPlayerMarkers(context.beacons.update(withOwnBeacon(lastCells,ownCell)));
}
function alignEntry(){
  if(!context.alignEntry||!ownCell)return;
  context.alignEntry=false;
  const marker=beaconPlacement(ownCell,map.site);
  const pose=marker&&beaconEntryPose(map,floor,context.world,marker.position);
  if(!pose)return;
  const {player}=context;
  player.x=pose.x;player.z=pose.z;
  control.setView(pose.yaw,pose.pitch);sendPose();
}
function applySnapshot(s){
  lastCells=s.locationCells||[];updateBeacons();
  if(s.mapId&&s.mapId!==map.id)return;snapshot=s;updateConnection(s);
}
function renderMapUI(){
  document.documentElement.dataset.map=map.id;document.title='SKY COMMONS — '+map.name;view.setAttribute('aria-label',map.name+'展望空間');
  $('tower').textContent=map.name;$('floor').textContent=map.label(floor);
  nextButton.hidden=MAPS.length<2;nextButton.title='次：'+nextMap(map.id).name+(desktop.matches?' [T]':'');
  nextButton.setAttribute('aria-label','タワー移動：'+nextMap(map.id).name);
  const buttons=map.id==='osaka'?'':[...map.levels].reverse().map(f=>'<button data-floor="'+f+'">'+map.label(f)+'</button>').join('');
  // Osaka's four historical choices are preserved with their original labels.
  lift.querySelector('.floors').innerHTML=buttons||[...map.levels].reverse().map(f=>'<button data-floor="'+f+'">'+map.label(f)+'</button>').join('');
  rememberMap(map.id,storage);const url=new URL(location.href);if(map.id==='osaka')url.searchParams.delete('map');else url.searchParams.set('map',map.id);history.replaceState(null,'',url);
  creditsFor(map,context.city.stats);control.setView(context.world.spawnYaw,context.world.spawnPitch);
  // Warm the next Tokyo manifest, without constructing an inactive world.
  const next=nextMap(map.id);if(next.id!=='osaka')setTimeout(()=>{if(!document.hidden)fetch('/assets/'+(next.region?next.region+'-survey/manifest.json':'tokyo-tiles.json'),{cache:'force-cache'}).catch(()=>{})},1000);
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
function move(dt){if(active())movePlayer(context.player,context.world.colliders,floor,control.move,control.yaw,dt,map.walkable)}
function poseState(){const {player,world}=context;return {x:player.x,y:world.floorHeight(floor),z:player.z,yaw:control.yaw,floor,mapId:map.id}}
function sendPose(){room?.sendPose(poseState())}
function applyResolution(ratio){renderer.setPixelRatio(ratio);context.pipeline.setPixelRatio?.(ratio);context.city.resize();document.documentElement.dataset.renderRatio=ratio.toFixed(2)}
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;const {pipeline,camera,city}=context;pipeline.resize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();city.resize()}
async function switchTower(){
  if(!navigationActive()||MAPS.length<2)return;
  switching=true;opening?.cancel();adaptive.reset();control.reset();nextButton.disabled=true;nextButton.textContent='移動中…';
  // Give the browser one paint for progress, then atomically swap the scene.
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  const target=nextMap(map.id),previous=context;
  try{
    const saved={floor,alignEntry:previous.alignEntry,position:previous.player.clone(),yaw:control.yaw,pitch:control.pitch};
    const replacement=replaceTowerContext({previous,target,
      capture:ctx=>({target:ctx.target,...saved}),dispose:disposeContext,create:createContext,
      restore(ctx,cp){ctx.player.copy(cp.position);ctx.alignEntry=cp.alignEntry;ctx.world.lightFloor(cp.floor);ctx.probes.select(cp.floor)}
    });
    const prepared=replacement.context;context=prepared;
    openingRecovery=openingFault||hideUntilSwitch;hideUntilSwitch=false;
    if(replacement.restored){
      renderMapUI();floor=saved.floor;$('floor').textContent=map.label(floor);control.setView(saved.yaw,saved.pitch);
      resize();applyResolution(adaptive.ratio);updateBeacons();lastLight=-Infinity;visualRevision++;sendPose();
      console.warn('Tower transition recovered',replacement.error);$('connection').textContent='タワー移動失敗';return;
    }
    map=target;floor=map.entryFloor;
    snapshot={players:[],count:0};$('connection').textContent='接続中…';updateBeacons();
    lastProbeLight=prepared.light.daylight;lastLight=-Infinity;lastAudio=-Infinity;visualRevision=0;probeRevision=0;
    renderMapUI();alignEntry();resize();applyResolution(adaptive.ratio);sendPose();
  }catch(error){console.error('Tower transition failed',error);$('connection').textContent='タワー移動失敗・再読み込みしてください';if(context.disposed){location.reload();return}
    if(hideUntilSwitch){openingRecovery=true;hideUntilSwitch=false}
  }
  finally{switching=false;nextButton.disabled=false;nextButton.textContent='タワー移動';control.reset();if(desktop.matches)control.lock()}
}
nextButton.addEventListener('click',switchTower);
addEventListener('keydown',event=>{if(event.code==='KeyT'&&!event.repeat&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&navigationActive()){event.preventDefault();void switchTower()}});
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
document.addEventListener('visibilitychange',()=>{adaptive.reset();if(!document.hidden)ensureAmbience()});
attachLocationSender(cell=>{
  ownCell=cell;room?.sendLocation(cell);
  updateBeacons();alignEntry();
});
addEventListener('pagehide',()=>{opening?.cancel();ambience.close();room?.close();disposeContext(context);environmentTarget.dispose();renderer.dispose()});
let last=performance.now(), viewWidth=0, viewHeight=0;
const guideSize=new ResizeObserver(([entry])=>{viewWidth=entry.contentRect.width;viewHeight=entry.contentRect.height});
guideSize.observe(view);
function frame(now){
  const dt=Math.min((now-last)/1000,.05);last=now;
  const {scene,camera,light,world,player,city,pipeline,probes,peers}=context;
  if(now-lastLight>5000){
    lastLight=now;refreshOsakaLight(light,new Date(),params.get('light'),map.site);world.updateLight();scene.environmentIntensity=.42+.48*light.daylight;renderer.shadowMap.needsUpdate=true;
    if(Math.abs(light.daylight-lastProbeLight)>.025){lastProbeLight=light.daylight;visualRevision++}
  }
  if(now-lastAudio>200){lastAudio=now;const deck=map.deck?.(floor);const roof=map.isRoof(floor);ambience.update(roof?61:60,light.daylight,now/1000,ambienceExposure({roof,x:player.x,z:player.z,width:deck?.width??map.width,depth:deck?.depth??map.depth,round:deck?.shape==='round'}))}
  move(dt);player.y=world.floorHeight(floor);
  camera.position.set(player.x,player.y+1.64,player.z);camera.rotation.order='YXZ';camera.rotation.set(control.pitch,control.yaw,0);camera.updateMatrixWorld();
  context.cityGuide?.update(camera,control.yaw,now,viewWidth,viewHeight,active());
  if(!switching&&now-lastPose>100){lastPose=now;sendPose()}
  city.setView(floor,player.x,player.z);city.update();
  if(probeRevision!==visualRevision){probeRevision=visualRevision;probes.invalidate?.()}
  if(!switching&&!document.hidden&&!opening?.pending){const ratio=adaptive.sample(now);if(ratio!==null)applyResolution(ratio)}
  peers.update(snapshot.players,room?.id,dt,player,floor);updateAction();
  const renderNow=(!openingFault||openingRecovery)&&
    (!opening?.pending||opening.shouldDraw(performance.now(),city.openingMayBeReady()));
  if(renderNow){
    probes.update(now);
    if(opening?.pending)city.resetOpeningFrame();
    try{
      pipeline.render(dt);
      if(renderer.info.render.calls>0&&!renderer.getContext().isContextLost()){
        if(opening?.pending&&opening.afterRender(city.openingReady())){
          context.cityGuide?.update(camera,control.yaw,now,viewWidth,viewHeight,active());
        }
        if(openingRecovery){openingFault=openingRecovery=false;hideOpeningStatus('skipped')}
      }
    }catch(error){
      if(opening?.pending)opening.fail();
      else if(openingRecovery){openingRecovery=false;showOpeningError()}
      else throw error;
      console.warn('Opening scene render failed',error);
    }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame);
