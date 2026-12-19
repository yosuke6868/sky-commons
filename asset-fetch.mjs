import {mapWarmup} from './warm-map-assets.mjs';
// Bounded retry for transient errors; cancel old-scene requests immediately.
// Missing tiles are never retried and callers retain their coarse fallback.
export async function fetchAsset(url,options={}, {fetcher=fetch,timeout=12000,delay=250,retries=1,readTile=false}={}){
  const outer=options.signal;
  if(fetcher===fetch&&typeof url==='string'&&url.startsWith('/assets/')){
    const warmed=await mapWarmup.take(url,outer);
    if(warmed)return new Response(warmed);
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
            if(chunk.byteLength)progress();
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
export function retryTilePlugin(required=()=>false,arrivalSignal){
  return {name:'SKY_BOUNDED_TILE_RETRY',fetchData(url,options){
    if(required(url)){
      const signal=AbortSignal.any([options?.signal,arrivalSignal].filter(Boolean));
      return fetchAsset(url,{...options,signal},{timeout:6000,readTile:true});
    }
    const local=String(url).startsWith('/')||String(url).startsWith(globalThis.location?.origin+'/');
    return fetchAsset(url,options,{timeout:local?45000:12000});
  }};
}
