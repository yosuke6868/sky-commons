import * as THREE from 'three';
import {createPerson} from './graphics.mjs';
import {animatePerson} from './motion.mjs';
import {floorHeight} from './layout.mjs';

export function createPeers(scene,height=floorHeight){
  const remoteGroup=new THREE.Group();scene.add(remoteGroup);
  const remotes=new Map(),tempPosition=new THREE.Vector3();
  function update(players,localId,dt,localPosition=null,localFloor=null){
    const seen=new Set();
    for(const p of players){
      if(p.id===localId)continue;seen.add(p.id);let g=remotes.get(p.id);
      if(!g){g=createPerson();g.position.set(p.x,height(p.floor),p.z);remoteGroup.add(g);remotes.set(p.id,g);g.userData.floor=p.floor}
      const oldX=g.position.x,oldZ=g.position.z;
      tempPosition.set(p.x,height(p.floor),p.z);
      if(g.userData.floor!==p.floor){g.position.copy(tempPosition);g.userData.floor=p.floor}else g.position.lerp(tempPosition,1-Math.exp(-dt*14));
      const velocity=Math.min(4,Math.hypot(g.position.x-oldX,g.position.z-oldZ)/Math.max(dt,.001));
      const delta=Math.atan2(Math.sin(p.yaw-g.rotation.y),Math.cos(p.yaw-g.rotation.y));g.rotation.y+=delta*(1-Math.exp(-dt*18));
      g.position.y=height(p.floor)+animatePerson(g,velocity,dt);
      // Two players can spawn at the same pose; do not draw a head around the local camera.
      g.visible=!localPosition||p.floor!==localFloor||Math.hypot(g.position.x-localPosition.x,g.position.z-localPosition.z)>.75;
    }
    for(const [id,g] of remotes)if(!seen.has(id)){remoteGroup.remove(g);remotes.delete(id)}
  }
  return {update};
}
