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
    const deadline=setTimeout(()=>timer.abort(new DOMException('asset request timed out','TimeoutError')),timeout);
    const signal=outer?AbortSignal.any([outer,timer.signal]):timer.signal;
    try{
      const response=await fetcher(url,{...options,signal});
      // TilesRenderer accepts an ArrayBuffer directly. Keep the deadline
      // active until the required building has actually finished downloading.
      if(readTile&&response.ok)return await response.arrayBuffer();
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
export function retryTilePlugin(required=()=>false){
  return {name:'SKY_BOUNDED_TILE_RETRY',fetchData(url,options){
    // Leave time for parsing and stable frames inside the 20s arrival budget.
    if(required(url))return fetchAsset(url,options,{timeout:6000,readTile:true});
    const local=String(url).startsWith('/')||String(url).startsWith(globalThis.location?.origin+'/');
    return fetchAsset(url,options,{timeout:local?45000:12000});
  }};
}
