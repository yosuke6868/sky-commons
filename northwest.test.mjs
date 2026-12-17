import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorld} from './world.mjs';

test('northwest finish is physically located only in the 60F northwest quadrant',()=>{
  const scene=new THREE.Scene();createWorld(scene);scene.updateMatrixWorld(true);
  const bay=scene.getObjectByName('commons-architecture');
  const panes=[], finishes=[];
  bay.traverse(o=>{
    if(o.name==='60F north-west clear glazing')panes.push(o);
    if(o.material?.name?.startsWith('60F NW'))finishes.push(o);
  });
  assert.equal(panes.length,2);
  assert.ok(finishes.length>=3);
  for(const o of [...panes,...finishes]){
    const b=new THREE.Box3().setFromObject(o);
    assert.ok(b.min.y>=9.45&&b.max.y<=14.69);
    assert.ok(b.max.x<=.11&&b.max.z<=.11);
  }
  for(const p of panes){
    assert.equal(p.geometry.type,'PlaneGeometry');
    assert.equal(p.material.depthWrite,false);
    assert.ok(p.material.opacity<.065);
  }
});
