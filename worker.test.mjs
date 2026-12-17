import {test} from 'node:test';import assert from 'node:assert/strict';import worker,{createSocketRoom} from './worker.mjs';import {createRoom} from './room.mjs';
class Socket extends EventTarget { messages=[]; send(text){this.messages.push(JSON.parse(text))} post(type,value,itemId){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type,value,itemId})}))} close(){this.dispatchEvent(new Event('close'))}}
test('worker sockets share state; zero connections reset state',()=>{const room=createSocketRoom({room:createRoom({legacyItems:true})});const a=new Socket(),b=new Socket();room.attach(a);room.attach(b);assert.equal(room.count,2);a.post('item',{x:1,y:0,z:3,yaw:0,broken:true},'cup');assert.equal(b.messages.at(-1).value.items.cup.broken,true);a.close();assert.equal(room.count,1);assert.equal(room.snapshot().items.cup.broken,true);b.close();assert.equal(room.count,0);assert.deepEqual(room.snapshot().items,{});const c=new Socket();room.attach(c);assert.equal(c.messages.at(-1).value.count,1);assert.deepEqual(c.messages.at(-1).value.items,{})});
test('worker accepts public same-origin sockets without credentials',async()=>{
 const request=(origin='https://sky.example',query='')=>new Request('https://sky.example/api/socket'+query,{headers:{Origin:origin,Upgrade:'websocket'}});
 const env={ROOM:{idFromName:()=>1,get:()=>({fetch:async req=>{assert.equal(new URL(req.url).search,'');return new Response('ok')}})}};
 assert.equal((await worker.fetch(request('https://different.example'),env)).status,403);
 assert.equal((await worker.fetch(request(),env)).status,200);
 assert.equal((await worker.fetch(request('https://sky.example','?invite=old-link'),env)).status,200);
 assert.equal((await worker.fetch(new Request('https://sky.example/api/socket',{headers:{Upgrade:'websocket'}}),env)).status,403);
});
test('public connection preflight succeeds without config and rejects foreign origins',async()=>{
 const req=origin=>new Request('https://sky.example/api/check',{headers:origin?{Origin:origin}:{}});
 assert.equal((await worker.fetch(req('https://foreign.example'),{})).status,403);
 const response=await worker.fetch(req(),{});
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
});
