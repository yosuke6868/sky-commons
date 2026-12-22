// Startup packets only: nearest survey pack + the starting ground bands.
// Tokyo Tower and Azabudai share a packet. No decoding or scene creation here.
const prefix='/assets/';
const path=name=>prefix+name;
const regional=id=>[
  id+'-survey/manifest.json',id+'-survey/part-00.bin.gz',id+'-dem.json',id+'-dem-13.png',id+'-night-atlas.json',
  ...[12,14].flatMap(z=>[id+'-day-'+z+'.webp',id+'-night-'+z+'.webp'])
].map(path);
export const firstViewPackets=Object.freeze(Object.fromEntries(Object.entries({
  tokyo:['tokyo-survey/part-00.bin.gz','tokyo-dem-13.png','tokyo-aerial-12.webp','tokyo-day-14.webp','tokyo-night-14.webp'].map(path),
  seoul:regional('seoul'),yokohama:regional('yokohama'),shinyokohama:regional('shinyokohama'),ikebukuro:regional('ikebukuro'),
  osaka:['osaka-near-tiles.json','osaka-mobile-tiles.json','osaka-day-overview-12.webp',
    'osaka-night-12.webp','osaka-night-14.webp','osaka-night-16.webp'].map(path)
}).map(([k,v])=>[k,Object.freeze(v)])));
export const packetFor=map=>map.id==='osaka'?'osaka':map.region||'tokyo';
const limit=16*1024*1024;
const deferred=task=>setTimeout(()=>{
  if(typeof globalThis.requestIdleCallback==='function')globalThis.requestIdleCallback(task,{timeout:750});
  else task();
},100);
export function createMapWarmup({fetcher=(...a)=>fetch(...a),schedule=deferred,allowed=()=>true,maxBytes=limit,requestTimeout=10000,handoffMs=120}={}){
  const completed=new Map(),demanded=new Set(),failed=new Set();
  const packetLists=Object.fromEntries(Object.entries(firstViewPackets).map(([key,paths])=>[key,[...paths]]));
  const assets=new Set(Object.values(packetLists).flat()),packets=Object.keys(packetLists);
  // Only a small nearest subset of the build's verified mirrors is speculative.
  function registerOsakaTiles(entries){
    let remaining=4*1024*1024;
    for(const entry of entries){
      const size=entry.transferSize??entry.size;
      if(!/^\/assets\/osaka-entry\/[a-f0-9]{64}\.b3dm(?:\.gz)?$/.test(entry.path)||!Number.isSafeInteger(size)||size<=0||size>remaining||assets.has(entry.path))continue;
      packetLists.osaka.push(entry.path);assets.add(entry.path);remaining-=size;
    }
  }
  const consume=href=>{const body=completed.get(href);if(body){completed.delete(href);bytes-=body.size}return body||null};
  let priority=null,active=false,started=false,running=null,scheduled=false,bytes=0;
  const isAllowed=()=>active&&allowed();
  function pump(){
    if(scheduled||running||!isAllowed()||bytes>=maxBytes)return;
    scheduled=true;
    schedule(async()=>{
      scheduled=false;
      if(!isAllowed()||running)return;
      const order=[priority,...packets].filter(Boolean);
      const href=order.flatMap(k=>packetLists[k]||[]).find(x=>!completed.has(x)&&!demanded.has(x)&&!failed.has(x));
      if(!href)return;
      const controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort('warm-timeout'),requestTimeout);
      const work=(async()=>{
        try{
          const result=await fetcher(href,{signal:controller.signal,priority:'low',credentials:'same-origin'});
          const length=Number(result.headers.get('content-length'));
          if(!result.ok||!result.body||length>maxBytes-bytes){void result.body?.cancel();failed.add(href);return null}
          // Compressed HTTP responses can omit Content-Length. Bound the actual
          // decoded bytes too, without ever materializing an oversized body.
          const reader=result.body.getReader(),chunks=[];
          let size=0;
          try{
            for(;;){
              const {done,value}=await reader.read();
              if(done)break;
              size+=value.byteLength;
              if(size>maxBytes-bytes){await reader.cancel();failed.add(href);return null}
              chunks.push(value);
            }
          }finally{reader.releaseLock()}
          if(controller.signal.aborted)return null;
          if(!size){failed.add(href);return null}
          const body=new Blob(chunks,{type:result.headers.get('content-type')||''});
          completed.set(href,body);bytes+=body.size;
          return body;
        }catch{
          if(!controller.signal.aborted||controller.signal.reason==='warm-timeout')failed.add(href);
          return null;
        }finally{clearTimeout(timeout)}
      })();
      running={href,controller,work};
      await work;running=null;pump();
    });
  }
  return {
    registerOsakaTiles,
    start(target=null){started=true;active=true;priority=target;pump()},
    resume(){if(started){active=true;pump()}},
    pause(target=null){
      active=false;priority=target;
      if(running&&!packetLists[target]?.includes(running.href))running.controller.abort('warm-paused');
    },
    async take(href,signal){
      if(!assets.has(href))return null;
      signal?.throwIfAborted();
      demanded.add(href);
      const ready=consume(href);
      if(ready||running?.href!==href)return ready||null;
      // Join a healthy transfer briefly. A stalled low-priority fetch should
      // never hold the selected tower behind the speculative request timeout.
      const task=running;
      let handoff;
      try{
        const body=await Promise.race([task.work,new Promise((resolve,reject)=>{
          const abort=()=>reject(signal.reason);
          signal?.addEventListener('abort',abort,{once:true});
          const timer=setTimeout(()=>{task.controller.abort('foreground-takeover');resolve(null)},handoffMs);
          handoff=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort)};
        })]);
        if(body)consume(href);
        return body;
      }finally{handoff?.();signal?.throwIfAborted()}
    }
  };
}
export const allowsMapWarmup=()=>{
  const connection=globalThis.navigator?.connection;
  return !globalThis.document?.hidden&&!connection?.saveData&&!['slow-2g','2g','3g'].includes(connection?.effectiveType);
};
export const mapWarmup=createMapWarmup({allowed:allowsMapWarmup});
export async function loadMapTexture(loader,path,signal){
  const body=await mapWarmup.take(path,signal);
  if(!body)return loader.loadAsync(path);
  // Call the same Three ImageLoader on activation, without a speculative decode.
  const url=URL.createObjectURL(body);
  try{return await loader.loadAsync(url)}
  catch{signal?.throwIfAborted();return loader.loadAsync(path)}
  finally{URL.revokeObjectURL(url)}
}
