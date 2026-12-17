import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MAPS,getMap,nextMap,initialMap} from './maps.mjs';
import {createTokyoWorld} from './tokyo-world.mjs';
import {graphicsPolicy,osakaLight} from './graphics.mjs';
import {canOccupy,movePlayer} from './movement.mjs';
import {createRoom,validPose} from './room.mjs';
import {createSocketRoom} from './worker.mjs';
import {locationCell} from './presence.mjs';
import {readFile} from 'node:fs/promises';
test('three released towers cycle, with direct next-only control and no new selection screen',async()=>{
 assert.deepEqual(MAPS.map(m=>m.id),['osaka','tokyo-tower','azabudai']);
 assert.equal(nextMap('azabudai').id,'osaka');
 assert.equal(initialMap(new URLSearchParams('map=azabudai')).id,'azabudai');
 const html=await readFile('index.html','utf8'),main=await readFile('main.mjs','utf8');
 assert.equal([...html.matchAll(/<dialog\b/g)].length,2);
 assert.match(html,/<button id="tower-next" hidden>タワー移動/);
 assert.match(main,/nextMap\(map.id\)/);
});
test('Tokyo and Azabudai have distinct floors, safe spawns, actual collision boundaries and elevator doors',()=>{
 const quality=graphicsPolicy({requested:'low'});
 for(const id of ['tokyo-tower','azabudai']){
  const map=getMap(id),scene=new THREE.Scene(),light=osakaLight(new Date(),'night',map.site),world=createTokyoWorld(scene,{map,quality,light});
  assert.ok(scene.getObjectByName('Tokyo Tower lattice'));assert.ok(scene.getObjectByName('Mori JP Tower silhouette'));
  for(const floor of map.levels){
   const pose=map.spawnPose(floor),spawn=world.spawn(floor);
   assert.deepEqual(spawn.toArray(),[pose.x,pose.y,pose.z]);
   assert.ok(validPose(pose,map));assert.ok(canOccupy(world.colliders,floor,spawn.x,spawn.z,map.walkable));
   assert.ok(!canOccupy(world.colliders,floor,0,0,map.walkable));
   assert.ok(!canOccupy(world.colliders,floor,map.deck(floor).width/2,0,map.walkable));
   const door=world.interactables.find(d=>d.floor===floor);assert.ok(door?.mesh.children.length>0);
   const z=door.mesh.position.z+1,player=new THREE.Vector3(0,pose.y,z);
   assert.ok(canOccupy(world.colliders,floor,player.x,player.z,map.walkable));
   movePlayer(player,world.colliders,floor,{x:0,z:1},0,.1,map.walkable);
   assert.ok(player.z<z);
  }
 }
 assert.equal(getMap('tokyo-tower').floorHeight(250)-getMap('tokyo-tower').floorHeight(150),100);
 assert.equal(getMap('azabudai').floorHeight(34)-getMap('azabudai').floorHeight(33),5);
});
test('map transitions preserve player identity and global location, isolate remote poses and validate floor',()=>{
 const room=createRoom(),a=room.join('osaka'),b=room.join('tokyo-tower'),c=room.join('azabudai');
 const cell=locationCell(35.7,139.8);room.location(a,cell);
 assert.deepEqual(room.snapshotFor(b).players.map(p=>p.id),[b]);assert.equal(room.snapshotFor(b).total,3);
 assert.equal(room.pose(a,{...getMap('osaka').spawnPose(),mapId:'azabudai'}),false);
 assert.equal(room.pose(a,{...getMap('tokyo-tower').spawnPose(),mapId:'tokyo-tower'}),true);
 const s=room.snapshotFor(a);assert.deepEqual(s.players.map(p=>p.name),['player1','player2']);assert.deepEqual(s.locationCells,[{...cell,names:['player1']}]);assert.equal(s.mapCounts.osaka,0);assert.equal(s.mapCounts['tokyo-tower'],2);assert.equal(room.snapshotFor(c).count,1);
});
class Socket extends EventTarget{messages=[];send(text){this.messages.push(JSON.parse(text))}post(type,value){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type,value})}))}}
test('public websocket changes towers without reconnecting and broadcasts location across maps',()=>{
 const bridge=createSocketRoom(),a=new Socket(),b=new Socket();bridge.attach(a,'osaka');bridge.attach(b,'azabudai');
 const identity=a.messages.find(x=>x.type==='welcome').value.id;
 a.post('location',locationCell(35.6,139.7));
 a.post('pose',{...getMap('azabudai').spawnPose(),mapId:'azabudai'});
 assert.equal(bridge.count,2);assert.equal(a.messages.filter(x=>x.type==='welcome').length,1);
 const s=b.messages.at(-1).value;assert.equal(s.mapId,'azabudai');assert.ok(s.players.some(p=>p.id===identity));assert.equal(s.locationCells[0].names[0],'player1');
});
test('pinned Tokyo manifest contains real PLATEAU ministry CDN regions and Minato LOD2',async()=>{
 const j=JSON.parse(await readFile('assets/tokyo-tiles.json','utf8'));
 assert.ok(j.root.children.length>20);assert.ok(j.root.children.some(t=>t.content.uri.includes('13103_minato')&&t.content.uri.includes('lod2')));
 for(const t of j.root.children)assert.ok(t.content.uri.startsWith('https://assets.cms.plateau.reearth.io/assets/'));
});

test('bundled Tokyo fallback uses seven valid survey b3dm files and real aerial WebP',async()=>{
 const j=JSON.parse(await readFile('assets/tokyo-overview/skyline.json','utf8'));
 assert.equal(j.root.children.length,7);
 for(const c of j.root.children){
  const bytes=await readFile(c.content.uri.slice(1));
  assert.equal(bytes.toString('ascii',0,4),'b3dm');assert.equal(bytes.readUInt32LE(8),bytes.length);
 }
 const image=await readFile('assets/tokyo-aerial-12.webp');
 assert.equal(image.toString('ascii',0,4),'RIFF');assert.equal(image.toString('ascii',8,12),'WEBP');
});
