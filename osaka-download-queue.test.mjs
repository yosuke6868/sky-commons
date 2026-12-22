import {test} from 'node:test';
import assert from 'node:assert/strict';
import {OsakaDownloadQueue} from './osaka-download-queue.mjs';
globalThis.requestAnimationFrame=fn=>setImmediate(fn);
globalThis.cancelAnimationFrame=clearImmediate;
const source='https://assets.cms.plateau.reearth.io/test.b3dm',remote='https://assets.cms.plateau.reearth.io/tileset.json',origin='https://sky.example';
test('mirror jobs occupy a real local-origin slot even when all official host slots stall',async()=>{
  const queue=new OsakaDownloadQueue({[source]:{path:'/assets/osaka-entry/abc.b3dm.gz',encoding:'gzip'}},origin);
  queue.maxJobsPerOrigin=1;
  const item={uri:source};let release,started=false;
  const stalled=queue.add(remote,{},()=>new Promise(r=>{release=r;started=true}));
  while(!started)await new Promise(r=>setImmediate(r));
  const mirror=queue.add(source,item,queuedItem=>queuedItem.uri);
  assert.equal(await mirror,source); // original path is untouched for parsing
  assert.ok(queue.running);release('done');assert.equal(await stalled,'done');
});
test('queued mirrors preserve cancellation without creating a remote retry',async()=>{
  const queue=new OsakaDownloadQueue({[source]:{path:'/assets/osaka-entry/abc.b3dm.gz',encoding:'gzip'}},origin);
  queue.maxJobsPerOrigin=1;
  let release,started=false,calls=0;
  const running=queue.add(source,{},()=>new Promise(r=>{release=r;started=true}));
  while(!started)await new Promise(r=>setImmediate(r));
  const controller=new AbortController();const canceled=queue.add(source,{},()=>calls++,controller.signal);controller.abort();
  await assert.rejects(canceled,{name:'AbortError'});release();await running;assert.equal(calls,0);
});
