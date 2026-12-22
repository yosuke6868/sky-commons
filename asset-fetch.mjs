import {mapWarmup} from './warm-map-assets.mjs';
// Bounded retry for transient errors; cancel old-scene requests immediately.
// Missing tiles are never retried and callers retain their coarse fallback.
export async function fetchAsset(url,options={}, {fetcher=fetch,timeout=12000,delay=250,retries=1,readTile=false,onProgress}={}){
  const outer=options.signal;
  const localPath=typeof url==='string'&&url.startsWith('/assets/')?url:
    typeof url==='string'&&globalThis.location?.origin&&url.startsWith(globalThis.location.origin+'/assets/')?url.slice(globalThis.location.origin.length):null;
  if(fetcher===fetch&&localPath){
    const warmed=await mapWarmup.take(localPath,outer);
    if(warmed){onProgress?.(warmed.size);return readTile?await warmed.arrayBuffer():new Response(warmed)}
  }
  for(let attempt=0;;attempt++){
    outer?.throwIfAborted();
    const timer=new AbortController();
    let deadline;
    const stalled=()=>timer.abort(new DOMException('asset request timed out','TimeoutError'));
    function progress(){
      clearTimeout(deadline);
      deadline=setTimeout(stalled,timeout);
    }
    progress();
    const signal=outer?AbortSignal.any([outer,timer.signal]):timer.signal;
    try{
      const response=await fetcher(url,{...options,signal});
      // Wait for headers, then measure inactivity, not total transfer time.
      // TilesRenderer accepts the complete ArrayBuffer without a second read.
      if(readTile&&response.ok&&response.body){
        progress();
        const stream=response.body.pipeThrough(new TransformStream({
          transform(chunk,controller){
            if(chunk.byteLength){progress();onProgress?.(chunk.byteLength)}
            controller.enqueue(chunk);
          }
        }),{signal});
        return await new Response(stream).arrayBuffer();
      }
      if(response.ok||attempt>=retries||![408,429,500,502,503,504].includes(response.status))return response;
      await response.body?.cancel?.();
    }catch(error){if(outer?.aborted)throw outer.reason;
      if(attempt>=retries)throw timer.signal.aborted?timer.signal.reason:error}
    finally{clearTimeout(deadline)}
    await new Promise((resolve,reject)=>{
      if(outer?.aborted){reject(outer.reason);return}
      const onAbort=()=>{clearTimeout(id);reject(outer.reason)};
      const id=setTimeout(()=>{outer?.removeEventListener('abort',onAbort);resolve()},delay);
      outer?.addEventListener('abort',onAbort,{once:true});
    });
  }
}
export function validPackedTile(bytes){
  if(!(bytes instanceof ArrayBuffer)||bytes.byteLength<28)return false;
  const view=new DataView(bytes);
  return view.getUint32(0)===0x6233646d&&view.getUint32(4,true)===1&&view.getUint32(8,true)===bytes.byteLength;
}
// Limit expansion to the exact original size, and honour scene cancellation.
export async function unpackTile(bytes,entry,signal){
  if(entry.encoding!=='gzip')return bytes;
  if(!(bytes instanceof ArrayBuffer)||!Number.isSafeInteger(entry.size)||entry.size<28||entry.size>24*1024*1024||typeof DecompressionStream!=='function')return null;
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'),{signal}).getReader();
  const output=new Uint8Array(entry.size);let offset=0;
  try{
    for(;;){
      signal?.throwIfAborted();
      const {done,value}=await reader.read();if(done)break;
      if(offset+value.byteLength>output.length){await reader.cancel();return null}
      output.set(value,offset);offset+=value.byteLength;
    }
    return offset===output.length?output.buffer:null;
  }finally{reader.releaseLock()}
}
export async function usePackedTile(url,options,entryIndex,fetcher=fetchAsset,onProgress){
  const entry=entryIndex[url];
  if(!entry||entry.encoding==='gzip'&&typeof DecompressionStream!=='function')return null;
  options?.signal?.throwIfAborted();
  try{
    const packed=await fetcher(entry.path,options,{timeout:6000,retries:0,readTile:true,onProgress});
    const bytes=await unpackTile(packed,entry,options?.signal);
    if(validPackedTile(bytes)&&bytes.byteLength===entry.size)return bytes;
  }catch(error){if(options?.signal?.aborted)throw options.signal.reason}
  return null;
}
export function retryTilePlugin(required=()=>false,arrivalSignal,entryIndex={},onRequiredProgress){
  return {name:'SKY_BOUNDED_TILE_RETRY',async fetchData(url,options){
    const isRequired=required(url);
    const signal=isRequired?AbortSignal.any([options?.signal,arrivalSignal].filter(Boolean)):options?.signal;
    const onProgress=isRequired?onRequiredProgress:undefined;
    const packed=entryIndex[url]?await usePackedTile(url,{...options,signal},entryIndex,fetchAsset,onProgress):null;
    if(packed)return packed;
    if(isRequired)return fetchAsset(url,{...options,signal},{timeout:6000,readTile:true,onProgress});
    const local=String(url).startsWith('/')||String(url).startsWith(globalThis.location?.origin+'/');
    return fetchAsset(url,options,{timeout:local?45000:12000});
  }};
}
