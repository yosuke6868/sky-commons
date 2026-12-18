import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAdaptiveQuality,createFramePacer} from './adaptive-quality.mjs';
function run(q,start,dt,count){for(let i=0;i<count;i++)q.sample(start+=dt);return start}
test('sustained slow frames reduce resolution within floor',()=>{
 const q=createAdaptiveQuality({maximum:2});run(q,0,50,500);assert.equal(q.ratio,.65);
});
test('recovery requires sustained fast windows and cannot exceed initial ceiling',()=>{
 const q=createAdaptiveQuality({maximum:1});let t=run(q,0,50,45);const reduced=q.ratio;assert.ok(reduced<1);
 t=run(q,t,16,115);assert.equal(q.ratio,reduced);
 run(q,t,16,1800);assert.equal(q.ratio,1);
});
test('fixed presets and isolated long stalls do not change resolution',()=>{
 const fixed=createAdaptiveQuality({enabled:false});run(fixed,0,50,500);assert.equal(fixed.ratio,1);
 const q=createAdaptiveQuality();let t=run(q,0,16,90);q.sample(t+=2000);run(q,t,16,500);assert.equal(q.ratio,1);
});
test('reset drops transition samples',()=>{
 const q=createAdaptiveQuality();let t=run(q,0,50,30);q.reset();run(q,t,16,120);assert.equal(q.ratio,1);
});

test('touch only backs off early for repeated severe frames',()=>{
 const q=createAdaptiveQuality({touch:true});
 q.sample(0);q.sample(800);q.sample(816);assert.equal(q.ratio,1);
 q.sample(1500);q.sample(2100);assert.equal(q.sample(2800),.8);
 q.reset();run(q,2800,130,10);assert.equal(q.ratio,.65);
 for(const config of [{touch:false},{touch:true,enabled:false}]){
   const fixed=createAdaptiveQuality(config);
   run(fixed,0,700,8);assert.equal(fixed.ratio,1);
 }
});
test('GPU polling never blocks, releases signalled, failed and expired fences',()=>{
 let status=1,deleted=0;
 const gl={TIMEOUT_EXPIRED:1,SYNC_GPU_COMMANDS_COMPLETE:2,
   fenceSync:()=>({}),deleteSync:()=>deleted++,
   clientWaitSync(f,flags,timeout){assert.equal(timeout,0);return status}};
 const p=createFramePacer(gl);
 assert.equal(p.busy(0),false);
 p.submitted(1);assert.equal(p.busy(30),true);
 status=2;assert.equal(p.busy(40),false);
 status=3;p.submitted(50);assert.equal(p.busy(60),false);
 status=1;p.submitted(70);assert.equal(p.busy(1270),false);
 p.submitted(1300);p.clear();p.clear();assert.equal(p.busy(1310),false);
 assert.equal(deleted,4);
});
