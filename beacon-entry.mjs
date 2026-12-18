import {canOccupy} from './movement.mjs';
import {validCell} from './presence.mjs';

// Show the confirmed local cell without waiting for the room's round trip.
// Keep the room's names and deduplicate when its update arrives.
export function withOwnBeacon(cells,own){
  if(!validCell(own)||cells.some(c=>c.latCell===own.latCell&&c.lonCell===own.lonCell))return cells;
  return [...cells,own];
}

export function beaconEntryPose(map,floor,world,position){
  const {x:tx,z:tz}=position;
  if(!Number.isFinite(tx)||!Number.isFinite(tz)||Math.hypot(tx,tz)<Math.max(map.width,map.depth))return null;
  const walk=map.walkable,colliders=world.colliders;
  const bearing=Math.atan2(tx,tz);
  const posts=(world.windowPosts??[]).filter(p=>p.floor===floor);
  // Start toward the actual beacon; look sideways for a clear pane if the
  // nearest one is blocked by furniture, pillars, or a deck corner.
  let best=null;
  for(let n=0;n<=40;n++){
    const offset=Math.ceil(n/2)*(n%2?-1:1)*.075;
    const dx=Math.sin(bearing+offset),dz=Math.cos(bearing+offset);
    // Find the outer edge from outside. Some decks have a central atrium.
    let edge=Math.hypot(map.width,map.depth)/2;
    while(edge>2&&!walk(floor,dx*edge,dz*edge))edge-=.12;
    for(const setback of [.95,1.45,2,2.7]){
      const x=dx*(edge-setback),z=dz*(edge-setback);
      if(!canOccupy(colliders,floor,x,z,walk))continue;
      const vx=tx-x,vz=tz-z,d=Math.hypot(vx,vz),ux=vx/d,uz=vz/d;
      const outward=ux*dx+uz*dz;
      if(outward<.68)continue;
      let exit=0;
      for(let s=.20;s<8;s+=.20){
        const px=x+ux*s,pz=z+uz*s;
        if(!walk(floor,px,pz)){
          exit=s;break;
        }
        if(!canOccupy(colliders,floor,px,pz,walk))break;
      }
      if(!exit||posts.some(post=>{
        const dx=post.x-x,dz=post.z-z,along=dx*ux+dz*uz;
        return along>0&&along<exit+1&&Math.abs(dx*uz-dz*ux)<.36;
      }))continue;
      const score=setback+(1-outward)*5+Math.abs(offset)*3;
      if(!best||score<best.score)best={x,z,yaw:Math.atan2(-vx,-vz),pitch:-.035,score};
    }
  }
  if(!best)return null;
  const {x,z,yaw,pitch}=best;
  return {x,z,yaw,pitch};
}
