import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFile} from 'node:fs/promises';

const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
function hints(search,stored,{blocked=false}={}){
  const existing=[];
  runInNewContext(script,{
    URLSearchParams,location:{search},
    localStorage:{getItem(key){assert.equal(key,'commons-map');if(blocked)throw Error('unavailable');return stored}},
    document:{head:{append:node=>existing.push({tag:node.tag,rel:node.rel,href:node.href})},createElement:tag=>({tag})}
  });
  return existing;
}
test('only default or explicitly selected Osaka entry preloads the existing Three core import',()=>{
  const core=[{tag:'link',rel:'modulepreload',href:'/vendor/three/build/three.core.js'}];
  assert.deepEqual(hints('',null),core);
  assert.deepEqual(hints('','osaka'),core);
  assert.deepEqual(hints('?map=osaka','tokyo-tower'),core);
  assert.deepEqual(hints('',null,{blocked:true}),core);
  for(const [search,map] of [['?map=tokyo-tower','osaka'],['','azabudai'],['?map=unknown','osaka']])assert.deepEqual(hints(search,map),[]);
});
