// Mirror the original, byte-for-byte PLATEAU entry blocks into the deployment.
// Keep the original URLs in the tile tree (including glTF-relative resources).
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';

const R=6378137,LAT=34.6462*Math.PI/180,LON=135.5135*Math.PI/180;
const MIB=1024*1024;
export const MAX_ENTRY_FILE=24*MIB; // static asset limit is 25 MiB
export const MAX_ENTRY_BYTES=96*MIB;
export function entryCandidates(manifests,radius=850){
  const found=new Map();
  function visit(tile){
    const uri=tile.content?.uri,b=tile.boundingVolume?.region;
    if(b&&typeof uri==='string'&&/^https:\/\/assets\.cms\.plateau\.reearth\.io\/assets\/[\w/.-]+\.b3dm$/.test(uri)){
      const d=Math.hypot(Math.max(b[0]-LON,LON-b[2],0)*R*Math.cos(LAT),Math.max(b[1]-LAT,LAT-b[3],0)*R);
      if(d<radius)found.set(uri,Math.min(found.get(uri)??Infinity,d));
    }
    for(const child of tile.children??[])visit(child);
  }
  for(const manifest of manifests)visit(manifest.root);
  return [...found].sort((a,b)=>a[1]-b[1]||a[0].localeCompare(b[0])).map(([uri])=>uri);
}
export function validB3dm(bytes){
  return bytes.length>=28&&bytes.toString('ascii',0,4)==='b3dm'&&bytes.readUInt32LE(4)===1&&bytes.readUInt32LE(8)===bytes.length;
}
async function readBlock(response,limit){
  if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();return null;
  }
  let size=0;const chunks=[];
  const reader=response.body.getReader();
  try{
    for(;;){
      const {value,done}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>limit){await reader.cancel();return null}
      chunks.push(value);
    }
  }finally{reader.releaseLock()}
  const bytes=Buffer.concat(chunks,size);
  return validB3dm(bytes)?bytes:null;
}
// Nearest first; bounded memory, wall time and per-file limits. A failed or
// oversized tile is intentionally not in the index; runtime uses PLATEAU.
export async function packOsakaEntry({manifests,output,fetcher=fetch,timeoutMs=45000,fileTimeoutMs=12000,maxBytes=MAX_ENTRY_BYTES,maxFile=MAX_ENTRY_FILE,concurrency=4,log=console.warn}){
  const urls=entryCandidates(manifests),index={};
  await mkdir(output,{recursive:true});let used=0,transferBytes=0;
  const deadline=AbortSignal.timeout(timeoutMs);
  for(let i=0;i<urls.length&&!deadline.aborted&&used<maxBytes;i+=concurrency){
    const batch=urls.slice(i,i+concurrency);
    const blocks=await Promise.all(batch.map(async uri=>{
      try{
        const signal=AbortSignal.any([deadline,AbortSignal.timeout(fileTimeoutMs)]);
        const response=await fetcher(uri,{signal});
        return await readBlock(response,Math.min(maxFile,maxBytes-used));
      }catch(error){log('Osaka entry tile not mirrored: '+uri.split('/').at(-1)+' ('+error.message+')');return null}
    }));
    for(let j=0;j<batch.length;j++){
      const bytes=blocks[j],uri=batch[j];
      if(!bytes||used+bytes.length>maxBytes)continue;
      // Store a lossless transport representation only when worthwhile. The
      // decoded original remains the size/hash identity of the model.
      const gzip=gzipSync(bytes,{level:6});
      const compressed=gzip.length<bytes.length*.95;
      const body=compressed?gzip:bytes;
      const name=createHash('sha256').update(uri).update(body).digest('hex')+'.b3dm'+(compressed?'.gz':'');
      await writeFile(join(output,name),body);
      index[uri]={path:'/assets/osaka-entry/'+name,size:bytes.length,transferSize:body.length,...(compressed?{encoding:'gzip'}:{})};used+=bytes.length;transferBytes+=body.length;
    }
  }
  return {index,used,transferBytes,total:urls.length};
}
export async function buildOsakaEntry(root,dist){
  if(process.env.SKY_OSAKA_PACK==='0')return {};
  const manifests=await Promise.all(['near','mobile'].map(async kind=>JSON.parse(await readFile(new URL('assets/osaka-'+kind+'-tiles.json',root),'utf8'))));
  const result=await packOsakaEntry({manifests,output:new URL('assets/osaka-entry/',dist).pathname});
  console.log('Osaka entry: '+Object.keys(result.index).length+'/'+result.total+' survey tiles, '+result.used+' original bytes, '+result.transferBytes+' transfer bytes');
  return result.index;
}
