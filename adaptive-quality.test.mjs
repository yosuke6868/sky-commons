import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAdaptiveQuality} from './adaptive-quality.mjs';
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
