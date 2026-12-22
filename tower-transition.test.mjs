import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,nextMap} from './maps.mjs';
import {configureOsakaCoverage,pendingOsakaView,createArrival,journey,replaceTowerContext,arrivalDeadline} from './tower-transition.mjs';
test('old scene resources are released before new allocation',()=>{
 const old={target:'osaka'},events=[];
 const result=replaceTowerContext({previous:old,target:'tokyo',capture:x=>x,dispose:x=>events.push('dispose '+x.target),create:target=>{events.push('create '+target);return {target}},restore(){assert.fail()}});
 assert.deepEqual(events,['dispose osaka','create tokyo']);assert.equal(result.context.target,'tokyo');
});
test('failed destination restores a fresh previous scene and checkpoint',()=>{
 const old={target:'osaka',floor:59},events=[];
 const result=replaceTowerContext({previous:old,target:'tokyo',capture:x=>({...x}),dispose:x=>events.push('dispose '+x.target),create:target=>{events.push('create '+target);if(target==='tokyo')throw Error('allocation');return {target}},restore(c,cp){c.floor=cp.floor}});
 assert.deepEqual(events,['dispose osaka','create tokyo','create osaka']);assert.equal(result.restored,true);assert.equal(result.context.floor,59);assert.notEqual(result.context,old);
});

test('transport follows existing rotation and works in reverse',()=>{
  assert.deepEqual(MAPS.map(m=>journey(m.id,nextMap(m.id).id).mode),
    ['express','plane','plane','train','scooter','train','express']);
  for(const a of MAPS)for(const b of MAPS)if(a!==b){
    assert.equal(journey(a.id,b.id).mode,journey(b.id,a.id).mode);
  }
  assert.equal(journey('tokyo-tower','azabudai').mode,'scooter');
  assert.equal(journey('lotte-world-tower','azabudai').route,'ソウル → 東京');
});
function fixture(osaka=false,needsDetail,options={}){
  const camera={},arrival=createArrival(camera,{osaka,needsDetail,...options});
  const buildings=[{},{},{},{}],ground=[{},{}];
  for(const mesh of buildings)arrival.watch(mesh,'buildings',undefined,mesh,'first');
  for(const mesh of ground)arrival.watch(mesh,'ground');
  function frame(now,{view=camera,city=buildings,land=ground,revision=0,valid=true}={}){
    arrival.begin();
    for(const mesh of [...city,...land])mesh.onAfterRender(null,null,view);
    return arrival.finish(valid,now,revision);
  }
  return {arrival,buildings,ground,frame};
}

test('heartbeat during discovery, then require main-camera draws of both bands and three models',()=>{
  const {arrival,frame,ground,buildings}=fixture();
  const now=Math.ceil(performance.now())+1000;
  assert.equal(arrival.shouldRender(now),true);
  assert.equal(arrival.shouldRender(now+649),false);
  assert.equal(arrival.shouldRender(now+650),true);
  assert.equal(frame(0),'街並みを読み込み中');
  arrival.watch({},'buildings',undefined,{},'second');
  assert.equal(arrival.shouldRender(now+651),true);
  assert.equal(frame(10,{view:{}}),'街並みを読み込み中');
  assert.equal(frame(20,{city:buildings.slice(0,2)}),'街並みを読み込み中');
  assert.equal(frame(30,{land:[ground[0]]}),'地面を読み込み中');
  assert.equal(frame(40),'描画を確認中');
  assert.equal(frame(150),'描画を確認中');
  assert.equal(frame(151,{valid:false}),'地面を読み込み中');
  assert.equal(frame(160),'描画を確認中');
  assert.equal(frame(210),'描画を確認中');
  assert.equal(frame(260),'ready');
});

test('replacement, visual changes and visible texture loading restart stability',()=>{
  const {arrival,frame,buildings}=fixture();
  const surface={material:{userData:{arrivalTexture:'loading'}}};
  arrival.watch({},'buildings',undefined,{},'second');
  arrival.watch(surface,'surface');
  const city=[...buildings,surface];
  assert.equal(frame(0,{city}),'展望室を準備中');
  surface.material.userData.arrivalTexture='ready';
  frame(10,{city});frame(60,{city});
  city[0]={};arrival.watch(city[0],'buildings');
  assert.equal(frame(110,{city}),'描画を確認中');
  frame(160,{city});
  assert.equal(frame(210,{city,revision:1}),'描画を確認中');
  surface.material.userData.arrivalTexture='failed';
  for(let i=1;i<=6;i++)assert.equal(frame(210+i),i===6?'ready':'描画を確認中');
  assert.equal(frame(220,{city}),'error');
});

test('Osaka counts unique models and requires a ready ground material',()=>{
  const {arrival,frame,buildings}=fixture(true);
  let ready=false;
  const tile={},land=[{}];
  arrival.watch(tile,'buildings',undefined,buildings[0]);
  arrival.watch(land[0],'ground',()=>ready);
  assert.equal(frame(0,{city:[tile,...buildings.slice(0,2)]}),'街並みを読み込み中');
  assert.equal(frame(10,{land}),'地面を読み込み中');
  ready=true;
  assert.equal(frame(20,{land}),'描画を確認中');
  frame(70,{land});
  assert.equal(frame(120,{land}),'ready');
  arrival.fail();
  assert.equal(frame(130,{land}),'error');
});

test('day aerial detail must draw or reach the fallback, then remain stable',()=>{
  let waiting=true;
  const {arrival,frame,ground}=fixture(true,()=>waiting);
  const detail={};arrival.watch(detail,'detail');
  assert.equal(frame(0),'地面を読み込み中');
  const land=[...ground,detail];
  frame(30,{land});frame(80,{land});
  assert.equal(frame(130,{land}),'ready');
  waiting=false;
  assert.equal(frame(140),'描画を確認中');
  frame(190);
  assert.equal(frame(240),'ready');
});

test('release resumes distant work and removes render hooks even on cancellation',async()=>{
  const camera={},arrival=createArrival(camera),original=()=>{},mesh={onAfterRender:original};
  assert.ok(arrival.pending);
  arrival.watch(mesh,'buildings');
  assert.ok(arrival.pending);
  assert.notEqual(mesh.onAfterRender,original);
  arrival.watch({},'ground');
  assert.ok(arrival.pending);
  arrival.release();
  await arrival.revealed;
  assert.equal(mesh.onAfterRender,original);
  arrival.watch(mesh,'buildings');
  assert.equal(mesh.onAfterRender,original);
});

test('arrival gives prepared layers one final window without shortening the deadline',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let errors=0;
  const start=arrival=>arrivalDeadline(arrival,()=>errors++);
  const waiting={pending:true};
  start(waiting);
  t.mock.timers.tick(19999);
  assert.equal(errors,0);
  t.mock.timers.tick(1);
  assert.equal(errors,1);

  const ready={pending:false};
  start(ready);
  t.mock.timers.tick(19999);
  assert.equal(errors,1);
  t.mock.timers.tick(1);
  t.mock.timers.tick(4999);
  assert.equal(errors,1);
  t.mock.timers.tick(1);
  assert.equal(errors,2);

  const cancel=start(waiting);
  t.mock.timers.tick(19999);
  waiting.pending=false;
  t.mock.timers.tick(1);
  cancel();
  t.mock.timers.tick(5001);
  assert.equal(errors,2);
  const finishImmediately=start(ready);
  finishImmediately();
  t.mock.timers.tick(25000);
  assert.equal(errors,2);
});

test('Osaka waits only on active survey blocks close to the entry camera and in its view',()=>{
  const view={position:{},frustum:{}},behind={position:{},frustum:{}};
  const tiles={cameraInfo:[view,behind],loadingTiles:new Set()};
  function block(distance,visible,uri='detail.b3dm'){
    const boundingVolume={
      distanceToPoint:p=>p===view.position?distance:0,
      intersectsFrustum:f=>f===visible.frustum
    };
    const tile={content:{uri},engineData:{boundingVolume}};
    tiles.loadingTiles.add(tile);
    return tile;
  }
  block(350,behind);block(750,view);block(0,view,'district.json');
  const {arrival,frame}=fixture(true,undefined,{nearPending:()=>pendingOsakaView(tiles)});
  assert.equal(arrival.pending,false);
  frame(0);frame(70);
  const near=block(500,view);
  assert.equal(arrival.pending,true);
  assert.equal(frame(150),'街並みを読み込み中');
  assert.equal(pendingOsakaView(tiles,tiles.loadingTiles,near.content.uri),true);
  assert.equal(pendingOsakaView(tiles,tiles.loadingTiles,'other.b3dm'),false);
  tiles.loadingTiles.delete(near);
  assert.equal(pendingOsakaView(tiles,new Set([near])),true);
  assert.equal(pendingOsakaView(tiles),false);
  assert.equal(frame(160),'描画を確認中');
  assert.equal(frame(210),'描画を確認中');
  assert.equal(frame(260),'ready');
});

test('Seoul needs four distinct foreground packs, not the outer ring',()=>{
  const {arrival,frame}=fixture(false,undefined,{region:'seoul'});
  assert.equal(arrival.nearPacks,4);
  for(const name of ['second','third','third'])arrival.watch({},'buildings',undefined,{},name);
  assert.equal(frame(0),'街並みを読み込み中');
  arrival.watch({},'buildings',undefined,{},'fourth');
  assert.equal(arrival.pending,false);
  frame(100);frame(150);assert.equal(frame(200),'ready');
  assert.equal(createArrival({}).nearPacks,2);
  assert.equal(createArrival({},{region:'yokohama'}).nearPacks,2);
});

test('travel recovery is available before paint and cancelled across retries',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let scene=null;
  const events=[];
  const start=()=>arrivalDeadline(()=>scene,()=>events.push('error'),()=>events.push('controls'));
  const first=start();
  t.mock.timers.tick(7999);
  assert.deepEqual(events,[]);
  t.mock.timers.tick(1);
  assert.deepEqual(events,['controls']);
  first();
  start();
  t.mock.timers.tick(19999);
  assert.deepEqual(events,['controls','controls']);
  t.mock.timers.tick(1);
  assert.equal(events.pop(),'error');
  const retry=start();
  scene={pending:false};
  retry();
  t.mock.timers.tick(25000);
  assert.deepEqual(events,['controls','controls']);
});

test('Osaka reserves entry queues for the main camera and restores identical panorama settings after reveal',()=>{
  const main={},overview=[{},{},{},{}],nwCamera={},cameras=new Set([main]),res=new Map();
  const tiles={setCamera:c=>cameras.add(c),deleteCamera:c=>cameras.delete(c),setResolution:(c,x,y)=>res.set(c,[x,y])};
  for(const mobile of [true,false])for(const focused of [true,false]){
    const options={overview,nwCamera,quality:{overview:220},mobile,focused};
    configureOsakaCoverage(tiles,{...options,preparing:true});
    assert.deepEqual([...cameras],[main]);assert.equal(tiles.loadSiblings,false);
    configureOsakaCoverage(tiles,{...options,preparing:false});
    assert.equal(cameras.size,focused?6:5);assert.ok(cameras.has(main));
    assert.equal(cameras.has(nwCamera),focused);
    assert.equal(tiles.loadSiblings,!focused&&!mobile);
    for(const c of overview)assert.deepEqual(res.get(c),Array(2).fill(focused?(mobile?60:110):220));
    if(focused)assert.deepEqual(res.get(nwCamera),Array(2).fill(mobile?340:650));
  }
});

test('only active required Osaka progress extends the existing deadline, with a hard cap',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let errors=0;const arrival={pending:true,progressing:true};
  const cancel=arrivalDeadline(arrival,()=>errors++);
  t.mock.timers.tick(20000);assert.equal(errors,0);
  for(let i=0;i<13;i++)t.mock.timers.tick(5000);
  t.mock.timers.tick(4999);assert.equal(errors,0);
  t.mock.timers.tick(1);assert.equal(errors,1);cancel();
  const stalled={pending:true,progressing:true};
  arrivalDeadline(stalled,()=>errors++);
  t.mock.timers.tick(20000);stalled.progressing=false;
  t.mock.timers.tick(5000);assert.equal(errors,2);
});
