// Reproducible transport/decompression microbench; NOT a device or WAN test.
// Usage: node scripts/bench-osaka-transfer.mjs OLD_CHECKOUT MAIN_DIST CANDIDATE_DIST
import {readFile,readdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {fetchAsset,usePackedTile,unpackTile} from '../asset-fetch.mjs';
const [mainCheckout,mainDist,candidateDist]=process.argv.slice(2);
if(!candidateDist)throw Error('Usage: node scripts/bench-osaka-transfer.mjs MAIN_CHECKOUT MAIN_DIST CANDIDATE_DIST');
const old=await import(pathToFileURL(resolve(mainCheckout,'asset-fetch.mjs')));
const hash=b=>createHash('sha256').update(b).digest('hex');
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const files=async dist=>{const dir=join(dist,'assets/osaka-entry');return Promise.all((await readdir(dir)).filter(n=>n.endsWith('.b3dm')||n.endsWith('.b3dm.gz')).map(async name=>({name,body:await readFile(join(dir,name))})))};
const before=await files(mainDist),after=await files(candidateDist);
const originals=new Map(before.map(x=>[hash(x.body),x.body]));
let decodeMs=0,verified=0,transfer=0,decoded=0;
for(const f of after){
  const source=f.name.endsWith('.gz')?gunzipSync(f.body):f.body;
  const t=performance.now();
  const b=await unpackTile(ab(f.body),{size:source.length,encoding:f.name.endsWith('.gz')?'gzip':undefined});
  decodeMs+=performance.now()-t;
  if(!b||!originals.has(hash(Buffer.from(b)))||!Buffer.from(b).equals(source))throw Error('Content mismatch '+f.name);
  transfer+=f.body.length;decoded+=source.length;verified++;
}
if(verified!==before.length||verified===0)throw Error('Incomplete comparison');
console.log(JSON.stringify({verified,originalBytes:decoded,transferBytes:transfer,decodeWallMs:decodeMs},null,2));
// One 4.2-second idle period after the initial body chunk. Both use the
// same source payload, while the candidate can carry it losslessly compressed.
const original=before.sort((a,b)=>b.body.length-a.body.length)[0];
const compressed=after.find(f=>hash(f.name.endsWith('.gz')?gunzipSync(f.body):f.body)===hash(original.body));
for(const [label,mod,item] of [['main',old,original],['candidate',{fetchAsset,usePackedTile},compressed]]){
  const uri='https://fixture.invalid/plateau.b3dm',entry={path:'/assets/osaka-entry/'+item.name,size:original.body.length,encoding:item.name.endsWith('.gz')?'gzip':undefined};
  let emitted=0,requests=[];
  const fetcher=async(url,{signal})=>{
    requests.push(url);const mirror=url===entry.path,bytes=mirror?item.body:original.body;
    if(!mirror){emitted+=bytes.length;return new Response(bytes)}
    let timer;
    return new Response(new ReadableStream({
      start(c){const split=Math.min(bytes.length,128*1024);
        c.enqueue(bytes.subarray(0,split));emitted+=split;
        timer=setTimeout(()=>{if(signal.aborted)return;c.enqueue(bytes.subarray(split));emitted+=bytes.length-split;c.close()},4200);
        signal.addEventListener('abort',()=>{clearTimeout(timer);try{c.error(signal.reason)}catch{}},{once:true});
      },cancel(){clearTimeout(timer)}
    }));
  };
  const start=performance.now(),asset=(url,options,config)=>mod.fetchAsset(url,options,{...config,fetcher});
  let result=await mod.usePackedTile(uri,{}, {[uri]:entry},asset);
  if(!result)result=await asset(uri,{}, {timeout:6000,retries:0,readTile:true});
  if(!Buffer.from(result).equals(original.body))throw Error(label+' mismatch');
  console.log(JSON.stringify({label,requests,emittedBodyBytes:emitted,elapsedMs:performance.now()-start,decodedBytes:result.byteLength}));
}
