import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,nextMap} from './maps.mjs';
import {createArrival,journey,replaceTowerContext,arrivalDeadline} from './tower-transition.mjs';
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
test('require consecutive main camera draws of both initial layers',()=>{
  const camera={},arrival=createArrival(camera),near={},floor={};
  let texture=false;
  arrival.watch(near,'buildings');
  arrival.watch(floor,'ground',()=>texture);
  function frame(view,valid=true){
    arrival.begin();
    near.onAfterRender(null,null,view);
    floor.onAfterRender(null,null,camera);
    return arrival.finish(valid);
  }
  assert.equal(frame(camera),'地面を読み込み中');
  texture=true;
  assert.equal(frame({}),'街並みを読み込み中');
  assert.equal(frame(camera),'描画を確認中');
  assert.notEqual(frame(camera,false),'ready');
  assert.equal(frame(camera),'描画を確認中');
  assert.equal(frame(camera),'ready');
  arrival.fail();
  assert.equal(frame(camera),'error');
});

test('release resumes distant work and removes render hooks even on cancellation',async()=>{
  const camera={},arrival=createArrival(camera),original=()=>{},mesh={onAfterRender:original};
  assert.ok(arrival.pending);
  arrival.watch(mesh,'buildings');
  assert.ok(arrival.pending);
  assert.notEqual(mesh.onAfterRender,original);
  arrival.watch({},'ground');
  assert.ok(!arrival.pending);
  arrival.release();
  await arrival.revealed;
  assert.equal(mesh.onAfterRender,original);
  arrival.watch(mesh,'buildings');
  assert.equal(mesh.onAfterRender,original);
});

test('Osaka requires two different nearby tiles on each confirming frame',()=>{
  const camera={},arrival=createArrival(camera,2),a={},b={},c={},ground={},tile={};
  arrival.watch(a,'buildings',undefined,tile);
  arrival.watch(b,'buildings',undefined,tile);
  arrival.watch(c,'buildings');
  arrival.watch(ground,'ground');
  function draw(...meshes){
    arrival.begin();
    for(const mesh of [ground,...meshes])mesh.onAfterRender(null,null,camera);
    return arrival.finish(true);
  }
  assert.equal(draw(a,b),'街並みを読み込み中');
  assert.equal(draw(a,c),'描画を確認中');
  assert.equal(draw(b,c),'ready');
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
