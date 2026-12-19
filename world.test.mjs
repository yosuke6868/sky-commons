import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {graphicsPolicy} from './graphics.mjs';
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
  assert.equal(world.interactables.length,4);assert.ok(world.interactables.every(i=>i.kind==='lift'));
  assert.equal(new Set(world.interactables.map(i=>i.id)).size,world.interactables.length);
});
test('lounge furniture remains static and no staff or coffee item is created',()=>{
 const scene=new THREE.Scene(),world=createWorld(scene);
 const root=scene.getObjectByName('commons-architecture');
 assert.ok(root.getObjectByName('lounge-counter'));
 assert.ok(root.getObjectByName('cafe-chair-0a'));assert.ok(root.getObjectByName('north-bench-60-0'));
 assert.ok(!root.getObjectByName('coffee-liquid'));assert.ok(!root.getObjectByName('cup-order-0'));
 assert.equal(world.setItem,undefined);assert.ok(world.interactables.every(i=>i.kind==='lift'));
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

test('60F only culls enclosed lower batches outside the atrium view and restores visibility',()=>{
  const scene=new THREE.Scene(),world=createWorld(scene,{quality:graphicsPolicy({mobile:true})});
  const camera=new THREE.PerspectiveCamera(62,2/3,.06,65000);
  const renderer={shadowMap:{autoUpdate:false,needsUpdate:false}};
  const root=scene.getObjectByName('commons-architecture');
  const cull=()=>{
    camera.updateMatrixWorld();
    return world.cullDecks(camera,renderer);
  };
  camera.position.copy(world.spawn(60));camera.position.y+=1.64;
  const {yaw,pitch}=world.viewForFloor(60);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  const restore=cull();
  const hidden=root.children.filter(mesh=>!mesh.visible);
  assert.ok(hidden.length>0);
  for(const mesh of hidden){
    assert.equal(mesh.name,'static-architecture-batch');
    const {min,max}=mesh.geometry.boundingBox;
    assert.ok(max.y<world.floorHeight(60)-.01);
    assert.ok(min.x>=-16&&max.x<=16&&min.z>=-13&&max.z<=13);
  }
  restore();
  assert.ok(hidden.every(mesh=>mesh.visible));
  hidden[0].visible=false;
  cull()();
  assert.equal(hidden[0].visible,false);
  hidden[0].visible=true;
  renderer.shadowMap.needsUpdate=true;
  assert.equal(cull(),undefined);
  renderer.shadowMap.needsUpdate=false;
  camera.lookAt(0,world.floorHeight(60),0);
  assert.equal(cull(),undefined);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  for(const floor of [58,59,61]){
    world.lightFloor(floor);
    assert.equal(cull(),undefined);
  }
  assert.ok(hidden.every(mesh=>mesh.visible));
  world.dispose();
});
