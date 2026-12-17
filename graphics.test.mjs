import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {graphicsPolicy,osakaLight,createPerson,leafGeometry} from './graphics.mjs';
import {createWorld} from './world.mjs';
import {animatePerson} from './motion.mjs';
test('mobile defaults low, desktop tiers and explicit valid rendering overrides',()=>{
 assert.equal(graphicsPolicy({mobile:true}).name,'low');
 assert.equal(graphicsPolicy({memory:4}).name,'medium');
 assert.equal(graphicsPolicy({memory:16,cores:16}).name,'high');
 assert.equal(graphicsPolicy({mobile:true,requested:'high'}).shadowSize,4096);
 assert.equal(graphicsPolicy({mobile:true,requested:'__proto__'}).name,'low');
});
test('Osaka local time and explicit visual-only test presets',()=>{
 assert.equal(osakaLight(new Date('2026-12-17T03:00:00Z')).daylight,1);
 assert.equal(osakaLight(new Date('2026-12-17T13:00:00Z')).daylight,0);
 assert.equal(osakaLight(new Date('2026-12-17T13:00:00Z'),'day').daylight,1);
});
test('curved leaf topology and cloned player avatars preserve individual transforms',()=>{
 const g=leafGeometry();assert.equal(g.attributes.position.count,27);assert.equal(g.index.count,96);
 const a=createPerson(),b=createPerson();a.position.x=3;
 assert.equal(b.position.x,0);assert.equal(b.children.length,a.children.length);
});
test('walking animation remains independent and returns to standing',()=>{
 const a=createPerson(),b=createPerson();
 for(let i=0;i<17;i++)animatePerson(a,3,.05);
 assert.notEqual(a.getObjectByName('legL').rotation.x,0);
 assert.ok(Math.abs(b.getObjectByName('legL').rotation.x)<1e-9);
 for(let i=0;i<40;i++)animatePerson(a,0,.05);
 assert.ok(Math.abs(a.getObjectByName('legL').rotation.x)<.001);
});
test('all floor transitions set configured shadow size and preserve interaction geometry in night scenes',()=>{
 const scene=new THREE.Scene(),world=createWorld(scene,{quality:graphicsPolicy({mobile:true}),light:osakaLight(new Date(),'night')});
 const sun=scene.children.find(o=>o.isDirectionalLight&&o.castShadow);
 assert.equal(sun.shadow.mapSize.x,1024);
 for(const f of [58,59,60,61]){world.lightFloor(f);assert.equal(sun.target.position.y,world.floorHeight(f));assert.ok(world.interactables.find(x=>x.id==='lift-'+f));}
});
test('both local-detail manifests contain real, unique nearby leaf tiles without overlapping ancestor branches',async()=>{
 const {readFile}=await import('node:fs/promises');
 for(const [file,min] of [['osaka-near-tiles.json',100],['osaka-mobile-tiles.json',35]]){
  const {root}=JSON.parse(await readFile(new URL('./assets/'+file,import.meta.url),'utf8'));
  const leaves=root.children.filter(x=>x.content?.uri.endsWith('.b3dm')&&!x.children?.length);
  assert.ok(leaves.length>=min);
  const urls=[];const stack=[root];
  while(stack.length){const n=stack.pop();if(n.content)urls.push(n.content.uri);stack.push(...n.children||[]);}
  assert.equal(new Set(urls).size,urls.length);
  assert.ok(urls.every(u=>u.startsWith('https://assets.cms.plateau.reearth.io/')));
 }
});
