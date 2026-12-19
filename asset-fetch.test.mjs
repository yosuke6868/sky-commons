import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fetchAsset} from './asset-fetch.mjs';
test('retry one transient failure; never retry a missing asset',async()=>{
 let n=0;const r=await fetchAsset('test',{}, {delay:0,fetcher:async()=>new Response('',{status:++n===1?503:200})});assert.equal(r.status,200);assert.equal(n,2);
 n=0;const missing=await fetchAsset('test',{}, {delay:0,fetcher:async()=>{n++;return new Response('',{status:404})}});assert.equal(missing.status,404);assert.equal(n,1);
});
test('network errors are bounded and aborted scenes do not retry',async()=>{
 let n=0;await assert.rejects(fetchAsset('test',{}, {delay:0,fetcher:async()=>{n++;throw Error('network')}}));assert.equal(n,2);
 const controller=new AbortController();n=0;await assert.rejects(fetchAsset('test',{signal:controller.signal},{delay:0,fetcher:async()=>{n++;controller.abort();throw controller.signal.reason}}));assert.equal(n,1);
});
test('header timeout is cancelled after response so later body consumption is safe',async()=>{
 let signal;
 const response=await fetchAsset('test',{}, {timeout:20,fetcher:async(_,{signal:s})=>{signal=s;return new Response('data')}});
 await new Promise(r=>setTimeout(r,40));assert.equal(signal.aborted,false);assert.equal(await response.text(),'data');
});

test('required tile retries a stalled response body and returns the same resource',async()=>{
  const requests=[];
  const fetcher=async(url,{signal})=>{
    requests.push(url);
    if(requests.length===2)return new Response('building');
    return new Response(new ReadableStream({start(controller){
      signal.addEventListener('abort',()=>controller.error(signal.reason),{once:true});
    }}));
  };
  const bytes=await fetchAsset('tile.b3dm',{}, {fetcher,timeout:15,delay:0,readTile:true});
  assert.deepEqual(requests,['tile.b3dm','tile.b3dm']);
  assert.equal(new TextDecoder().decode(bytes),'building');
});

test('two stalled attempts terminate and scene cancellation stops a body read',async()=>{
  const controller=new AbortController();
  let n=0;
  const fetcher=async(_,{signal})=>{
    n++;
    return new Response(new ReadableStream({start(stream){
      signal.addEventListener('abort',()=>stream.error(signal.reason),{once:true});
    }}));
  };
  const options={fetcher,timeout:15,delay:0,readTile:true};
  await assert.rejects(fetchAsset('block',{},options),{name:'TimeoutError'});
  assert.equal(n,2);
  const request=fetchAsset('block',{signal:controller.signal},options);
  controller.abort();
  await assert.rejects(request,{name:'AbortError'});
  assert.equal(n,3);
});
