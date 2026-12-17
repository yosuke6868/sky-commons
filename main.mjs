import * as THREE from 'three';
import {graphicsPolicy,osakaLight,configureRenderer,createPerson} from './graphics.mjs';
import {createRenderPipeline,createReflectionProbes} from './render-pipeline.mjs';
import {createWorld} from './world.mjs';
import {createControls} from './controls.mjs';
import {connectRoom} from './network.mjs';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createOsakaCity} from './city-runtime.mjs';

const $=id=>document.getElementById(id);
const view=$('view'), welcome=$('welcome'), help=$('help'), lift=$('lift'), cafe=$('cafe');
let renderer, room, entered=false, floor=60, seated=false, held=null, served=false, noticeTimer, lastPose=0,lastItem=0,seatReturn=null,snapshot={players:[],items:{},count:0};
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(62,1,.06,32000);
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
const originalItems=new Map(world.interactables.filter(i=>i.kind==='item').map(i=>[i.id,{x:i.mesh.position.x,y:i.mesh.position.y,z:i.mesh.position.z,yaw:i.mesh.rotation.y,broken:false}]));
const falling=new Map();let networkSession=null;
const remoteGroup=new THREE.Group();scene.add(remoteGroup);
const remotes=new Map();
function createAvatar(){return createPerson()}
function updatePeers(dt){const seen=new Set();for(const p of snapshot.players){if(p.id===room?.id)continue;seen.add(p.id);let g=remotes.get(p.id);if(!g){g=createAvatar();g.position.set(p.x,world.floorHeight(p.floor),p.z);remoteGroup.add(g);remotes.set(p.id,g)}g.position.lerp(new THREE.Vector3(p.x,world.floorHeight(p.floor),p.z),1-Math.exp(-dt*14));g.rotation.y=p.yaw;g.scale.y=p.seated?.73:1}for(const [id,g] of remotes)if(!seen.has(id)){remoteGroup.remove(g);remotes.delete(id)}}
const active=()=>entered&&!help.open&&!lift.open&&!cafe.open&&!welcome.open;
const desktop=matchMedia('(pointer:fine) and (hover:hover)');
const hint=$('control-hint');
function updateControlHint(locked){hint.textContent=locked?'WASD：移動　E：設備　M：メニュー　Esc：マウス解除':'WASD：移動　E：設備　M：メニュー　画面クリック：視点操作'}
const control=createControls(renderer.domElement,$('stick'),$('knob'),{isActive:active,onAction:interact,onMenu:()=>openDialog(help),onLockChange:updateControlHint});
function resumeLook(dialog){dialog.close();if(desktop.matches)control.lock()}
control.setView(world.spawnYaw,world.spawnPitch);
const ray=new THREE.Raycaster();const focusPoint=new THREE.Vector2(0,0);let focus=null;
function showNotice(message){$('notice').textContent=message;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').textContent='',2200)}
function openDialog(dialog){control.reset();if(!dialog.open)dialog.showModal();control.unlock()}
function findFocus(){if(!active()||seated||held||served)return null;ray.setFromCamera(focusPoint,camera);const candidates=world.interactables.filter(i=>i.floor===floor&&i.mesh.visible);let best=null,dist=3.4;for(const i of candidates){const hits=ray.intersectObject(i.mesh,true);if(hits.length&&hits[0].distance<dist){dist=hits[0].distance;best=i}}return best}
function updateAction(){focus=findFocus();const action=$('action');let text=seated?'立つ':served?'飲む':held?'置く':focus?({seat:'座る',lift:'使う',cafe:'注文する',item:'取る'}[focus.kind]||focus.label):'';action.hidden=!active()||!text;const label=text&&desktop.matches?text+' [E]':text;if(action.textContent!==label)action.textContent=label}
function setFloor(next){floor=next;probes.select(next);world.lightFloor(next);renderer.shadowMap.needsUpdate=true;player.copy(world.spawn(next));seated=false;held=null;served=false;$('floor').textContent=next===61?'屋上':`${next}F`;const v=world.viewForFloor(next);control.setView(v.yaw,v.pitch);sendPose();control.reset()}
function itemState(i){return {x:i.mesh.position.x,y:i.mesh.position.y,z:i.mesh.position.z,yaw:i.mesh.rotation.y,broken:false}}
function interact(){if(!active())return;if(seated){seated=false;if(seatReturn)player.copy(seatReturn);seatReturn=null;sendPose();return}if(served){served=false;showNotice('コーヒーを飲んだ');return}if(held){falling.set(held.id,{i:held,velocity:0,ground:world.floorHeight(floor)+.03,last:0});room?.sendItem(held.id,itemState(held));held=null;return}const i=focus||findFocus();if(!i)return;if(i.kind==='seat'){seatReturn=player.clone();seated=true;player.x=i.mesh.position.x;player.z=i.mesh.position.z;control.setView(i.mesh.rotation.y||0);sendPose()}else if(i.kind==='lift')openDialog(lift);else if(i.kind==='cafe')openDialog(cafe);else if(i.kind==='item'){falling.delete(i.id);held=i;}else showNotice(i.label||'設備')}
function move(dt){const m=control.move;if(seated||!active()||(!m.x&&!m.z))return;const d=Math.max(1,Math.hypot(m.x,m.z)),speed=3.3;const dx=(Math.cos(control.yaw)*m.x-Math.sin(control.yaw)*m.z)*speed*dt/d,dz=(-Math.sin(control.yaw)*m.x-Math.cos(control.yaw)*m.z)*speed*dt/d;function allowed(x,z){if(!world.walkable(floor,x,z))return false;return !world.colliders.some(c=>c.floor===floor&&x>c.minX-.22&&x<c.maxX+.22&&z>c.minZ-.22&&z<c.maxZ+.22)}if(allowed(player.x+dx,player.z))player.x+=dx;if(allowed(player.x,player.z+dz))player.z+=dz}
function sendPose(){room?.sendPose({x:player.x,y:world.floorHeight(floor),z:player.z,yaw:control.yaw,floor,seated})}
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;pipeline.resize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();city.resize()}
addEventListener('resize',resize);resize();
$('enter').addEventListener('click',()=>{welcome.close();entered=true;$('control-hint').hidden=false;room=connectRoom({onSnapshot(s){snapshot=s;$('connection').textContent=`● ${s.count}人`;for(const [id,state] of Object.entries(s.items))if(held?.id!==id&&!falling.has(id))world.setItem(id,state)},onStatus(status){if(status==='connected'&&room?.id!==networkSession){networkSession=room?.id;held=null;falling.clear();for(const [id,initial] of originalItems)world.setItem(id,initial)}if(status!=='connected')$('connection').textContent=({connecting:'接続中…',reconnecting:'再接続中…',error:'接続失敗・再入場してください',closed:'オフライン'}[status]||status)}});control.reset();if(desktop.matches)control.lock()});
$('menu').addEventListener('click',()=>openDialog(help));$('resume').addEventListener('click',()=>resumeLook(help));$('leave').addEventListener('click',()=>{room?.close();location.reload()});$('action').addEventListener('click',interact);$('cancel-lift').addEventListener('click',()=>resumeLook(lift));for(const button of lift.querySelectorAll('[data-floor]'))button.addEventListener('click',()=>{setFloor(Number(button.dataset.floor));resumeLook(lift)});$('cancel-cafe').addEventListener('click',()=>resumeLook(cafe));$('coffee').addEventListener('click',()=>{served=true;resumeLook(cafe);showNotice('コーヒーを受け取った')});
addEventListener('pagehide',()=>room?.close());welcome.showModal();
let last=performance.now(),probeRevision=0;function frame(now){const dt=Math.min((now-last)/1000,.05);last=now;move(dt);player.y=world.floorHeight(floor);camera.position.set(player.x,player.y+(seated?1.17:1.64),player.z);camera.rotation.order='YXZ';camera.rotation.set(control.pitch,control.yaw,0);if(held){const fwd=new THREE.Vector3();camera.getWorldDirection(fwd);held.mesh.position.copy(camera.position).addScaledVector(fwd,1);held.mesh.position.y=Math.max(player.y+.15,held.mesh.position.y-.32);if(now-lastItem>125){lastItem=now;room?.sendItem(held.id,itemState(held))}}for(const [id,drop] of falling){drop.velocity+=9.8*dt;drop.i.mesh.position.y=Math.max(drop.ground,drop.i.mesh.position.y-drop.velocity*dt);if(now-drop.last>125||drop.i.mesh.position.y===drop.ground){drop.last=now;let state=itemState(drop.i);if(drop.i.mesh.position.y===drop.ground){state.broken=drop.velocity>4.7;world.setItem(id,state);falling.delete(id)}room?.sendItem(id,state)}}if(entered&&now-lastPose>100){lastPose=now;sendPose()}city.setView(floor,player.x,player.z);city.update();if(probeRevision!==visualRevision){probeRevision=visualRevision;probes.invalidate?.()}probes.update(now);world.update(now/1000);updatePeers(dt);updateAction();pipeline.render(dt);requestAnimationFrame(frame)}requestAnimationFrame(frame);
