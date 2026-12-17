import {walkable} from './layout.mjs';

const SPEED=3.3, PLAYER_RADIUS=.22;
export function canOccupy(colliders,floor,x,z,walk=walkable){
  return walk(floor,x,z)&&!colliders.some(c=>c.floor===floor&&
    x>c.minX-PLAYER_RADIUS&&x<c.maxX+PLAYER_RADIUS&&
    z>c.minZ-PLAYER_RADIUS&&z<c.maxZ+PLAYER_RADIUS);
}
export function movePlayer(player,colliders,floor,axis,yaw,dt,walk=walkable){
  if(!axis.x&&!axis.z)return;
  const d=Math.max(1,Math.hypot(axis.x,axis.z)),step=SPEED*dt/d;
  const dx=(Math.cos(yaw)*axis.x-Math.sin(yaw)*axis.z)*step;
  const dz=(-Math.sin(yaw)*axis.x-Math.cos(yaw)*axis.z)*step;
  if(canOccupy(colliders,floor,player.x+dx,player.z,walk))player.x+=dx;
  if(canOccupy(colliders,floor,player.x,player.z+dz,walk))player.z+=dz;
}
