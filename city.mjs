import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {TilesRenderer} from '3d-tiles-renderer/three';
import {earthToLocal,ecef,SITE,tileX,tileY,tileLat,tileLon} from './geo.mjs';
const ROOT='/assets/osaka-tiles.json';
const GSI='https://cyberjapandata.gsi.go.jp/xyz';
const matrix=earthToLocal();
function point(x,y,z,h){return ecef(tileLat(y,z),tileLon(x,z),h).applyMatrix4(matrix)}
function patchMaterial(material){
  if(material.userData.osaka)return;
  material.userData.osaka=true;
  const facade=!material.map;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vOsaka; varying vec3 vOsakaNormal;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvOsaka=(modelMatrix*vec4(transformed,1.0)).xyz; vOsakaNormal=normalize(mat3(modelMatrix)*normal);');
    shader.fragmentShader='varying vec3 vOsaka; varying vec3 vOsakaNormal;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      // The fictional occupied tower replaces only the overlapping upper portion of the surveyed tower.
      if(abs(vOsaka.x)<53.0 && abs(vOsaka.z)<53.0 && vOsaka.y>-40.0) discard;
      ${facade?`if(abs(vOsakaNormal.y)<0.42){
        float u=abs(vOsakaNormal.x)>abs(vOsakaNormal.z)?vOsaka.z:vOsaka.x;
        vec2 grid=fract(vec2(u/3.2,(vOsaka.y+350.0)/3.6));
        vec2 aa=max(fwidth(vec2(u/3.2,(vOsaka.y+350.0)/3.6)),vec2(.003));
        float w=smoothstep(.22-aa.x,.22+aa.x,grid.x)*(1.-smoothstep(.79-aa.x,.79+aa.x,grid.x));
        w*=smoothstep(.28-aa.y,.28+aa.y,grid.y)*(1.-smoothstep(.80-aa.y,.80+aa.y,grid.y));
        w=mix(w,.30,smoothstep(.12,.50,max(aa.x,aa.y)));
        float rnd=fract(sin(dot(floor(vec2(u/3.2,(vOsaka.y+350.0)/3.6)),vec2(12.9898,78.233)))*43758.5453);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.19,.24)+rnd*.045,w*.65);
      }`:''}
    `);
  };
  material.customProgramCacheKey=()=>facade?'osaka-untextured-v3':'osaka-textured-v2';
  if(facade&&material.color)material.color.setHex(0xb0b0aa);
  material.needsUpdate=true;
}
async function image(url){const r=await fetch(url,{mode:'cors',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('image '+r.status);return createImageBitmap(await r.blob())}
const demCache=new Map();
function demTile(x,y){
  const key=x+':'+y;
  if(!demCache.has(key))demCache.set(key,(async()=>{
    try{
      const bmp=await image(`${GSI}/dem_png/13/${x}/${y}.png`);
      const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0,256,256);bmp.close();return ctx.getImageData(0,0,256,256).data;
    }catch{return null}
  })());
  return demCache.get(key);
}
async function groundTile(group,x,y,z){
  const segments=12,positions=[],uv=[],indices=[],factor=2**(z-13);
  const px=Math.floor(x/factor),py=Math.floor(y/factor);
  const photo=await image(`${GSI}/seamlessphoto/${z}/${x}/${y}.jpg`).catch(()=>null);
  if(!photo)return false;
  const pixels=await demTile(px,py);
  function height(u,v){
    if(!pixels)return 38;
    const U=((x+u)/factor-px)*255,V=((y+v)/factor-py)*255;
    const i=(Math.max(0,Math.min(255,Math.round(V)))*256+Math.max(0,Math.min(255,Math.round(U))))*4;
    let n=pixels[i]*65536+pixels[i+1]*256+pixels[i+2];if(n===8388608)return 38;if(n>8388608)n-=16777216;return 38+n*.01;
  }
  for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
    const u=i/segments,v=j/segments,p=point(x+u,y+v,z,height(u,v)-1+(z-13)*.9);
    positions.push(p.x,p.y,p.z);uv.push(u,1-v);
    if(i<segments&&j<segments){const k=j*(segments+1)+i;indices.push(k,k+segments+1,k+1,k+1,k+segments+1,k+segments+2)}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
  const tex=new THREE.Texture(photo);tex.flipY=false; // ImageBitmap is uploaded with its original top-down orientation.
  // Texture coordinates use GL bottom-up; invert the V coordinate explicitly for ImageBitmap.
  const uvs=geo.attributes.uv;for(let i=0;i<uvs.count;i++)uvs.setY(i,1-uvs.getY(i));
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=8;tex.needsUpdate=true;
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,color:0xc7c5bd}));group.add(mesh);return true;
}
export function createOsakaCity(scene,camera,renderer,{onStatus=()=>{}}={}){
  const mobile=globalThis.matchMedia?.('(pointer:coarse)').matches??false;
  const tiles=new TilesRenderer(ROOT);tiles.group.name='PLATEAU Osaka 2024';tiles.group.applyMatrix4(matrix);scene.add(tiles.group);
  const draco=new DRACOLoader(tiles.manager).setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/').setWorkerLimit(2);
  const gltf=new GLTFLoader(tiles.manager).setDRACOLoader(draco);
  // PLATEAU 2024 b3dm uses the legacy CESIUM_RTC extension rather than a feature-table RTC_CENTER.
  gltf.register(parser=>({name:'CESIUM_RTC',afterRoot(result){
    const center=parser.json.extensions?.CESIUM_RTC?.center;
    if(center)result.scene.position.add(new THREE.Vector3(...center));
  }}));
  tiles.manager.addHandler(/\.(gltf|glb)$/i,gltf);
  tiles.setCamera(camera);tiles.setResolutionFromRenderer(camera,renderer);tiles.errorTarget=mobile?18:9;
  // Coarse all-direction coverage prevents a completely empty skyline when changing view.
  const overview=[];
  for(let i=0;i<4;i++){
    const c=new THREE.PerspectiveCamera(100,1,1,18000);c.rotation.order='YXZ';c.rotation.set(-.13,i*Math.PI/2,0);
    tiles.setCamera(c);tiles.setResolution(c,mobile?128:220,mobile?128:220);overview.push(c);
  }
  tiles.downloadQueue.maxJobsPerOrigin=6;tiles.parseQueue.maxJobs=2;tiles.lruCache.minBytesSize=(mobile?96:192)*1024**2;tiles.lruCache.maxBytesSize=(mobile?160:320)*1024**2;
  let loaded=0,failed=0,ground=0,groundFailed=0;
  const report=()=>onStatus({loaded,failed,ground,groundFailed});
  tiles.addEventListener('load-model',({scene:model})=>{model.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)patchMaterial(m)});loaded++;report()});
  tiles.addEventListener('load-error',()=>{failed++;report()});
  const terrain=new THREE.Group();terrain.name='GSI aerial terrain';scene.add(terrain);
  const jobs=[];
  for(const [z,radius] of [[13,3],[15,2],[16,2]]){
    const cx=Math.floor(tileX(SITE.lon,z)),cy=Math.floor(tileY(SITE.lat,z));
    for(let dx=-radius;dx<=radius;dx++)for(let dy=-radius;dy<=radius;dy++)jobs.push({z,x:cx+dx,y:cy+dy,d:dx*dx+dy*dy+(z===13?0:1)});
  }
  jobs.sort((a,b)=>a.d-b.d);
  async function run(){while(jobs.length){const {x,y,z}=jobs.shift();try{if(await groundTile(terrain,x,y,z))ground++;else groundFailed++}catch{groundFailed++}report()}}
  for(let i=0;i<5;i++)run();
  return {resize(){tiles.setResolutionFromRenderer(camera,renderer)},update(){camera.updateMatrixWorld();for(const c of overview){c.position.copy(camera.position);c.updateMatrixWorld()}tiles.update()},get stats(){return {loaded,failed,ground,groundFailed}}};
}
