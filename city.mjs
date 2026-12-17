import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {TilesRenderer} from '3d-tiles-renderer/three';
import {QUALITY,osakaLight} from './graphics.mjs';
import {earthToLocal,ecef,SITE,tileX,tileY,tileLat,tileLon} from './geo.mjs';

const GSI='https://cyberjapandata.gsi.go.jp/xyz';
const matrix=earthToLocal();
function point(x,y,z,h){return ecef(tileLat(y,z),tileLon(x,z),h).applyMatrix4(matrix)}
function patchMaterial(material,light,hasBatch){
  if(material.userData.osaka)return;
  material.userData.osaka=true;
  const facade=!material.map;
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vOsaka; varying vec3 vOsakaNormal; varying float vBuilding;\n'+(hasBatch?'attribute float _batchid;\n':'')+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvOsaka=(modelMatrix*vec4(transformed,1.0)).xyz; vOsakaNormal=normalize(mat3(modelMatrix)*normal); vBuilding='+(hasBatch?'_batchid':'0.0')+';');
    shader.uniforms.osakaDaylight={value:light.daylight};
    shader.fragmentShader='uniform float osakaDaylight; varying vec3 vOsaka; varying vec3 vOsakaNormal; varying float vBuilding;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      if(abs(vOsaka.x)<100.0 && abs(vOsaka.z)<100.0 && vOsaka.y>-65.0) discard;
      ${facade?`
      float seed=fract(sin(vBuilding*19.297+7.93)*43758.5453);
      // LOD1 buildings do not contain measured facade imagery. Apply a stable,
      // varied architectural vocabulary rather than a single identical window grid.
      float typ=floor(seed*5.);
      float width=mix(1.7,4.2,fract(seed*8.11));
      float height=mix(2.85,4.15,fract(seed*11.43));
      vec3 plaster=mix(vec3(.38,.41,.43),vec3(.78,.70,.59),fract(seed*13.51));
      vec3 glass=mix(vec3(.075,.13,.17),vec3(.22,.29,.32),fract(seed*27.9));
      vec3 palette=mix(plaster,vec3(.49,.57,.61),step(3.5,typ)*.67);
      float rooftop=smoothstep(.45,.72,abs(vOsakaNormal.y));
      vec2 roofCoord=vOsaka.xz*.18;
      float roofSeam=min(fract(roofCoord.x),fract(roofCoord.y));
      float roofDetail=1.-smoothstep(.025,.06+max(fwidth(roofCoord.x),fwidth(roofCoord.y)),roofSeam);
      vec3 roofColor=mix(vec3(.20,.24,.25),vec3(.54,.50,.43),fract(seed*18.7))*(1.-.21*roofDetail);
      diffuseColor.rgb*=mix(palette,roofColor,rooftop);
      float u=abs(vOsakaNormal.x)>abs(vOsakaNormal.z)?vOsaka.z:vOsaka.x;
      vec2 cell=vec2(u/width,(vOsaka.y+350.)/height);
      vec2 grid=fract(cell),aa=max(fwidth(cell),vec2(.003));
      float detail=1.-smoothstep(.18,.75,max(aa.x,aa.y));
      vec2 margin=vec2(mix(.13,.32,fract(seed*9.1)),mix(.15,.35,fract(seed*32.1)));
      float win=smoothstep(margin.x-aa.x,margin.x+aa.x,grid.x)*(1.-smoothstep(1.-margin.x-aa.x,1.-margin.x+aa.x,grid.x));
      win*=smoothstep(margin.y-aa.y,margin.y+aa.y,grid.y)*(1.-smoothstep(.86-aa.y,.86+aa.y,grid.y));
      float rnd=fract(sin(dot(floor(cell),vec2(12.9898,78.233))+seed*19.)*43758.5453);
      float band=1.-smoothstep(.028,.055+aa.y,abs(grid.y-.91));
      float mullion=1.-smoothstep(.012,.035+aa.x,abs(grid.x-.5));
      float sill=1.-smoothstep(.02,.06+aa.y,abs(grid.y-.15));
      float facadeWeight=1.-rooftop;
      diffuseColor.rgb=mix(diffuseColor.rgb,glass*(.75+rnd*.50),mix(.30,win,detail)*facadeWeight);
      diffuseColor.rgb*=1.-facadeWeight*detail*(band*.22+sill*.16+mullion*win*.20);
      `:' '}
    `);
    // Night exposure is local to the exterior, independent of the bright
    // interior environment probe. Preserve measured daytime texture colours.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight*=mix(vec3(.10,.16,.24),vec3(1.),osakaDaylight);
      ${facade?`
      float occupied=step(mix(.56,.86,seed),rnd);
      vec3 lamp=mix(vec3(1.0,.52,.20),vec3(.68,.81,1.0),step(.78,rnd));
      outgoingLight+=lamp*mix(.035,win*occupied,detail)*(1.-osakaDaylight)*facadeWeight*.80;
      `:' '}
      #include <opaque_fragment>
    `);

  };
  material.customProgramCacheKey=()=> (facade?'osaka-untextured-v8':'osaka-textured-v5')+(hasBatch?'-batch':'');
  if(facade&&material.color){material.color.setHex(0xc9c9c4);material.roughness=.83;material.metalness=0;material.envMapIntensity=.26;}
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
async function groundTile(group,x,y,z,quality,light){
  const segments=12,positions=[],uv=[],indices=[],factor=2**(z-13);
  const px=Math.floor(x/factor),py=Math.floor(y/factor);
  let photo=await image(`${GSI}/seamlessphoto/${z}/${x}/${y}.jpg`).catch(()=>null),sourceFactor=1;
  if(!photo&&z===13){sourceFactor=2;photo=await image(`${GSI}/seamlessphoto/12/${Math.floor(x/2)}/${Math.floor(y/2)}.jpg`).catch(()=>null);}
  if(!photo)return null;
  const pixels=await demTile(px,py);
  function height(u,v){
    if(!pixels)return 38;
    const U=((x+u)/factor-px)*255,V=((y+v)/factor-py)*255;
    const sample=(x,y)=>{const i=(Math.max(0,Math.min(255,y))*256+Math.max(0,Math.min(255,x)))*4;
      let n=pixels[i]*65536+pixels[i+1]*256+pixels[i+2];if(n===8388608)return 38;if(n>8388608)n-=16777216;return 38+n*.01;};
    const ix=Math.floor(U),iy=Math.floor(V),fx=U-ix,fy=V-iy;
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(sample(ix,iy),sample(ix+1,iy),fx),THREE.MathUtils.lerp(sample(ix,iy+1),sample(ix+1,iy+1),fx),fy);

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
  tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=quality.anisotropy;tex.generateMipmaps=true;tex.minFilter=THREE.LinearMipmapLinearFilter;tex.magFilter=THREE.LinearFilter;tex.needsUpdate=true;
  const mesh=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({map:tex,color:new THREE.Color(0x293445).lerp(new THREE.Color(0xe2dfd7),light.daylight)}));group.add(mesh);return mesh;
}
export function createOsakaCity(scene,camera,renderer,{onStatus=()=>{},quality=QUALITY.medium,light=osakaLight(new Date(),'day')}={}){
  const mobile=quality===QUALITY.low||quality.name==='low',high=quality.name==='high';
  const tiles=new TilesRenderer(mobile?'/assets/osaka-mobile-tiles.json':high?'/assets/osaka-high-tiles.json':'/assets/osaka-near-tiles.json');tiles.group.name='PLATEAU Osaka 2024';tiles.group.applyMatrix4(matrix);scene.add(tiles.group);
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
  tiles.errorFalloff=mobile?18:high?4:8;tiles.errorFalloffDensity=high?.00008:.00015;
  // Coarse all-direction coverage prevents a completely empty skyline when changing view.
  const overview=[];
  for(let i=0;i<4;i++){
    const c=new THREE.PerspectiveCamera(100,1,1,18000);c.rotation.order='YXZ';c.rotation.set(-.40,i*Math.PI/2,0);
    tiles.setCamera(c);tiles.setResolution(c,quality.overview,quality.overview);overview.push(c);
  }
  tiles.downloadQueue.maxJobsPerOrigin=mobile?6:12;tiles.parseQueue.maxJobs=mobile?2:4;tiles.lruCache.minBytesSize=quality.cache*.6*1024**2;tiles.lruCache.maxBytesSize=quality.cache*1024**2;
  let loaded=0,failed=0,ground=0,groundFailed=0;
  const report=()=>onStatus({loaded,failed,ground,groundFailed});
  tiles.addEventListener('load-model',({scene:model})=>{model.traverse(o=>{if(o.isMesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m)patchMaterial(m,light,!!o.geometry?.attributes._batchid)});loaded++;report()});
  tiles.addEventListener('load-error',()=>{failed++;report()});
  const terrain=new THREE.Group();terrain.name='GSI aerial terrain';scene.add(terrain);
  // Non-overlapping quadtree. Parent imagery remains visible until every sibling
  // has arrived; avoids coplanar overlap and holes under partial tile failures.
  const jobs=[],baseZ=13,radius=mobile?3:high?5:4,maximum=mobile?16:high?18:17;
  const cx=Math.floor(tileX(SITE.lon,baseZ)),cy=Math.floor(tileY(SITE.lat,baseZ));
  const distance=(x,y,z)=>Math.hypot(x+.5-tileX(SITE.lon,z),y+.5-tileY(SITE.lat,z))/2**(z-baseZ);
  function refine(x,y,z){
    if(z>=maximum)return false;
    const px=tileX(SITE.lon,z),py=tileY(SITE.lat,z);
    const d=Math.hypot(Math.max(x-px,px-x-1,0),Math.max(y-py,py-y-1,0));
    return d<({13:.65,14:1.25,15:1.45,16:1.65,17:1.1}[z]||0);
  }
  function enqueueChildren(parent){
    if(!refine(parent.x,parent.y,parent.z))return;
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
      try{node.mesh=await groundTile(terrain,node.x,node.y,node.z,quality,light);}catch{}
      if(node.mesh){ground++;node.mesh.visible=!node.set;}else groundFailed++;
      if(node.set){
        const set=node.set;set.done++;
        if(set.done===4){
          if(set.children.every(c=>c.mesh)){
            removeMesh(set.parent.mesh);
            for(const child of set.children){child.mesh.visible=true;enqueueChildren(child);}
          }else for(const child of set.children)removeMesh(child.mesh);
        }
      }else if(node.mesh)enqueueChildren(node);
      report();
    }
  }
  for(let i=0;i<6;i++)run();
  let lastUpdate=-Infinity,lastFrame=0,slowFrames=0,fastFrames=0,lodScale=1;
  function setLodScale(scale){
    lodScale=scale;tiles.errorTarget=quality.tiles*scale;
    for(const c of overview)tiles.setResolution(c,quality.overview/scale,quality.overview/scale);
    tiles.downloadQueue.maxJobsPerOrigin=scale>1?4:mobile?6:12;
  }
  return {resize(){tiles.setResolutionFromRenderer(camera,renderer);lastUpdate=-Infinity},update(){
    const now=performance.now(),dt=now-lastFrame;lastFrame=now;
    // Sustained GPU overload should not request even more city geometry.
    // Recover slowly to avoid thrashing when turning or loading a tile.
    if(dt>100&&dt<5000){slowFrames++;fastFrames=0;}
    else if(dt<45){fastFrames++;slowFrames=Math.max(0,slowFrames-1);}
    else {slowFrames=Math.max(0,slowFrames-1);fastFrames=0;}
    if(slowFrames>=8&&lodScale<3){setLodScale(Math.min(3,lodScale*1.5));slowFrames=0;}
    if(fastFrames>=180&&lodScale>1){setLodScale(Math.max(1,lodScale/1.5));fastFrames=0;}
    if(now-lastUpdate<(mobile?120:65)*lodScale)return;
    lastUpdate=now;camera.updateMatrixWorld();for(const c of overview){c.position.copy(camera.position);c.updateMatrixWorld()}tiles.update();
  },get stats(){return {loaded,failed,ground,groundFailed,lodScale}}};
}
