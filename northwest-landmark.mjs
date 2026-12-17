import * as THREE from 'three';
import {ecef,earthToLocal} from './geo.mjs';

// JR West location; current height 108 m. Original, approximate geometry, not a panorama.
// PLATEAU Naniwa LOD2 data11 has a maximum ellipsoid height of 88.57 m,
// whereas the landmark top is about 148 m; no surveyed tower shaft exists there.
export const LANDMARK=Object.freeze({lat:34.652564,lon:135.506361,height:108,groundEllipsoid:40,sourceTile:'27111_naniwa-ku_lod2/data/data11.b3dm'});
export function createNorthwestLandmark(light){
  const root=new THREE.Group();root.name='Tsutenkaku approximate world-space landmark';
  root.position.copy(ecef(LANDMARK.lat,LANDMARK.lon,LANDMARK.groundEllipsoid).applyMatrix4(earthToLocal()));
  root.visible=false;
  const steel=new THREE.MeshStandardMaterial({color:0xc2c5c7,roughness:.52,metalness:.22,emissive:0xd6e6ff,emissiveIntensity:.10*light.night});
  const pale=new THREE.MeshStandardMaterial({color:0xe2e1db,roughness:.72,emissive:0xe9dac1,emissiveIntensity:.12*light.night});
  const glass=new THREE.MeshStandardMaterial({color:0x394e58,roughness:.23,metalness:.35,emissive:0xffc483,emissiveIntensity:1.05*light.night});
  const roof=new THREE.MeshStandardMaterial({color:0x696d70,roughness:.68});
  const beacon=new THREE.MeshStandardMaterial({color:0xf4f3ec,emissive:0xb9d8ff,emissiveIntensity:2*light.night});
  function box(x,y,z,w,h,d,mat){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);o.position.set(x,y,z);root.add(o)}
  function cylinder(y,h,top,bottom,mat,segments=8){const o=new THREE.Mesh(new THREE.CylinderGeometry(top,bottom,h,segments),mat);o.position.y=y;o.rotation.y=Math.PI/8;root.add(o)}
  function bar(a,b,width=.52,mat=steel){const p=new THREE.Vector3(...a),q=new THREE.Vector3(...b),dir=q.clone().sub(p);const o=new THREE.Mesh(new THREE.CylinderGeometry(width,width,dir.length(),6),mat);o.position.copy(p.add(q).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),dir.normalize());root.add(o)}
  // Steel lattice taper with separate cross braces and central elevator shaft.
  const tiers=[[5,10],[22,7.4],[42,5.7],[62,5],[77,5.3],[84,6.1]];
  box(0,3.5,0,19,7,19,pale);box(0,8.1,0,17,2.2,17,roof);
  box(0,45,0,3.5,75,3.5,pale);
  for(let i=0;i<tiers.length-1;i++){
    const [y,r]=tiers[i],[y2,r2]=tiers[i+1];
    const pts=[[-1,-1],[1,-1],[1,1],[-1,1]];
    for(let k=0;k<4;k++){
      const [sx,sz]=pts[k],[tx,tz]=pts[(k+1)%4];
      bar([sx*r,y,sz*r],[sx*r2,y2,sz*r2],.69);
      bar([sx*r,y,sz*r],[tx*r2,y2,tz*r2],.32);
      bar([tx*r,y,tz*r],[sx*r2,y2,sz*r2],.32);
      bar([sx*r2,y2,sz*r2],[tx*r2,y2,tz*r2],.45);
    }
  }
  cylinder(83.3,3.3,10.8,7.3,pale);cylinder(87.5,5.5,11.0,11.0,glass);
  cylinder(91.1,1.8,11.5,11.5,pale);cylinder(94.4,3.6,8.8,9.2,glass);
  cylinder(97.1,1.8,7.3,10,pale);cylinder(99,2,3.4,6.6,roof);
  cylinder(103.5,7,0.30,.55,steel,8);cylinder(107.5,1,.35,.35,beacon,8);
  // Mullions articulate the observation ring at real viewing distance.
  for(let i=0;i<16;i++){const a=i*Math.PI/8;const x=10.25*Math.cos(a),z=10.25*Math.sin(a);bar([x,85,z],[x,90,z],.12,pale)}
  root.userData.updateLight=()=>{steel.emissiveIntensity=.10*light.night;pale.emissiveIntensity=.12*light.night;glass.emissiveIntensity=1.05*light.night;beacon.emissiveIntensity=2*light.night};
  return root;
}
