import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {LEVELS,ENTRY_FLOOR,spawnPose,viewForFloor,floorHeight} from './layout.mjs';
import {canOccupy,movePlayer} from './movement.mjs';
import {createRoom,validPose} from './room.mjs';
import {createWorld} from './world.mjs';
import {createPeers} from './peers.mjs';
import {STATIC_FILES} from './static-files.mjs';
import {readFile} from 'node:fs/promises';

test('entry and every floor share server and world coordinates',()=>{
  const world=createWorld(new THREE.Scene()),room=createRoom();
  room.join();
  const {id,name,...pose}=room.snapshot().players[0];
  assert.deepEqual(pose,spawnPose(ENTRY_FLOOR));
  for(const floor of LEVELS){
    const p=spawnPose(floor);
    assert.ok(validPose(p));
    assert.deepEqual(world.spawn(floor).toArray(),[p.x,p.y,p.z]);
    assert.deepEqual(world.viewForFloor(floor),viewForFloor(floor));
    assert.ok(canOccupy(world.colliders,floor,p.x,p.z));
  }
});
test('movement normalizes diagonals, slides along obstacles and respects floor boundaries',()=>{
  const p={x:-10,z:8};
  movePlayer(p,[],60,{x:1,z:1},0,1);
  assert.ok(Math.abs(Math.hypot(p.x+10,p.z-8)-3.3)<1e-9);
  const wall=[{floor:60,minX:-9.9,maxX:-9,minZ:7,maxZ:10}];
  const q={x:-10.2,z:8};movePlayer(q,wall,60,{x:1,z:1},0,.2);
  assert.equal(q.x,-10.2);assert.ok(q.z<8);
  assert.equal(canOccupy([],60,0,0),false);
  assert.equal(canOccupy([],58,0,0),true);
  assert.equal(canOccupy([],60,16,8),false);
});
test('peer rendering excludes self, reuses avatars, switches floors and clears on disconnect',()=>{
  const scene=new THREE.Scene(),peers=createPeers(scene);
  const p={id:'other',...spawnPose(60)},self={id:'self',...spawnPose(60)};
  peers.update([self,p],'self',.016);
  const group=scene.children[0],avatar=group.children[0];assert.equal(group.children.length,1);
  peers.update([{...p,floor:61,x:1,z:2}],'self',.016);
  assert.equal(group.children[0],avatar);assert.equal(avatar.position.x,1);
  assert.ok(avatar.position.y>=floorHeight(61));
  peers.update([],'self',.016);assert.equal(group.children.length,0);
});
test('shared command dispatch rejects deprecated commands and preserves location semantics',()=>{
  const room=createRoom(),id=room.join();
  assert.equal(room.update(id,'action',{}),false);
  assert.equal(room.update(id,'item',{}),false);
  assert.ok(room.update(id,'pose',spawnPose(59)));
  assert.ok(room.update(id,'location',{latCell:1,lonCell:2}));
  assert.ok(room.update(id,'location',null));
  assert.ok(room.update(id,'leave'));
  assert.equal(room.snapshot().count,0);
});
test('all local browser modules in the build manifest exist and production excludes server internals',async()=>{
  const files=new Set(STATIC_FILES);
  for(const name of files){
    const content=await readFile(new URL(name,import.meta.url),'utf8');
    if(!name.endsWith('.mjs'))continue;
    for(const match of content.matchAll(/from\s+['"]\.\/(.*?)['"]/g)){
      const dep=match[1].split('?')[0];
      assert.ok(files.has(dep)||['network.mjs','city-runtime.mjs'].includes(dep),name+' -> '+dep);
    }
  }
  for(const name of ['room.mjs','server.mjs','worker.mjs','static-files.mjs'])assert.ok(!files.has(name));
});
