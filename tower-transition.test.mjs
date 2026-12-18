import {test} from 'node:test';
import assert from 'node:assert/strict';
import {replaceTowerContext} from './tower-transition.mjs';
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
