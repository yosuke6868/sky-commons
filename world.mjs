import * as THREE from 'three';
import {QUALITY,osakaLight,leafGeometry,createPerson} from './graphics.mjs';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {finishMaps} from './finish.mjs';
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

function materials(quality) {
  const size=quality.name==='low'?256:512;
  const stone=finishMaps('stone',size),marble=finishMaps('marble',size),wood=finishMaps('wood',size),carpet=finishMaps('carpet',size),roof=finishMaps('roof',size),fabric=finishMaps('fabric',size);
  const m = (color, roughness = .65, metalness = 0, other = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...other });
  return {
    stone: m(0xffffff, .88, .02, stone),
    deck: m(0xffffff, .92, .02, wood),
    concrete: m(0xc9bdac, .70), ceiling: m(0xd8d2c6, .82),
    carpet:m(0xffffff,1,0,carpet),
    marble:m(0xffffff,.94,.02,marble), bronze:m(0x9a7550,.32,.73),
    slate:m(0xffffff,1,0,roof), soil:m(0x392c22,.95), foliage:m(0xb3c7a2,.78),
    metal: m(0x72797b, .25, .72), trim: m(0x141b21, .35, .5),
    cream: m(0xb6b3ae, .72), fabric: new THREE.MeshPhysicalMaterial({color:0xa6947e,roughness:.88,sheen:1,sheenColor:new THREE.Color(0xc8b8a1),sheenRoughness:.8,...fabric}),
    leather: m(0x454141, .55), timber: m(0xb69f86, .92, .02, wood),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xd5edf0, transparent: true, opacity: .075,
      roughness: .065, metalness: .12, side: THREE.DoubleSide, depthWrite: false }),
    glassFloor: new THREE.MeshPhysicalMaterial({ color: 0x7ba6b4, transparent: true, opacity: .28,
      roughness: .12, metalness: .15, side: THREE.DoubleSide, depthWrite: false }),
    lamp: m(0xe7d6ae, .5, 0, { emissive: 0xffd7a3, emissiveIntensity: 1.7 }),
    sign: m(0x86bfcb, .6, 0, { emissive: 0x337e91, emissiveIntensity: .65 }),
    dark: m(0x192027, .4), leaf: m(0x45652c, .75,0,{side:THREE.DoubleSide}),
    pot: m(0x4e514f, .85), ceramic: m(0xe8dfd0, .27),
    coffee: m(0x4b2d1a, .3), skin: m(0xc79882, .8)
  };
}

function attachBox(parent, mat, x, y, z, width, height, depth, rotation = 0) {
  const geo = new THREE.BoxGeometry(width, height, depth);
  // Texture scale follows metres, not the size of each slab or furniture face.
  if(mat.map && (mat.map.isCanvasTexture||mat.map.isDataTexture)){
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
  scene.background = new THREE.Color(0x101b34).lerp(new THREE.Color(0x8aabcb),light.daylight);
  scene.fog = new THREE.FogExp2(new THREE.Color(0x182238).lerp(new THREE.Color(0xb4c9db),light.daylight), .000042);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(29500, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { low: { value: new THREE.Color(0x202b40).lerp(new THREE.Color(0xb8cfe1),light.daylight) }, high: { value: new THREE.Color(0x071227).lerp(new THREE.Color(0x467eae),light.daylight) }, daylight:{value:light.daylight} },
    vertexShader: 'varying vec3 direction;void main(){direction=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `uniform vec3 low;uniform vec3 high;uniform float daylight;varying vec3 direction;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      void main(){vec3 d=normalize(direction);float a=smoothstep(-.06,.69,d.y);vec3 c=mix(low,high,a);
      float sun=max(0.,dot(d,normalize(vec3(-.72,.43,.55))));c+=daylight*(vec3(.23,.15,.06)*pow(sun,16.)+vec3(1.5,1.2,.75)*pow(sun,1800.));
      if(d.y>.035){vec2 p=d.xz/(d.y+.16)*3.;float n=noise(p)*.55+noise(p*2.3)*.27+noise(p*5.1)*.12;
      float cloud=smoothstep(.49,.70,n)*smoothstep(.035,.24,d.y);c=mix(c,mix(vec3(.05,.07,.12),vec3(.88,.90,.93),daylight),cloud*.76);}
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

export function createWorld(scene,{quality=QUALITY.medium,light=osakaLight(new Date(),'day')}={}) {
  const mat = materials(quality), interactables = [], colliders = [], objects = new Map();
  const root = new THREE.Group(); root.name = 'commons-architecture'; scene.add(root);
  landscape(scene,light);
  scene.add(new THREE.HemisphereLight(0xdceaff, 0x988779, .14+.35*light.daylight));
  const moon = new THREE.DirectionalLight(0xffebd6, 2.05*light.daylight); moon.position.set(-55, 25, 35); moon.castShadow=false;moon.shadow.mapSize.set(2048,2048);
  Object.assign(moon.shadow.camera,{left:-26,right:26,top:28,bottom:-28,near:1,far:120});
  moon.shadow.normalBias=.02;moon.shadow.bias=-.0003;scene.add(moon);
  const fill = new THREE.DirectionalLight(0xffe4c5, .05+.09*light.daylight); fill.position.set(20, 15, 30); scene.add(fill);
  // A floor-local light supplies furniture shadows without upper floors blocking it.
  const interiorKey = new THREE.DirectionalLight(0xffecd1,.82);
  interiorKey.castShadow=true;interiorKey.shadow.mapSize.set(quality.shadowSize,quality.shadowSize);
  Object.assign(interiorKey.shadow.camera,{left:-20,right:20,top:18,bottom:-18,near:.3,far:46});
  interiorKey.shadow.normalBias=.018;interiorKey.shadow.bias=-.0002;
  scene.add(interiorKey,interiorKey.target);
  // Reposition the four active luminaire pools rather than keeping dozens of
  // point lights alive on unoccupied levels. They light the actual circulation.
  const coreLights=[];
  const lampPools=[[-12,-8],[12,-8],[-12,8],[12,8]].map(([x,z])=>{
    const lamp=new THREE.PointLight(0xffdfae,0,12,2);scene.add(lamp);return {lamp,x,z};
  });
  function lightFloor(floor){
    const y=floorHeight(floor);for(const {point,level} of coreLights)point.intensity=level===floor?24+45*light.night:0;interiorKey.position.set(-17,y+4.35,-9);interiorKey.target.position.set(0,y,0);
    interiorKey.target.updateMatrixWorld();interiorKey.shadow.needsUpdate=true;
    interiorKey.intensity=floor===61?1.5*light.daylight+.08:.40+.82*light.daylight;
    for(const {lamp,x,z} of lampPools){
      lamp.position.set(x,y+(floor===61?.35:4.05),z);
      lamp.intensity=floor===61?light.night*14:8+light.night*(floor===59?110:88);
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
      attachBox(root, floorMat, 0, y - .26, -VOID_Z - strip / 2, longWidth, .5, strip);
      attachBox(root, floorMat, 0, y - .26, VOID_Z + strip / 2, longWidth, .5, strip);
      attachBox(root, floorMat, -VOID_X - side / 2, y - .26, 0, side, .5, VOID_Z * 2);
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
    for (const z of [-DEPTH / 2, DEPTH / 2]) {
      attachBox(root, mat.glass, 0, y + wallH / 2, z, WIDTH - .2, wallH, .055);
      attachBox(root, mat.trim, 0, y + wallH, z, WIDTH, .085, .14);
      attachBox(root,mat.metal,0,y+.055,z,WIDTH,.11,.14);
      for (let x = -WIDTH / 2; x <= WIDTH / 2; x += WIDTH / 8)
        attachBox(root, mat.trim, x, y + wallH / 2, z, .075, wallH, .16);
    }
    for (const x of [-WIDTH / 2, WIDTH / 2]) {
      attachBox(root, mat.glass, x, y + wallH / 2, 0, .055, wallH, DEPTH - .2);
      attachBox(root, mat.trim, x, y + wallH, 0, .14, .085, DEPTH);
      attachBox(root,mat.metal,x,y+.055,0,.14,.11,DEPTH);
      for (let z = -DEPTH / 2; z <= DEPTH / 2; z += DEPTH / 6)
        attachBox(root, mat.trim, x, y + wallH / 2, z, .13, wallH, .075);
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
          attachBox(root, floor===60?mat.marble:mat.concrete, x, y + 2.24, columnZ, .72, 4.48, .72);
          for(const h of [1.1,2.2,3.3])attachBox(root,mat.bronze,x,y+h,columnZ,.735,.018,.735);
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
    const point = new THREE.PointLight(0xffd9b1, 28+45*light.night, 12, 2);
    point.position.set(-5, y + 3.7, floor === 61 ? 9 : -8); root.add(point);coreLights.push({point,level:floor});point.intensity=floor===60?24+45*light.night:0;
  }

  function chair(floor, id, x, z, yaw = 0) {
    const group = new THREE.Group(); group.rotation.y = yaw;
    contact(group,1.1,1.1);cushioned(group,mat.fabric,0,.49,0,.58,.14,.55);
    const shell=new THREE.Mesh(new THREE.LatheGeometry([new THREE.Vector2(.29,.04),new THREE.Vector2(.32,.13),new THREE.Vector2(.34,.38),new THREE.Vector2(.32,.53)],32,Math.PI*.53,Math.PI*.94),mat.timber);shell.position.set(0,.48,0);shell.rotation.y=Math.PI;group.add(shell);
    cushioned(group,mat.fabric,0,.79,.22,.52,.48,.13);
    for (const dx of [-.21, .21]) for (const dz of [-.20, .20]){
      const leg=cylinder(group,mat.bronze,dx,.22,dz,.026,.47,.018,16);
      leg.rotation.z=-dx*.38;leg.rotation.x=dz*.36;
    }
    interactive(group, { id, kind: 'seat', label: '椅子', floor, x, z, seatHeight: .55 });
    solid(floor, x, z, .55, .55);
  }
  function bench(floor, id, x, z, yaw = 0) {
    const g = new THREE.Group(); g.rotation.y = yaw;
    contact(g,2.5,1.4);
    if(floor===59){
      // Tailored lounge sofa: sculpted upholstery, wrapped arms, recessed plinth.
      cushioned(g,mat.leather,0,.40,0,1.92,.26,.68);
      for(const x of [-.59,0,.59]){
        cushioned(g,mat.fabric,x,.57,-.015,.57,.16,.57);
        attachBox(g,mat.leather,x,.505,-.305,.53,.025,.017);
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
  }
  function table(floor, id, x, z) {
    const g = new THREE.Group();
    contact(g,1.8,1.8);cylinder(g, mat.timber, 0, .75, 0, .68, .075);
    cylinder(g, mat.metal, 0, .38, 0, .055, .72);
    cylinder(g, mat.trim, 0, .045, 0, .34, .075);
    g.position.set(x, floorHeight(floor), z); root.add(g);
    solid(floor, x, z, 1.16, 1.16);
    const mug = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.LatheGeometry([[0,.015],[.068,.015],[.079,.025],[.092,.13],[.10,.15],[.094,.153],[.087,.14],[.069,.035],[0,.035]].map(p=>new THREE.Vector2(...p)),32), mat.ceramic); mug.add(cup);
    cylinder(mug, mat.coffee, 0, .136, 0, .085, .008);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(.051, .014, 8, 16), mat.ceramic);
    handle.position.set(.12, .08, 0); mug.add(handle);
    interactive(mug, { id: `cup-${id}`, kind: 'item', label: 'コーヒーカップ', floor, x: x + .18, z: z + .08, y: floorHeight(floor) + .80 });
  }
  function plant(floor, x, z, inset=false) {
    const g = new THREE.Group(), rnd = seededRandom(Math.round((x + 30) * 120 + z * 23 + floor));
    if(!inset){contact(g,1.3,1.3);
    const pot=new THREE.Mesh(new THREE.LatheGeometry([[0,0],[.23,0],[.25,.035],[.32,.43],[.35,.55],[.35,.59],[.31,.59],[.30,.55],[.27,.09],[0,.09]].map(p=>new THREE.Vector2(...p)),40),mat.pot);g.add(pot);
    cylinder(g, mat.soil, 0, .58, 0, .32, .018);}
    const trunk=cylinder(g,mat.timber,0,.98,0,.023,1.36,.049,12);trunk.rotation.z=.045;
    const leafGeo=leafGeometry(),count=quality.leafCount;
    const leaves=new THREE.InstancedMesh(leafGeo,mat.leaf,count),dummy=new THREE.Object3D(),color=new THREE.Color();
    const branches=12;
    for(let b=0;b<branches;b++){
      const angle=b*2.399+rnd()*.45,h=.76+b*.094,r=.20+.36*Math.sin(b/branches*Math.PI);
      const dx=Math.cos(angle)*r,dz=Math.sin(angle)*r;
      const branch=cylinder(g,mat.timber,dx*.5,h+.13,dz*.5,.006,Math.hypot(r,.26),.014,8);
      branch.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(dx,.26,dz).normalize());
    }
    for(let i=0;i<count;i++){
      const b=i%branches,angle=b*2.399,h=.76+b*.094,r=.20+.36*Math.sin(b/branches*Math.PI),a=angle+(rnd()-.5)*1.8,t=.45+rnd()*.73;
      dummy.position.set(Math.cos(a)*r*t,h+.22+rnd()*.27,Math.sin(a)*r*t);
      const size=.12+rnd()*.15;dummy.scale.set(size*.52,size,size);
      dummy.rotation.set((rnd()-.5)*1.2,-a+Math.PI/2,(rnd()-.5)*.95);
      dummy.updateMatrix();leaves.setMatrixAt(i,dummy.matrix);
      color.setHSL(.21+rnd()*.065,.32+rnd()*.22,.38+rnd()*.18);leaves.setColorAt(i,color);
    }
    leaves.computeBoundingSphere();g.add(leaves);
    g.position.set(x, floorHeight(floor), z); root.add(g); solid(floor, x, z, .70, .70);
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
  cushioned(cafe,mat.dark,1.9,1.47,.1,.75,.45,.56);
  const grinder=cylinder(cafe,mat.metal,1.9,1.77,.1,.17,.26,.15,32);
  cylinder(cafe,mat.dark,1.9,1.92,.1,.19,.045,.19,32);
  cushioned(cafe,mat.metal,-1.8,1.41,.08,.85,.45,.62);
  attachBox(cafe,mat.dark,-1.8,1.39,.405,.76,.28,.04);
  attachBox(cafe,mat.bronze,-1.8,1.57,.43,.76,.075,.045);
  for(const x of [-2.08,-1.82,-1.56])cylinder(cafe,mat.trim,x,1.57,.46,.034,.04,.034,16);
  attachBox(cafe,mat.metal,-1.8,1.26,.43,.77,.03,.28);
  for(let x=-2.15;x<-1.4;x+=.055)attachBox(cafe,mat.trim,x,1.28,.43,.018,.009,.23);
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
  for(const x of [-2.13,2.13])for(let y=16.2;y<19.2;y+=.12)attachBox(root,mat.metal,x,y,-9.98,.24,.043,.09);
  for(const x of [-2.18,2.18])for(let y=16.0;y<19.5;y+=.24)attachBox(root,mat.metal,x,y,-11.0,.07,.045,1.8);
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
    const blades=new THREE.InstancedMesh(leafGeometry(),mat.leaf,quality.name==='low'?220:720);
    for(let i=0;i<blades.count;i++){d.position.set((r()-.5)*1.25,.58+r()*.15,(r()-.5)*2.38);d.rotation.set(Math.PI/2+(r()-.5)*1.4,r()*6.28,(r()-.5)*1.4);d.scale.set(.055,.28+r()*.12,.12);d.updateMatrix();blades.setMatrixAt(i,d.matrix);blades.setColorAt(i,new THREE.Color().setHSL(.20+r()*.065,.35,.42+r()*.23));}g.add(blades);
    for(const side of [-1,1])attachBox(g,mat.bronze,side*.74,.51,0,.035,.05,2.72);
  }
  // A central skylit garden island: a sculpted raised bed, multi-trunk
  // evergreen and layered groundcover replace the previously empty atrium deck.
  // Keep four circulation aisles around it and register its actual obstruction.
  {
    const garden=new THREE.Group();root.add(garden);
    const rnd=seededRandom(5816),profile=[[0,0],[1.64,0],[1.74,.07],[1.86,.44],[1.86,.56],[1.72,.58],[1.64,.50],[0,.50]];
    const vessel=new THREE.Mesh(new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),64),mat.marble);garden.add(vessel);
    cylinder(garden,mat.soil,0,.53,0,1.64,.07,1.64,64);
    cylinder(garden,mat.bronze,0,.095,0,1.72,.045,1.72,64);
    const leaf=leafGeometry(),count=quality.name==='low'?900:quality.name==='high'?3000:1800;
    const canopy=new THREE.InstancedMesh(leaf,mat.leaf,count),d=new THREE.Object3D(),color=new THREE.Color();
    const bark=new THREE.MeshStandardMaterial({color:0x6c533a,roughness:.98});
    const tips=[];
    for(let i=0;i<5;i++){
      const angle=i*2.399,base=new THREE.Vector3(Math.cos(angle)*.19,.52,Math.sin(angle)*.19),mid=new THREE.Vector3(Math.cos(angle)*.45,1.95+rnd()*.5,Math.sin(angle)*.45),top=new THREE.Vector3(Math.cos(angle)*(.95+rnd()*.3),3.25+rnd()*.85,Math.sin(angle)*(.95+rnd()*.3));
      const curve=new THREE.CatmullRomCurve3([base,mid,top]);
      const trunk=new THREE.Mesh(new THREE.TubeGeometry(curve,16,.075,12,false),bark);garden.add(trunk);
      for(let j=0;j<5;j++){
        const p=curve.getPoint(.48+j*.105),a=angle+j*2.399,tip=p.clone().add(new THREE.Vector3(Math.cos(a)*(.65+rnd()*.35),.45+rnd()*.40,Math.sin(a)*(.65+rnd()*.35)));
        const branch=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p,p.clone().lerp(tip,.54).add(new THREE.Vector3(0,.07,0)),tip]),8,.022,8,false),bark);garden.add(branch);tips.push(tip);
      }
      tips.push(top);
    }
    for(let i=0;i<count;i++){
      const t=tips[i%tips.length],a=rnd()*Math.PI*2,rad=Math.sqrt(rnd())*.50;
      d.position.set(t.x+Math.cos(a)*rad,t.y+(rnd()-.5)*.52,t.z+Math.sin(a)*rad);
      d.rotation.set((rnd()-.5)*1.8,a,(rnd()-.5)*1.5);
      const size=.12+rnd()*.13;d.scale.set(size*.65,size,size);d.updateMatrix();canopy.setMatrixAt(i,d.matrix);
      color.setHSL(.20+rnd()*.075,.38+rnd()*.24,.40+rnd()*.19);canopy.setColorAt(i,color);
    }
    canopy.computeBoundingSphere();garden.add(canopy);
    const cover=new THREE.InstancedMesh(leaf,mat.leaf,quality.name==='low'?300:900);
    for(let i=0;i<cover.count;i++){
      const a=rnd()*Math.PI*2,r=Math.sqrt(rnd())*1.56;
      d.position.set(Math.cos(a)*r,.57+rnd()*.11,Math.sin(a)*r);d.rotation.set(Math.PI/2+(rnd()-.5)*.9,a,(rnd()-.5)*.7);d.scale.set(.10,.25,.23);d.updateMatrix();cover.setMatrixAt(i,d.matrix);cover.setColorAt(i,color.setHSL(.22+rnd()*.055,.42,.44+rnd()*.16));
    }
    cover.computeBoundingSphere();garden.add(cover);
    solid(58,0,0,3.72,3.72);
  }
  // Restaurant banquettes gain upholstered backs and brass feet; café gets espresso machine detail.
  for(const x of [-2.12,-1.72]){
    cylinder(cafe,mat.metal,x,1.32,.42,.075,.16,.075,24);
    const h=attachBox(cafe,mat.trim,x,1.28,.54,.052,.06,.23);h.rotation.y=.10;
    cylinder(cafe,mat.ceramic,x,1.23,.48,.075,.10,.06,24);
  }
  for(const x of [-.5,0,.5])cylinder(cafe,mat.ceramic,x,1.30,.0,.095,.18,.065,24);
  // 59F: dark timber ceiling and real pendant volumes as a contrast to the light observatory.
  for(const z of [-8.3,8.3])for(const x of [-12,-8,8,12]){
    cylinder(root,mat.bronze,x,8.9,z,.017,.95,.017,12);
    cylinder(root,mat.bronze,x,8.42,z,.20,.23,.34,32);
    cylinder(root,mat.lamp,x,8.292,z,.29,.024,.29,32);
  }
  // Sculptural acoustic baffles over lounge circulation, raised above all players.
  for(const z of [-10.3,10.3])for(let x=-14.7;x<15;x+=.55){
    const height=.24+.10*Math.cos(x*.36);
    attachBox(root,mat.timber,x,9.32-height/2,z,.11,height,3.7);
  }
  // Stone panelled gallery walls above glass, deep perimeter light coves.
  for(const z of [-12.75,12.75])attachBox(root,mat.marble,0,14.17,z,31.7,.55,.22);
  for(const x of [-15.75,15.75])attachBox(root,mat.marble,x,14.17,0,.22,.55,25.7);
  // 60F: gallery soffit with long recessed channels and structural mullion caps.
  for(const z of [-7.8,7.8]){
    attachBox(root,mat.trim,0,14.53,z,30.7,.08,.24);
    attachBox(root,mat.lamp,0,14.48,z,30.5,.023,.055);
  }
  // Roof: a visual landing-area marking on the west strip; the central safety void stays intact.
  const pad=new THREE.Group();pad.position.set(-11.5,15.028,0);root.add(pad);
  const padPaint=new THREE.MeshStandardMaterial({color:0x374f4e,roughness:.95});
  const disk=new THREE.Mesh(new THREE.CircleGeometry(3.30,96),padPaint);disk.position.y=-.003;disk.rotation.x=-Math.PI/2;pad.add(disk);
  const marking=new THREE.MeshStandardMaterial({color:0xe2e5d9,roughness:.94});
  const ring=new THREE.Mesh(new THREE.RingGeometry(3.31,3.42,96),marking);ring.rotation.x=-Math.PI/2;pad.add(ring);
  for(const x of [-.63,.63])attachBox(pad,marking,x,.002,0,.24,.012,2.5);
  attachBox(pad,marking,0,.002,0,1.34,.012,.24);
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
      const floor = Math.floor((state.y + .15) / FLOOR_STEP) + 58;
      object.floor = Math.min(61, Math.max(58, floor));
    }
    if (Number.isFinite(state.yaw)) object.mesh.rotation.y = state.yaw;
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
  return { interactables, colliders, floorHeight, spawn, spawnYaw: -1.18, spawnPitch: -.09, viewForFloor(floor){return {yaw:({58:-2.12,59:-1.64,60:-1.18,61:2.95})[floor]??-1.18,pitch:floor===61?-.12:-.09}}, walkable, lightFloor, update() {}, setItem };
}
