// Coordinates are WGS84, dimensions in metres. World: east +X, up +Y, north -Z.
import * as THREE from 'three';
export const SITE={lat:34.6462,lon:135.5135,height:350};
const a=6378137,e2=0.0066943799901413165,rad=Math.PI/180;
export function ecef(lat,lon,height=0){
  const p=lat*rad,l=lon*rad,n=a/Math.sqrt(1-e2*Math.sin(p)**2);
  return new THREE.Vector3((n+height)*Math.cos(p)*Math.cos(l),(n+height)*Math.cos(p)*Math.sin(l),(n*(1-e2)+height)*Math.sin(p));
}
export function earthToLocal(site=SITE){
  const p=site.lat*rad,l=site.lon*rad;
  const east=new THREE.Vector3(-Math.sin(l),Math.cos(l),0);
  const up=new THREE.Vector3(Math.cos(p)*Math.cos(l),Math.cos(p)*Math.sin(l),Math.sin(p));
  const south=new THREE.Vector3(Math.sin(p)*Math.cos(l),Math.sin(p)*Math.sin(l),-Math.cos(p));
  return new THREE.Matrix4().makeBasis(east,up,south).setPosition(ecef(site.lat,site.lon,site.height)).invert();
}
export const tileX=(lon,z)=>(lon+180)/360*2**z;
export const tileY=(lat,z)=>(1-Math.asinh(Math.tan(lat*rad))/Math.PI)/2*2**z;
export const tileLat=(y,z)=>Math.atan(Math.sinh(Math.PI*(1-2*y/2**z)))/rad;
export const tileLon=(x,z)=>x/2**z*360-180;
