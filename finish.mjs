// Original, deterministic material maps. All maps share their surface UVs;
// roughness and normal textures are linear data, never sRGB.
import * as THREE from 'three';
const fract=x=>x-Math.floor(x);
const hash=(x,y)=>fract(Math.sin(x*127.1+y*311.7)*43758.5453123);
const smooth=x=>x*x*(3-2*x);
function noise(x,y,periodX,periodY){
  const a=Math.floor(x),b=Math.floor(y),u=smooth(fract(x)),v=smooth(fract(y));
  const h=(i,j)=>hash((i%periodX+periodX)%periodX,(j%periodY+periodY)%periodY);
  return THREE.MathUtils.lerp(THREE.MathUtils.lerp(h(a,b),h(a+1,b),u),THREE.MathUtils.lerp(h(a,b+1),h(a+1,b+1),u),v);
}
const mix=THREE.MathUtils.lerp;
export function surfaceSample(kind,u,v){
  const n=noise(u*13,v*13,13,13),m=noise(u*41,v*41,41,41),f=noise(u*128,v*128,128,128);
  let base,height,rough;
  if(kind==='wood'){
    const plank=Math.floor(u*16),row=fract(u*16),end=fract(v*2+hash(plank,1));
    const grain=noise(u*128+2*Math.sin(v*Math.PI*2),v*4,128,4);
    const line=.5+.5*Math.sin(u*Math.PI*2*280+grain*10);
    base=[mix(121,183,hash(plank,7))+grain*14-line*13,mix(82,133,hash(plank,7))+grain*11-line*9,mix(47,88,hash(plank,7))+grain*7-line*6];
    height=.55+grain*.15-line*.06;rough=.48+grain*.20;
    if(row<.018||end<.009){base=base.map(x=>x*.48);height=.22;rough=.82;}
  }else if(kind==='marble'||kind==='stone'){
    const marble=kind==='marble',tile=marble?2:4;
    const x=fract(u*tile),y=fract(v*tile);
    const veining=Math.abs(Math.sin((u+v*.53+n*.21+m*.045)*Math.PI*8));
    const vein=1-THREE.MathUtils.smoothstep(veining,.014,.10);
    const tone=(n-.5)*19+(m-.5)*13+(f-.5)*9-(marble?vein*38:vein*10);
    base=(marble?[207,201,190]:[164,159,150]).map(c=>c+tone);
    height=.54+(f-.5)*(marble?.025:.12);rough=(marble?.29:.63)+(m-.5)*.10;
    if(x<.004||y<.004){base=base.map(c=>c*.62);height=.29;rough=.88;}
  }else if(kind==='fabric'||kind==='carpet'){
    const fine=(Math.sin(u*Math.PI*2*160)*Math.sin(v*Math.PI*2*160)+1)*.5;
    const tone=(f-.5)*25+(fine-.5)*22+(n-.5)*10;
    base=(kind==='fabric'?[180,172,158]:[92,86,79]).map(c=>c+tone);
    height=.50+fine*.23+f*.09;rough=.82+f*.12;
  }else{
    const joint=Math.min(fract(u*4),fract(v*4));
    base=[82,88,90].map(c=>c+(f-.5)*24+(n-.5)*8);
    height=.54+f*.13;rough=.76+f*.13;
    if(joint<.008){base=base.map(c=>c*.55);height=.25;}
  }
  return {base,height,rough};
}
const byte=x=>Math.max(0,Math.min(255,Math.round(x)));
export function finishMaps(kind,size=512){
  if(!globalThis.document)return {};
  const pixels=size*size, color=new Uint8Array(pixels*4),rough=new Uint8Array(pixels*4),normal=new Uint8Array(pixels*4),heights=new Float32Array(pixels);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,j=i*4,s=surfaceSample(kind,x/size,y/size);
    color.set([...s.base.map(byte),255],j);rough.set([byte(s.rough*255),byte(s.rough*255),byte(s.rough*255),255],j);heights[i]=s.height;
  }
  const at=(x,y)=>heights[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(at(x-1,y)-at(x+1,y))*1.5,dy=(at(x,y-1)-at(x,y+1))*1.5,l=Math.hypot(dx,dy,1);
    normal.set([byte(128+127*dx/l),byte(128+127*dy/l),byte(128+127/l),255],(y*size+x)*4);
  }
  function map(data,srgb=false){
    const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
    t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;
    return t;
  }
  return {map:map(color,true),normalMap:map(normal),roughnessMap:map(rough),normalScale:new THREE.Vector2(.65,.65)};
}
