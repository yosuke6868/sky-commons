// Extrude documented OSM footprints; only missing heights are estimated.
import * as THREE from 'three';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';import{gzipSync}from'node:zlib';
import{REGION_SITES}from'../maps.mjs';import{earthToLocal,ecef}from'../geo.mjs';
const data=JSON.parse(readFileSync(process.argv[2])),site=REGION_SITES.seoul,matrix=earthToLocal(site),out=new URL('../assets/seoul-survey/',import.meta.url);mkdirSync(out,{recursive:true});
const groups=new Map();let rejected=0,buildings=0;
for(const b of data.buildings){
 const p=b.points.map(([lat,lon])=>ecef(lat,lon,b.ground).applyMatrix4(matrix)),p2=p.map(v=>new THREE.Vector2(v.x,v.z));
 // Reject degenerate and overly large source rings instead of fabricating footprints.
 if(p2.length<3||Math.abs(THREE.ShapeUtils.area(p2))<2){rejected++;continue}
 const faces=THREE.ShapeUtils.triangulateShape(p2,[]);if(!faces.length){rejected++;continue}
 const cx=p.reduce((sum,v)=>sum+v.x,0)/p.length,cz=p.reduce((sum,v)=>sum+v.z,0)/p.length,key=Math.floor(cx/200)+','+Math.floor(cz/200),g=groups.get(key)||{coords:[],batch:[],indices:[],cx,cz};groups.set(key,g);
 const count=p.length,start=g.batch.length,feature=(buildings++%65535)+1;
 for(let layer=0;layer<2;layer++)for(const v of p){g.coords.push(Math.round(v.x*4),Math.round((v.y+layer*b.height)*4),Math.round(v.z*4));g.batch.push(feature)}
 for(const face of faces)g.indices.push(...face.map(i=>start+count+i));
 for(let i=0;i<count;i++){let j=(i+1)%count;g.indices.push(start+i,start+j,start+count+j,start+i,start+count+j,start+count+i)}
}
const chunks=[];let verts=0,triangles=0;
for(const g of [...groups.values()].sort((a,b)=>Math.hypot(a.cx,a.cz)-Math.hypot(b.cx,b.cz))){
 const n=g.batch.length,k=g.indices.length,wide=n>65535,base=g.coords.slice(0,3),a=Buffer.alloc(28+n*8+k*(wide?4:2));a.writeUInt32LE(n,0);a.writeUInt32LE(k,4);a.writeUInt32LE(0,8);a.writeUInt32LE(Math.round(Math.hypot(g.cx,g.cz)),12);base.forEach((v,i)=>a.writeInt32LE(v,16+i*4));g.coords.forEach((v,i)=>{const d=v-base[i%3];if(d<-32768||d>32767)throw Error('coordinate overflow');a.writeInt16LE(d,28+i*2)});g.batch.forEach((v,i)=>a.writeUInt16LE(v,28+n*6+i*2));g.indices.forEach((v,i)=>wide?a.writeUInt32LE(v,28+n*8+i*4):a.writeUInt16LE(v,28+n*8+i*2));chunks.push(a);verts+=n;triangles+=k/3;
}
const files=[];for(let i=0;i<chunks.length;i+=60){const part=chunks.slice(i,i+60),name='part-'+String(files.length).padStart(2,'0')+'.bin.gz',b=gzipSync(Buffer.concat(part),{level:9});writeFileSync(new URL(name,out),b);files.push({name,bytes:b.length,tiles:part.length})}
writeFileSync(new URL('manifest.json',out),JSON.stringify({source:'© OpenStreetMap contributors (ODbL), extruded footprints; source heights or estimates',origin:site,tiles:chunks.length,verts,triangles,files,buildings,rejected,heightStats:data.stats,bounds:data.bounds},null,2));console.log({buildings,rejected,tiles:chunks.length,verts,triangles,files});
