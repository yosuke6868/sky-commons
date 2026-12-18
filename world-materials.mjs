import * as THREE from 'three';
import {createResourceScope} from './resource-scope.mjs';
import {seededRandom,texture} from './world-primitives.mjs';

// All towers use the same seed, sizes and repeat values. The templates are
// never rendered or mutated; each world owns/disposes its texture wrappers.
const proceduralTemplates=new WeakMap();
function paintProceduralTextures(){
  const rand=seededRandom();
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
  return [stone,marble,wood,carpet,roof,fabric];
}
function proceduralTextures(document){
  if(!document)return [];
  let templates=proceduralTemplates.get(document);
  if(!templates){
    templates=paintProceduralTextures();
    proceduralTemplates.set(document,templates);
  }
  return templates.map(texture=>texture.clone());
}

export function materials(quality,onVisualChange) {
  const scope=createResourceScope();
  const [stone,marble,wood,carpet,roof,fabric]=proceduralTextures(globalThis.document);
  for(const value of [stone,marble,wood,carpet,roof,fabric])scope.own(value);
  const m = (color, roughness = .65, metalness = 0, other = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...other });
  const result = {
    stone: m(stone ? 0xe6e2da : 0xb8b1a5, .46, .05, stone ? { map: stone, bumpMap:stone, bumpScale:.022 } : {}),
    deck: m(wood ? 0xffffff : 0x8e6d53, .67, .02, wood ? { map: wood,bumpMap:wood,bumpScale:.015 } : {}),
    concrete: m(0xc9bdac, .70,0,stone?{map:stone}: {}), ceiling: m(0xd8d2c6, .82),
    carpet:m(0xd6d0c5,.96,0,carpet?{map:carpet,bumpMap:carpet,bumpScale:.013}:{}),
    marble:m(0xffffff,.28,.02,marble?{map:marble,bumpMap:marble,bumpScale:.004}:{}), bronze:m(0x9a7550,.32,.73),
    slate:m(0x687071,.86,0,roof?{map:roof,bumpMap:roof,bumpScale:.016}:{}), soil:m(0x392c22,.95), 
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
    pot: m(0x4e514f, .85),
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
  result.nwGlass=new THREE.MeshPhysicalMaterial({color:0xc1d6dc,transparent:true,opacity:.045,
    roughness:.13,metalness:.06,side:THREE.DoubleSide,depthWrite:false,envMapIntensity:.28});
  // Local CC0 photograph-derived PBR sets. Keep the original procedural texture
  // as a fallback until each complete set is ready; no remote runtime dependency.
  if(globalThis.document){
    const loader=new THREE.TextureLoader(),cache=new Map();
    const apply=(material,key,tint,scale=1)=>{
      material.userData.arrivalTexture='loading';
      if(!cache.has(key)){
        cache.set(key,Promise.all(['color','normal','roughness'].map(kind=>loader.loadAsync('/assets/pbr/'+key+'-'+kind+'.webp').then(t=>{
          scope.own(t);
          t.colorSpace=kind==='color'?THREE.SRGBColorSpace:THREE.NoColorSpace;
          t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=quality.anisotropy;t.name=key+'-'+kind;return t;
        }))));
      }
      cache.get(key).then(([color,normal,roughness])=>{
        if(scope.closed)return;
        material.map=color;material.normalMap=normal;material.roughnessMap=roughness;
        material.bumpMap=null;material.normalScale.set(scale,scale);material.color.setHex(tint);
        material.userData.arrivalTexture='ready';
        material.needsUpdate=true;onVisualChange();
      }).catch(e=>{
        material.userData.arrivalTexture='failed';
        console.warn('PBR fallback',key,e);
      });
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
  Object.defineProperty(result,'dispose',{value:()=>scope.dispose(),enumerable:false});
  return result;
}
