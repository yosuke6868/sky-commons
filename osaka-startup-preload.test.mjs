import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {access,readFile} from 'node:fs/promises';

const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
const script=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
const draco='/vendor/three/examples/jsm/libs/draco/gltf/';
function hints(search,stored,{blocked=false,wasm=true,saveData=false,effectiveType='4g'}={}){
  const existing=[];
  runInNewContext(script,{
    URLSearchParams,location:{search},WebAssembly:wasm?{}:undefined,navigator:{connection:{saveData,effectiveType}},
    localStorage:{getItem(key){assert.equal(key,'commons-map');if(blocked)throw Error('unavailable');return stored}},
    document:{head:{append:node=>existing.push({...node})},createElement:tag=>({tag})}
  });
  return existing;
}
const moduleHint={tag:'link',rel:'modulepreload',href:'/vendor/three/build/three.core.js'};
const skylines=['/assets/night-overview/skyline.json','/assets/night-overview/27128_chuo-ku.b3dm'];
const preload=href=>({tag:'link',rel:'preload',as:'fetch',crossOrigin:'anonymous',fetchPriority:'low',href});
const images=['/assets/osaka-day-overview-12.webp','/assets/osaka-night-12.webp','/assets/osaka-night-14.webp'];
const image=url=>({...preload(url),as:'image'});
test('ordinary Osaka alone warms the existing first-view resources, with the exact decoder fallback',()=>{
  const expected=[moduleHint,...[...skylines,draco+'draco_wasm_wrapper.js',draco+'draco_decoder.wasm'].map(preload),...images.map(image)];
  assert.deepEqual(hints('',null),expected);
  assert.deepEqual(hints('','osaka'),expected);
  assert.deepEqual(hints('?map=osaka','tokyo-tower'),expected);
  assert.deepEqual(hints('',null,{blocked:true}),expected);
  assert.deepEqual(hints('',null,{wasm:false}),[moduleHint,...[...skylines,draco+'draco_decoder.js'].map(preload),...images.map(image)]);
  assert.deepEqual(hints('',null,{saveData:true}),expected.slice(0,-images.length));
  assert.deepEqual(hints('',null,{effectiveType:'3g'}),expected.slice(0,-images.length));
  for(const [search,map] of [['?map=tokyo-tower','osaka'],['','azabudai'],['?map=unknown','osaka']])assert.deepEqual(hints(search,map),[]);
});

test('all hinted Osaka skyline and decoder resources exist in the current package inputs',async()=>{
  for(const path of [...images,...skylines,...['draco_wasm_wrapper.js','draco_decoder.wasm','draco_decoder.js'].map(name=>draco+name)]){
    const source=path.replace(/^\/vendor\/three\//,'/node_modules/three/');
    await access(new URL('.'+source,import.meta.url));
  }
});
