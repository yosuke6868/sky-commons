import * as THREE from 'three';
import {earthToLocal,ecef,SITE} from './geo.mjs';
import {cellCenter} from './presence.mjs';
const rad=Math.PI/180,R=6371008.8,localRadius=28000;
// Initial great-circle bearing, unlike a flat longitude difference, works
// across the dateline and for locations on the other side of the planet.
export function beaconPlacement(cell,site=SITE){
  const center=cellCenter(cell);if(!center)return null;
  const a=site.lat*rad,b=center.lat*rad,dl=(center.lon-site.lon)*rad;
  const east=Math.cos(b)*Math.sin(dl),north=Math.cos(a)*Math.sin(b)-Math.sin(a)*Math.cos(b)*Math.cos(dl);
  const dot=Math.sin(a)*Math.sin(b)+Math.cos(a)*Math.cos(b)*Math.cos(dl);
  const distance=R*Math.atan2(Math.hypot(east,north),dot);
  if(distance<=localRadius)return {position:ecef(center.lat,center.lon,0).applyMatrix4(earthToLocal(site)),distance,far:false};
  // Beyond the actual Osaka terrain use a directional horizon indicator.
  // Its position is NOT the location itself: the bearing remains correct,
  // while drawing it within the camera range ensures Tokyo is not culled.
  const bearing=Math.atan2(east,north);
  const radius=23000+3000*(1-Math.exp(-(distance-localRadius)/500000));
  return {position:new THREE.Vector3(radius*Math.sin(bearing),-site.height-radius*radius/(2*R),-radius*Math.cos(bearing)),distance,far:true};
}
export function beaconPosition(cell){return beaconPlacement(cell)?.position??null}
// The room generates only playerN aliases. Reject unexpected names and cap
// labels to the room limit, including when interacting with older servers.
export function beaconNames(cell){
  if(!Array.isArray(cell?.names))return [];
  return [...new Set(cell.names.filter(n=>typeof n==='string'&&/^player[1-9]\d{0,3}$/.test(n)))].slice(0,30).sort((a,b)=>Number(a.slice(6))-Number(b.slice(6)));
}
function removeLabel(group){
  const label=group.getObjectByName('beacon player names');
  if(!label)return;
  group.remove(label);label.material.map?.dispose();label.material.dispose();
}
function updateLabel(group,names,distance){
  const key=names.join(',');
  if(group.userData.playerNamesKey===key)return;
  group.userData.playerNamesKey=key;group.userData.playerNames=names;
  removeLabel(group);
  if(!names.length||typeof document==='undefined')return;
  const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
  if(!ctx)return;
  const rowHeight=58,font='bold 42px system-ui, sans-serif';
  ctx.font=font;
  canvas.width=Math.ceil(Math.max(...names.map(n=>ctx.measureText(n).width)))+36;
  canvas.height=rowHeight*names.length+16;
  ctx.fillStyle='rgba(6,15,28,.88)';
  if(ctx.roundRect){ctx.beginPath();ctx.roundRect(0,0,canvas.width,canvas.height,14);ctx.fill()}
  else ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.lineJoin='round';ctx.strokeStyle='#07111f';ctx.lineWidth=3;ctx.fillStyle='#ffffff';
  names.forEach((name,i)=>{
    const y=8+(i+.5)*rowHeight;
    ctx.strokeText(name,canvas.width/2,y);ctx.fillText(name,canvas.width/2,y);
  });
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false,fog:false,toneMapped:false});
  const label=new THREE.Sprite(material);label.name='beacon player names';label.center.set(-.12,0);label.renderOrder=5;
  // World-space label with approximately constant apparent size on screen.
  const units=Math.max(1,distance*.00070);
  label.scale.set(canvas.width*units,canvas.height*units,1);
  // Lift distant labels just over the terrain skyline, keeping them by the foot.
  // Offset horizontally so the light does not pass through the lettering.
  label.position.y=Math.max(18,distance*(group.name==='distant direction beacon'?.04:.015));
  group.add(label);
}
export function createBeacons(scene,site=SITE){
  const group=new THREE.Group();group.name='anonymous consented location beacons';scene.add(group);
  const geometry=new THREE.CylinderGeometry(1,1,1,24,1,true);
  const core=new THREE.MeshBasicMaterial({color:0x9defff,transparent:true,opacity:.9,depthWrite:false,fog:false,side:THREE.DoubleSide,toneMapped:false});
  const glow=new THREE.MeshBasicMaterial({color:0x63bfff,transparent:true,opacity:.22,depthWrite:false,fog:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,toneMapped:false});
  const farCore=core.clone();farCore.color.setHex(0x8abaff);
  const farGlow=glow.clone();farGlow.color.setHex(0x537bff);
  const objects=new Map();
  function update(cells=[]){
    const seen=new Set();
    for(const cell of cells){
      const marker=beaconPlacement(cell,site);if(!marker)continue;
      const p=marker.position,key=cell.latCell+':'+cell.lonCell;seen.add(key);
      const existing=objects.get(key);
      if(existing){updateLabel(existing,beaconNames(cell),existing.userData.distance);continue}
      const g=new THREE.Group(),distance=Math.hypot(p.x,p.z);
      const radius=marker.far?Math.max(65,distance*.003):Math.max(5,distance*.0025);
      const height=5*(marker.far?distance*.24:Math.max(1100,distance*.15));
      g.name=marker.far?'distant direction beacon':'local geographic beacon';
      for(const [m,r] of [[marker.far?farCore:core,radius],[marker.far?farGlow:glow,radius*3]]){
        const mesh=new THREE.Mesh(geometry,m);mesh.scale.set(r,height,r);mesh.position.y=height/2;g.add(mesh)
      }
      g.position.copy(p);g.userData.distance=distance;g.userData.height=height;updateLabel(g,beaconNames(cell),distance);group.add(g);objects.set(key,g);
    }
    for(const [key,g] of objects)if(!seen.has(key)){removeLabel(g);group.remove(g);objects.delete(key)}
  }
  return {update};
}
