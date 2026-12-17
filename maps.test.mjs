import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAPS,DEFAULT_MAP,nextMap,initialMap,rememberMap,resolveMap} from './maps.mjs';
import {createRoom,validPose} from './room.mjs';
import {beaconPlacement} from './beacons.mjs';
import {locationCell} from './presence.mjs';
test('released maps cycle and invalid map IDs cannot activate unreleased maps',()=>{
  assert.equal(DEFAULT_MAP.id,'osaka');
  assert.equal(new Set(MAPS.map(m=>m.id)).size,MAPS.length);
  for(let i=0;i<MAPS.length;i++){
    const m=MAPS[i];assert.equal(nextMap(m.id),MAPS[(i+1)%MAPS.length]);
    assert.ok(validPose(m.spawnPose(m.entryFloor),m));
    assert.equal(resolveMap('unknown'),DEFAULT_MAP);
  }
  const storage={value:'unknown',getItem(){return this.value},setItem(k,v){this.value=v}};
  assert.equal(initialMap(new URLSearchParams(),storage),DEFAULT_MAP);
  rememberMap(DEFAULT_MAP.id,storage);assert.equal(storage.value,'osaka');
});
test('map-scoped snapshot keeps global anonymous beacons and rejects invalid map changes',()=>{
  const room=createRoom(),id=room.join(),cell=locationCell(35.6,139.7);
  room.location(id,cell);assert.equal(room.pose(id,{...DEFAULT_MAP.spawnPose(),mapId:'bad'}),false);
  const s=room.snapshotFor(id);assert.equal(s.mapId,'osaka');assert.equal(s.total,1);assert.equal(s.mapCounts.osaka,1);assert.equal(s.players[0].name,'player1');assert.deepEqual(s.locationCells,[{...cell,names:['player1']}]);
});
test('beacon coordinates follow active tower rather than Osaka',()=>{
 const cell=locationCell(35.65,139.74);
 assert.ok(beaconPlacement(cell).far);
 assert.equal(beaconPlacement(cell,{lat:35.65,lon:139.74,height:250}).far,false);
});
