import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceSample} from './finish.mjs';
test('original PBR maps use deterministic bounded surface data and distinct finishes',()=>{
 const kinds=['stone','marble','wood','carpet','fabric','roof'];
 for(const kind of kinds)for(let i=0;i<100;i++){
  const a=surfaceSample(kind,i/100,.41),b=surfaceSample(kind,i/100,.41);
  assert.deepEqual(a,b);assert.ok(a.base.every(Number.isFinite));assert.ok(a.height>=0&&a.height<=1);assert.ok(a.rough>=0&&a.rough<=1);
 }
 assert.equal(new Set(kinds.map(k=>JSON.stringify(surfaceSample(k,.41,.43)))).size,kinds.length);
});
