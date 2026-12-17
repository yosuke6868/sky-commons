import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorld} from './world.mjs';

test('four levels, safe spawns, atrium and exterior bounds',()=>{
  const world=createWorld(new THREE.Scene());
  for(const floor of [58,59,60,61]){
    const p=world.spawn(floor);assert.equal(p.y,world.floorHeight(floor));assert.ok(world.walkable(floor,p.x,p.z));
    assert.ok(!world.colliders.some(c=>c.floor===floor&&p.x>c.minX-.22&&p.x<c.maxX+.22&&p.z>c.minZ-.22&&p.z<c.maxZ+.22));
    assert.equal(world.walkable(floor,100,100),false);
    assert.equal(world.walkable(floor,0,0),floor===58);
    assert.ok(world.interactables.some(i=>i.floor===floor&&i.kind==='lift'));
  }
  assert.ok(world.interactables.some(i=>i.kind==='seat'));assert.ok(world.interactables.some(i=>i.kind==='cafe'));
  assert.equal(new Set(world.interactables.map(i=>i.id)).size,world.interactables.length);
});
test('item updates move, hide broken object and restore it',()=>{
 const world=createWorld(new THREE.Scene()),p=world.interactables.find(i=>i.kind==='item');const initial=p.mesh.position.clone();
 world.setItem(p.id,{x:4,y:5.85,z:7,yaw:1,broken:true});assert.deepEqual(p.mesh.position.toArray(),[4,5.85,7]);assert.equal(p.floor,59);assert.equal(p.mesh.visible,false);
 world.setItem(p.id,{x:initial.x,y:initial.y,z:initial.z,yaw:0,broken:false});assert.deepEqual(p.mesh.position.toArray(),initial.toArray());assert.equal(p.mesh.visible,true);
});
test('entrance looks along the interior, not straight out of the north glass',()=>{
 const scene=new THREE.Scene(),world=createWorld(scene),p=world.spawn(60);
 const camera=new THREE.PerspectiveCamera(62,.5,.06,3000);
 camera.position.set(p.x,p.y+1.64,p.z);camera.rotation.order='YXZ';camera.rotation.set(world.spawnPitch,world.spawnYaw,0);
 scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
 const r=new THREE.Raycaster();r.setFromCamera(new THREE.Vector2(0,-.7),camera);
 const root=scene.getObjectByName('commons-architecture');
 assert.ok(r.intersectObject(root,true).some(hit=>hit.distance<12&&!hit.object.material.transparent));
});
test('floor-local shadows track the selected level and static meshes are batched',()=>{
  const scene=new THREE.Scene(),world=createWorld(scene);
  const shadow=scene.children.find(o=>o.isDirectionalLight&&o.castShadow);
  assert.ok(shadow);
  for(const f of [58,59,60,61]){
    world.lightFloor(f);
    assert.equal(shadow.target.position.y,world.floorHeight(f));
    assert.equal(shadow.shadow.needsUpdate,true);
  }
  const architecture=scene.getObjectByName('commons-architecture');
  assert.ok(architecture.children.some(o=>o.name==='static-architecture-batch'));
  for(const item of world.interactables)assert.equal(item.mesh.parent,architecture);
});
