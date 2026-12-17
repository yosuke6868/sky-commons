// Tokyo survey meshes and aerial photographs, shared by both Tokyo locations.
// Only the origin differs. No synthetic buildings or streets are generated.
import * as THREE from 'three';
import {TilesRenderer} from '3d-tiles-renderer/three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {ecef,earthToLocal,tileX,tileY,tileLat,tileLon} from './geo.mjs';
import {TOKYO_SITE,AZABUDAI_SITE} from './maps.mjs';
import {NIGHT_BUILDINGS_GLSL} from './night-city.mjs';

const GSI='https://cyberjapandata.gsi.go.jp/xyz';
const point=(site,matrix)=>ecef(site.lat,site.lon,site.ground).applyMatrix4(matrix);
export function createTokyoCity(scene,camera,renderer,{map,quality,light,onStatus=()=>{}}){
  const matrix=earthToLocal(map.site),tower=point(TOKYO_SITE,matrix),azabudai=point(AZABUDAI_SITE,matrix);
  const tiles=new TilesRenderer('/assets/tokyo-tiles.json');tiles.group.applyMatrix4(matrix);tiles.group.name='PLATEAU Tokyo 2025';scene.add(tiles.group);
  const draco=new DRACOLoader(tiles.manager).setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/').setWorkerLimit(2);
  const gltf=new GLTFLoader(tiles.manager).setDRACOLoader(draco);
  gltf.register(parser=>({name:'CESIUM_RTC',afterRoot(result){const center=parser.json.extensions?.CESIUM_RTC?.center;if(center)result.scene.position.add(new THREE.Vector3(...center))}}));
  tiles.manager.addHandler(/\.(gltf|glb)$/i,gltf);tiles.setCamera(camera);tiles.setResolutionFromRenderer(camera,renderer);
  const mobile=quality.name==='low';
  tiles.errorTarget=mobile?15:quality.name==='high'?5:9;tiles.loadAncestors=false;tiles.loadSiblings=!mobile;
  tiles.lruCache.minBytesSize=quality.cache*.55*1024**2;tiles.lruCache.maxBytesSize=quality.cache*1024**2;
  tiles.downloadQueue.maxJobsPerOrigin=mobile?5:8;tiles.parseQueue.maxJobs=mobile?1:3;
  const overview=[];
  for(let i=0;i<4;i++){const c=new THREE.PerspectiveCamera(100,1,1,18000);c.rotation.order='YXZ';c.rotation.set(-.30,i*Math.PI/2,0);tiles.setCamera(c);tiles.setResolution(c,quality.overview,quality.overview);overview.push(c)}
  let disposed=false,loaded=0,coarseLoaded=0,failed=0,ground=0,groundFailed=0;
  const report=()=>{if(!disposed)onStatus({loaded:loaded+coarseLoaded,failed,ground,groundFailed})};
  function prepare(model){
    if(disposed)return;
    model.traverse(o=>{
      if(!o.isMesh)return;
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        if(!m||m.userData.tokyoPatched)continue;m.userData.tokyoPatched=true;
        const before=m.onBeforeCompile,hasBatch=!!o.geometry?.attributes?._batchid;
        m.onBeforeCompile=shader=>{
          before?.call(m,shader);
          shader.uniforms.daylight=light.daylightUniform;
          shader.uniforms.towerOrigin={value:tower};shader.uniforms.azabudaiOrigin={value:azabudai};
          shader.vertexShader='varying vec3 vCity;varying float vFeature;\n'+(hasBatch?'attribute float _batchid;\n':'')+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvCity=(modelMatrix*vec4(transformed,1.)).xyz;vFeature='+(hasBatch?'_batchid':'0.')+';');
          shader.fragmentShader='varying vec3 vCity;varying float vFeature;uniform float daylight;uniform vec3 towerOrigin,azabudaiOrigin;\n'+NIGHT_BUILDINGS_GLSL+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
            // Replace just the two occupied towers' surveyed upper geometry.
            vec3 t=vCity-towerOrigin;vec3 a=vCity-azabudaiOrigin;
            if(abs(t.x)<44. && abs(t.z)<44. && t.y>38.)discard;
            if(abs(a.x)<27. && abs(a.z)<24. && a.y>32.)discard;
            float id=vFeature+nightHash(floor(vCity.xz/32.))*100.;
            outgoingLight=mix(nightHaze(nightBuildingRadiance(vCity,diffuseColor.rgb,id),vCity),outgoingLight,daylight);
            #include <opaque_fragment>
          `);
        };
        m.customProgramCacheKey=()=>hasBatch?'tokyo-2025-batch':'tokyo-2025';m.needsUpdate=true;
      }
    });
  }
  const districtId=u=>String(u||'').match(/131\d{2}/)?.[0];
  const visible=new Map(),fallbacks=new Map();
  tiles.addEventListener('load-model',({scene:model,url,tile})=>{prepare(model);model.userData.district=districtId(url)||districtId(tile?.content?.uri);loaded++;report()});
  tiles.addEventListener('tile-visibility-change',e=>{const id=e.scene?.userData?.district||districtId(e.tile?.content?.uri);if(!id)return;const key=e.tile||e.scene;if(e.visible)visible.set(key,id);else visible.delete(key)});
  tiles.addEventListener('dispose-model',e=>visible.delete(e.tile||e.scene));
  tiles.addEventListener('load-error',()=>{failed++;report()});
  const skyline=new TilesRenderer('/assets/tokyo-overview/skyline.json');skyline.group.name='PLATEAU Tokyo local survey overview';skyline.group.applyMatrix4(matrix);scene.add(skyline.group);
  skyline.manager.addHandler(/\.(gltf|glb)$/i,gltf);skyline.setCamera(camera);skyline.setResolutionFromRenderer(camera,renderer);skyline.errorTarget=100;
  skyline.addEventListener('load-model',({scene:model,url,tile})=>{prepare(model);const id=districtId(url)||districtId(tile?.content?.uri);if(id)fallbacks.set(id,model);coarseLoaded++;report()});
  skyline.addEventListener('dispose-model',({scene:model})=>{for(const [id,m] of fallbacks)if(m===model)fallbacks.delete(id)});
  // Two levels of real aerial imagery. Near tiles draw above the base mosaic;
  // the base remains visible while finer tiles load (or if a request fails).
  const terrain=new THREE.Group();terrain.name='GSI Tokyo aerial terrain';scene.add(terrain);
  const controller=new AbortController(),queue=[],jobs=mobile?3:5;
  const matUniform=light.daylightUniform;
  const demCache=new Map();
  function aerialMaterial(tex){
    const mat=new THREE.MeshBasicMaterial({map:tex,color:0xeae5db});
    mat.onBeforeCompile=shader=>{
      shader.uniforms.daylight=matUniform;
      shader.fragmentShader='uniform float daylight;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 aerial=diffuseColor.rgb;
        float lum=dot(aerial,vec3(.2126,.7152,.0722));
        float saturation=max(aerial.r,max(aerial.g,aerial.b))-min(aerial.r,min(aerial.g,aerial.b));
        float built=smoothstep(.14,.65,lum)*(1.-smoothstep(.10,.38,saturation));
        vec3 night=aerial*.085+vec3(.018,.021,.027)+built*vec3(.38,.24,.12);
        outgoingLight=mix(night,outgoingLight,daylight);
        #include <opaque_fragment>
      `);
    };mat.customProgramCacheKey=()=> 'tokyo-aerial-night1';return mat;
  }
  // A locally packaged genuine GSI mosaic renders even if the upstream
  // aerial service is blocked. Texture is shared by both Tokyo towers.
  new THREE.TextureLoader().load('/assets/tokyo-aerial-12.webp',tex=>{
    if(disposed){tex.dispose();return}tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=quality.anisotropy;
    const n=36,pos=[],uv=[],idx=[];
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      const u=i/n,v=j/n,p=ecef(tileLat(1612+v*3,12),tileLon(3636+u*3,12),30).applyMatrix4(matrix);
      pos.push(p.x,p.y,p.z);uv.push(u,1-v);
      if(i<n&&j<n){const k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,aerialMaterial(tex));mesh.name='Tokyo cached aerial mosaic';terrain.add(mesh);ground++;report();
  },undefined,()=>{groundFailed++;report()});
  async function bitmap(url){
    const response=await fetch(url,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(18000)]),mode:'cors'});
    if(!response.ok)throw Error(String(response.status));return createImageBitmap(await response.blob());
  }
  function dem(x,y,z){
    const k=[x,y,z].join(':');
    if(!demCache.has(k))demCache.set(k,(async()=>{try{
      const b=await bitmap(GSI+'/dem_png/'+z+'/'+x+'/'+y+'.png'),c=document.createElement('canvas');c.width=c.height=256;
      const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(b,0,0);b.close();return ctx.getImageData(0,0,256,256).data;
    }catch{return null}})());
    return demCache.get(k);
  }
  function addJobs(z,r){
    const cx=Math.floor(tileX(map.site.lon,z)),cy=Math.floor(tileY(map.site.lat,z));
    const level=[];
    for(let x=cx-r;x<=cx+r;x++)for(let y=cy-r;y<=cy+r;y++)level.push({x,y,z,d:Math.hypot(x-cx,y-cy)});
    level.sort((a,b)=>a.d-b.d);queue.push(...level);
  }
  addJobs(12,mobile?1:2);addJobs(15,mobile?1:2);
  async function terrainTile({x,y,z}){
    const photo=await bitmap(GSI+'/seamlessphoto/'+z+'/'+x+'/'+y+'.jpg');
    if(disposed){photo.close();return}
    const dz=Math.min(z,13),factor=2**(z-dz),px=Math.floor(x/factor),py=Math.floor(y/factor),pixels=await dem(px,py,dz);
    if(disposed){photo.close();return}
    const segments=16,pos=[],uv=[],idx=[];
    function elevation(u,v){
      if(!pixels)return 38;
      const i=(Math.min(255,Math.round(((y+v)/factor-py)*255))*256+Math.min(255,Math.round(((x+u)/factor-px)*255)))*4;
      let n=pixels[i]*65536+pixels[i+1]*256+pixels[i+2];if(n===8388608)return 38;if(n>8388608)n-=16777216;return 38+n*.01;
    }
    for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
      const u=i/segments,v=j/segments,p=ecef(tileLat(y+v,z),tileLon(x+u,z),elevation(u,v)+(z===15?-.6:-2.8)).applyMatrix4(matrix);
      pos.push(p.x,p.y,p.z);uv.push(u,v);
      if(i<segments&&j<segments){const k=j*(segments+1)+i;idx.push(k,k+segments+1,k+1,k+1,k+segments+1,k+segments+2)}
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();
    const tex=new THREE.Texture(photo);tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=quality.anisotropy;tex.needsUpdate=true;
    const mat=aerialMaterial(tex);
    const mesh=new THREE.Mesh(geo,mat);terrain.add(mesh);ground++;report();
  }
  async function work(){while(!disposed&&queue.length){try{await terrainTile(queue.shift())}catch{if(!disposed){groundFailed++;report()}}}}
  for(let i=0;i<jobs;i++)void work();
  let last=-Infinity;
  return {
    resize(){tiles.setResolutionFromRenderer(camera,renderer);skyline.setResolutionFromRenderer(camera,renderer);last=-Infinity},
    setView(){},
    update(){const now=performance.now();if(disposed||now-last<(mobile?120:65))return;last=now;for(const c of overview){c.position.copy(camera.position);c.updateMatrixWorld()}tiles.update();skyline.update();const visibleDistricts=new Set(visible.values());for(const [id,m] of fallbacks)m.visible=!visibleDistricts.has(id)},
    dispose(){disposed=true;queue.length=0;controller.abort();tiles.dispose();skyline.dispose();draco.dispose();terrain.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.image?.close?.();o.material.map?.dispose();o.material.dispose()}});terrain.removeFromParent();tiles.group.removeFromParent();skyline.group.removeFromParent()},
    get stats(){return {loaded:loaded+coarseLoaded,failed,ground,groundFailed}}
  };
}
