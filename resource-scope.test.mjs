import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createResourceScope} from './resource-scope.mjs';
test('resource scope owns shared assets only once, frees late assets and closes idempotently',()=>{
 const scope=createResourceScope();let n=0;const a={dispose(){n++}};
 scope.own(a);scope.own(a);assert.equal(n,0);scope.dispose();scope.dispose();assert.equal(n,1);
 scope.own({dispose(){n++}});assert.equal(n,2);assert.equal(scope.closed,true);
});
