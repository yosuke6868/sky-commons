// Convert downloaded PLATEAU 2025 LOD1 3D Tiles to compact local survey meshes.
// Original triangle geometry and building boundaries are kept; coordinates are
// quantized to 0.25m, metadata is removed. No building is invented.
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {earthToLocal} from '../geo.mjs';
import {REGION_SITES} from '../maps.mjs';
import * as THREE from 'three';
const require=createRequire(import.meta.url);
const decoderPath=join(tmpdir(),'sky-draco-decoder-'+process.pid+'.cjs');
writeFileSync(decoderPath,readFileSync(new URL('../node_modules/three/examples/jsm/libs/draco/gltf/draco_decoder.js',import.meta.url)));
const region=process.argv[2];const site=REGION_SITES[region];if(!site)throw Error("unknown region");
const d=await require(decoderPath)({}),decoder=new d.Decoder(),matrix=earthToLocal(site);
const dir=process.argv[3]||'/tmp/sky-survey-'+region,out=new URL('../assets/'+region+'-survey/',import.meta.url);mkdirSync(out,{recursive:true});
const entries=JSON.parse(readFileSync(join(dir,'jobs.json'),'utf8'));
let group=[],bytes=0,files=[],total=0,verts=0,triangles=0;
function save(){
 if(!group.length)return;
 const data=Buffer.concat(group),name='part-'+String(files.length).padStart(2,'0')+'.bin.gz';
 const packed=gzipSync(data,{level:9});writeFileSync(new URL(name,out),packed);
 files.push({name,bytes:packed.length,tiles:group.length});group=[];bytes=0;
}
for(const [district,url,name,dist] of entries){
 const b=readFileSync(join(dir,district+'-'+name));if(b.readUInt32LE(8)!==b.length)throw Error('Incomplete tile '+name);
 const o=28+b.readUInt32LE(12)+b.readUInt32LE(16)+b.readUInt32LE(20)+b.readUInt32LE(24);
 const len=b.readUInt32LE(o+12),j=JSON.parse(b.subarray(o+20,o+20+len)),bin=b.subarray(o+28+len);
 const center=j.extensions.CESIUM_RTC.center;
 for(const mesh of j.meshes)for(const p of mesh.primitives){
  const ext=p.extensions.KHR_draco_mesh_compression,v=j.bufferViews[ext.bufferView];
  const buf=new d.DecoderBuffer();buf.Init(new Int8Array(bin.buffer,bin.byteOffset+(v.byteOffset||0),v.byteLength),v.byteLength);
  const m=new d.Mesh(),status=decoder.DecodeBufferToMesh(buf,m);if(!status.ok())throw Error(status.error_msg());
  const n=m.num_points(),f=m.num_faces(),position=new d.DracoFloat32Array(),batch=new d.DracoFloat32Array(),face=new d.DracoInt32Array();
  decoder.GetAttributeFloatForAllPoints(m,decoder.GetAttributeByUniqueId(m,ext.attributes.POSITION),position);
  decoder.GetAttributeFloatForAllPoints(m,decoder.GetAttributeByUniqueId(m,ext.attributes._BATCHID),batch);
  // Source glTF is Y-up and RTC_CENTER is ECEF. Same Y-to-Z transform as TilesRenderer.
  const v3=new THREE.Vector3(),unique=new Map(),coords=[],ids=[],remap=new Uint32Array(n);
  let min=Infinity,max=-Infinity,base;
  for(let i=0;i<n;i++){
   v3.set(center[0]+position.GetValue(i*3),center[1]-position.GetValue(i*3+2),center[2]+position.GetValue(i*3+1)).applyMatrix4(matrix);
   const q=v3.toArray().map(v=>Math.round(v*4)),id=(batch.GetValue(i)+total*157)%65536;
   if(!base)base=q;const key=q.join(',')+','+id;
   if(!unique.has(key)){unique.set(key,ids.length);coords.push(...q.map((v,k)=>v-base[k]));ids.push(id)}
   remap[i]=unique.get(key);min=Math.min(min,v3.y);max=Math.max(max,v3.y);
  }
  const count=ids.length,indexBytes=count>65535?4:2;
  const a=Buffer.alloc(28+count*8+f*3*indexBytes);a.writeUInt32LE(count,0);a.writeUInt32LE(f*3,4);a.writeUInt32LE(Number(district),8);a.writeUInt32LE(Math.round(dist),12);
  base.forEach((v,i)=>a.writeInt32LE(v,16+i*4));
  coords.forEach((v,i)=>a.writeInt16LE(v,28+i*2));ids.forEach((v,i)=>a.writeUInt16LE(v,28+count*6+i*2));
  for(let i=0;i<f;i++){decoder.GetFaceFromMesh(m,i,face);for(let k=0;k<3;k++){const offset=28+count*8+(i*3+k)*indexBytes,index=remap[face.GetValue(k)];if(indexBytes===2)a.writeUInt16LE(index,offset);else a.writeUInt32LE(index,offset)}}
  for(const z of [face,batch,position,m,buf,status])d.destroy(z);
  if(min < -600 || max>800)throw Error('Invalid height '+name+' '+min+' '+max);
  group.push(a);bytes+=a.length;total++;verts+=count;triangles+=f;if(bytes>2.5e6)save();
 }
}
save();writeFileSync(new URL('manifest.json',out),JSON.stringify({source:'PLATEAU '+(region==='ikebukuro'?'Tokyo 2025':'Yokohama 2024')+' LOD1',origin:site,tiles:total,verts,triangles,files, districts:[...new Set(entries.map(e=>e[0]))]},null,2));
console.log({total,verts,triangles,files});
