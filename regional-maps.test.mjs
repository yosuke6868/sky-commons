import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MAPS} from './maps.mjs';
import {createTokyoWorld} from './tokyo-world.mjs';
import {graphicsPolicy,osakaLight} from './graphics.mjs';
import {canOccupy} from './movement.mjs';
import {validPose,createRoom} from './room.mjs';
import {decodeSurveyPack} from './region-city.mjs';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
for(const map of MAPS.filter(m=>m.region)){
 test(map.id+' safe floors, elevator access, collision and room isolation',()=>{
  const world=createTokyoWorld(new THREE.Scene(),{map,quality:graphicsPolicy({requested:'low'}),light:osakaLight(new Date(),'night',map.site)});
  for(const floor of map.levels){
   const pose=map.spawnPose(floor),door=world.interactables.find(d=>d.floor===floor);
   assert.ok(validPose(pose,map));assert.ok(canOccupy(world.colliders,floor,pose.x,pose.z,map.walkable));
   assert.ok(!canOccupy(world.colliders,floor,0,0,map.walkable));assert.ok(!map.walkable(floor,map.deck(floor).width/2,0));
   assert.ok(door);assert.ok(canOccupy(world.colliders,floor,0,door.mesh.position.z+1,map.walkable));
  }
  const room=createRoom(),a=room.join(map.id),b=room.join('osaka');
  assert.deepEqual(room.snapshotFor(a).players.map(p=>p.id),[a]);
  assert.equal(room.pose(b,{...map.spawnPose(),mapId:map.id}),true);
  assert.equal(room.snapshotFor(a).players.length,2);
 });
 test(map.id+' packaged source geometry and georeferenced atlas integrity',async()=>{
  const prefix='assets/'+map.region,manifest=JSON.parse(await readFile(prefix+'-survey/manifest.json','utf8'));
  assert.deepEqual(manifest.origin,map.site);let tiles=0,verts=0,triangles=0;const quadrants=new Set();
  for(const file of manifest.files){
   const b=await readFile(prefix+'-survey/'+file.name);assert.equal(b.length,file.bytes);
   const raw=gunzipSync(b),decoded=decodeSurveyPack(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));assert.equal(decoded.length,file.tiles);
   for(const t of decoded){tiles++;verts+=t.positions.length/3;triangles+=t.indices.length/3;
    for(let i=0;i<t.positions.length;i+=3){const [x,y,z]=t.positions.subarray(i,i+3);assert.ok(Math.abs(x)<30000&&Math.abs(z)<30000&&y>-800&&y<900);if(t.distance<2500)quadrants.add((x>0?'E':'W')+(z>0?'S':'N'));}
   }
  }
  assert.equal(tiles,manifest.tiles);assert.equal(verts,manifest.verts);assert.equal(triangles,manifest.triangles);assert.equal(quadrants.size,4);
  const specs=JSON.parse(await readFile(prefix+'-night-atlas.json','utf8'));assert.deepEqual(specs.map(s=>s.z),[12,14,16]);
  for(const s of specs)for(const mode of ['day','night']){const b=await readFile(prefix+'-'+mode+'-'+s.z+'.webp');assert.equal(b.toString('ascii',8,12),'WEBP');assert.ok(b.length>10000);}
  const dem=JSON.parse(await readFile(prefix+'-dem.json','utf8')),png=await readFile(prefix+'-dem-13.png');assert.equal(png.readUInt32BE(16),dem.width);assert.equal(png.readUInt32BE(20),dem.height);
 });
}
