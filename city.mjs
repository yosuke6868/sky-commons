import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {TilesRenderer} from '3d-tiles-renderer/three';
import {QUALITY,osakaLight} from './graphics.mjs';
import {earthToLocal,ecef,SITE,tileX,tileY,tileLat,tileLon} from './geo.mjs';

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
    shader.uniforms.osakaDaylight={value:light.daylight};
    shader.uniforms.northwest=northwest;
    shader.fragmentShader='uniform float northwest; uniform float osakaDaylight; varying vec3 vOsaka; varying vec3 vOsakaNormal; varying float vBuilding;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      // The fictional occupied tower replaces only the overlapping upper portion of the surveyed tower.
      if(abs(vOsaka.x)<100.0 && abs(vOsaka.z)<100.0 && vOsaka.y>-65.0) discard;
      // Blend on world coordinates, never on screen coordinates.
      float nw=northwest*smoothstep(0.,450.,-vOsaka.x)*smoothstep(0.,450.,-vOsaka.z);
      ${facade?`
      // Stable per-feature variations: retain surveyed footprints and roof heights.
      float buildingSeed=fract(sin(vBuilding*19.297+7.93)*43758.5453);
      float type=fract(buildingSeed*7.731);
      vec3 palette=mix(vec3(.38,.43,.47),vec3(.94,.86,.72),buildingSeed);
      if(type<.23)palette=mix(vec3(.23,.32,.37),vec3(.46,.54,.58),buildingSeed);
      if(type>.78)palette=mix(vec3(.42,.29,.22),vec3(.79,.68,.56),buildingSeed);
      float grain=fract(sin(dot(floor(vOsaka.xz*3.)+floor(vOsaka.y*3.),vec2(12.9898,78.233)))*43758.5453);
      float grainFade=1.-smoothstep(.1,.8,length(fwidth(vOsaka)));
      vec3 masonry=mix(vec3(.31,.35,.37),vec3(.77,.70,.60),buildingSeed);
      if(type<.23)masonry=mix(vec3(.18,.25,.28),vec3(.35,.45,.48),buildingSeed);
      if(type>.78)masonry=mix(vec3(.33,.24,.19),vec3(.65,.49,.38),buildingSeed);
      diffuseColor.rgb*=mix(palette,masonry,nw)*(.92+.12*grain*grainFade);
      if(abs(vOsakaNormal.y)>.65){
        vec2 roof=fract(vOsaka.xz/(2.3+type*4.));
        float seams=1.-smoothstep(.018,.07,min(min(roof.x,1.-roof.x),min(roof.y,1.-roof.y)));
        diffuseColor.rgb*=mix(vec3(.56,.60,.61),vec3(.29,.31,.32),type)*mix(1.,.76,seams*grainFade);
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
    if(facade && shader.fragmentShader.includes('#include <emissivemap_fragment>')) shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      if(abs(vOsakaNormal.y)<.42){
        float b=fract(sin(vBuilding*19.297+7.93)*43758.5453),type=fract(b*7.731);
        float u=abs(vOsakaNormal.x)>abs(vOsakaNormal.z)?vOsaka.z:vOsaka.x;
        vec2 coord=vec2(u/mix(2.05,4.6,b),(vOsaka.y+350.)/mix(2.75,4.2,type));
        vec2 grid=fract(coord);float e=type<.23?.08:.21,t=type<.23?.91:.77;
        float win=step(e,grid.x)*step(grid.x,1.-e)*step(.24,grid.y)*step(grid.y,t);
        float seed=fract(sin(dot(floor(coord)+vBuilding,vec2(12.9898,78.233)))*43758.5453);
        float detail=1.-smoothstep(.15,.65,max(fwidth(coord.x),fwidth(coord.y)));
        vec3 lamp=mix(vec3(1.,.55,.22),vec3(.66,.81,1.),step(.85,seed));
        totalEmissiveRadiance+=lamp*mix(.095,win*step(.69,seed),detail)*(1.-osakaDaylight)*1.25;
      }
    `);
  };
  // Atmospheric perspective uses real distance, and fades building and ground to the same horizon.
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    compile(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float haze=nw*smoothstep(1300.,14500.,length(cameraPosition-vOsaka))*mix(.16,.66,osakaDaylight);
      outgoingLight=mix(outgoingLight,mix(vec3(.018,.029,.044),vec3(.31,.40,.48),osakaDaylight),haze);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=> (facade?'osaka-untextured-nw1':'osaka-textured-nw1')+(hasBatch?'-batch':'');
  if(facade&&material.color){material.color.setHex(0xe2e0da);material.roughness=.83;material.metalness=0;material.envMapIntensity=.26;}
  material.needsUpdate=true;
}
async function image(url){const r=await fetch(url,{mode:'cors',signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('image '+r.status);return createImageBitmap(await r.blob())}
const demCache=new Map();
function demTile(x,y,z=13){
  const key=z+':'+x+':'+y;
  if(!demCache.has(key))demCache.set(key,(async()=>{
    try{
      const bmp=await image(`${GSI}/dem_png/${z}/${x}/${y}.png`);
      const c=document.createElement('canvas');c.width=c.height=256;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0,256,256);bmp.close();return ctx.getImageData(0,0,256,256).data;
    }catch{return null}
  })());
  return demCache.get(key);
}
async function groundTile(group,x,y,z,quality,light,northwest){
  const segments=12,positions=[],uv=[],indices=[],demZ=Math.min(z,13),factor=2**(z-demZ);
  const px=Math.floor(x/factor),py=Math.floor(y/factor);
  let photo=await image(`${GSI}/seamlessphoto/${z}/${x}/${y}.jpg`).catch(()=>null),sourceFactor=1;
  if(!photo&&z<=13){sourceFactor=2;photo=await image(`${GSI}/seamlessphoto/${z-1}/${Math.floor(x/2)}/${Math.floor(y/2)}.jpg`).catch(()=>null);}
  if(!photo)return null;
  const pixels=await demTile(px,py,demZ);
  function height(u,v){
    if(!pixels)return 38;
    const U=((x+u)/factor-px)*255,V=((y+v)/factor-py)*255;
    const i=(Math.max(0,Math.min(255,Math.round(V)))*256+Math.max(0,Math.min(255,Math.round(U))))*4;
    let n=pixels[i]*65536+pixels[i+1]*256+pixels[i+2];if(n===8388608)return 38;if(n>8388608)n-=16777216;return 38+n*.01;
  }
  for(let j=0;j<=segments;j++)for(let i=0;i<=segments;i++){
    const u=i/segments,v=j/segments,p=point(x+u,y+v,z,height(u,v)-1);
    positions.push(p.x,p.y,p.z);uv.push(((x%sourceFactor)+u)/sourceFactor,1-((y%sourceFactor)+v)/sourceFactor);
    if(i<segments&&j<segments){const k=j*(segments+1)+i;indices.push(k,k+segments+1,k+1,k+1,k+segments+1,k+segments+2)}
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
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
  const material=new THREE.MeshBasicMaterial({map:tex,color:new THREE.Color(0x293445).lerp(new THREE.Color(0xe2dfd7),light.daylight)});
  material.onBeforeCompile=shader=>{
    shader.uniforms.northwest=northwest;shader.uniforms.tileGain={value:gain};shader.uniforms.daylight={value:light.daylight};
    shader.vertexShader='varying vec3 vTerrain;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvTerrain=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 vTerrain;uniform float northwest,tileGain,daylight;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float nw=northwest*smoothstep(0.,450.,-vTerrain.x)*smoothstep(0.,450.,-vTerrain.z);
      // Aerial and facade share a single distance-based aerial perspective.
      outgoingLight*=mix(1.,tileGain,nw*daylight);
      float haze=nw*smoothstep(1300.,14500.,length(cameraPosition-vTerrain))*mix(.16,.66,daylight);
      outgoingLight=mix(outgoingLight,mix(vec3(.018,.029,.044),vec3(.31,.40,.48),daylight),haze);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=> 'osaka-terrain-nw1';
  const mesh=new THREE.Mesh(geo,material);group.add(mesh);return mesh;
}
export function createOsakaCity(scene,camera,renderer,{onStatus=()=>{},quality=QUALITY.medium,light=osakaLight(new Date(),'day')}={}){
  const northwest={value:0};
  const mobile=quality===QUALITY.low||quality.name==='low';
  const tiles=new TilesRenderer(mobile?'/assets/osaka-mobile-tiles.json':'/assets/osaka-near-tiles.json');tiles.group.name='PLATEAU Osaka 2024';tiles.group.applyMatrix4(matrix);scene.add(tiles.group);
  const draco=new DRACOLoader(tiles.manager).setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/').setWorkerLimit(2);
  const gltf=new GLTFLoader(tiles.manager).setDRACOLoader(draco);
  // PLATEAU 2024 b3dm uses the legacy CESIUM_RTC extension rather than a feature-table RTC_CENTER.
  gltf.register(parser=>({name:'CESIUM_RTC',afterRoot(result){
    const center=parser.json.extensions?.CESIUM_RTC?.center;
    if(center)result.scene.position.add(new THREE.Vector3(...center));
  }}));
  tiles.manager.addHandler(/\.(gltf|glb)$/i,gltf);
  tiles.setCamera(camera);tiles.setResolutionFromRenderer(camera,renderer);tiles.errorTarget=quality.tiles;
  // The built-in distance-priority path requests selected near ground leaves
  // before high-error, sparse ancestor meshes in distant districts.
  tiles.loadAncestors=false;tiles.loadSiblings=!mobile;
  tiles.errorFalloff=mobile?18:3;tiles.errorFalloffDensity=mobile?.00015:.000065;
  // Coarse all-direction coverage prevents a completely empty skyline when changing view.
  const overview=[];
  for(let i=0;i<4;i++){
    const c=new THREE.PerspectiveCamera(100,1,1,18000);c.rotation.order='YXZ';c.rotation.set(-.40,i*Math.PI/2,0);
    tiles.setCamera(c);tiles.setResolution(c,quality.overview,quality.overview);overview.push(c);
  }
  tiles.downloadQueue.maxJobsPerOrigin=mobile?4:quality.name==='high'?10:6;tiles.parseQueue.maxJobs=mobile?1:quality.name==='high'?3:2;tiles.lruCache.minBytesSize=quality.cache*.6*1024**2;tiles.lruCache.maxBytesSize=quality.cache*1024**2;
  let loaded=0,failed=0,ground=0,groundFailed=0;
  const report=()=>onStatus({loaded,failed,ground,groundFailed});
  tiles.addEventListener('load-model',({scene:model})=>{model.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)patchMaterial(m,light,!!o.geometry?.attributes._batchid,northwest)});loaded++;report()});
  tiles.addEventListener('load-error',()=>{failed++;report()});
  const terrain=new THREE.Group();terrain.name='GSI aerial terrain';scene.add(terrain);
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
    while(jobs.length){
      jobs.sort((a,b)=>distance(a.x,a.y,a.z)-distance(b.x,b.y,b.z));const node=jobs.shift();
      try{node.mesh=await groundTile(terrain,node.x,node.y,node.z,quality,light,northwest);}catch{}
      if(node.mesh){ground++;node.mesh.visible=!node.set;}else groundFailed++;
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
  let lastUpdate=-Infinity;return {setView(floor,x,z){northwest.value=floor===60?THREE.MathUtils.smoothstep(-x,0,8)*THREE.MathUtils.smoothstep(-z,0,6):0},resize(){tiles.setResolutionFromRenderer(camera,renderer);lastUpdate=-Infinity},update(){const now=performance.now();if(now-lastUpdate<(mobile?120:65))return;lastUpdate=now;camera.updateMatrixWorld();for(const c of overview){c.position.copy(camera.position);c.updateMatrixWorld()}tiles.update()},get stats(){return {loaded,failed,ground,groundFailed}}};
}
