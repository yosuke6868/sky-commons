import {loadSurveyPacks} from './tower-transition.mjs';
import {loadMapTexture} from './warm-map-assets.mjs';
import {fetchAsset,retryTilePlugin} from './asset-fetch.mjs';
// Tokyo survey meshes and aerial photographs, shared by both Tokyo locations.
// Only the origin differs. No synthetic buildings or streets are generated.
import * as THREE from 'three';
import {TilesRenderer} from '3d-tiles-renderer/three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {ecef,earthToLocal,tileX,tileY,tileLat,tileLon} from './geo.mjs';
import {TOKYO_SITE,AZABUDAI_SITE} from './maps.mjs';
import {NIGHT_BUILDINGS_GLSL} from './night-city.mjs';
import survey from './assets/tokyo-survey/manifest.json';
import atlases from './assets/tokyo-night-atlas.json';

const GSI='https://cyberjapandata.gsi.go.jp/xyz';
const point=(site,matrix)=>ecef(site.lat,site.lon,site.ground).applyMatrix4(matrix);
export function createTokyoCity(scene,camera,renderer,{map,quality,light,arrival,onStatus=()=>{}}){
  const matrix=earthToLocal(map.site),tower=point(TOKYO_SITE,matrix),azabudai=point(AZABUDAI_SITE,matrix);
  const tiles=new TilesRenderer('/assets/tokyo-distant-tiles.json');tiles.registerPlugin(retryTilePlugin());tiles.group.applyMatrix4(matrix);tiles.group.name='PLATEAU Tokyo 2025';scene.add(tiles.group);
  const draco=new DRACOLoader(tiles.manager).setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/').setWorkerLimit(2);
  const gltf=new GLTFLoader(tiles.manager).setDRACOLoader(draco);
  gltf.register(parser=>({name:'CESIUM_RTC',afterRoot(result){const center=parser.json.extensions?.CESIUM_RTC?.center;if(center)result.scene.position.add(new THREE.Vector3(...center))}}));
  tiles.manager.addHandler(/\.(gltf|glb)$/i,gltf);tiles.setCamera(camera);tiles.setResolutionFromRenderer(camera,renderer);
  const mobile=quality.name==='low';
  tiles.errorTarget=mobile?15:quality.name==='high'?5:9;tiles.loadAncestors=false;tiles.loadSiblings=!mobile;
  tiles.lruCache.minBytesSize=quality.cache*.55*1024**2;tiles.lruCache.maxBytesSize=quality.cache*1024**2;
  tiles.downloadQueue.maxJobsPerOrigin=mobile?5:8;tiles.parseQueue.maxJobs=1;
  const overview=[];
  for(let i=0;i<4;i++){const c=new THREE.PerspectiveCamera(100,1,1,18000);c.rotation.order='YXZ';c.rotation.set(-.30,i*Math.PI/2,0);tiles.setCamera(c);tiles.setResolution(c,quality.overview,quality.overview);overview.push(c)}
  let disposed=false,loaded=0,coarseLoaded=0,failed=0,ground=0,groundFailed=0;
  const localDistricts=new Set(),local=new THREE.Group();local.name='PLATEAU Tokyo packaged survey';scene.add(local);
  local.applyMatrix4(matrix.clone().multiply(earthToLocal(TOKYO_SITE).invert()));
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
            #ifdef PACKAGED_SURVEY
              // The surveyed Mori JP feature merges the tower and its broad podium
              // into one LOD1 prism. Replace this feature above the podium only.
              if(abs(vFeature-460.)<.1 && abs(a.x)<100. && abs(a.z)<100. && a.y>32.)discard;
            #endif
            float id=vFeature+nightHash(floor(vCity.xz/32.))*100.;
            #ifdef PACKAGED_SURVEY
              id=vFeature;
            #endif
            vec3 norm=normalize(cross(dFdx(vCity),dFdy(vCity)));
            vec3 day=outgoingLight;
            #ifdef PACKAGED_SURVEY
              float tone=nightHash(vec2(vFeature,17.));
              float wall=1.-smoothstep(.22,.75,abs(norm.y));
              float u=abs(norm.x)>abs(norm.z)?vCity.z:vCity.x;
              vec2 grid=vec2(u/mix(2.2,3.8,tone),(vCity.y+350.)/mix(2.8,3.9,tone));
              vec2 aa=max(fwidth(grid),vec2(.008));
              float windowMask=pulseCoverage(grid.x,aa.x,.24,.76)*pulseCoverage(grid.y,aa.y,.23,.77);
              vec3 stone=mix(vec3(.24,.27,.30),vec3(.66,.61,.53),tone);
              vec3 glass=mix(vec3(.065,.105,.16),vec3(.22,.30,.36),tone);
              vec3 facade=mix(stone,glass,windowMask*.84)*(.76+.24*abs(norm.z));
              day=mix(mix(vec3(.13,.15,.17),vec3(.46,.45,.42),tone),facade,wall);
            #endif
            outgoingLight=mix(nightHaze(nightBuildingRadiance(vCity,diffuseColor.rgb,id),vCity),day,daylight);
            #include <opaque_fragment>
          `);
        };
        m.customProgramCacheKey=()=> (hasBatch?'tokyo-2025-batch':'tokyo-2025')+(m.defines?.PACKAGED_SURVEY!==undefined?'-packed':'');m.needsUpdate=true;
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
  // Keep all headings resident without drawing off-camera districts.
  skyline.autoDisableRendererCulling=false;
  for(const c of overview){skyline.setCamera(c);skyline.setResolution(c,quality.overview,quality.overview)}
  skyline.addEventListener('load-model',({scene:model,url,tile})=>{prepare(model);const id=districtId(url)||districtId(tile?.content?.uri);if(id)fallbacks.set(id,model);coarseLoaded++;report()});
  skyline.addEventListener('dispose-model',({scene:model})=>{for(const [id,m] of fallbacks)if(m===model)fallbacks.delete(id)});
  const controller=new AbortController();
  const terrain=new THREE.Group();terrain.name='GSI Tokyo aerial terrain';scene.add(terrain);
  // Each pack is sorted nearest first. Exact surveyed triangles, independent
  // of the external service; old coarse district model stays until loaded.
  const packedMaterial=new THREE.MeshBasicMaterial({color:0xb9b6ad,side:THREE.DoubleSide});
  packedMaterial.defines={PACKAGED_SURVEY:1};
  async function loadSurvey(){
    async function loadPack(file,initial=false){
      if(disposed)return;
      try{
        const res=await fetchAsset('/assets/tokyo-survey/'+file.name,{signal:controller.signal});
        if(!res.ok)throw Error('survey '+res.status);
        const raw=await res.arrayBuffer(),header=new Uint8Array(raw,0,2);
        const buffer=header[0]===31&&header[1]===139?await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():raw;
        if(disposed)return;
        const v=new DataView(buffer);let p=0;
        while(p<buffer.byteLength){
          const n=v.getUint32(p,true),count=v.getUint32(p+4,true),id=String(v.getUint32(p+8,true));
          const base=[v.getInt32(p+16,true),v.getInt32(p+20,true),v.getInt32(p+24,true)];
          p+=28;const positions=new Float32Array(n*3),batch=new Float32Array(n),indices=n>65535?new Uint32Array(count):new Uint16Array(count);
          for(let i=0;i<n*3;i++)positions[i]=(base[i%3]+v.getInt16(p+i*2,true))*.25;p+=n*6;
          for(let i=0;i<n;i++)batch[i]=v.getUint16(p+i*2,true);p+=n*2;
          for(let i=0;i<count;i++){indices[i]=n>65535?v.getUint32(p,true):v.getUint16(p,true);p+=n>65535?4:2}
          const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3));geo.setAttribute('_batchid',new THREE.BufferAttribute(batch,1));geo.setIndex(new THREE.BufferAttribute(indices,1));geo.computeBoundingSphere();
          const mesh=new THREE.Mesh(geo,packedMaterial);mesh.name='PLATEAU '+id;if(initial)arrival.watch(mesh,'buildings',undefined,mesh,file.name);local.add(mesh);prepare(mesh);localDistricts.add(id);loaded++;
        }
        report();
      }catch(e){if(!disposed){if(initial)arrival.fail();failed++;console.warn('Tokyo survey fallback',e);report()}}
    }
    await loadSurveyPacks(survey.files,arrival,loadPack,()=>disposed);
  }
  void loadSurvey();
  // Local day/night atlases use real aerial photography and GSI road masks.
  // Night lighting is estimated, not a measured night photograph.
  const loader=new THREE.TextureLoader();
  let elevation=null;
  async function dem(){
    try{const image=await loadMapTexture(loader,'/assets/tokyo-dem-13.png',controller.signal);const c=document.createElement('canvas');c.width=768;c.height=512;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image.image,0,0);elevation=ctx.getImageData(0,0,c.width,c.height).data;image.dispose()}catch{if(!disposed)arrival?.fail()}
  }
  function height(x,y,z){
    const u=(x/2**(z-13)-7274)*256,v=(y/2**(z-13)-3225)*256;
    if(!elevation||u<0||u>=768||v<0||v>=512)return 34;
    const i=(Math.floor(v)*768+Math.floor(u))*4;let n=elevation[i]*65536+elevation[i+1]*256+elevation[i+2];
    if(n===8388608)return 34;if(n>8388608)n-=16777216;return 38+n*.01;
  }
  async function mosaic(spec,far=false){
    const {z,x,y,side}=spec;
    try{
      const day=await loadMapTexture(loader,far?'/assets/tokyo-aerial-12.webp':'/assets/tokyo-day-'+z+'.webp',controller.signal);
      const night=far?null:await loadMapTexture(loader,'/assets/tokyo-night-'+z+'.webp',controller.signal);
      if(disposed){day.dispose();night?.dispose();return}
      for(const t of [day,night])if(t){t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=quality.anisotropy}
      const n=far?48:96,pos=[],uv=[],idx=[];
      for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
        const u=i/n,v=j/n,tx=x+u*side,ty=y+v*side,p=ecef(tileLat(ty,z),tileLon(tx,z),height(tx,ty,z)-(far?4:z===14?2:.5)).applyMatrix4(matrix);
        pos.push(p.x,p.y,p.z);uv.push(u,1-v);
        if(i<n&&j<n){const k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}
      }
      const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);
      const mat=new THREE.MeshBasicMaterial({map:day});
      mat.onBeforeCompile=shader=>{
        shader.uniforms.daylight=light.daylightUniform;
        if(night)shader.uniforms.nightAtlas={value:night};
        shader.fragmentShader='uniform float daylight;\n'+(night?'uniform sampler2D nightAtlas;\n':'')+shader.fragmentShader;
        shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',night?
          'outgoingLight=mix(texture2D(nightAtlas,vMapUv).rgb,outgoingLight,daylight);\n#include <opaque_fragment>':
          'outgoingLight=mix(outgoingLight*.08+vec3(.009,.011,.016),outgoingLight,daylight);\n#include <opaque_fragment>');
      };
      mat.customProgramCacheKey=()=>night?'tokyo-survey-atlas':'tokyo-survey-far';mat.userData.night=night;
      const mesh=new THREE.Mesh(geo,mat);mesh.name='Tokyo aerial '+z;arrival?.watch(mesh,'ground',undefined,z);terrain.add(mesh);ground++;report();
    }catch(e){if(!disposed){arrival?.fail();groundFailed++;console.warn('Tokyo atlas',e);report()}}
  }
  void dem().then(()=>{if(!disposed){void mosaic({z:12,x:3636,y:1612,side:3},true);for(const spec of atlases)void mosaic(spec)}});
  let last=-Infinity;
  return {
    get nearPending(){return !skyline.root||skyline.loadingTiles.size>0},
    resize(){tiles.setResolutionFromRenderer(camera,renderer);skyline.setResolutionFromRenderer(camera,renderer);last=-Infinity},
    setView(){},
    update(){const now=performance.now();if(disposed||now-last<(mobile?120:65))return;last=now;for(const c of overview){c.position.copy(camera.position);c.updateMatrixWorld()}tiles.update();skyline.update();const visibleDistricts=new Set(visible.values());for(const [id,m] of fallbacks)m.visible=!visibleDistricts.has(id)&&!localDistricts.has(id)},
    dispose(){disposed=true;controller.abort();tiles.dispose();skyline.dispose();draco.dispose();terrain.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.image?.close?.();o.material.map?.dispose();o.material.userData.night?.dispose();o.material.dispose()}});terrain.removeFromParent();local.traverse(o=>{if(o.isMesh)o.geometry.dispose()});packedMaterial.dispose();local.removeFromParent();tiles.group.removeFromParent();skyline.group.removeFromParent()},
    get stats(){return {loaded:loaded+coarseLoaded,failed,ground,groundFailed}}
  };
}
