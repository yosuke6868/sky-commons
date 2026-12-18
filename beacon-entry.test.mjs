import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Scene} from 'three';
import {beaconPlacement} from './beacons.mjs';
import {beaconEntryPose,withOwnBeacon} from './beacon-entry.mjs';
import {locationCell} from './presence.mjs';
import {MAPS} from './maps.mjs';
import {createWorld} from './world.mjs';
import {createTokyoWorld} from './tokyo-world.mjs';
import {graphicsPolicy,osakaLight} from './graphics.mjs';
import {canOccupy} from './movement.mjs';

test('local sharing previews exactly one pillar and keeps room names once received',()=>{
  const own=locationCell(35.68,139.76),other={...own,latCell:own.latCell+1};
  assert.deepEqual(withOwnBeacon([other],own),[other,own]);
  const named=[{...own,names:['player1']},other];
  assert.equal(withOwnBeacon(named,own),named);
  assert.deepEqual(withOwnBeacon([other],null),[other]);
});

for(const map of MAPS)test(map.name+': entry stands at clear glazing and centers the actual beacon',()=>{
  const floor=map.entryFloor,scene=new Scene(),quality=graphicsPolicy({requested:'low'}),light=osakaLight(new Date(),'night',map.site);
  const world=map.id==='osaka'?createWorld(scene,{quality,light}):createTokyoWorld(scene,{map,quality,light});
  const cells=[[35.68,139.76],[34.70,135.50],[34.53,135.51],[34.65,135.24],[37.51,127.10]].map(([lat,lon])=>locationCell(lat,lon));
  const targets=cells.map(c=>beaconPlacement(c,map.site).position);
  for(let i=0;i<32;i++)targets.push({x:3000*Math.sin(i*Math.PI/16),z:3000*Math.cos(i*Math.PI/16)});
  for(const target of targets){
    const pose=beaconEntryPose(map,floor,world,target);
    assert.ok(pose,JSON.stringify(target));
    assert.ok(canOccupy(world.colliders,floor,pose.x,pose.z,map.walkable));
    const vx=-Math.sin(pose.yaw),vz=-Math.cos(pose.yaw),dx=target.x-pose.x,dz=target.z-pose.z;
    assert.ok(Math.abs(vx*dz-vz*dx)<1e-8&&vx*dx+vz*dz>0);
    let exits=false;
    for(let d=.1;d<6;d+=.1){
      const x=pose.x+vx*d,z=pose.z+vz*d;
      if(!map.walkable(floor,x,z)){exits=true;break}
      assert.ok(canOccupy(world.colliders,floor,x,z,map.walkable),JSON.stringify({pose,target}));
    }
    assert.ok(exits);
  }
  world.dispose();
});
