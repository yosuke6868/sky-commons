import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOpeningDrawWitness,createOpeningReveal,OPENING_MAX_WAIT_MS,OPENING_TOTAL_LIMIT_MS} from './osaka-opening.mjs';
import {STATIC_FILES} from './static-files.mjs';

function setup(){
  let t=0,idx=0;
  const jobs=new Map(),published=[];
  const gate=createOpeningReveal({
    onReveal:status=>published.push([t,status]),now:()=>t,
    setTimer(fn,ms){jobs.set(++idx,{fn,at:t+ms});return idx;},clearTimer(id){jobs.delete(id)}
  });
  function advance(target){
    for(;;){
      const next=[...jobs.entries()].sort(([,a],[,b])=>a.at-b.at)[0];
      if(!next||next[1].at>target)break;
      const [id,{fn,at}]=next;jobs.delete(id);t=at;fn();
    }
    t=target;
  }
  return {gate,advance,published,jobs};
}

test('opening reveals without a minimum wait when real frame evidence is ready',()=>{
  const {gate,advance,published,jobs}=setup();
  advance(2000);assert.equal(gate.pending,true);
  assert.equal(gate.afterRender(true),true);
  assert.deepEqual(published,[[2000,'ready']]);assert.equal(jobs.size,0);
  advance(20000);assert.equal(published.length,1);
});

test('while hidden, only the first frame and bounded potential-ready draws run',()=>{
  const {gate}=setup();
  assert.equal(gate.shouldDraw(1,false),false);
  assert.equal(gate.shouldDraw(1999,false),false);
  assert.equal(gate.shouldDraw(2000,false),true);
  gate.afterRender(false);
  assert.equal(gate.shouldDraw(2150,false),false);
  assert.equal(gate.shouldDraw(2200,true),true);
  assert.equal(gate.shouldDraw(2220,true),false);
  assert.equal(gate.shouldDraw(2300,true),true);
  gate.afterRender(true);
  assert.equal(gate.shouldDraw(2301,false),true);
  assert.equal(setup().gate.shouldDraw(250,true),true,'loaded assets need no preparation wait');
});

test('a missing scene resource fails open only after a real draw, within both limits',()=>{
  let a=setup();a.advance(900);a.gate.afterRender(false);
  a.advance(900+OPENING_MAX_WAIT_MS-1);assert.equal(a.gate.pending,true);
  a.advance(900+OPENING_MAX_WAIT_MS);assert.deepEqual(a.published,[[4900,'fallback']]);
  a=setup();a.advance(6000);a.gate.afterRender(false);a.advance(OPENING_TOTAL_LIMIT_MS);
  assert.deepEqual(a.published,[[7500,'fallback']]);
});

test('no genuine first frame never reveals a blank canvas, and cancelling removes both timers',()=>{
  let a=setup();a.advance(OPENING_TOTAL_LIMIT_MS);
  assert.deepEqual(a.published,[[7500,'error']]);
  a=setup();a.gate.afterRender(false);a.advance(800);a.gate.fail();a.advance(10000);
  assert.deepEqual(a.published,[[800,'error']]);assert.equal(a.jobs.size,0);
  a=setup();a.gate.afterRender(false);a.advance(333);a.gate.cancel();a.advance(10000);
  assert.deepEqual(a.published,[[333,'skipped']]);assert.equal(a.jobs.size,0);
});

test('only the opening main camera drawing both eligible parts in one frame qualifies',()=>{
  const camera={},probe={},calls=[];
  const old=function(...args){calls.push([this,...args])};
  const building={onAfterRender:old},surface={};
  let nearby=false,texture=false;
  const witness=createOpeningDrawWitness(camera);
  witness.watch(building,'buildings',()=>nearby);witness.watch(surface,'surface',()=>texture);
  const draw=(mesh,from=camera)=>mesh.onAfterRender({},null,from);
  draw(building);draw(surface);assert.equal(witness.ready,false);
  nearby=true;texture=true;
  draw(building,probe);draw(surface);assert.equal(witness.ready,false);
  draw(building);assert.equal(witness.ready,true);
  witness.reset();draw(building);assert.equal(witness.ready,false,'surface must be drawn again');
  draw(surface);assert.equal(witness.ready,true);
  witness.stop();assert.equal(building.onAfterRender,old);assert.equal(surface.onAfterRender,undefined);
  assert.equal(witness.ready,false);assert.ok(calls.every(([that])=>that===building));
  assert.ok(STATIC_FILES.includes('osaka-opening.mjs'));
});
