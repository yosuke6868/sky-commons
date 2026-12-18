import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {makeTokyoTower,createTokyoWorld} from './tokyo-world.mjs';
import {MAPS} from './maps.mjs';
import {graphicsPolicy,osakaLight} from './graphics.mjs';

test('Tokyo lattice preserves every beam and omits only the playable bands',()=>{
  for(const active of [true,false]){
    const root=new THREE.Scene(),tower=makeTokyoTower(root,new THREE.Vector3(3,8,2),active,{night:1});
    const lattice=root.getObjectByName('Tokyo Tower lattice');
    const meshes=lattice.children.filter(o=>o.isInstancedMesh);
    assert.equal(meshes.length,active?13:15);
    assert.equal(meshes.reduce((s,m)=>s+m.count,0),active?208:240);
    assert.equal(new Set(meshes.map(m=>m.geometry)).size,1);
    assert.ok(meshes.every(m=>m.boundingSphere.radius>0));
    assert.equal(meshes.some(m=>m.name.endsWith('level 6')),!active);
    assert.equal(meshes.some(m=>m.name.endsWith('level 11')),!active);
    const matrix=new THREE.Matrix4();meshes[0].getMatrixAt(0,matrix);
    const first=new THREE.Vector3(0,-.5,0).applyMatrix4(matrix);
    const second=new THREE.Vector3(0,.5,0).applyMatrix4(matrix);
    assert.ok(first.distanceTo(new THREE.Vector3(-39,0,-39))<1e-4);
    assert.ok(second.distanceTo(new THREE.Vector3(-33,25,-33))<1e-4);
    tower.update();assert.equal(meshes[0].material.emissiveIntensity,.52);
  }
});

test('leaving Tokyo releases each instance buffer once and leaves shared geometry to scene ownership',()=>{
  const map=MAPS.find(m=>m.id==='tokyo-tower'),scene=new THREE.Scene();
  const world=createTokyoWorld(scene,{map,quality:graphicsPolicy({requested:'low'}),light:osakaLight(new Date('2026-03-20T00:00:00Z'),'night',map.site)});
  const meshes=scene.getObjectByName('Tokyo Tower lattice').children.filter(o=>o.isInstancedMesh);
  let instances=0,geometry=0;
  for(const mesh of meshes)mesh.addEventListener('dispose',()=>instances++);
  meshes[0].geometry.addEventListener('dispose',()=>geometry++);
  world.dispose();world.dispose();
  assert.equal(instances,meshes.length);
  assert.equal(geometry,0);
});
