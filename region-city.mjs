import {loadMapTexture} from './warm-map-assets.mjs';
import {fetchAsset} from './asset-fetch.mjs';
// Cached regional city renderer: real survey/footprint geometry plus georeferenced
// ground imagery. The renderer does not invent street or building positions.
import * as THREE from 'three';
import {ecef,earthToLocal,tileLat,tileLon} from './geo.mjs';
import {NIGHT_BUILDINGS_GLSL} from './night-city.mjs';
const SURVEY_MASKS={
  yokohama:{feature:158,radius:145,podium:28},
  shinyokohama:{feature:95,radius:175,podium:25},
  ikebukuro:{feature:-1,radius:60,podium:25},
  seoul:{feature:-1,radius:90,podium:30}
};
export function decodeSurveyPack(buffer){
 const v=new DataView(buffer),tiles=[];let p=0;
 while(p<buffer.byteLength){
  if(p+28>buffer.byteLength)throw Error('invalid survey header');
  const n=v.getUint32(p,true),count=v.getUint32(p+4,true),district=v.getUint32(p+8,true),distance=v.getUint32(p+12,true);
  const base=[v.getInt32(p+16,true),v.getInt32(p+20,true),v.getInt32(p+24,true)],wide=n>65535;
  p+=28;if(!n||count%3||p+n*8+count*(wide?4:2)>buffer.byteLength)throw Error('invalid survey mesh');
  const positions=new Float32Array(n*3),batch=new Float32Array(n),indices=wide?new Uint32Array(count):new Uint16Array(count);
  for(let i=0;i<n*3;i++)positions[i]=(base[i%3]+v.getInt16(p+i*2,true))*.25;p+=n*6;
  for(let i=0;i<n;i++)batch[i]=v.getUint16(p+i*2,true);p+=n*2;
  for(let i=0;i<count;i++){const j=wide?v.getUint32(p,true):v.getUint16(p,true);p+=wide?4:2;if(j>=n)throw Error('invalid survey index');indices[i]=j}
  tiles.push({positions,batch,indices,district,distance});
 }
 return tiles;
}
export function createRegionalCity(scene,camera,renderer,{map,quality,light,arrival,onStatus=()=>{}}){
 const key=map.region,matrix=earthToLocal(map.site),local=new THREE.Group(),terrain=new THREE.Group();
 local.name='Regional packaged city';terrain.name='Regional ground atlas';scene.add(local,terrain);
 let disposed=false,loaded=0,failed=0,ground=0,groundFailed=0;
 const controller=new AbortController(),loader=new THREE.TextureLoader();
 const report=()=>{if(!disposed)onStatus({loaded,failed,ground,groundFailed})};
 const fetcher=async path=>{const r=await fetchAsset('/assets/'+path,{signal:controller.signal});if(!r.ok)throw Error(path+' '+r.status);return r};
 const json=async path=>(await fetcher(path)).json();
 const packed=new THREE.MeshBasicMaterial({color:0xb4b1a9,side:THREE.DoubleSide});
 const mask=SURVEY_MASKS[key],groundDepth=map.site.height-map.site.ground;
 packed.onBeforeCompile=shader=>{
  shader.uniforms.daylight=light.daylightUniform;shader.uniforms.groundDepth={value:groundDepth};
  shader.uniforms.maskFeature={value:mask.feature};shader.uniforms.maskRadius={value:mask.radius};shader.uniforms.podium={value:mask.podium};
  shader.vertexShader='attribute float _batchid; varying vec3 vCity; varying float vFeature;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvCity=(modelMatrix*vec4(transformed,1.)).xyz;vFeature=_batchid;');
  shader.fragmentShader='varying vec3 vCity; varying float vFeature; uniform float daylight,groundDepth,maskFeature,maskRadius,podium;\n'+NIGHT_BUILDINGS_GLSL.replace('p.y+306.','p.y+groundDepth').replace('p.y+350.','p.y+groundDepth')+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    // Only the named tower survey feature can be replaced by its open playable deck.
    if(abs(vFeature-maskFeature)<.1 && length(vCity.xz)<maskRadius && vCity.y+groundDepth>podium)discard;
    vec3 norm=normalize(cross(dFdx(vCity),dFdy(vCity)));
    float tone=nightHash(vec2(vFeature,17.)), wall=1.-smoothstep(.22,.75,abs(norm.y));
    float u=abs(norm.x)>abs(norm.z)?vCity.z:vCity.x;
    vec2 grid=vec2(u/mix(2.2,3.8,tone),(vCity.y+groundDepth)/mix(2.8,3.9,tone));
    vec2 aa=max(fwidth(grid),vec2(.008));
    float windowMask=pulseCoverage(grid.x,aa.x,.24,.76)*pulseCoverage(grid.y,aa.y,.23,.77);
    vec3 stone=mix(vec3(.17,.21,.25),vec3(.53,.49,.43),tone);
    vec3 glass=mix(vec3(.045,.075,.12),vec3(.18,.24,.31),tone);
    vec3 facade=mix(stone,glass,windowMask*.78)*(.64+.36*abs(norm.z));
    vec3 day=mix(mix(vec3(.11,.14,.17),vec3(.35,.35,.32),tone),facade,wall);
    outgoingLight=mix(nightHaze(nightBuildingRadiance(vCity,diffuseColor.rgb,vFeature),vCity),day,daylight);
    #include <opaque_fragment>
  `);
 };
 packed.customProgramCacheKey=()=> 'regional-survey-v1';
 async function survey(){
  try{
   const manifest=await json(key+'-survey/manifest.json');
   if(disposed)return;
   local.applyMatrix4(matrix.clone().multiply(earthToLocal(manifest.origin).invert()));
   async function loadPack(file,initial=false){
    if(disposed)return;
    try{
     const raw=await (await fetcher(key+'-survey/'+file.name)).arrayBuffer();
     const h=new Uint8Array(raw,0,2),buffer=h[0]===31&&h[1]===139?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():raw;
     if(disposed)return;
     for(const t of decodeSurveyPack(buffer)){
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(t.positions,3));geo.setAttribute('_batchid',new THREE.BufferAttribute(t.batch,1));geo.setIndex(new THREE.BufferAttribute(t.indices,1));geo.computeBoundingSphere();
      const mesh=new THREE.Mesh(geo,packed);mesh.name='survey '+t.district;if(initial)arrival.watch(mesh,'buildings',undefined,mesh,file.name);local.add(mesh);loaded++;
     }
     report();
    }catch(e){if(!disposed){if(initial)arrival.fail();failed++;console.warn('Regional survey pack',e);report()}}
   }
   const files=manifest.files;
   const count=arrival?(arrival.nearPacks??2):0;
   if(arrival){
     if(files.length<count)return arrival.fail();
     await Promise.all(files.slice(0,count).map(file=>loadPack(file,true)));
     // The small outer Seoul pack can overlap confirmation frames. It
     // never participates in arrival readiness or failure handling.
     if(key!=='seoul')await arrival.revealed;
   }
   for(const file of files.slice(count)){
     if(disposed)return;
     await loadPack(file);
   }
  }catch(e){if(!disposed){arrival?.fail();failed++;console.warn('Regional survey manifest',e);report()}}
 }
 let elevation=null,ds=null;
 async function dem(){
  try{
   ds=await json(key+'-dem.json');const tex=await loadMapTexture(loader,'/assets/'+key+'-dem-13.png',controller.signal);
   if(disposed){tex.dispose();return}
   const c=document.createElement('canvas');c.width=ds.width;c.height=ds.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(tex.image,0,0);elevation=ctx.getImageData(0,0,c.width,c.height).data;tex.dispose();
  }catch(e){if(!disposed)console.warn('Regional elevation fallback',e)}
 }
 function height(x,y,z){
  if(!elevation||!ds)return map.site.ground-5;
  const u=(x/2**(z-ds.z)-ds.x)*256,v=(y/2**(z-ds.z)-ds.y)*256;
  if(u<0||v<0||u>=ds.width||v>=ds.height)return ds.datum;
  const i=(Math.floor(v)*ds.width+Math.floor(u))*4,r=elevation[i],g=elevation[i+1],b=elevation[i+2];
  if(ds.encoding==='terrarium')return ds.datum+r*256+g+b/256-32768;
  let n=r*65536+g*256+b;if(n===8388608)return ds.datum;if(n>8388608)n-=16777216;return ds.datum+n*.01;
 }
 async function mosaic(spec){
  const {z,x,y,side}=spec;let day,night;
  try{
   [day,night]=await Promise.all([loadMapTexture(loader,'/assets/'+key+'-day-'+z+'.webp',controller.signal),loadMapTexture(loader,'/assets/'+key+'-night-'+z+'.webp',controller.signal)]);
   if(disposed){day.dispose();night.dispose();return}
   for(const t of [day,night]){t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=quality.anisotropy}
   const n=z<=12?48:96,pos=[],uv=[],idx=[];
   for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/n,tx=x+u*side,ty=y+v*side,p=ecef(tileLat(ty,z),tileLon(tx,z),height(tx,ty,z)-(z<=12?5:z<=14?2:.5)).applyMatrix4(matrix);
    pos.push(p.x,p.y,p.z);uv.push(u,1-v);
    if(i<n&&j<n){const k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}
   }
   const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);
   const mat=new THREE.MeshBasicMaterial({map:day});mat.userData.night=night;
   mat.onBeforeCompile=shader=>{
    shader.uniforms.daylight=light.daylightUniform;shader.uniforms.nightAtlas={value:night};
    shader.fragmentShader='uniform float daylight; uniform sampler2D nightAtlas;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight=mix(texture2D(nightAtlas,vMapUv).rgb,outgoingLight,daylight);\n#include <opaque_fragment>');
   };mat.customProgramCacheKey=()=> 'regional-ground-v1';
   const mesh=new THREE.Mesh(geo,mat);mesh.name='Regional ground '+z;if(z===14||z===16)arrival?.watch(mesh,'ground',undefined,z);terrain.add(mesh);ground++;report();
  }catch(e){day?.dispose();night?.dispose();if(!disposed){if(z===14||z===16)arrival?.fail();groundFailed++;console.warn('Regional ground atlas',e);report()}}
 }
 void survey();void dem().then(async()=>{if(disposed)return;try{const specs=await json(key+'-night-atlas.json');await Promise.all(specs.map(mosaic))}catch(e){if(!disposed){arrival?.fail();groundFailed++;report()}}});
 return {resize(){},setView(){},update(){},dispose(){
  disposed=true;controller.abort();local.traverse(o=>o.geometry?.dispose());packed.dispose();terrain.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.userData.night?.dispose();o.material.dispose()}});local.removeFromParent();terrain.removeFromParent();
 },get stats(){return {loaded,failed,ground,groundFailed}}};
}
