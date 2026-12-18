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
