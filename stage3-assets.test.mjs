import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {graphicsPolicy,osakaLight} from './graphics.mjs';
import {createWorld} from './world.mjs';

test('all photograph-derived PBR map sets are locally bundled WebP',async()=>{
  for(const material of ['marble','wood','stone','fabric','roof'])for(const kind of ['color','normal','roughness']){
    const b=await readFile(new URL('./assets/pbr/'+material+'-'+kind+'.webp',import.meta.url));
    assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.toString('ascii',8,12),'WEBP');
  }
});
test('GLB furniture is self-contained with authenticated local binary structure',async()=>{
  for(const model of ['sofa_03','dining_chair_02','potted_plant_02']){
    const b=await readFile(new URL('./assets/models/'+model+'.glb',import.meta.url));
    assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(4),2);assert.equal(b.readUInt32LE(8),b.length);
    const json=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
    assert.ok(json.meshes.length>0);assert.ok(json.images.every(i=>i.bufferView!==undefined&&!i.uri));
    assert.ok(json.buffers.every(x=>!x.uri));
  }
});
test('all visual tiers retain exact interaction roots and collision bounds in both lighting presets',()=>{
  const summarize=w=>JSON.stringify({items:w.interactables.map(i=>[i.id,i.kind,i.floor,...i.mesh.position.toArray()]),colliders:w.colliders});
  let reference;
  for(const tier of ['low','medium','high'])for(const preset of ['day','night']){
    const w=createWorld(new THREE.Scene(),{quality:graphicsPolicy({requested:tier}),light:osakaLight(new Date(),preset)});
    const current=summarize(w);reference??=current;assert.equal(current,reference);
  }
});
