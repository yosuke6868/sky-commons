import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {entryCandidates,packOsakaEntry,validB3dm} from './scripts/pack-osaka-entry.mjs';
import {usePackedTile,validPackedTile} from './asset-fetch.mjs';
const manifests=await Promise.all(['near','mobile'].map(async kind=>JSON.parse(await readFile('assets/osaka-'+kind+'-tiles.json','utf8'))));
function block(size=28){
  const b=Buffer.alloc(size);b.write('b3dm');b.writeUInt32LE(1,4);b.writeUInt32LE(size,8);return b;
}
test('selects the 25 shared original nearby Osaka blocks, not remote districts',()=>{
  const urls=entryCandidates(manifests);
  assert.equal(urls.length,25);assert.deepEqual(urls,entryCandidates([manifests[0]]));
  assert.deepEqual(urls,entryCandidates([manifests[1]]));
  assert.ok(urls.every(uri=>uri.startsWith('https://assets.cms.plateau.reearth.io/')&&uri.endsWith('.b3dm')));
});
test('mirrors bytes unchanged, ignores invalid/missing/oversize data and respects total budget',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'sky-osaka-test-'));
  try{
    const urls=entryCandidates(manifests),requests=[];
    const result=await packOsakaEntry({manifests,output:folder,maxFile:40,maxBytes:56,concurrency:4,fetcher:async uri=>{
      requests.push(uri);
      if(uri===urls[0])return new Response(block(41));
      if(uri===urls[1])return new Response('bad');
      if(uri===urls[2])return new Response(null,{status:404});
      return new Response(block());
    }});
    assert.equal(result.total,25);assert.equal(result.used,56);assert.equal(Object.keys(result.index).length,2);
    assert.deepEqual(Object.keys(result.index),urls.slice(3,5));
    assert.equal((await readdir(folder)).length,2);
    for(const item of Object.values(result.index)){
      const bytes=await readFile(join(folder,item.path.split('/').at(-1)));
      assert.deepEqual(bytes,block());assert.ok(validB3dm(bytes));
    }
    assert.ok(requests.length<25);
  }finally{await rm(folder,{recursive:true,force:true})}
});
test('cached exact b3dm wins, corrupted or unavailable mirror falls back to original URL',async()=>{
  const uri=entryCandidates(manifests)[0],index={[uri]:{path:'/assets/osaka-entry/'+ 'a'.repeat(64)+'.b3dm',size:28}};
  const source=block();const bytes=source.buffer.slice(source.byteOffset,source.byteOffset+source.byteLength);
  // Buffer.alloc creates its own exact backing store.
  assert.ok(validPackedTile(bytes));
  let n=0;
  assert.equal(await usePackedTile(uri,{},index,async(path,options,config)=>{
    n++;assert.equal(path,index[uri].path);assert.equal(config.retries,0);assert.ok(config.readTile);return bytes;
  }),bytes);
  assert.equal(n,1);
  assert.equal(await usePackedTile('different',{},index,()=>{throw Error('unexpected')}),null);
  assert.equal(await usePackedTile(uri,{},index,async()=>new TextEncoder().encode('not b3dm').buffer),null);
  assert.equal(await usePackedTile(uri,{},index,async()=>{throw Error('network')}),null);
  const c=new AbortController();c.abort();
  await assert.rejects(usePackedTile(uri,{signal:c.signal},index,async()=>{throw c.signal.reason}),{name:'AbortError'});
});

test('lossless compressed mirror round-trips byte-for-byte and rejects corrupt or oversized payloads',async()=>{
  const folder=await mkdtemp(join(tmpdir(),'sky-osaka-gzip-'));
  try{
    const bytes=block(1024*1024);
    // Mixed structured data, not just a 28-byte header.
    for(let i=28;i<bytes.length;i++)bytes[i]=i%251;
    const uri=entryCandidates(manifests)[0];
    const result=await packOsakaEntry({manifests,output:folder,maxBytes:bytes.length,maxFile:bytes.length,concurrency:1,
      fetcher:async()=>new Response(bytes)});
    const entry=result.index[uri];assert.equal(entry.encoding,'gzip');assert.ok(entry.path.endsWith('.b3dm.gz'));
    assert.equal(entry.size,bytes.length);assert.ok(entry.transferSize<bytes.length/10);
    const packed=await readFile(join(folder,entry.path.split('/').at(-1)));
    const raw=packed.buffer.slice(packed.byteOffset,packed.byteOffset+packed.byteLength);
    assert.equal(result.transferBytes,packed.length);
    assert.deepEqual(Buffer.from(await usePackedTile(uri,{},result.index,async()=>raw)),bytes);
    assert.equal(await usePackedTile(uri,{},result.index,async()=>raw.slice(0,-5)),null);
    assert.equal(await usePackedTile(uri,{}, {[uri]:{...entry,size:1024}},async()=>raw),null);
    assert.equal(await usePackedTile(uri,{}, {[uri]:{...entry,size:bytes.length+1}},async()=>raw),null);
    const controller=new AbortController();controller.abort();
    await assert.rejects(usePackedTile(uri,{signal:controller.signal},result.index,async()=>raw),{name:'AbortError'});
  }finally{await rm(folder,{recursive:true,force:true})}
});
