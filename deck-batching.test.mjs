import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {batchDeckArchitecture,createTokyoWorld} from './tokyo-world.mjs';
import {MAPS} from './maps.mjs';
import {graphicsPolicy,osakaLight} from './graphics.mjs';
test('architecture batches preserve floor boundaries, transforms, glass and door raycast targets',()=>{
 const root=new THREE.Group(),m=new THREE.MeshStandardMaterial(),glass=new THREE.MeshBasicMaterial({transparent:true});
 for(const y of [0,5]) for(const x of [-1,0,1]){const o=new THREE.Mesh(new THREE.BoxGeometry(),m);o.position.set(x,y,0);root.add(o)}
 const door=new THREE.Group(),pane=new THREE.Mesh(new THREE.BoxGeometry(),glass);root.add(door,pane);
 batchDeckArchitecture(root,[0,5]);const batches=root.children.filter(o=>o.name==='deck-architecture-batch');
 assert.equal(batches.length,2);assert.ok(root.children.includes(door)&&root.children.includes(pane));
 const bounds=batches.map(o=>new THREE.Box3().setFromObject(o));assert.equal(bounds[0].min.x,-1.5);assert.equal(bounds[0].max.x,1.5);assert.equal(bounds[1].min.y,4.5);
});
test('all six non-Osaka towers batch interiors while keeping their elevator groups',()=>{
 for(const map of MAPS.filter(m=>m.id!=='osaka')){
  const scene=new THREE.Scene(),world=createTokyoWorld(scene,{map,quality:graphicsPolicy({requested:'low'}),light:osakaLight(new Date(),'night',map.site)});
  const root=scene.getObjectByName(map.id+' architecture');
  assert.ok(root.children.some(o=>o.name==='deck-architecture-batch'),map.id);
  for(const d of world.interactables)assert.ok(d.mesh.parent===root&&d.mesh.children.length>0);
 }
});
