import * as THREE from 'three';

// Rendering policy is independent of room state and controls.
export const QUALITY = Object.freeze({
  low: Object.freeze({pixelRatio:1.15,shadowSize:1024,tiles:19,overview:100,cache:128,leafCount:90,geometry:12,anisotropy:4}),
  medium: Object.freeze({pixelRatio:1.5,shadowSize:2048,tiles:8,overview:180,cache:224,leafCount:240,geometry:24,anisotropy:8}),
  high: Object.freeze({pixelRatio:2,shadowSize:4096,tiles:3.5,overview:520,cache:576,leafCount:480,geometry:32,anisotropy:16})
});
export function graphicsPolicy({mobile=false,memory=8,cores=8,requested=''}={}) {
  const name=Object.hasOwn(QUALITY,requested)?requested:mobile?'low':memory>=8&&cores>=8?'high':'medium';
  return {name,...QUALITY[name]};
}
export function osakaLight(date=new Date(),override='',site={lat:34.6462,lon:135.5135}) {
  // Approximate solar coordinates for Osaka, including seasonal changes.
  const rad=Math.PI/180,d=(date-Date.UTC(2000,0,1,12))/86400000;
  const g=(357.529+.98560028*d)*rad,q=(280.459+.98564736*d)*rad;
  const l=q+(1.915*Math.sin(g)+.020*Math.sin(2*g))*rad,e=23.439*rad;
  const ra=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l)),dec=Math.asin(Math.sin(e)*Math.sin(l));
  const H=(280.46061837+360.98564736629*d+site.lon)*rad-ra,lat=site.lat*rad;
  const up=Math.sin(lat)*Math.sin(dec)+Math.cos(lat)*Math.cos(dec)*Math.cos(H);
  const east=-Math.cos(dec)*Math.sin(H),north=Math.cos(lat)*Math.sin(dec)-Math.sin(lat)*Math.cos(dec)*Math.cos(H);
  const altitude=Math.asin(THREE.MathUtils.clamp(up,-1,1))/rad;
  const daylight=override==='day'?1:override==='night'?0:THREE.MathUtils.smoothstep(altitude,-8,7);
  const twilight=override==='day'||override==='night'?0:Math.max(0,1-Math.abs(altitude-1)/10);
  const sunDirection=override==='day'||override==='night'?new THREE.Vector3(-.72,.48,.50).normalize():new THREE.Vector3(east,up,-north).normalize();
  return {daylight,night:1-daylight,twilight,sunDirection,daylightUniform:{value:daylight},sunUniform:{value:sunDirection}};
}
export function refreshOsakaLight(light,date,override,site){
  const next=osakaLight(date,override,site);
  light.daylight=next.daylight;light.night=next.night;light.twilight=next.twilight;light.sunDirection.copy(next.sunDirection);
  light.daylightUniform.value=next.daylight;
  return light;
}
export function configureRenderer(renderer,quality) {
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,quality.pixelRatio));
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.91;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
}

// Tapered, curved leaf with a raised midrib, not a flattened sphere.
export function leafGeometry() {
  const verts=[],uv=[],idx=[];
  for(let j=0;j<=8;j++){
    const t=j/8,w=Math.sin(Math.PI*t)**.85;
    for(let i=0;i<3;i++){
      const u=i-1;verts.push(u*w*.46, .20*t*t + (1-Math.abs(u))*.10*w,t-.5);
      uv.push(i/2,t);
      if(j<8&&i<2){const k=j*3+i;idx.push(k,k+3,k+1,k+1,k+3,k+4)}
    }
  }
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
function mesh(parent,geo,mat,x,y,z,sx=1,sy=1,sz=1){const m=new THREE.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m}
function limb(parent,a,b,r1,r2,mat){const start=new THREE.Vector3(...a),end=new THREE.Vector3(...b),v=end.clone().sub(start);
  const o=mesh(parent,new THREE.CylinderGeometry(r2,r1,v.length(),12),mat,...start.clone().add(end).multiplyScalar(.5).toArray());o.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return o}
const sphere=new THREE.SphereGeometry(1,24,16);
const personMats={
  skin:new THREE.MeshStandardMaterial({color:0xb98262,roughness:.72}),hair:new THREE.MeshStandardMaterial({color:0x221b18,roughness:.92}),
  coat:new THREE.MeshStandardMaterial({color:0x354652,roughness:.9}),
  pants:new THREE.MeshStandardMaterial({color:0x292b30,roughness:.9}),shoe:new THREE.MeshStandardMaterial({color:0x19191c,roughness:.6}),
  eye:new THREE.MeshStandardMaterial({color:0x24201e,roughness:.45}),
  collar:new THREE.MeshStandardMaterial({color:0x64747c,roughness:.88}),seam:new THREE.MeshStandardMaterial({color:0x25343d,roughness:.89})
};
// Shared player avatar template.
let avatarTemplate;
export function createPerson() {
  if(avatarTemplate)return avatarTemplate.clone(true);
  const g=new THREE.Group(),m=personMats,body=m.coat;
  mesh(g,sphere,body,0,1.15,0,.218,.33,.133);
  mesh(g,sphere,m.pants,0,.85,0,.18,.17,.12);
  // Thin lapels, waist seam and shirt collar provide recognisable clothing
  // silhouettes without replacing the low-cost articulated avatar.
  for(const sign of [-1,1]){
    const lapel=mesh(g,new THREE.BoxGeometry(.045,.13,.012),m.collar,sign*.040,1.35,-.127);lapel.rotation.z=sign*.28;
  }
  mesh(g,new THREE.BoxGeometry(.009,.29,.009),m.seam,0,1.13,-.137);
  mesh(g,new THREE.BoxGeometry(.28,.035,.045),m.seam,0,.91,-.112);
  for(const sign of [-1,1]){
    const side=sign<0?'L':'R';
    const shoulder=new THREE.Group();shoulder.name='arm'+side;shoulder.position.set(sign*.17,1.35,0);g.add(shoulder);
    mesh(shoulder,sphere,body,sign*.012,-.018,0,.076,.082,.069);
    limb(shoulder,[0,0,0],[sign*.08,-.27,0],.073,.056,body);
    const elbow=new THREE.Group();elbow.name='elbow'+side;elbow.position.set(sign*.08,-.27,0);shoulder.add(elbow);
    limb(elbow,[0,0,0],[-sign*.01,-.22,-.05],.056,.044,body);
    mesh(elbow,sphere,m.skin,-sign*.01,-.26,-.05,.047,.074,.037);
    const hip=new THREE.Group();hip.name='leg'+side;hip.position.set(sign*.085,.85,0);g.add(hip);
    limb(hip,[0,0,0],[sign*.005,-.39,.012],.094,.067,m.pants);
    const knee=new THREE.Group();knee.name='knee'+side;knee.position.set(sign*.005,-.39,.012);hip.add(knee);
    limb(knee,[0,0,0],[sign*.01,-.36,-.012],.067,.049,m.pants);
    mesh(knee,sphere,m.shoe,sign*.01,-.39,-.085,.075,.057,.145);
    mesh(knee,sphere,m.seam,sign*.01,-.429,-.091,.077,.018,.138);
    mesh(g,sphere,m.skin,sign*.115,1.56,0,.021,.039,.021);
    mesh(g,sphere,m.eye,sign*.047,1.586,-.111,.013,.007,.006);
    mesh(g,sphere,m.hair,sign*.047,1.604,-.109,.023,.004,.007);
  }
  limb(g,[0,1.39,0],[0,1.52,0],.063,.061,m.skin);
  mesh(g,sphere,m.skin,0,1.59,0,.125,.165,.119);
  mesh(g,sphere,m.hair,0,1.675,.025,.13,.094,.125);
  const fringe=mesh(g,sphere,m.hair,-.043,1.663,-.068,.072,.025,.065);fringe.rotation.z=-.22;
  mesh(g,sphere,m.skin,0,1.56,-.115,.022,.027,.021);
  mesh(g,sphere,m.seam,0,1.526,-.110,.024,.004,.005);
  avatarTemplate=g;return g.clone(true);
}
