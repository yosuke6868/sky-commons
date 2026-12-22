import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stat} from 'node:fs/promises';
import {MAPS} from './maps.mjs';
import {createMapWarmup,firstViewPackets,packetFor} from './warm-map-assets.mjs';

const keys=Object.values(firstViewPackets).flat();
function harness({fail,allow=()=>true,hold,maxBytes,handoffMs}={}){
  const tasks=[],requests=[];
  let resolveHeld;
  const warm=createMapWarmup({maxBytes,handoffMs,allowed:allow,schedule:task=>tasks.push(task),fetcher:(href,options)=>{
    requests.push({href,options});
    const response=()=>new Response(href,{status:href===fail?503:200,headers:{'content-type':'text/plain','content-length':String(href.length)}});
    if(href!==hold)return response();
    return new Promise((resolve,reject)=>{
      resolveHeld=()=>resolve(response());options.signal.addEventListener('abort',()=>reject(options.signal.reason));
    });
  }});
  return {warm,tasks,requests,run:()=>tasks.shift()?.(),release:()=>resolveHeld?.()};
}
test('seven visits share six finite first-view packets under the per-packet byte ceiling',async()=>{
  assert.equal(new Set(MAPS.map(packetFor)).size,6);
  assert.equal(new Set(keys).size,keys.length);
  for(const paths of Object.values(firstViewPackets)){let bytes=0;for(const href of paths)bytes+=(await stat(new URL('.'+href,import.meta.url))).size;assert.ok(bytes<16*1024*1024,bytes)}
});
test('warm does nothing before opening scene, handles data-saving and reuses exact bytes',async()=>{
  let allowed=false;const {warm,tasks,requests,run}=harness({allow:()=>allowed});
  warm.resume();assert.equal(tasks.length,0);
  warm.start();assert.equal(tasks.length,0);
  allowed=true;warm.resume();
  while(tasks.length)await run();
  assert.equal(requests.length,keys.length);
  assert.ok(requests.every(({options})=>options.priority==='low'));
  for(const href of keys)assert.equal(await (await warm.take(href)).text(),href);
  assert.equal(await warm.take('/api/never-warm'),null);
  warm.pause();warm.resume();await run();assert.equal(requests.length,keys.length);
});
test('aborts unrelated in-flight work on switch, prioritizes selected group',async()=>{
  const {warm,tasks,requests,run}=harness({hold:keys[0]});warm.start();
  const pending=run();warm.pause('seoul');
  assert.equal(requests[0].options.signal.aborted,true);
  await pending;assert.equal(tasks.length,0);
  const wanted=firstViewPackets.seoul[0];
  assert.equal(await warm.take(wanted),null,'foreground owns uncached dependencies');
  warm.resume();await run();
  assert.equal(requests[1].href,firstViewPackets.seoul[1]);
});
test('a selected in-flight dependency is reused; failed warm falls back to foreground',async()=>{
  const {warm,run,requests,release}=harness({hold:keys[0],fail:keys[1]});warm.start();
  const pending=run();warm.pause('tokyo');const consumer=warm.take(keys[0]);release();
  await pending;assert.equal(await (await consumer).text(),keys[0]);
  warm.resume();await run();assert.equal(await warm.take(keys[1]),null);
  assert.equal(requests.length,2);
});
test('prefetch respects its byte ceiling',async()=>{
  const {warm,tasks,requests,run}=harness({maxBytes:keys[0].length});warm.start();
  while(tasks.length)await run();
  assert.equal(requests.length,1);
  assert.equal(await warm.take(keys[1]),null);
});

test('switching to a deliberately stalled matching asset hands off promptly',async()=>{
  const {warm,run,requests}=harness({hold:keys[0],handoffMs:10});
  warm.start();const speculative=run();warm.pause('tokyo');
  assert.equal(requests[0].options.signal.aborted,false);
  const start=performance.now();
  assert.equal(await warm.take(keys[0]),null,'foreground loader should fetch without waiting for speculative timeout');
  assert.ok(performance.now()-start<1000);
  assert.equal(requests[0].options.signal.reason,'foreground-takeover');
  await speculative;
});

test('return to Osaka prioritizes its packet and only a bounded verified mirror subset',async()=>{
 const {warm,tasks,requests,run}=harness();
 const valid='/assets/osaka-entry/'+'a'.repeat(64)+'.b3dm';
 const huge='/assets/osaka-entry/'+'b'.repeat(64)+'.b3dm';
 warm.registerOsakaTiles([{path:valid,size:1000},{path:huge,size:5*1024*1024},{path:'/api/not-an-asset',size:1}]);
 warm.start('osaka');
 while(tasks.length)await run();
 assert.equal(requests[0].href,firstViewPackets.osaka[0]);
 assert.ok(requests.some(x=>x.href===valid));assert.ok(!requests.some(x=>x.href===huge||x.href.startsWith('/api/')));
 assert.equal(await (await warm.take(valid)).text(),valid);
 assert.equal(await warm.take(valid),null);
});

test('compressed mirrors use transfer size in the speculative budget',async()=>{
  const {warm,tasks,requests,run}=harness();
  const good='/assets/osaka-entry/'+'e'.repeat(64)+'.b3dm.gz',tooBig='/assets/osaka-entry/'+'f'.repeat(64)+'.b3dm.gz';
  warm.registerOsakaTiles([{path:good,size:20*1024*1024,transferSize:3*1024*1024},{path:tooBig,size:4*1024*1024,transferSize:2*1024*1024}]);
  warm.start('osaka');while(tasks.length)await run();
  assert.ok(requests.some(r=>r.href===good));assert.ok(!requests.some(r=>r.href===tooBig));
});
