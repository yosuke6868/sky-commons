import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {locationCell,cellCenter,validCell} from './presence.mjs';
import {createRoom} from './room.mjs';
import {beaconPosition,beaconPlacement,createBeacons,beaconNames} from './beacons.mjs';
import {osakaLight,refreshOsakaLight} from './graphics.mjs';
import {createWorld} from './world.mjs';
test('only coarse grid cells are transmitted, validated and geographically positioned',()=>{
 const cell=locationCell(34.6462,135.5135);
 assert.ok(validCell(cell));assert.deepEqual(Object.keys(cell),['latCell','lonCell']);
 const c=cellCenter(cell);assert.ok(Math.abs(c.lat-34.6462)<.01);assert.ok(Math.abs(c.lon-135.5135)<.01);
 assert.ok(beaconPosition(cell).length()<2000);assert.ok(beaconPosition(locationCell(35.7,139.7)).length()<28000);
 assert.equal(locationCell(NaN,135),null);assert.equal(validCell({latCell:1.5,lonCell:2}),false);
});
test('public cells are deduplicated, labeled with temporary aliases, revoked and expired',()=>{
 let t=0,n=0;const room=createRoom({now:()=>t,makeId:()=>String(++n),ttlMs:100}),a=room.join(),b=room.join();
 const cell=locationCell(34.65,135.51);
 assert.deepEqual(room.snapshot().locationCells,[]);
 assert.ok(room.location(a,{...cell,lat:34.65,lon:135.51}));assert.ok(room.location(b,cell));
 const snap=room.snapshot();assert.deepEqual(snap.locationCells,[{...cell,names:['player1','player2']}]);assert.ok(snap.players.every(p=>!('cell' in p)&&!('latCell' in p)));
 snap.locationCells[0].latCell=0;snap.locationCells[0].names.push('fake');assert.deepEqual(room.snapshot().locationCells,[{...cell,names:['player1','player2']}]);
 assert.equal(room.location(a,{latCell:9000,lonCell:1}),false);assert.equal(room.location('foreign',cell),false);
 room.location(a,null);assert.deepEqual(room.snapshot().locationCells,[{...cell,names:['player2']}]);t=101;room.sweep();assert.deepEqual(room.snapshot().locationCells,[]);
});
test('beacons sync and disappear without replacing scene or geometry',()=>{
 const scene=new THREE.Scene(),beacons=createBeacons(scene),cell=locationCell(34.65,135.51);
 beacons.update([cell]);assert.equal(scene.children[0].children.length,1);const original=scene.children[0].children[0];
 beacons.update([cell]);assert.equal(scene.children[0].children[0],original);
 beacons.update([]);assert.equal(scene.children[0].children.length,0);
});
test('live solar lighting keeps uniforms stable while switching sky and floor illumination',()=>{
 const light=osakaLight(new Date('2026-12-17T03:00:00Z')),uniform=light.daylightUniform,scene=new THREE.Scene(),world=createWorld(scene,{light});
 assert.equal(light.daylight,1);world.lightFloor(61);
 refreshOsakaLight(light,new Date('2026-12-17T13:00:00Z'));world.updateLight();
 assert.equal(light.daylightUniform,uniform);assert.equal(uniform.value,0);assert.equal(scene.children.find(x=>x.isHemisphereLight).intensity,.14);
 const dawn=osakaLight(new Date('2026-12-16T21:55:00Z'));assert.ok(dawn.daylight>0&&dawn.daylight<1);
});

test('Tokyo and remote locations get visible horizon markers at their true bearings',()=>{
 const tokyo=beaconPlacement(locationCell(35.68,139.76));
 assert.equal(tokyo.far,true);assert.ok(tokyo.distance>390000&&tokyo.distance<420000);
 assert.ok(tokyo.position.x>21000&&tokyo.position.z<0);
 assert.ok(Math.hypot(tokyo.position.x,tokyo.position.z)<28000);
 const west=beaconPlacement(locationCell(33.59,130.4));assert.ok(west.far&&west.position.x<0);
 const local=beaconPlacement(locationCell(34.65,135.51));assert.equal(local.far,false);
 const scene=new THREE.Scene(),beacons=createBeacons(scene);
 beacons.update([locationCell(35.68,139.76),locationCell(33.59,130.4),locationCell(34.65,135.51)]);
 assert.equal(scene.children[0].children.length,3);
 const far=scene.children[0].children.find(g=>g.name==='distant direction beacon');
 assert.ok(far.children[0].scale.y>25000&&far.children[0].scale.x>=65);
 beacons.update([]);assert.equal(scene.children[0].children.length,0);
});

test('beacon labels list same-cell player names, update and disappear with sharing',()=>{
 const scene=new THREE.Scene(),beacons=createBeacons(scene),cell=locationCell(35.68,139.76);
 assert.deepEqual(beaconNames({...cell,names:['player3','bad','player1','player3']}),['player1','player3']);
 beacons.update([{...cell,names:['player1','player2']}]);
 const g=scene.children[0].children[0];assert.deepEqual(g.userData.playerNames,['player1','player2']);
 beacons.update([{...cell,names:['player2']}]);assert.equal(scene.children[0].children[0],g);assert.deepEqual(g.userData.playerNames,['player2']);
 beacons.update([]);assert.equal(scene.children[0].children.length,0);
});

test('columns are five times the preceding height and the distant tip is within the extended camera range',()=>{
 const scene=new THREE.Scene(),beacons=createBeacons(scene);
 const tokyo=locationCell(35.68,139.76),osaka=locationCell(34.65,135.51);
 beacons.update([tokyo,osaka]);
 const [far,local]=scene.children[0].children;
 for(const [g,oldHeight] of [[far,far.userData.distance*.24],[local,Math.max(1100,local.userData.distance*.15)]]){
   assert.equal(g.children[0].scale.y,oldHeight*5);
   assert.ok(Math.hypot(g.position.x,g.position.z,g.position.y+g.userData.height)<65000);
 }
});

test('player name sprites anchor near the foot of local and distant fivefold columns',()=>{
 const previous=globalThis.document;
 globalThis.document={createElement:()=>({width:0,height:0,getContext:()=>({
  measureText:n=>({width:n.length*24}),strokeText(){},fillText(){},fillRect(){}
 })})};
 try{
  const scene=new THREE.Scene(),beacons=createBeacons(scene);
  const tokyo=locationCell(35.68,139.76),osaka=locationCell(34.65,135.51);
  beacons.update([{...tokyo,names:['player1','player2']},{...osaka,names:['player3']}]);
  for(const g of scene.children[0].children){
   const label=g.getObjectByName('beacon player names');
   assert.ok(label?.isSprite);
   assert.equal(label.position.y,Math.max(18,g.userData.distance*(g.name==='distant direction beacon'?.04:.015)));
   assert.ok(label.position.y+label.scale.y<g.userData.height*.15);
   assert.equal(label.center.y,0);assert.ok(label.center.x<0);assert.equal(label.renderOrder,5);assert.equal(label.material.depthTest,true);
  }
  const g=scene.children[0].children[0],old=g.getObjectByName('beacon player names');
  beacons.update([{...tokyo,names:['player2']}]);
  assert.notEqual(g.getObjectByName('beacon player names'),old);
  assert.equal(g.getObjectByName('beacon player names').position.y,old.position.y);
  beacons.update([]);assert.equal(scene.children[0].children.length,0);
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous}
});
