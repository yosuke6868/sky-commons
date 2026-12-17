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
test('released towers cycle, with direct next-only control and no new selection screen',async()=>{
 assert.ok(MAPS.some(m=>m.id==='tokyo-tower'));assert.ok(MAPS.some(m=>m.id==='azabudai'));
 for(let i=0;i<MAPS.length;i++)assert.equal(nextMap(MAPS[i].id).id,MAPS[(i+1)%MAPS.length].id);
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
test('near-city survey packs contain all 209 surveyed tiles, valid indices and local coordinate bounds',async()=>{
 const {gunzipSync}=await import('node:zlib'),manifest=JSON.parse(await readFile('assets/tokyo-survey/manifest.json','utf8'));
 let tiles=0,verts=0,triangles=0,overlap=false;
 const quadrants=new Set();
 for(const file of manifest.files){
  const compressed=await readFile('assets/tokyo-survey/'+file.name);assert.equal(compressed.length,file.bytes);
  const b=gunzipSync(compressed);let p=0,nTiles=0;
  while(p<b.length){
   const n=b.readUInt32LE(p),count=b.readUInt32LE(p+4),district=b.readUInt32LE(p+8),dist=b.readUInt32LE(p+12),base=[b.readInt32LE(p+16),b.readInt32LE(p+20),b.readInt32LE(p+24)];p+=28;
   assert.ok(manifest.districts.includes(String(district)));assert.ok(n>0&&count%3===0);
   const pos=p;p+=n*6;const ids=p;p+=n*2;
   for(let i=0;i<n;i++){
    const x=(base[0]+b.readInt16LE(pos+i*6))*.25,y=(base[1]+b.readInt16LE(pos+i*6+2))*.25,z=(base[2]+b.readInt16LE(pos+i*6+4))*.25;
    assert.ok(Math.abs(x)<20000&&Math.abs(z)<20000&&y>-600&&y<800);
    if(dist<2200)quadrants.add((x>0?'E':'W')+(z>0?'S':'N'));
    if(b.readUInt16LE(ids+i*2)===460&&Math.abs(x+448)<100&&Math.abs(z+249)<100&&y>0)overlap=true;
   }
   for(let i=0;i<count;i++){const j=n>65535?b.readUInt32LE(p):b.readUInt16LE(p);assert.ok(j<n);p+=n>65535?4:2}
   tiles++;nTiles++;verts+=n;triangles+=count/3;
  }
  assert.equal(p,b.length);assert.equal(nTiles,file.tiles);
 }
 assert.equal(tiles,209);assert.equal(verts,manifest.verts);assert.equal(triangles,manifest.triangles);assert.equal(quadrants.size,4);assert.ok(overlap);
});
test('local day, night and elevation atlases ship at each near zoom',async()=>{
 const specs=JSON.parse(await readFile('assets/tokyo-night-atlas.json','utf8'));assert.deepEqual(specs.map(s=>s.z),[14,16]);
 for(const s of specs)for(const mode of ['day','night']){
  const b=await readFile('assets/tokyo-'+mode+'-'+s.z+'.webp');assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.length>200000);
 }
 const dem=await readFile('assets/tokyo-dem-13.png');assert.equal(dem.readUInt32BE(16),768);assert.equal(dem.readUInt32BE(20),512);
});
test('coincident peers do not obscure the first-person camera and reappear after separation',async()=>{
 const {createPeers}=await import('./peers.mjs'),scene=new THREE.Scene(),peers=createPeers(scene,()=>0),player=new THREE.Vector3(3,0,4),other={id:'remote',floor:150,x:3,z:4,yaw:0};
 peers.update([other],'local',.1,player,150);const avatar=scene.children[0].children[0];
 assert.ok(!avatar.visible);player.x+=2;peers.update([other],'local',.1,player,150);assert.ok(avatar.visible);
});
