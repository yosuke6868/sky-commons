import * as THREE from 'three';
import {QUALITY,osakaLight,leafGeometry,createPerson} from './graphics.mjs';
import {PROPS,PROP_BY_ID} from './sandbox.mjs';
import {animatePerson} from './motion.mjs';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const WIDTH = 32, DEPTH = 26, VOID_X = 7, VOID_Z = 5;
const LEVELS = [58, 59, 60, 61];
const FLOOR_STEP = 5;
export const floorHeight = floor => (floor - 58) * FLOOR_STEP;

function seededRandom(seed = 300) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function texture(paint, size = 256, repeat = 1) {
  if (!globalThis.document) return undefined;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  paint(ctx, size);
  const image = new THREE.CanvasTexture(canvas);
  image.colorSpace = THREE.SRGBColorSpace;
  image.wrapS = image.wrapT = THREE.RepeatWrapping;
  image.repeat.set(repeat, repeat);
  image.anisotropy = 8;
  return image;
}

function materials(quality,onVisualChange) {
  const rand = seededRandom();
  const stone = texture((ctx,n)=>{
    ctx.fillStyle='#b4afa6';ctx.fillRect(0,0,n,n);
    for(let i=0;i<17000;i++){const v=130+Math.floor(rand()*85);ctx.fillStyle=`rgba(${v},${v-2},${v-5},.17)`;ctx.fillRect(rand()*n,rand()*n,1+rand()*5,1+rand()*3);}
    for(let i=0;i<24;i++){const x=rand()*n,y=rand()*n;ctx.strokeStyle='rgba(88,83,74,.065)';ctx.lineWidth=.5+rand()*2;ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+70,y+40,x-50,y+100,x+55,y+170);ctx.stroke();}
    for(let x=0;x<n;x+=n/4){ctx.fillStyle='#807c76';ctx.fillRect(x,0,1.6,n);ctx.fillRect(0,x,n,1.6);ctx.fillStyle='#dcd6cc';ctx.fillRect(x+1.6,0,1,n);ctx.fillRect(0,x+1.6,n,1);}
  },1024,1);
  const marble = texture((ctx,n)=>{
    ctx.fillStyle='#c8c2b7';ctx.fillRect(0,0,n,n);
    for(let i=0;i<120;i++){let x=rand()*n,y=rand()*n;ctx.strokeStyle=`rgba(119,107,91,${.025+rand()*.09})`;ctx.lineWidth=.5+rand()*3;ctx.beginPath();ctx.moveTo(x,y);for(let j=0;j<12;j++){x+=20+(rand()-.5)*34;y+=12+(rand()-.5)*28;ctx.lineTo(x,y);}ctx.stroke();}
    for(let i=0;i<n;i+=n/2){ctx.fillStyle='#878279';ctx.fillRect(i,0,2.1,n);ctx.fillRect(0,i,n,2.1);}
  },1024,1);
  const wood = texture((ctx,n)=>{
    ctx.fillStyle='#96765c';ctx.fillRect(0,0,n,n);
    for(let x=0;x<n;x+=n/16){ctx.fillStyle=`rgba(51,27,13,${rand()*.19})`;ctx.fillRect(x,0,n/16,n);ctx.fillStyle='#604a3b';ctx.fillRect(x,0,1.4,n);}
    for(let i=0;i<1700;i++){const x=rand()*n,y=rand()*n;ctx.strokeStyle=`rgba(61,34,17,${rand()*.13})`;ctx.lineWidth=.5+rand()*1.1;ctx.beginPath();ctx.moveTo(x,y);ctx.bezierCurveTo(x+3,y+40,x-3,y+80,x+2,y+160);ctx.stroke();}
  },1024,1);
  const carpet = texture((ctx,n)=>{
    ctx.fillStyle='#66605a';ctx.fillRect(0,0,n,n);
    for(let i=0;i<30000;i++){const v=70+Math.floor(rand()*65);ctx.fillStyle=`rgba(${v},${v-4},${v-8},.42)`;ctx.fillRect(rand()*n,rand()*n,1+rand()*2,1+rand()*3);}
  },512,1);
  const roof = texture((ctx,n)=>{
    ctx.fillStyle='#555e60';ctx.fillRect(0,0,n,n);
    for(let i=0;i<24000;i++){const v=55+Math.floor(rand()*55);ctx.fillStyle=`rgba(${v},${v+3},${v+4},.28)`;ctx.fillRect(rand()*n,rand()*n,1+rand()*2,1+rand()*2)}
    for(const k of [0,n/2]){ctx.fillStyle='#383f40';ctx.fillRect(k,0,2,n);ctx.fillRect(0,k,n,2)}
  },512,1);
  const fabric = texture((ctx,n)=>{
    ctx.fillStyle='#bbb0a0';ctx.fillRect(0,0,n,n);
    for(let x=0;x<n;x+=3){ctx.fillStyle='rgba(60,46,31,.10)';ctx.fillRect(x,0,1,n);ctx.fillRect(0,x,n,1);}
    for(let i=0;i<1800;i++){ctx.fillStyle='rgba(80,60,45,.10)';ctx.fillRect(rand()*n,rand()*n,1,2)}
  },256,1);
  const m = (color, roughness = .65, metalness = 0, other = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...other });
  const result = {
    stone: m(stone ? 0xe6e2da : 0xb8b1a5, .46, .05, stone ? { map: stone, bumpMap:stone, bumpScale:.022 } : {}),
    deck: m(wood ? 0xffffff : 0x8e6d53, .67, .02, wood ? { map: wood,bumpMap:wood,bumpScale:.015 } : {}),
    concrete: m(0xc9bdac, .70,0,stone?{map:stone}: {}), ceiling: m(0xd8d2c6, .82),
    carpet:m(0xd6d0c5,.96,0,carpet?{map:carpet,bumpMap:carpet,bumpScale:.013}:{}),
    marble:m(0xffffff,.28,.02,marble?{map:marble,bumpMap:marble,bumpScale:.004}:{}), bronze:m(0x9a7550,.32,.73),
    slate:m(0x687071,.86,0,roof?{map:roof,bumpMap:roof,bumpScale:.016}:{}), soil:m(0x392c22,.95), foliage:m(0xb3c7a2,.78),
    metal: m(0x72797b, .25, .72), trim: m(0x141b21, .35, .5),
    cream: m(0xb6b3ae, .72), fabric: new THREE.MeshPhysicalMaterial({color:0xa6947e,roughness:.88,sheen:1,sheenColor:new THREE.Color(0xc8b8a1),sheenRoughness:.8,...(fabric?{map:fabric,bumpMap:fabric,bumpScale:.006}:{})}),
    leather: m(0x454141, .55), timber: m(0xc5a482, .52, .02, wood ? {map:wood} : {}),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x8fbfcd, transparent: true, opacity: .065,
      roughness: .07, metalness: .10, side: THREE.DoubleSide, depthWrite: false }),
    glassFloor: new THREE.MeshPhysicalMaterial({ color: 0x7ba6b4, transparent: true, opacity: .28,
      roughness: .12, metalness: .15, side: THREE.DoubleSide, depthWrite: false }),
    lamp: m(0xe7d6ae, .5, 0, { emissive: 0xffd7a3, emissiveIntensity: 1.7 }),
    sign: m(0x86bfcb, .6, 0, { emissive: 0x337e91, emissiveIntensity: .65 }),
    dark: m(0x192027, .4), leaf: m(0x45652c, .75,0,{side:THREE.DoubleSide}),
    pot: m(0x4e514f, .85), ceramic: m(0xe8dfd0, .27),
    coffee: m(0x4b2d1a, .3), skin: m(0xc79882, .8)
  };
  // One north-west bay: honed limestone, restrained glazing, and anodised aluminium.
  result.nwStone=result.stone.clone();result.nwStone.name="60F NW honed stone";
  result.nwStone.color.setHex(0xd2cabe);
  result.nwStone.roughness=.57;
  result.nwStone.envMapIntensity=.32;
  result.nwStone.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 nwPosition;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\nnwPosition=(modelMatrix*vec4(transformed,1.)).xyz;');
    shader.fragmentShader='varying vec3 nwPosition;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec2 tile=nwPosition.xz/vec2(.9,.6);
      tile.x+=mod(floor(tile.y),2.)*.5;
      vec2 edge=min(fract(tile),1.-fract(tile)), aa=max(fwidth(tile),vec2(.001));
      float joint=1.-smoothstep(.006,.006+max(aa.x,aa.y),min(edge.x,edge.y));
      float tone=fract(sin(dot(floor(tile),vec2(17.17,91.41)))*43758.5);
      diffuseColor.rgb*=mix(.91,1.06,tone)*(1.-.29*joint);
    `);
  };
  result.nwFrame=m(0x45494b,.43,.70);result.nwFrame.envMapIntensity=.48;result.nwFrame.name="60F NW aluminium";
  result.nwGasket=m(0x171a1b,.88,0);result.nwGasket.name="60F NW gasket";
  result.nwGlass=new THREE.MeshPhysicalMaterial({color:0xc1d6dc,transparent:true,opacity:.027,
    roughness:.20,metalness:0,side:THREE.DoubleSide,depthWrite:false,envMapIntensity:.10});
  // Local CC0 photograph-derived PBR sets. Keep the original procedural texture
  // as a fallback until each complete set is ready; no remote runtime dependency.
  if(globalThis.document){
    const loader=new THREE.TextureLoader(),cache=new Map();
    const apply=(material,key,tint,scale=1)=>{
      if(!cache.has(key)){
        cache.set(key,Promise.all(['color','normal','roughness'].map(kind=>loader.loadAsync('/assets/pbr/'+key+'-'+kind+'.webp').then(t=>{
          t.colorSpace=kind==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;
          t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=quality.anisotropy;t.name=key+'-'+kind;return t;
        }))));
      }
      cache.get(key).then(([color,normal,roughness])=>{
        material.map=color;material.normalMap=normal;material.roughnessMap=roughness;
        material.bumpMap=null;material.normalScale.set(scale,scale);material.color.setHex(tint);
        material.needsUpdate=true;onVisualChange();
      }).catch(e=>console.warn('PBR fallback',key,e));
    };
    apply(result.stone,'stone',0xe3ded3,.48);
    apply(result.nwStone,'stone',0xd2cabe,.22);
    apply(result.marble,'marble',0xf8f5e9,.20);
    apply(result.deck,'wood',0xd7ae83,.66);
    apply(result.timber,'wood',0xb38b65,.42);
    apply(result.fabric,'fabric',0xc6baa8,.44);
    apply(result.slate,'roof',0x828b8c,.42);
    // Columns use clean architectural plaster rather than the coarse floor finish.
    result.concrete.map=null;result.concrete.color.setHex(0xc2beb4);
  }
  result.marble.roughness=.34;result.marble.envMapIntensity=1.4;
  result.bronze.envMapIntensity=1.3;
  return result;
}

function attachBox(parent, mat, x, y, z, width, height, depth, rotation = 0) {
  const geo = new THREE.BoxGeometry(width, height, depth);
  // Texture scale follows metres, not the size of each slab or furniture face.
  if(mat.map || mat.normalMap){
    const uv=geo.attributes.uv, normal=geo.attributes.normal, pos=geo.attributes.position;
    for(let i=0;i<uv.count;i++){
      if(Math.abs(normal.getY(i))>.5)uv.setXY(i,(pos.getX(i)+x)/3.2,(pos.getZ(i)+z)/3.2);
      else if(Math.abs(normal.getX(i))>.5)uv.setXY(i,(pos.getZ(i)+z)/3.2,(pos.getY(i)+y)/3.2);
      else uv.setXY(i,(pos.getX(i)+x)/3.2,(pos.getY(i)+y)/3.2);
    }
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z); mesh.rotation.y = rotation;
  parent.add(mesh);
  return mesh;
}

function cylinder(parent, mat, x, y, z, radius, height, radius2 = radius, segments = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius2, height, segments), mat);
  mesh.position.set(x, y, z); parent.add(mesh); return mesh;
}

function signage(parent, text, x, y, z, width, height, rotation = 0) {
  const tex = texture((ctx, size) => {
    ctx.fillStyle = '#1b252d'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#e1e6e1'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 'bold 34px sans-serif';
    const lines = text.split('\n');
    lines.forEach((line, index) => ctx.fillText(line, size / 2, size / 2 + (index - (lines.length - 1) / 2) * 39, size - 20));
  });
  if (!tex) return;
  const material = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y, z); mesh.rotation.y = rotation; parent.add(mesh);
}

function landscape(scene,light) {
  scene.background = new THREE.Color(0x101b34).lerp(new THREE.Color(0xb6c8d8),light.daylight);
  scene.fog = new THREE.FogExp2(new THREE.Color(0x182238).lerp(new THREE.Color(0xc4d2dc),light.daylight), .000047);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(29500, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { low: { value: new THREE.Color(0x262a3c).lerp(new THREE.Color(0xd6e0e5),light.daylight) }, high: { value: new THREE.Color(0x0b1528).lerp(new THREE.Color(0x729dca),light.daylight) }, daylight:{value:light.daylight} },
    vertexShader: 'varying vec3 direction;void main(){direction=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform vec3 low;uniform vec3 high;uniform float daylight;varying vec3 direction;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){vec3 d=normalize(direction);float a=smoothstep(-.06,.69,d.y);vec3 c=mix(low,high,a);
      float sun=max(0.,dot(d,normalize(vec3(-.72,.43,.55))));c+=daylight*(vec3(.15,.10,.05)*pow(sun,22.)+vec3(1.5,1.2,.75)*pow(sun,1800.));
      if(d.y>.035){vec2 p=d.xz/(d.y+.16)*3.;float n=noise(p)*.55+noise(p*2.3)*.27+noise(p*5.1)*.12+noise(p*12.7)*.06;
      float cloud=smoothstep(.55,.77,n)*smoothstep(.035,.24,d.y);c=mix(c,mix(vec3(.077,.067,.089),vec3(.88,.90,.93),daylight),cloud*.76);}
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`
  }));
  sky.renderOrder = -100; scene.add(sky);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(62000, 62000), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x14202b).lerp(new THREE.Color(0x72838a),light.daylight) }));
  ground.position.y = -430; ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const tower = new THREE.Group();
  attachBox(tower, new THREE.MeshStandardMaterial({ color: 0x65747e, metalness: .3, roughness: .5 }), 0, -150.55, 0, WIDTH, 300, DEPTH);
  scene.add(tower);
}

export function createWorld(scene,{quality=QUALITY.medium,light=osakaLight(new Date(),'day'),onVisualChange=()=>{}}={}) {
  const mat = materials(quality,onVisualChange), interactables = [], colliders = [], objects = new Map();
  const root = new THREE.Group(); root.name = 'commons-architecture'; scene.add(root);
  landscape(scene,light);
  scene.add(new THREE.HemisphereLight(0xdceaff, 0x988779, .14+.38*light.daylight));
  const moon = new THREE.DirectionalLight(0xffebd6, 1.12*light.daylight); moon.position.copy(light.sunDirection).multiplyScalar(65); moon.castShadow=false;moon.shadow.mapSize.set(2048,2048);
  Object.assign(moon.shadow.camera,{left:-26,right:26,top:28,bottom:-28,near:1,far:120});
  moon.shadow.normalBias=.02;moon.shadow.bias=-.0003;scene.add(moon);
  const fill = new THREE.DirectionalLight(0xffe4c5, .08+.11*light.daylight); fill.position.set(20, 15, 30); scene.add(fill);
  // A floor-local light supplies furniture shadows without upper floors blocking it.
  const interiorKey = new THREE.DirectionalLight(0xffecd1,.82);
  interiorKey.castShadow=true;interiorKey.shadow.mapSize.set(quality.shadowSize,quality.shadowSize);
  Object.assign(interiorKey.shadow.camera,{left:-20,right:20,top:18,bottom:-18,near:.3,far:46});
  interiorKey.shadow.normalBias=.018;interiorKey.shadow.bias=-.0002;
  scene.add(interiorKey,interiorKey.target);
  // Reposition the four active luminaire pools rather than keeping dozens of
  // point lights alive on unoccupied levels. They light the actual circulation.
  const lampPools=[[-12,-8],[12,-8],[-12,8],[12,8]].map(([x,z])=>{
    const lamp=new THREE.PointLight(0xffdfae,0,12,2);scene.add(lamp);return {lamp,x,z};
  });
  function lightFloor(floor){
    const y=floorHeight(floor);interiorKey.position.set(-12,y+4.0,8);interiorKey.target.position.set(0,y,0);
    interiorKey.target.updateMatrixWorld();interiorKey.shadow.needsUpdate=true;
    interiorKey.intensity=floor===61?1.9*light.daylight+.12:.48+.62*light.daylight;
    for(const {lamp,x,z} of lampPools){
      lamp.position.set(x,y+(floor===61?.35:4.05),z);
      lamp.intensity=floor===61?light.night*14:12+light.night*(floor===59?100:76);
    }
  }
  lightFloor(60);

  const shadeTexture=texture((ctx,n)=>{const g=ctx.createRadialGradient(n/2,n/2,n*.08,n/2,n/2,n*.5);g.addColorStop(0,'rgba(22,18,15,.44)');g.addColorStop(.5,'rgba(22,18,15,.21)');g.addColorStop(1,'rgba(22,18,15,0)');ctx.fillStyle=g;ctx.fillRect(0,0,n,n);},128,1);
  const shadeMat=new THREE.MeshBasicMaterial({map:shadeTexture||null,transparent:true,opacity:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  function contact(group,w,d){
    if(!shadeTexture)return;
    const shadow=new THREE.Mesh(new THREE.PlaneGeometry(w,d),shadeMat);shadow.rotation.x=-Math.PI/2;shadow.position.y=.025;group.add(shadow);
  }
  function cushioned(parent,mat,x,y,z,w,h,d){
    const mesh=new THREE.Mesh(new RoundedBoxGeometry(w,h,d,3,.10),mat);mesh.position.set(x,y,z);parent.add(mesh);
  }
  function solid(floor, x, z, w, d) {
    colliders.push({ floor, minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  }

  function interactive(group, { id, kind, label, floor, x, z, y = floorHeight(floor), ...extra }) {
    group.position.set(x, y, z);
    group.name = id; root.add(group);
    group.userData.interactable = id;
    const record = { id, kind, label, mesh: group, position: group.position, floor, ...extra };
    interactables.push(record); objects.set(id, record);
    return record;
  }

  function floorSlab(floor) {
    const y = floorHeight(floor);
    const floorMat=floor===61?mat.slate:floor===60?mat.marble:floor===59?mat.deck:mat.stone;
    if (floor === 58) {
      attachBox(root, mat.stone, 0, y - .25, 0, WIDTH, .50, DEPTH);
      attachBox(root, mat.deck, 0, y + .003, 0, VOID_X * 2, .026, VOID_Z * 2);
    } else {
      const longWidth = WIDTH, strip = (DEPTH - VOID_Z * 2) / 2;
      const side = (WIDTH - VOID_X * 2) / 2;
      if(floor===60){
        attachBox(root,mat.nwStone,-WIDTH/4,y-.26,-VOID_Z-strip/2,WIDTH/2,.5,strip);
        attachBox(root,floorMat,WIDTH/4,y-.26,-VOID_Z-strip/2,WIDTH/2,.5,strip);
      }else attachBox(root, floorMat, 0, y - .26, -VOID_Z - strip / 2, longWidth, .5, strip);
      attachBox(root, floorMat, 0, y - .26, VOID_Z + strip / 2, longWidth, .5, strip);
      if(floor===60){
        attachBox(root,mat.nwStone,-VOID_X-side/2,y-.26,-VOID_Z/2,side,.5,VOID_Z);
        attachBox(root,floorMat,-VOID_X-side/2,y-.26,VOID_Z/2,side,.5,VOID_Z);
      }else attachBox(root, floorMat, -VOID_X - side / 2, y - .26, 0, side, .5, VOID_Z * 2);
      attachBox(root, floorMat, VOID_X + side / 2, y - .26, 0, side, .5, VOID_Z * 2);
      // Inner glass railing with brushed metal edges.
      for (const z of [-VOID_Z, VOID_Z]) {
        attachBox(root, mat.glass, 0, y + .58, z, VOID_X * 2, 1.12, .045);
        attachBox(root, mat.metal, 0, y + 1.15, z, VOID_X * 2, .065, .085);
        for (let x = -VOID_X; x <= VOID_X; x += 2.8) attachBox(root, mat.trim, x, y + .58, z, .038, 1.16, .065);
      }
      for (const x of [-VOID_X, VOID_X]) {
        attachBox(root, mat.glass, x, y + .58, 0, .045, 1.12, VOID_Z * 2);
        attachBox(root, mat.metal, x, y + 1.15, 0, .085, .065, VOID_Z * 2);
        for (let z = -VOID_Z; z <= VOID_Z; z += 2) attachBox(root, mat.trim, x, y + .58, z, .065, 1.16, .038);
      }
    }
    const wallH = floor === 61 ? 1.35 : 4.68;
    function clearPane(x,z,w,rotation){
      const pane=new THREE.Mesh(new THREE.PlaneGeometry(w,wallH),mat.nwGlass);
      pane.position.set(x,y+wallH/2,z);pane.rotation.y=rotation;
      pane.name='60F north-west clear glazing';root.add(pane);
    }
    for (const z of [-DEPTH / 2, DEPTH / 2]) {
      const nw=floor===60&&z<0;
      if(nw){
        clearPane(-WIDTH/4+.05,z,WIDTH/2-.1,0);
        attachBox(root,mat.glass,WIDTH/4-.05,y+wallH/2,z,WIDTH/2-.1,wallH,.055);
        attachBox(root,mat.nwFrame,-WIDTH/4,y+.045,z,WIDTH/2,.09,.25);
      }else attachBox(root, mat.glass, 0, y + wallH / 2, z, WIDTH - .2, wallH, .055);
      attachBox(root, mat.trim, 0, y + wallH, z, WIDTH, .085, .14);
      for (let x = -WIDTH / 2; x <= WIDTH / 2; x += WIDTH / 8)
        if(nw&&x<0){
          attachBox(root,mat.nwFrame,x,y+wallH/2,z+.04,.095,wallH,.22);
          for(const dx of [-.057,.057])attachBox(root,mat.nwGasket,x+dx,y+wallH/2,z+.10,.018,wallH,.045);
        }else attachBox(root, mat.trim, x, y + wallH / 2, z, .075, wallH, .16);
    }
    for (const x of [-WIDTH / 2, WIDTH / 2]) {
      const nw=floor===60&&x<0;
      if(nw){
        clearPane(x,-DEPTH/4+.05,DEPTH/2-.1,Math.PI/2);
        attachBox(root,mat.glass,x,y+wallH/2,DEPTH/4-.05,.055,wallH,DEPTH/2-.1);
        attachBox(root,mat.nwFrame,x,y+.045,-DEPTH/4,.25,.09,DEPTH/2);
      }else attachBox(root, mat.glass, x, y + wallH / 2, 0, .055, wallH, DEPTH - .2);
      attachBox(root, mat.trim, x, y + wallH, 0, .14, .085, DEPTH);
      for (let z = -DEPTH / 2; z <= DEPTH / 2; z += DEPTH / 6)
        if(nw&&z<0){
          attachBox(root,mat.nwFrame,x+.04,y+wallH/2,z,.22,wallH,.095);
          for(const dz of [-.057,.057])attachBox(root,mat.nwGasket,x+.10,y+wallH/2,z+dz,.045,wallH,.018);
        }else attachBox(root, mat.trim, x, y + wallH / 2, z, .13, wallH, .075);
    }
    if (floor < 61) {
      // Ceiling soffits, structural pillars, and continuous illuminated circulation.
      for (const z of [-10.4, 10.4]) {
        attachBox(root, floor===59?mat.slate:mat.ceiling, 0, y + 4.56, z, WIDTH - .4, .22, 4.5);
        if(floor===59)for(let x=-15;x<=15;x+=.36)attachBox(root,mat.timber,x,y+4.41,z,.09,.15,4.4);
        for (let x = -12; x <= 12; x += 4) {
          attachBox(root, mat.trim, x, y + 4.43, z, 3.8, .06, .09);
          attachBox(root, mat.lamp, x, y + 4.39, z - .6, 2.1, .05, .13);
        }
        for (const x of [-14, -5.4, 5.4, 14]) {
          const columnZ = z > 0 ? 12.22 : -12.22;
          attachBox(root, mat.concrete, x, y + 2.24, columnZ, .72, 4.48, .72);
          for(const d of [-.23,0,.23])attachBox(root,mat.timber,x+d,y+2.27,columnZ+(z>0?-.369:.369),.11,4.28,.045);
          attachBox(root,mat.bronze,x,y+.24,columnZ,.75,.10,.75);
          attachBox(root, mat.metal, x, y + .11, columnZ, .78, .22, .78);
          solid(floor, x, columnZ, .72, .72);
        }
      }
      for (const x of [-13, 13]) {
        attachBox(root, floor===59?mat.slate:mat.ceiling, x, y + 4.56, 0, 5.5, .22, 16.3);
        for(let z=-7.4;z<8;z+=1.5){
          attachBox(root,mat.timber,x,y+4.40,z,4.8,.10,.10);
          cylinder(root,mat.trim,x,y+4.33,z,.145,.055,.145,16);
          cylinder(root,mat.lamp,x,y+4.296,z,.092,.025,.092,16);
        }
      }
      for(const z of [-5.2,5.2]){
        attachBox(root,mat.trim,0,y+4.63,z,14.1,.13,.16);
        attachBox(root,mat.lamp,0,y+4.55,z,13.8,.045,.06);
      }
      for (const z of [-6.0,6.0]) attachBox(root, mat.timber, 0, y+.008,z, 30.5,.022,.35);
      for (const z of [-12.85,12.85]) {
        attachBox(root, mat.metal, 0, y+.13,z,31.8,.26,.14);
        attachBox(root, mat.metal, 0, y+1.0,z,31.8,.045,.045);
      }
      for (const x of [-15.85,15.85]) {
        attachBox(root, mat.metal,x,y+.13,0,.14,.26,25.8);
        attachBox(root, mat.metal,x,y+1.0,0,.045,.045,25.8);
      }
      // Indirect lighting at outer ceiling perimeter, open atrium in the middle.
      for (const z of [-11.8, 11.8]) attachBox(root, mat.lamp, 0, y + 4.60, z, 30.8, .07, .16);
      for (const x of [-14.7, 14.7]) attachBox(root, mat.lamp, x, y + 4.6, 0, .16, .07, 23.8);
    }
  }

  LEVELS.forEach(floorSlab);
  // Continuous real-depth architectural sections: laminated architraves, lower
  // sill reveal, structural ring, and contrasting floor-specific ceilings.
  for(const floor of [58,59,60]){
    const y=floorHeight(floor), soffit=floor===59?mat.timber:floor===58?mat.bronze:mat.ceiling;
    for(const z of [-12.78,12.78]){
      attachBox(root,mat.trim,0,y+4.32,z,31.8,.25,.25);
      attachBox(root,soffit,0,y+4.20,z*.96,31.6,.09,.38);
      attachBox(root,mat.lamp,0,y+4.175,z*.94,31.2,.025,.035);
    }
    for(const x of [-15.78,15.78]){
      attachBox(root,mat.trim,x,y+4.32,0,.25,.25,25.7);
      attachBox(root,soffit,x*.97,y+4.20,0,.38,.09,25.6);
      attachBox(root,mat.lamp,x*.95,y+4.175,0,.035,.025,25.2);
    }
    for(const z of [-5.1,5.1]){
      attachBox(root,soffit,0,y+4.36,z,14.15,.30,.48);
      attachBox(root,mat.trim,0,y+4.185,z,13.8,.055,.13);
      attachBox(root,mat.lamp,0,y+4.15,z,13.5,.025,.065);
    }
    for(const x of [-7.15,7.15]){
      attachBox(root,soffit,x,y+4.36,0,.48,.30,10.25);
      attachBox(root,mat.trim,x,y+4.185,0,.13,.055,9.9);
      attachBox(root,mat.lamp,x,y+4.15,0,.065,.025,9.7);
    }
  }
  // 58F garden: a light, open timber pergola suspended from the atrium rim,
  // and long restaurant ceiling blades rather than obstructive walls.
  for(const z of [-4.65,4.65])for(let x=-6.5;x<=6.5;x+=.55)
    attachBox(root,mat.timber,x,4.18,z,.10,.24,.75);
  for(const z of [-9.1,9.1])for(let x=-14.6;x<=14.6;x+=1.1)
    attachBox(root,mat.timber,x,4.28,z,.085,.25,2.2);
  // 59F: richer coffered lounge soffits and hotel-style dark ceiling border.
  for(const z of [-9.2,9.2])for(const x of [-11.6,-4,4,11.6]){
    attachBox(root,mat.trim,x,9.32,z,3.64,.15,2.1);
    attachBox(root,mat.bronze,x,9.23,z,3.45,.085,1.9);
    attachBox(root,mat.ceiling,x,9.18,z,3.20,.085,1.65);
  }
  // 60F: bright gallery ceiling rhythm, recessed tracks, and panoramic glass.
  for(const z of [-10.4,10.4])for(let x=-14.4;x<=14.4;x+=2.4){
    attachBox(root,mat.ceiling,x,14.29,z,2.22,.16,3.8);
    attachBox(root,mat.trim,x,14.195,z,.056,.04,3.6);
  }

  for(const z of [-5.16,5.16]){
    attachBox(root,mat.bronze,0,4.60,z,14.1,.18,.15);
    attachBox(root,mat.lamp,0,4.52,z,13.8,.025,.05);
  }
  for(const x of [-7.15,7.15]){
    attachBox(root,mat.bronze,x,4.60,0,.15,.18,10.3);
    attachBox(root,mat.lamp,x,4.52,0,.05,.025,10.0);
  }

  // Tall core stays aligned vertically across the building.
  for (const floor of LEVELS) {
    const y = floorHeight(floor);
    const core = new THREE.Group(); core.rotation.y=Math.PI;
    attachBox(core, mat.concrete, 0, 2.1, .49, 3.8, 4.2, 1.0);
    for(const x of [-1.68,-1.52,1.52,1.68])attachBox(core,mat.timber,x,2.06,-.035,.105,4.1,.11);
    attachBox(core,mat.metal,0,2.48,-.16,2.6,.10,.16);
    for(const x of [-1.3,1.3])attachBox(core,mat.metal,x,1.25,-.16,.10,2.53,.16);
    attachBox(core,mat.lamp,0,3.25,-.085,2.92,.065,.06);
    attachBox(core, mat.trim, 0, 1.24, -.04, 2.45, 2.48, .10);
    attachBox(core, mat.metal, -.61, 1.18, -.13, 1.12, 2.28, .08);
    attachBox(core, mat.metal, .61, 1.18, -.13, 1.12, 2.28, .08);
    attachBox(core, mat.sign, 1.44, 1.25, -.17, .17, .37, .07);
    signage(core, floor === 61 ? 'ROOF' : `${floor}F`, 0, 2.75, -.17, 1.9, .50);
    interactive(core, { id: `lift-${floor}`, kind: 'lift', label: 'エレベーター', floor, x: 0, z: -10.5, y });
    solid(floor, 0, -10.98, 3.8, 1.0);
    const point = new THREE.PointLight(0xffd9b1, 12+24*light.night, 6, 2);
    point.position.set(-5, y + 3.7, floor === 61 ? 9 : -8); root.add(point);
  }

  // Photograph-derived furniture assets, each loaded once and cloned. The existing
  // interaction root, collision footprint and seat origin remain unchanged.
  const visualAssets=new Map(),visualReplacements=[];
  function replaceVisual(group,asset,width,height,depth){
    if(!globalThis.document||quality.name==='low')return;
    visualReplacements.push({group,asset,width,height,depth});
  }
  function loadVisuals(){
    if(!visualReplacements.length)return;
    const loader=new GLTFLoader();
    for(const spec of visualReplacements){
      if(!visualAssets.has(spec.asset))visualAssets.set(spec.asset,loader.loadAsync('/assets/models/'+spec.asset+'.glb'));
      visualAssets.get(spec.asset).then(({scene:model})=>{
        const visual=model.clone(true),bounds=new THREE.Box3().setFromObject(visual),size=bounds.getSize(new THREE.Vector3());
        if(Math.min(size.x,size.y,size.z)<.001)throw Error('Empty furniture');
        visual.scale.set(spec.width/size.x,spec.height/size.y,spec.depth/size.z);
        visual.updateMatrixWorld(true);const fitted=new THREE.Box3().setFromObject(visual),c=fitted.getCenter(new THREE.Vector3());
        visual.position.sub(new THREE.Vector3(c.x,fitted.min.y,c.z));
        visual.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
        // Keep the contact-shadow plane, remove procedural geometry from
        // raycasting instead of hiding it (Raycaster ignores visibility).
        for(const old of [...spec.group.children])if(old.material!==shadeMat)spec.group.remove(old);
        spec.group.add(visual);onVisualChange();
      }).catch(e=>console.warn('Furniture fallback',spec.asset,e));
    }
  }
  function chair(floor, id, x, z, yaw = 0) {
    const group = new THREE.Group(); group.rotation.y = yaw;
    contact(group,1.1,1.1);cushioned(group,mat.fabric,0,.49,0,.58,.14,.55);
    cushioned(group,mat.fabric,0,.83,.25,.58,.55,.12);
    for (const dx of [-.22, .22]) for (const dz of [-.20, .20])
      attachBox(group, mat.metal, dx, .22, dz, .06, .44, .06);
    interactive(group, { id, kind: 'seat', label: '椅子', floor, x, z, seatHeight: .55 });
    solid(floor, x, z, .55, .55);
    replaceVisual(group,'dining_chair_02',.57,1.04,.58);
  }
  function bench(floor, id, x, z, yaw = 0) {
    const g = new THREE.Group(); g.rotation.y = yaw;
    contact(g,2.5,1.4);
    if(floor===59){
      // Tailored lounge sofa: sculpted upholstery, wrapped arms, recessed plinth.
      cushioned(g,mat.leather,0,.40,0,1.92,.26,.68);
      for(const x of [-.59,0,.59]){
        cushioned(g,mat.fabric,x,.57,-.015,.57,.16,.57);
        cushioned(g,mat.fabric,x,.88,.25,.57,.51,.20);
      }
      for(const x of [-.92,.92])cushioned(g,mat.leather,x,.66,.02,.17,.42,.60);
      attachBox(g,mat.bronze,0,.22,0,1.68,.065,.48);
      for(const x of [-.70,.70])attachBox(g,mat.trim,x,.12,0,.12,.24,.49);
    }else if(floor===61){
      // Weatherproof timber slats and galvanized metal frames.
      for(let i=0;i<6;i++)attachBox(g,mat.timber,0,.49,-.28+i*.095,1.88,.075,.079);
      for(let i=0;i<4;i++)attachBox(g,mat.timber,0,.63+i*.095,.28,1.88,.077,.06);
      for(const x of [-.72,.72]){
        attachBox(g,mat.metal,x,.24,0,.08,.48,.56);
        attachBox(g,mat.metal,x,.72,.30,.07,.47,.08);
      }
    }else{
      // Low panoramic bench with continuous soft seat, unobstructed glass.
      cushioned(g,mat.fabric,0,.49,0,1.86,.18,.60);
      cushioned(g,mat.fabric,0,.71,.25,1.86,.30,.15);
      attachBox(g,mat.timber,0,.35,0,1.91,.09,.64);
      for(const x of [-.74,.74])attachBox(g,mat.bronze,x,.18,0,.07,.35,.51);
    }
    interactive(g, { id, kind: 'seat', label: 'ベンチ', floor, x, z, seatHeight: .58 });
    solid(floor, x, z, 1.8, .65);
    if(floor===59)replaceVisual(g,'sofa_03',1.92,1.07,.68);
  }
  function table(floor, id, x, z) {
    const g = new THREE.Group();
    contact(g,1.8,1.8);cylinder(g, mat.timber, 0, .75, 0, .68, .075);
    cylinder(g, mat.metal, 0, .38, 0, .055, .72);
    cylinder(g, mat.trim, 0, .045, 0, .34, .075);
    g.position.set(x, floorHeight(floor), z); root.add(g);
    solid(floor, x, z, 1.16, 1.16);
    const mug = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(.10, .08, .14, 20, 1, true), mat.ceramic);
    cup.position.y = .08; mug.add(cup);
    cylinder(mug, mat.coffee, 0, .13, 0, .082, .01);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(.051, .014, 8, 16), mat.ceramic);
    handle.position.set(.12, .08, 0); mug.add(handle);
    const spec=PROP_BY_ID.get(`cup-${id}`);interactive(mug, {id:spec.id,kind:'item',label:'コーヒーカップ',floor:spec.floor,x:spec.x,z:spec.z,y:spec.y});
  }
  function plant(floor, x, z, inset=false) {
    const g = new THREE.Group(), rnd = seededRandom(Math.round((x + 30) * 120 + z * 23 + floor));
    if(!inset){contact(g,1.3,1.3);
    cylinder(g, mat.pot, 0, .29, 0, .35, .58, .25,32);
    cylinder(g, mat.soil, 0, .58, 0, .32, .018);}
    const trunk=cylinder(g,mat.soil,0,.98,0,.023,1.36,.049,12);trunk.rotation.z=.045;
    const leafGeo=leafGeometry(),count=quality.leafCount;
    const leaves=new THREE.InstancedMesh(leafGeo,mat.leaf,count),dummy=new THREE.Object3D(),color=new THREE.Color();
    const branches=18;
    for(let b=0;b<branches;b++){
      const angle=b*2.399+rnd()*.45,h=.72+b*.067,r=.16+.47*Math.sin(b/branches*Math.PI);
      const dx=Math.cos(angle)*r,dz=Math.sin(angle)*r;
      const branch=cylinder(g,mat.timber,dx*.5,h+.13,dz*.5,.006,Math.hypot(r,.26),.014,8);
      branch.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(dx,.26,dz).normalize());
    }
    for(let i=0;i<count;i++){
      const b=i%branches,angle=b*2.399,h=.72+b*.067,r=.16+.47*Math.sin(b/branches*Math.PI),a=angle+(rnd()-.5)*1.8,t=.45+rnd()*.73;
      dummy.position.set(Math.cos(a)*r*t,h+.22+rnd()*.27,Math.sin(a)*r*t);
      const size=.13+rnd()*.22;dummy.scale.set(size*.65,size,size);
      dummy.rotation.set((rnd()-.5)*1.2,-a+Math.PI/2,(rnd()-.5)*.95);
      dummy.updateMatrix();leaves.setMatrixAt(i,dummy.matrix);
      color.setHSL(.21+rnd()*.085,.34+rnd()*.32,.25+rnd()*.21);leaves.setColorAt(i,color);
    }
    leaves.computeBoundingSphere();g.add(leaves);
    g.position.set(x, floorHeight(floor), z); root.add(g); solid(floor, x, z, .70, .70);
    if(!inset&&(quality.name==='high'||(quality.name==='medium'&&x<0&&z<0)))replaceVisual(g,'potted_plant_02',.95,1.95,.95);
  }
  // Original fictional exhibition props, away from the window and core.
  for(const p of PROPS.filter(p=>p.type!=='cup')){
    if(p.type==='stool'){const g=new THREE.Group();cushioned(g,mat.fabric,0,.30,0,.45,.15,.45);for(const x of [-.15,.15])for(const z of [-.15,.15])attachBox(g,mat.timber,x,.135,z,.075,.27,.075);interactive(g,{id:p.id,kind:'item',label:'ミニスツール',floor:p.floor,x:p.x,z:p.z,y:p.y});continue}
    const stand=new THREE.Group();stand.position.set(p.x,floorHeight(p.floor),p.z);root.add(stand);
    cylinder(stand,mat.metal,0,.44,0,.16,.84);
    cylinder(stand,mat.trim,0,.855,0,.25,.08);
    cylinder(stand,mat.trim,0,.035,0,.23,.07);
    solid(p.floor,p.x,p.z,.40,.40);
    const g=new THREE.Group();
    if(p.type==='orb'){
      const gem=new THREE.Mesh(new THREE.IcosahedronGeometry(.16,2),new THREE.MeshStandardMaterial({color:0x58b3ba,roughness:.25,metalness:.36,emissive:0x155d63,emissiveIntensity:.15}));
      gem.position.y=.17;g.add(gem);
      cylinder(g,mat.bronze,0,.02,0,.112,.04);
    }else{
      const stone=new THREE.Mesh(new THREE.DodecahedronGeometry(.135,1),mat.ceramic);stone.position.y=.145;g.add(stone);
      cylinder(g,mat.trim,0,.025,0,.095,.05);
    }
    interactive(g,{id:p.id,kind:'item',label:p.type==='orb'?'光のオブジェ':'展示用オブジェ',floor:p.floor,x:p.x,z:p.z,y:p.y});
  }
  for (const z of [-3.4, 3.4]) for (const x of [-5.5, 5.5]) plant(58, x, z);
  for (const [i, x] of [-11.6, -8.8, 8.8, 11.6].entries()) {
    table(58, `cafe-${i}`, x, 8.1);
    chair(58, `cafe-chair-${i}a`, x, 6.9);
    chair(58, `cafe-chair-${i}b`, x, 9.3, Math.PI);
  }
  for (const floor of [59, 60, 61]) {
    for (const [i, x] of [-10.5, 0, 10.5].entries())
      bench(floor, `window-bench-${floor}-${i}`, x, 10.6, Math.PI);
    for (const [i, x] of [-11.8, 11.8].entries()) {
      plant(floor, x, -7.1);
      if (floor === 59) {
        table(floor, `lounge-${i}`, x, 7.5); chair(floor, `lounge-chair-${i}`, x, 6.13);
      }
    }
  }
  for(const floor of [59,60]){
    for(const [i,x] of [-9,-2.8,3.6,9].entries()){
      bench(floor,`north-bench-${floor}-${i}`,x,-11.25,Math.PI);
      if(i===0||i===3)plant(floor,x+1.4,-11.1);
    }
  }
  const cafe = new THREE.Group();
  attachBox(cafe, mat.timber, 0, .60, 0, 5.9, 1.1, 1.0);
  attachBox(cafe, mat.cream, 0, 1.18, 0, 6.1, .11, 1.18);
  attachBox(cafe, mat.dark, 1.9, 1.47, .1, .75, .45, .56);
  attachBox(cafe, mat.metal, -1.8, 1.40, .08, .70, .40, .52);
  for(const x of [-1.4,1.4])attachBox(cafe,mat.metal,x,1.72,.24,.055,1.18,.055);
  attachBox(cafe,mat.trim,0,2.23,.23,2.82,.71,.075);
  signage(cafe, 'SKY CAFE', 0, 2.23, .24, 2.7, .65);
  interactive(cafe, { id: 'cafe-counter', kind: 'cafe', label: 'カフェ', floor: 58, x: 9.7, z: -9.4 });
  solid(58, 9.7, -9.4, 5.9, 1.0);
  const staff = createPerson({staff:true});
  staff.position.set(9.4, 0, -10.6); root.add(staff);

  // A viewing panel and a compact retail counter suggest their actual room functions.
  const shop = new THREE.Group(); attachBox(shop, mat.timber, 0, .6, 0, 4.4, 1.15, .85);
  attachBox(shop, mat.cream, 0, 1.2, 0, 4.5, .09, .95);
  signage(shop, 'SHOP', 0, 2.0, .2, 1.65, .51);
  shop.position.set(9.5, floorHeight(59), -9.5); root.add(shop); solid(59, 9.5, -9.5, 4.4, .85);

  const observatory = new THREE.Group();
  contact(observatory,3.4,1.7);
  attachBox(observatory, mat.timber, 0, .59, 0, 2.6, 1.10, .8);
  attachBox(observatory, mat.trim, 0,.13,.0,2.64,.22,.86);
  attachBox(observatory,mat.lamp,0,.96,.41,2.45,.05,.015);
  attachBox(observatory,mat.dark,.64,1.32,.02,.42,.23,.28);
  attachBox(observatory,mat.metal,-.7,1.26,.09,.40,.12,.29);
  attachBox(observatory, mat.cream, 0, 1.17, 0, 2.75, .085, .87);
  for(const x of [-1.1,1.1])attachBox(observatory,mat.metal,x,1.57,.17,.045,.82,.045);
  attachBox(observatory,mat.trim,0,2,.16,2.43,.59,.065);
  signage(observatory, 'OBSERVATORY', 0, 2, .17, 2.35, .55);
  observatory.position.set(9.5, floorHeight(60), -9.5); root.add(observatory);
  solid(60, 9.5, -9.5, 2.6, .8);

  // Architectural detailing. Existing interactive IDs and positions stay intact.
  for(const [x,z] of [[-5.0,0],[5.0,0]]){
    const g=new THREE.Group();g.position.set(x,0,z);root.add(g);
    attachBox(g,mat.timber,0,.26,0,1.5,.52,2.7);
    attachBox(g,mat.soil,0,.51,0,1.35,.035,2.55);
    solid(58,x,z,1.5,2.7);
    for(const dz of [-.82,0,.82])plant(58,x,z+dz,true);
  }
  // 58F café: vertical wood fluting, espresso equipment, illuminated rear display.
  for(let x=-2.76;x<2.8;x+=.14)attachBox(cafe,mat.timber,x,.56,.515,.065,1.02,.035);
  attachBox(cafe,mat.trim,0,.13,.52,5.9,.18,.055);
  attachBox(cafe,mat.lamp,0,1.10,.55,5.7,.036,.035);
  const backBar=new THREE.Group();backBar.position.set(9.7,0,-11.85);root.add(backBar);
  attachBox(backBar,mat.trim,0,1.34,0,5.8,2.68,.38);
  for(const y of [.85,1.44,2.04,2.56]){
    attachBox(backBar,mat.timber,0,y,.27,5.7,.09,.47);
    attachBox(backBar,mat.lamp,0,y-.07,.44,5.5,.027,.03);
  }
  for(let i=0;i<9;i++)for(const y of [1.44,2.04]){
    cylinder(backBar,mat.ceramic,-2.28+i*.55,y+.10,.29,.08,.17,.065,16);
  }
  solid(58,9.7,-11.85,5.8,.7);
  // Soft pendant shades concentrated over existing café seating.
  for(const x of [-11.6,-8.8,8.8,11.6]){
    cylinder(root,mat.trim,x,3.78,8.1,.018,1.1,.018,12);
    cylinder(root,mat.bronze,x,3.20,8.1,.12,.28,.35,24);
    cylinder(root,mat.lamp,x,3.052,8.1,.27,.035,.27,24);
  }
  // 59F: textile zones make the seating area read as a quieter hotel lounge.
  attachBox(root,mat.carpet,0,5.004,-10.9,30.7,.022,3.55);
  attachBox(root,mat.carpet,0,5.004,10.7,30.7,.022,3.8);
  for(const z of [-9.1,8.8])attachBox(root,mat.bronze,0,5.027,z,30.7,.025,.04);
  for(const x of [-11.8,11.8]){
    attachBox(root,mat.carpet,x,floorHeight(59)+.004,7.5,3.3,.022,3.85);
    attachBox(root,mat.bronze,x,floorHeight(59)+.035,9.39,3.3,.03,.045);
  }
  for(let i=0;i<9;i++){
    const x=7.55+i*.47;
    attachBox(shop,mat.timber,x-9.5,.55,.45,.30,.88,.035);
  }
  // 60F: clean bronze panorama handrail and ceramic wayfinding plinths,
  // without obscuring the views or adding non-functional interaction prompts.
  for(const z of [-12.70,12.70])attachBox(root,mat.bronze,0,11.05,z,31.3,.065,.065);
  for(const x of [-15.70,15.70])attachBox(root,mat.bronze,x,11.05,0,.065,.065,25.4);
  for(const z of [-7.2,7.2])for(const x of [-14.65,14.65]){
    const g=new THREE.Group();g.position.set(x,10,z);root.add(g);
    cylinder(g,mat.trim,0,.40,0,.15,.8,.21,24);
    const plate=attachBox(g,mat.bronze,0,.85,0,.53,.065,.40);plate.rotation.x=-.25;
    solid(60,x,z,.55,.55);
  }
  // Roof: clad the exposed elevator headhouse as a believable weatherproof structure.
  attachBox(root,mat.slate,0,17.25,-11.8,4.7,4.5,.20);
  for(const x of [-2.24,2.24]){
    attachBox(root,mat.slate,x,17.25,-11.0,.18,4.5,1.8);
    solid(61,x,-11.0,.18,1.8);
  }
  attachBox(root,mat.trim,0,19.57,-11.0,4.9,.19,2.0);
  attachBox(root,mat.bronze,0,19.45,-9.96,4.88,.10,.12);
  for(const x of [-2.05,2.05])attachBox(root,mat.lamp,x,17.8,-10.06,.06,.48,.05);
  solid(61,0,-11.8,4.7,.2);
  // Roof: weather-resistant textured deck, edge safety band and flush lighting.
  for(const z of [-12.3,12.3])attachBox(root,mat.bronze,0,15.006,z,30.8,.016,.065);
  for(const x of [-15.3,15.3])attachBox(root,mat.bronze,x,15.006,0,.065,.016,24.6);
  for(const z of [-12.2,12.2])for(let x=-13.5;x<=13.5;x+=3){
    attachBox(root,mat.trim,x,15.03,z,.38,.075,.18);
    attachBox(root,mat.lamp,x,15.073,z,.25,.018,.095);
  }

  // Architecturally distinct finishes; preserve circulation and all interactive IDs.
  // Garden: layered planters with low ornamental grasses, pebbled beds and warm timber seating.
  for(const x of [-5,5]){
    const g=new THREE.Group();g.position.set(x,0,0);root.add(g);
    const gravel=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.045,1),mat.stone,180),d=new THREE.Object3D(),r=seededRandom(x+100);
    for(let i=0;i<180;i++){d.position.set((r()-.5)*1.18,.55,(r()-.5)*2.36);d.scale.setScalar(.65+r()*.8);d.rotation.set(r(),r(),r());d.updateMatrix();gravel.setMatrixAt(i,d.matrix)}g.add(gravel);
    const groundcover=new THREE.InstancedMesh(leafGeometry(),mat.leaf,quality.name==='high'?380:quality.name==='medium'?220:110);
    const green=new THREE.Color();
    for(let i=0;i<groundcover.count;i++){
      d.position.set((r()-.5)*1.18,.58+r()*.08,(r()-.5)*2.36);
      const width=.07+r()*.09,length=.15+r()*.20;d.scale.set(width,width,length);
      d.rotation.set(-.6+r()*1.2,r()*Math.PI*2,-.50+r());d.updateMatrix();
      groundcover.setMatrixAt(i,d.matrix);green.setHSL(.20+r()*.10,.44+r()*.2,.24+r()*.13);groundcover.setColorAt(i,green);
    }groundcover.computeBoundingSphere();g.add(groundcover);
    for(const side of [-1,1])attachBox(g,mat.bronze,side*.74,.51,0,.035,.05,2.72);
  }
  // Restaurant banquettes gain upholstered backs and brass feet; café gets espresso machine detail.
  for(const x of [-2.12,-1.72]){
    cylinder(cafe,mat.metal,x,1.32,.42,.075,.16,.075,24);
    const h=attachBox(cafe,mat.trim,x,1.28,.54,.052,.06,.23);h.rotation.y=.10;
    cylinder(cafe,mat.ceramic,x,1.23,.48,.075,.10,.06,24);
  }
  for(const x of [-.5,0,.5])cylinder(cafe,mat.ceramic,x,1.30,.0,.095,.18,.065,24);
  // Non-interactive detail attached to existing counter: steam wand, cup rack,
  // brass pull handles, illuminated menu, appliance feet and drip tray.
  attachBox(cafe,mat.metal,-1.83,1.215,.34,.82,.04,.39);
  attachBox(cafe,mat.trim,-1.83,1.27,.35,.73,.032,.33);
  for(let i=0;i<8;i++)attachBox(cafe,mat.metal,-2.14+i*.088,1.292,.34,.024,.014,.28);
  const wand=cylinder(cafe,mat.metal,-1.44,1.34,.47,.018,.25,.018,16);wand.rotation.z=-.28;
  for(let i=0;i<4;i++)cylinder(cafe,mat.ceramic,-2.08+i*.13,1.68,.09,.065,.09,.055,20);
  for(const x of [-2.6,2.6])attachBox(cafe,mat.bronze,x,.89,.55,.04,.30,.08);

  // 59F: dark timber ceiling and real pendant volumes as a contrast to the light observatory.
  for(const z of [-8.3,8.3])for(const x of [-12,-8,8,12]){
    cylinder(root,mat.bronze,x,8.9,z,.017,.95,.017,12);
    cylinder(root,mat.bronze,x,8.42,z,.20,.23,.34,32);
    cylinder(root,mat.lamp,x,8.292,z,.29,.024,.29,32);
  }
  // 60F: gallery soffit with long recessed channels and structural mullion caps.
  for(const z of [-7.8,7.8]){
    attachBox(root,mat.trim,0,14.53,z,30.7,.08,.24);
    attachBox(root,mat.lamp,0,14.48,z,30.5,.023,.055);
  }
  // Roof: a visual landing-area marking on the west strip; the central safety void stays intact.
  const pad=new THREE.Group();pad.position.set(-11.5,15.028,0);root.add(pad);
  const marking=new THREE.MeshStandardMaterial({color:0xe2e5d9,roughness:.94,emissive:0x30352a,emissiveIntensity:light.night*.12});
  const padBase=new THREE.Mesh(new THREE.CircleGeometry(3.73,96),new THREE.MeshStandardMaterial({color:0x304345,roughness:.92}));
  padBase.rotation.x=-Math.PI/2;padBase.position.y=-.009;pad.add(padBase);
  const ring=new THREE.Mesh(new THREE.RingGeometry(3.31,3.42,96),marking);ring.rotation.x=-Math.PI/2;ring.position.y=.006;pad.add(ring);
  for(const x of [-.63,.63])attachBox(pad,marking,x,.012,0,.24,.012,2.5);
  attachBox(pad,marking,0,.012,0,1.34,.012,.24);
  for(const angle of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
    const x=Math.cos(angle)*3.68,z=Math.sin(angle)*3.68;
    cylinder(pad,mat.trim,x,.035,z,.10,.07,.10,16);
    cylinder(pad,mat.lamp,x,.077,z,.065,.02,.065,16);
  }
  // Flush parapet base gives the roof a structural edge without hiding the view.
  for(const z of [-12.87,12.87])attachBox(root,mat.slate,0,15.13,z,31.8,.26,.22);
  for(const x of [-15.87,15.87])attachBox(root,mat.slate,x,15.13,0,.22,.26,25.8);

  function walkable(floor, x, z) {
    if (!LEVELS.includes(floor) || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (Math.abs(x) > WIDTH / 2 - .30 || Math.abs(z) > DEPTH / 2 - .30) return false;
    return floor === 58 || Math.abs(x) >= VOID_X + .27 || Math.abs(z) >= VOID_Z + .27;
  }
  function spawn(floor) {
    const safeFloor = LEVELS.includes(floor) ? floor : 60;
    return new THREE.Vector3(-10, floorHeight(safeFloor), -8.4);
  }
  function setItem(id, state) {
    const object = objects.get(id);
    if (!object || !state || object.kind !== 'item') return;
    if ([state.x, state.y, state.z].every(Number.isFinite)) {
      object.mesh.position.set(state.x, state.y, state.z);
      // Geometry identity remains stable; subsequent interactions follow the moved object.
      const floor = Number.isInteger(state.floor)?state.floor:Math.floor((state.y + .15) / FLOOR_STEP) + 58;
      object.floor = Math.min(61, Math.max(58, floor));
    }
    if (Number.isFinite(state.yaw)) object.mesh.rotation.y = state.yaw;
    if (Number.isFinite(state.roll)) object.mesh.rotation.z = state.roll;
    if (typeof state.broken === 'boolean') object.mesh.visible = !state.broken;
  }

  // Combine stationary components within objects without merging interactive roots.
  // Instance leaves and transparent contact shadows keep their original draw path.
  for(const group of root.children.filter(o=>o.isGroup)){
    const buckets=new Map();
    for(const o of group.children){
      if(!o.isMesh||o.isInstancedMesh||Array.isArray(o.material)||o.material.transparent)continue;
      const key=o.material.uuid;if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(o);
    }
    for(const same of buckets.values()){
      if(same.length<3)continue;
      const geometries=same.map(o=>{o.updateMatrix();const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();return g.applyMatrix4(o.matrix)});
      const merged=mergeGeometries(geometries,false);geometries.forEach(g=>g.dispose());if(!merged)continue;
      const batch=new THREE.Mesh(merged,same[0].material);batch.name='object-detail-batch';
      // Person templates share their source geometries, so never dispose those here.
      for(const old of same)group.remove(old);
      group.add(batch);
    }
  }
  const batches=new Map();
  for(const mesh of [...root.children]){
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.material.transparent||Array.isArray(mesh.material))continue;
    const key=mesh.material.uuid+':'+Math.floor((mesh.position.y+.08)/FLOOR_STEP);
    if(!batches.has(key))batches.set(key,[]);
    batches.get(key).push(mesh);
  }
  for(const meshes of batches.values()){
    if(meshes.length<3)continue;
    const geometries=meshes.map(mesh=>{mesh.updateMatrix();return mesh.geometry.clone().applyMatrix4(mesh.matrix);});
    const combined=mergeGeometries(geometries,false);
    for(const geometry of geometries)geometry.dispose();
    if(!combined)continue;
    const batch=new THREE.Mesh(combined,meshes[0].material);
    batch.name='static-architecture-batch';
    for(const mesh of meshes){root.remove(mesh);mesh.geometry.dispose();}
    root.add(batch);
  }
  root.traverse(o=>{if(o.isMesh&&!o.material?.transparent){o.receiveShadow=true;o.castShadow=true}});
  loadVisuals();
  return { interactables, colliders, floorHeight, spawn, spawnYaw: -1.18, spawnPitch: -.09, viewForFloor(floor){return {yaw:({58:-2.12,59:-1.64,60:-1.18,61:2.95})[floor]??-1.18,pitch:floor===61?-.22:-.09}}, walkable, lightFloor, update(time,dt=.016) {animatePerson(staff,{gesture:'idle',speed:0},dt)}, setItem };
}
