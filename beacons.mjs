import * as THREE from 'three';
import {earthToLocal,ecef,SITE} from './geo.mjs';
import {cellCenter} from './presence.mjs';
const matrix=earthToLocal();
export function beaconPosition(cell){
  const center=cellCenter(cell);if(!center)return null;
  const p=ecef(center.lat,center.lon,0).applyMatrix4(matrix);
  // The local scene is only a ~30 km radius, not a globe.
  if(Math.hypot(p.x,p.z)>28000||Math.abs(center.lat-SITE.lat)>1||Math.abs(center.lon-SITE.lon)>1)return null;
  return p;
}
export function createBeacons(scene){
  const group=new THREE.Group();group.name='anonymous consented location beacons';scene.add(group);
  const geometry=new THREE.CylinderGeometry(1,1,1,24,1,true);
  const core=new THREE.MeshBasicMaterial({color:0x9defff,transparent:true,opacity:.84,depthWrite:false,fog:false,side:THREE.DoubleSide,toneMapped:false});
  const glow=new THREE.MeshBasicMaterial({color:0x63bfff,transparent:true,opacity:.19,depthWrite:false,fog:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false});
  const objects=new Map();
  function update(cells=[]){
    const seen=new Set();
    for(const cell of cells){
      const p=beaconPosition(cell);if(!p)continue;
      const key=cell.latCell+':'+cell.lonCell;seen.add(key);
      if(objects.has(key))continue;
      const g=new THREE.Group(),distance=Math.hypot(p.x,p.z),radius=Math.max(4,distance*.0018),height=Math.max(1000,distance*.12);
      for(const [m,r] of [[core,radius],[glow,radius*3]]){const mesh=new THREE.Mesh(geometry,m);mesh.scale.set(r,height,r);mesh.position.y=height/2;g.add(mesh)}
      g.position.copy(p);group.add(g);objects.set(key,g);
    }
    for(const [key,g] of objects)if(!seen.has(key)){group.remove(g);objects.delete(key)}
  }
  return {update};
}
