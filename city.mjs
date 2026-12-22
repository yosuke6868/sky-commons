import {pendingOsakaView,configureOsakaCoverage} from './tower-transition.mjs';
import {loadMapTexture} from './warm-map-assets.mjs';
import {fetchAsset,retryTilePlugin} from './asset-fetch.mjs';
import {OsakaDownloadQueue} from './osaka-download-queue.mjs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {TilesRenderer} from '3d-tiles-renderer/three';
import {QUALITY,osakaLight} from './graphics.mjs';
import {earthToLocal,ecef,SITE,tileX,tileY,tileLat,tileLon} from './geo.mjs';
import {createNorthwestLandmark,LANDMARK} from './northwest-landmark.mjs';
import {NIGHT_BUILDINGS_GLSL,NIGHT_ATLAS_GLSL,atlasUv} from './night-city.mjs';
import nightSpecs from './assets/osaka-night-atlas.json';
import overviewCache from './assets/night-overview/index.json';

const entryIndex=typeof __OSAKA_ENTRY_INDEX__==='undefined'?{}:__OSAKA_ENTRY_INDEX__;
export const osakaEntryAssets=Object.values(entryIndex);
const GSI='https://cyberjapandata.gsi.go.jp/xyz';
const matrix=earthToLocal();
function point(x,y,z,h){return ecef(tileLat(y,z),tileLon(x,z),h).applyMatrix4(matrix)}
function patchMaterial(material,light,hasBatch,northwest){
  if(material.userData.osaka)return;
  material.userData.osaka=true;
  const facade=!material.map;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vOsaka; varying vec3 vOsakaNormal; varying float vBuilding;\n'+(hasBatch?'attribute float _batchid;\n':'')+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvOsaka=(modelMatrix*vec4(transformed,1.0)).xyz; vOsakaNormal=normalize(mat3(modelMatrix)*normal); vBuilding='+(hasBatch?'_batchid':'0.0')+';');
    shader.uniforms.osakaDaylight=light.daylightUniform||{value:light.daylight};
    shader.uniforms.northwest=northwest;
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>', 'vec3 beforeFog=gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb=mix(beforeFog,gl_FragColor.rgb,osakaDaylight);');
    shader.fragmentShader='uniform float northwest; uniform float osakaDaylight; varying vec3 vOsaka; varying vec3 vOsakaNormal; varying float vBuilding;\n'+NIGHT_BUILDINGS_GLSL+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      // The fictional occupied tower replaces only the overlapping upper portion of the surveyed tower.
      if(abs(vOsaka.x)<100.0 && abs(vOsaka.z)<100.0 && vOsaka.y>-65.0) discard;
      // Blend on world coordinates, never on screen coordinates.
      float nw=northwest*smoothstep(-90.,160.,-vOsaka.x)*smoothstep(-90.,160.,-vOsaka.z);
      ${facade?`
      // Stable per-feature variations: retain surveyed footprints and roof heights.
      float buildingSeed=fract(sin(vBuilding*19.297+7.93)*43758.5453);
      float type=fract(buildingSeed*7.731);
      vec3 palette=mix(vec3(.38,.43,.47),vec3(.94,.86,.72),buildingSeed);
      if(type<.23)palette=mix(vec3(.23,.32,.37),vec3(.46,.54,.58),buildingSeed);
      if(type>.78)palette=mix(vec3(.42,.29,.22),vec3(.79,.68,.56),buildingSeed);
      float grain=fract(sin(dot(floor(vOsaka.xz*3.)+floor(vOsaka.y*3.),vec2(12.9898,78.233)))*43758.5453);
      float grainFade=1.-smoothstep(.1,.8,length(fwidth(vOsaka)));
      vec3 masonry=mix(vec3(.24,.29,.32),vec3(.58,.54,.47),buildingSeed);
      if(type<.23)masonry=mix(vec3(.12,.19,.23),vec3(.32,.40,.44),buildingSeed);
      if(type>.78)masonry=mix(vec3(.25,.18,.14),vec3(.55,.40,.28),buildingSeed);
      diffuseColor.rgb*=mix(palette,masonry,nw)*(.92+.12*grain*grainFade);
      if(abs(vOsakaNormal.y)>.65){
        vec2 roof=fract(vOsaka.xz/(2.3+type*4.));
        float seams=1.-smoothstep(.018,.07,min(min(roof.x,1.-roof.x),min(roof.y,1.-roof.y)));
        diffuseColor.rgb*=mix(vec3(.56,.60,.61),vec3(.29,.31,.32),type)*mix(1.,.76,seams*grainFade);
        diffuseColor.rgb*=mix(1.,.68+.23*buildingSeed,nw);
      }
      if(abs(vOsakaNormal.y)<.42){
        float u=abs(vOsakaNormal.x)>abs(vOsakaNormal.z)?vOsaka.z:vOsaka.x;
        float bay=mix(2.05,4.6,buildingSeed), storey=mix(2.75,4.2,type);
        vec2 coord=vec2(u/bay,(vOsaka.y+350.)/storey);
        vec2 grid=fract(coord), aa=max(fwidth(coord),vec2(.003));
        float edge=type<.23?.08:.21, top=type<.23?.91:.77;
        float w=smoothstep(edge-aa.x,edge+aa.x,grid.x)*(1.-smoothstep(1.-edge-aa.x,1.-edge+aa.x,grid.x));
        w*=smoothstep(.24-aa.y,.24+aa.y,grid.y)*(1.-smoothstep(top-aa.y,top+aa.y,grid.y));
        float rnd=fract(sin(dot(floor(coord)+vBuilding,vec2(12.9898,78.233)))*43758.5453);
        float mullion=1.-smoothstep(.018,.045,abs(grid.x-.5));
        vec3 glass=mix(vec3(.075,.12,.15),vec3(.26,.38,.48),rnd)*(.75+.25*abs(vOsakaNormal.z));
        glass=mix(glass,vec3(.34,.33,.30),mullion*step(.66,type)*.7);
        float lintel=smoothstep(.88,.95,grid.y)*(1.-smoothstep(.12,.65,aa.y));
        diffuseColor.rgb*=1.-lintel*.19;
        w=mix(w,mix(.27,.59,1.-step(.23,type)),smoothstep(.12,.50,max(aa.x,aa.y)));
        float recess=smoothstep(.045,.12,min(grid.x,1.-grid.x))*smoothstep(.035,.12,abs(grid.y-.24));
        glass*=mix(1.,.65+.35*recess,nw);
        diffuseColor.rgb=mix(diffuseColor.rgb,glass,w*mix(.88,.97,nw));
        float occupied=step(.69,rnd);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.88,.62,.35),w*occupied*(1.-osakaDaylight)*.65);
      }`:''}
    `);

  };
  // Atmospheric perspective uses real distance, and fades building and ground to the same horizon.
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    compile(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 surfaceNormal=normalize(vOsakaNormal);
      float sunlight=max(0.,dot(surfaceNormal,normalize(vec3(-.72,.48,.50))));
      vec3 cityDay=diffuseColor.rgb*(.43+.53*sunlight)*vec3(.96,1.,1.04);
      outgoingLight=mix(outgoingLight,cityDay,nw*osakaDaylight);
      float haze=nw*smoothstep(1000.,11500.,length(cameraPosition-vOsaka))*.86*osakaDaylight;
      outgoingLight=mix(outgoingLight,vec3(.31,.40,.48),haze);
      // At night ALL survey meshes, including unlit GLTF, use the same dark
      // facade / roof and sparse illuminated-window model, on every floor.
      vec3 night=nightHaze(nightBuildingRadiance(vOsaka,diffuseColor.rgb,vBuilding),vOsaka);
      outgoingLight=mix(night,outgoingLight,osakaDaylight);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=> (facade?'osaka-untextured-night4':'osaka-textured-night4')+(hasBatch?'-batch':'');
  if(facade&&material.color){material.color.setHex(0xe2e0da);material.roughness=.83;material.metalness=0;material.envMapIntensity=.26;}
  material.fog=true; // fade scene fog with daylight; night has independent atmospheric haze.
  material.needsUpdate=true;
}
async function image(url,signal){const r=await fetchAsset(url,{mode:'cors',signal});if(!r.ok)throw Error('image '+r.status);return createImageBitmap(await r.blob())}
function demTile(demCache,signal,x,y,z=13){
  const key=z+':'+x+':'+y;
  if(!demCache.has(key))demCache.set(key,(async()=>{
    try{
      const bmp=await image(`${GSI}/dem_png/${z}/${x}/${y}.png`,signal);
      const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0,256,256);bmp.close();return ctx.getImageData(0,0,256,256).data;
    }catch{demCache.delete(key);return null}
  })());
  return demCache.get(key);
}
// Locally bundled, geographically aligned night radiance. The broad atlas
// covers the metro area even before any remote survey/terrain tiles arrive.
function createNightAtlas(scene,light,onError,signal){
  let disposed=false;
  const [far,near,detail]=nightSpecs;
  const reference={z:near.z,x:near.x,y:near.y,side:1};
  const placeholder=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
  placeholder.needsUpdate=true;
  const rect=spec=>{
    const [x,y]=atlasUv(spec.x,spec.y,spec.z,reference);
    const size=spec.side*2**(reference.z-spec.z);
    return new THREE.Vector4(x,y,1/size,1/size);
  };
  const uniforms={
    nightFar:{value:placeholder},nightNear:{value:placeholder},nightDetail:{value:placeholder},
    farRect:{value:rect(far)},nearRect:{value:rect(near)},detailRect:{value:rect(detail)},
    nightFarReady:{value:0},nightNearReady:{value:0},nightDetailReady:{value:0}
  };
  const atlas={reference,uniforms,get ready(){return !!uniforms.nightFarReady.value&&!!uniforms.nightNearReady.value&&!!uniforms.nightDetailReady.value}};

  const loader=new THREE.TextureLoader();
  for(const [spec,key] of [[far,'nightFar'],[near,'nightNear'],[detail,'nightDetail']]){
    loadMapTexture(loader,'/assets/osaka-night-'+spec.z+'.webp',signal).then(tex=>{
      if(disposed){tex.dispose();return}
      tex.flipY=false;tex.colorSpace=THREE.SRGBColorSpace;
      tex.anisotropy=4;tex.needsUpdate=true;
      uniforms[key].value=tex;uniforms[key+'Ready'].value=1;
    },()=>{if(!disposed&&key!=='nightFar'&&light.daylight<.5)onError()});
  }
  // Tessellated ellipsoid surface at 15 m datum below the detailed terrain:
  // no screen-space panorama and no flat horizon cut or hole on tile failure.
  const segments=60,pos=[],mercator=[],indices=[];
  for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
    const x=far.x+i/segments*far.side,y=far.y+j/segments*far.side;
    const p=point(x,y,far.z,20);
    pos.push(p.x,p.y,p.z);mercator.push(...atlasUv(x,y,far.z,reference));
    if(i<segments&&j<segments){const k=j*(segments+1)+i;indices.push(k,k+segments+1,k+1,k+1,k+segments+1,k+segments+2)}
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('nightMercator',new THREE.Float32BufferAttribute(mercator,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new THREE.MeshBasicMaterial({color:0x72838a,fog:false});
  installTerrainNight(material,light,{value:0},atlas,1,true);
  const mesh=new THREE.Mesh(geometry,material);mesh.name='Osaka metro night radiance';mesh.visible=light.night>.05;atlas.mesh=mesh;scene.add(mesh);
  atlas.dispose=()=>{disposed=true;for(const key of ['nightFar','nightNear','nightDetail'])uniforms[key].value.dispose();placeholder.dispose();mesh.geometry.dispose();mesh.material.dispose();mesh.removeFromParent()};
  return atlas;
}

// Real, bundled broad daytime aerial mosaic below the detailed terrain.
// Keeps an identifiable ground surface while the network tiles load or fail.
function createDayOverview(scene,light,onError,signal){
  let disposed=false;const n=48,z=12,x=3587,y=1625,side=6,pos=[],uv=[],idx=[];
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const u=i/n,v=j/n,p=point(x+u*side,y+v*side,z,19);
    pos.push(p.x,p.y,p.z);uv.push(u,1-v);
    if(i<n&&j<n){const k=j*(n+1)+i;idx.push(k,k+n+1,k+1,k+1,k+n+1,k+n+2)}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  const mat=new THREE.MeshBasicMaterial({color:0xffffff,fog:false});const mesh=new THREE.Mesh(geo,mat);mesh.name='GSI Osaka day overview';mesh.visible=false;scene.add(mesh);
  let ready=false;
  loadMapTexture(new THREE.TextureLoader(),'/assets/osaka-day-overview-12.webp',signal).then(tex=>{
    if(disposed){tex.dispose();return}tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;mat.map=tex;mat.needsUpdate=true;ready=true;
  },()=>{if(!disposed&&light.daylight>=.5)onError()});
  return {mesh,update(light){mesh.visible=ready&&light.daylight>=.5},get ready(){return ready},dispose(){disposed=true;mat.map?.dispose();mat.dispose();geo.dispose();mesh.removeFromParent()}};
}

function installTerrainNight(material,light,northwest,atlas,gain,fallback=false){
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,atlas.uniforms,{northwest,tileGain:{value:gain},daylight:light.daylightUniform||{value:light.daylight}});
    shader.vertexShader='attribute vec2 nightMercator; varying vec2 vNightMercator; varying vec3 vTerrain;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvTerrain=(modelMatrix*vec4(transformed,1.)).xyz; vNightMercator=nightMercator;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>', 'vec3 beforeFog=gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb=mix(beforeFog,gl_FragColor.rgb,daylight);');
    shader.fragmentShader='varying vec3 vTerrain; uniform float northwest,tileGain,daylight;\n'+NIGHT_ATLAS_GLSL+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float nw=northwest*smoothstep(-90.,160.,-vTerrain.x)*smoothstep(-90.,160.,-vTerrain.z);
      vec3 day=outgoingLight*mix(1.,tileGain,nw*daylight);
      float haze=nw*smoothstep(900.,11500.,length(cameraPosition-vTerrain))*.90*daylight;
      day=mix(day,vec3(.31,.40,.48),haze);
      vec4 mapped=nightSample();
      vec3 night=mapped.rgb;
      ${fallback?'':`
      // Detailed photo preserves actual roofs and vegetation below the road
      // radiance field. Aerial-derived light remains available until the atlas loads.
      vec3 aerial=texture2D(map,vMapUv).rgb;
      float lum=dot(aerial,vec3(.2126,.7152,.0722));
      vec3 proxy=aerial*.09+vec3(.008,.010,.014);
      night=mix(proxy,night,mapped.a);
      night*=mix(.81,1.18,smoothstep(.012,.29,lum));
      `}
      float d=length(cameraPosition-vTerrain);
      night=mix(night,vec3(.035,.030,.039),smoothstep(2500.,28000.,d)*.72);
      outgoingLight=mix(night,day,daylight);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=>fallback?'night-atlas-fallback4':'osaka-terrain-night4';
  material.fog=!fallback;
  material.needsUpdate=true;
}

async function groundTile(group,x,y,z,quality,light,northwest,nightAtlas,demCache,signal){
  const segments=12,positions=[],uv=[],mercator=[],indices=[],demZ=Math.min(z,13),factor=2**(z-demZ);
  const px=Math.floor(x/factor),py=Math.floor(y/factor);
  let photo=await image(`${GSI}/seamlessphoto/${z}/${x}/${y}.jpg`,signal).catch(()=>null),sourceFactor=1;
  if(!photo&&z<=13){sourceFactor=2;photo=await image(`${GSI}/seamlessphoto/${z-1}/${Math.floor(x/2)}/${Math.floor(y/2)}.jpg`,signal).catch(()=>null);}
  if(!photo)return null;
  const pixels=await demTile(demCache,signal,px,py,demZ);
  if(signal.aborted){photo.close();return null}
  function height(u,v){
    if(!pixels)return 38;
    const U=((x+u)/factor-px)*255,V=((y+v)/factor-py)*255;
    const i=(Math.max(0,Math.min(255,Math.round(V)))*256+Math.max(0,Math.min(255,Math.round(U))))*4;
    let n=pixels[i]*65536+pixels[i+1]*256+pixels[i+2];if(n===8388608)return 38;if(n>8388608)n-=16777216;return 38+n*.01;
  }
  for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
    const u=i/segments,v=j/segments,p=point(x+u,y+v,z,height(u,v)-1);
    positions.push(p.x,p.y,p.z);mercator.push(...atlasUv(x+u,y+v,z,nightAtlas.reference));uv.push(((x%sourceFactor)+u)/sourceFactor,1-((y%sourceFactor)+v)/sourceFactor);
    if(i<segments&&j<segments){const k=j*(segments+1)+i;indices.push(k,k+segments+1,k+1,k+1,k+segments+1,k+segments+2)}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('nightMercator',new THREE.Float32BufferAttribute(mercator,2));geo.setIndex(indices);geo.computeVertexNormals();
  const tex=new THREE.Texture(photo);tex.flipY=false; // ImageBitmap is uploaded with its original top-down orientation.
  // Texture coordinates use GL bottom-up; invert the V coordinate explicitly for ImageBitmap.
  const uvs=geo.attributes.uv;for(let i=0;i<uvs.count;i++)uvs.setY(i,1-uvs.getY(i));
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=quality.anisotropy;tex.needsUpdate=true;
  // Estimate a bounded exposure correction from actual pixels, not a baked panorama.
  const c=document.createElement('canvas');c.width=c.height=16;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(photo,0,0,16,16);
  const data=ctx.getImageData(0,0,16,16).data;
  let sum=0;for(let i=0;i<data.length;i+=4)sum+=(data[i]*.2126+data[i+1]*.7152+data[i+2]*.0722)/255;
  const gain=THREE.MathUtils.clamp(.49/Math.max(.15,sum/256),.82,1.18);
  const material=new THREE.MeshBasicMaterial({map:tex,color:0xe2dfd7});
  installTerrainNight(material,light,northwest,nightAtlas,gain);

  const mesh=new THREE.Mesh(geo,material);mesh.userData.tileId=x+":"+y+":"+z;group.add(mesh);return mesh;
}
export function createOsakaCity(scene,camera,renderer,{arrival,onStatus=()=>{},quality=QUALITY.medium,light=osakaLight(new Date(),'day')}={}){
  let disposed=false;
  const controller=new AbortController(),demCache=new Map();
  const northwest={value:0};
  const mobile=quality===QUALITY.low||quality.name==='low';
  const tiles=new TilesRenderer(mobile?'/assets/osaka-mobile-tiles.json':'/assets/osaka-near-tiles.json');tiles.group.name='PLATEAU Osaka 2024';tiles.group.applyMatrix4(matrix);scene.add(tiles.group);
  const downloadQueue=new OsakaDownloadQueue(entryIndex);
  downloadQueue.priorityCallback=tiles.downloadQueue.priorityCallback;
  tiles.downloadQueue=downloadQueue;
  const entryTiles=new AbortController();
  let preparing=!!arrival;
  const missing=new Set();
  arrival?.revealed.then(()=>{preparing=false;missing.clear();if(!disposed)syncCoverage()});
  tiles.registerPlugin(retryTilePlugin(url=>preparing&&url.endsWith('.b3dm')&&
    pendingOsakaView(tiles,tiles.loadingTiles,url),entryTiles.signal,entryIndex,bytes=>arrival?.noteRequiredProgress(bytes)));
  tiles.registerPlugin({name:'LOCAL_NIGHT_OVERVIEW',preprocessURL(url){return light.night>.5&&overviewCache[url]?new URL(overviewCache[url],location.origin).href:url}});
  const draco=new DRACOLoader(tiles.manager).setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/').setWorkerLimit(2);
  const gltf=new GLTFLoader(tiles.manager).setDRACOLoader(draco);
  // PLATEAU 2024 b3dm uses the legacy CESIUM_RTC extension rather than a feature-table RTC_CENTER.
  gltf.register(parser=>({name:'CESIUM_RTC',afterRoot(result){
    const center=parser.json.extensions?.CESIUM_RTC?.center;
    if(center)result.scene.position.add(new THREE.Vector3(...center));
  }}));
  tiles.manager.addHandler(/\.(gltf|glb)$/i,gltf);
  function prepareModel(model){
    model.traverse(o=>{
      if(!o.isMesh)return;
      for(const material of Array.isArray(o.material)?o.material:[o.material]){
        if(material)patchMaterial(material,light,!!o.geometry?.attributes._batchid,northwest);
      }
    });
  }
  const skylineModels=new Map();
  const districtOf=uri=>String(uri).match(/271(?:03|04|06|07|23|27|28)_[a-z-]+-ku/)?.[0];
  // The actual coarse outer skyline is independent of slow near-detail traversal.
  // Only use a district fallback until the main renderer has visible survey
  // content for that district. Never superimpose coarse and detailed buildings.
  const skyline=new TilesRenderer('/assets/night-overview/skyline.json');
  skyline.downloadQueue=downloadQueue;
  if(skyline){
    skyline.group.name='PLATEAU distant skyline fallback';skyline.group.applyMatrix4(matrix);scene.add(skyline.group);
    skyline.manager.addHandler(/\.(gltf|glb)$/i,gltf);
    skyline.setCamera(camera);skyline.setResolutionFromRenderer(camera,renderer);
    skyline.errorTarget=100;skyline.registerPlugin(retryTilePlugin());skyline.loadAncestors=false;skyline.loadSiblings=true;
    skyline.addEventListener('load-model',({scene:model,tile,url})=>{
      const id=districtOf(url)||districtOf(tile?.content?.uri);
      if(!id)return;
      prepareModel(model);
      skylineModels.set(id,model);report();
    });
    skyline.addEventListener('dispose-model',({scene:model})=>{for(const [id,m] of skylineModels)if(m===model)skylineModels.delete(id)});
  }
  tiles.setCamera(camera);tiles.setResolutionFromRenderer(camera,renderer);tiles.errorTarget=quality.tiles;
  // The built-in distance-priority path requests selected near ground leaves
  // before high-error, sparse ancestor meshes in distant districts.
  tiles.loadAncestors=false;tiles.loadSiblings=!mobile&&!preparing;
  tiles.errorFalloff=mobile?18:3;tiles.errorFalloffDensity=mobile?.00015:.000065;
  // Coarse all-direction coverage prevents a completely empty skyline when changing view.
  const overview=[];
  for(let i=0;i<4;i++){
    const c=new THREE.PerspectiveCamera(100,1,1,18000);c.rotation.order='YXZ';c.rotation.set(-.40,i*Math.PI/2,0);
    overview.push(c);
  }
  tiles.downloadQueue.maxJobsPerOrigin=mobile?(light.night>.5?6:4):quality.name==='high'?10:6;tiles.parseQueue.maxJobs=mobile?1:quality.name==='high'?3:2;tiles.lruCache.minBytesSize=quality.cache*.6*1024**2;tiles.lruCache.maxBytesSize=quality.cache*1024**2;
  const nwCamera=new THREE.PerspectiveCamera(104,1,1,18000);
  nwCamera.rotation.order='YXZ';nwCamera.rotation.set(-.40,.75,0);
  let focused=false;
  // Start with the actual player's camera only. Auxiliary cameras resume at
  // the original quality immediately after the entry draw is confirmed.
  function syncCoverage(){
    configureOsakaCoverage(tiles,{overview,nwCamera,quality,mobile,focused,preparing});
  }
  syncCoverage();
  const priorityScore=tile=>{
    const r=tile?.boundingVolume?.region;
    if(!r)return 0;
    const east=((r[0]+r[2])/2-SITE.lon*Math.PI/180)*6378137*Math.cos(SITE.lat*Math.PI/180);
    const north=((r[1]+r[3])/2-SITE.lat*Math.PI/180)*6378137;
    const radius=Math.hypot(east,north),along=(-east+north)*Math.SQRT1_2,across=Math.abs(east+north)*Math.SQRT1_2;
    if(!(along>0&&across<along*1.35+400&&radius<12000))return 0;
    const uri=String(tile.content?.uri);
    const coarse=light.night>.5&&(uri.endsWith('.json')||uri.includes('/assets/night-overview/'));
    return (coarse?4:2)+1/(1+radius/1000);
  };
  for(const queue of [tiles.downloadQueue,tiles.parseQueue]){
    const original=queue.priorityCallback;
    queue.priorityCallback=(a,b)=>focused?priorityScore(a)-priorityScore(b)||original?.(a,b)||0:original?.(a,b)||0;
  }
  function focus(next){
    if(next===focused)return;focused=next;
    if(next){
      // Keep the player's detail settings while staging auxiliary cameras.
      tiles.errorTarget=mobile?(light.night>.5?18:7):Math.min(quality.tiles,4);
      tiles.errorFalloff=mobile?(light.night>.5?18:6):3;
      tiles.lruCache.maxBytesSize=Math.max(quality.cache,mobile?192:quality.cache)*1024**2;
    }else{
      tiles.errorTarget=quality.tiles;tiles.errorFalloff=mobile?18:3;
      tiles.lruCache.maxBytesSize=quality.cache*1024**2;
    }
    syncCoverage();
  }
  const visibleModels=new Set(),residentModels=new Set();
  const landmark=createNorthwestLandmark(light);scene.add(landmark);
  tiles.addEventListener('tile-visibility-change',e=>{const id=e.tile?.content?.uri??e.scene?.uuid;if(e.visible)visibleModels.add(id);else visibleModels.delete(id)});
  tiles.addEventListener('dispose-model',e=>{const id=e.tile?.content?.uri??e.scene?.uuid;residentModels.delete(id);visibleModels.delete(id)});
  let loaded=0,failed=0,ground=0,groundFailed=0;
  const report=()=>{if(!disposed)onStatus({loaded:loaded+skylineModels.size,failed,ground,groundFailed})};
  tiles.addEventListener('load-model',({scene:model,tile,url})=>{
    missing.delete(tile);
    residentModels.add(tile?.content?.uri??model.uuid);
    // Exclude distant skyline and only count survey leaves near the deck.
    const r=tile?.boundingVolume?.region;
    if(arrival&&r){
      const dx=((r[0]+r[2])/2-SITE.lon*Math.PI/180)*6378137*Math.cos(SITE.lat*Math.PI/180);
      const dz=((r[1]+r[3])/2-SITE.lat*Math.PI/180)*6378137;
      if(Math.hypot(dx,dz)<1500)model.traverse(o=>{
        if(o.isMesh)arrival.watch(o,'buildings',undefined,model);
      });
    }
    model.userData.sourceTile=url;prepareModel(model);loaded++;report()});
  // Failed tiles leave loadingTiles. Check them against the current view
  // as well, since location consent can change the entry camera.
  tiles.addEventListener('load-error',({tile})=>{
    if(preparing&&tile?.content?.uri?.endsWith('.b3dm'))missing.add(tile);
    failed++;report();
  });
  const terrain=new THREE.Group();terrain.name='GSI aerial terrain';scene.add(terrain);
  const groundError=()=>arrival?.fail();
  const nightAtlas=createNightAtlas(scene,light,groundError,controller.signal),dayOverview=createDayOverview(scene,light,groundError,controller.signal);
  // The travel overlay can skip initial GPU draws. Tile selection still needs
  // the ECEF-to-local transform before its very first update.
  tiles.group.updateMatrixWorld(true);
  skyline.group.updateMatrixWorld(true);
  arrival?.watch(dayOverview.mesh,'ground',()=>light.daylight>=.5&&dayOverview.ready);
  arrival?.watch(nightAtlas.mesh,'ground',()=>light.daylight<.5&&!!nightAtlas.uniforms.nightNearReady.value&&!!nightAtlas.uniforms.nightDetailReady.value);
  // Non-overlapping quadtree. Parent imagery remains visible until every sibling
  // has arrived; avoids coplanar overlap and holes under partial tile failures.
  const jobs=[],baseZ=12,radius=quality.name==='high'?3:2,maximum=mobile?16:quality.name==='high'?18:17;
  const terrainBudget=mobile?55:quality.name==='high'?195:100;
  let reservedLeaves=(radius*2+1)**2;
  const cx=Math.floor(tileX(SITE.lon,baseZ)),cy=Math.floor(tileY(SITE.lat,baseZ));
  const distance=(x,y,z)=>Math.hypot(x+.5-tileX(SITE.lon,z),y+.5-tileY(SITE.lat,z))/2**(z-baseZ);
  function refine(x,y,z){
    if(z>=maximum)return false;
    const px=tileX(SITE.lon,z),py=tileY(SITE.lat,z);
    const d=Math.hypot(Math.max(x-px,px-x-1,0),Math.max(y-py,py-y-1,0));
    return d<({12:quality.name==='high'?1.6:.75,13:1.1,14:.95,15:.95,16:.8,17:.55}[z]||0);
  }
  function enqueueChildren(parent){
    if(!refine(parent.x,parent.y,parent.z)||reservedLeaves+3>terrainBudget)return;
    reservedLeaves+=3;
    const siblingSet={parent,children:[],done:0};
    for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++){
      const node={x:parent.x*2+dx,y:parent.y*2+dy,z:parent.z+1,set:siblingSet};siblingSet.children.push(node);jobs.push(node);
    }
  }
  for(let dx=-radius;dx<=radius;dx++)for(let dy=-radius;dy<=radius;dy++)jobs.push({x:cx+dx,y:cy+dy,z:baseZ});
  function removeMesh(mesh){if(!mesh)return;terrain.remove(mesh);mesh.geometry.dispose();mesh.material.map.image.close?.();mesh.material.map.dispose();mesh.material.dispose();}
  async function run(){
    while(!disposed&&jobs.length){
      jobs.sort((a,b)=>distance(a.x,a.y,a.z)-distance(b.x,b.y,b.z));const node=jobs.shift();
      try{node.mesh=await groundTile(terrain,node.x,node.y,node.z,quality,light,northwest,nightAtlas,demCache,controller.signal);}catch{}
      if(disposed){removeMesh(node.mesh);return}
      if(node.mesh){
        ground++;node.mesh.visible=!node.set;
        if(distance(node.x,node.y,node.z)<1)arrival?.watch(node.mesh,'detail');
      }else groundFailed++;
      if(node.set){
        const set=node.set;set.done++;
        if(set.done===4){
          if(set.children.every(c=>c.mesh)){
            removeMesh(set.parent.mesh);
            for(const child of set.children){child.mesh.visible=true;enqueueChildren(child);}
          }else {reservedLeaves-=3;for(const child of set.children)removeMesh(child.mesh);}
        }
      }else if(node.mesh)enqueueChildren(node);
      report();
    }
  }
  for(let i=0;i<(mobile?3:quality.name==='high'?6:4);i++)run();
  let lastUpdate=-Infinity;return {
    cancelEntryTiles(){entryTiles.abort()},
    get nearPending(){return pendingOsakaView(tiles)||pendingOsakaView(tiles,missing)},
    setView(floor,x,z){northwest.value=floor===60?THREE.MathUtils.smoothstep(-x,0,8)*THREE.MathUtils.smoothstep(-z,0,6):0;focus((northwest.value>.65||floor===61&&light.night>.5)&&Math.cos(camera.rotation.y-.75)>.18);landmark.visible=(northwest.value>.65||floor===61)&&[...visibleModels].some(id=>String(id).includes(LANDMARK.sourceTile))},resize(){tiles.setResolutionFromRenderer(camera,renderer);skyline?.setResolutionFromRenderer(camera,renderer);lastUpdate=-Infinity},update(){const now=performance.now();if(now-lastUpdate<(mobile?120:65))return;lastUpdate=now;nightAtlas.mesh.visible=light.night>.05;dayOverview.update(light);landmark.userData.updateLight?.();camera.updateMatrixWorld();for(const c of overview){c.position.copy(camera.position);c.updateMatrixWorld()}nwCamera.position.copy(camera.position);nwCamera.updateMatrixWorld();tiles.update();
      if(missing.size&&pendingOsakaView(tiles,missing))arrival.fail();
      if(skyline){skyline.group.visible=true;skyline.update();const visibleDistricts=new Set([...visibleModels].map(districtOf));for(const [district,model] of skylineModels)model.visible=!visibleDistricts.has(district)}},dispose(){disposed=true;controller.abort();demCache.clear();jobs.length=0;tiles.dispose();skyline.dispose();draco.dispose();for(const mesh of [...terrain.children])removeMesh(mesh);nightAtlas.dispose();dayOverview.dispose();tiles.group.removeFromParent();skyline.group.removeFromParent();terrain.removeFromParent()},get stats(){return {loaded:loaded+skylineModels.size,failed,ground,groundFailed,nightAtlas:nightAtlas.ready,dayOverview:dayOverview.ready,skylineModels:skylineModels.size,skylineShown:[...skylineModels].filter(([,m])=>m.parent&&m.visible).map(([id])=>id),focused,resident:[...residentModels].sort(),visible:[...visibleModels].sort(),landmark:landmark.visible}}};
}
export {createTokyoCity} from './tokyo-city.mjs';
export {createRegionalCity} from './region-city.mjs';
