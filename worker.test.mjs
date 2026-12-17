import {test} from 'node:test';import assert from 'node:assert/strict';import worker,{createSocketRoom} from './worker.mjs';
class Socket extends EventTarget { messages=[]; send(text){this.messages.push(JSON.parse(text))} post(type,value,itemId){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type,value,itemId})}))} close(){this.dispatchEvent(new Event('close'))}}
test('worker sockets share state; zero connections reset state',()=>{const room=createSocketRoom();const a=new Socket(),b=new Socket();room.attach(a);room.attach(b);assert.equal(room.count,2);a.post('item',{x:1,y:0,z:3,yaw:0,broken:true},'cup');assert.equal(b.messages.at(-1).value.items.cup.broken,true);a.close();assert.equal(room.count,1);assert.equal(room.snapshot().items.cup.broken,true);b.close();assert.equal(room.count,0);assert.deepEqual(room.snapshot().items,{});const c=new Socket();room.attach(c);assert.equal(c.messages.at(-1).value.count,1);assert.deepEqual(c.messages.at(-1).value.items,{})});
test('worker enforces invitation and same-origin before dispatching',async()=>{const request=(invite,origin='https://sky.example')=>new Request('https://sky.example/api/socket?invite='+invite,{headers:{Origin:origin,Upgrade:'websocket'}});const env={SKY_INVITE:'not-a-real-key',ROOM:{idFromName:()=>1,get:()=>({fetch:async req=>{assert.equal(new URL(req.url).search,'');return new Response('ok')}})}};assert.equal((await worker.fetch(request('wrong'),env)).status,403);assert.equal((await worker.fetch(request('not-a-real-key','https://different.example'),env)).status,403);assert.equal((await worker.fetch(request('not-a-real-key'),{})).status,503);assert.equal((await worker.fetch(request('not-a-real-key'),env)).status,200)});
test('invitation preflight reports configuration errors without opening a socket',async()=>{
 const req=(key,origin)=>new Request('https://sky.example/api/check?invite='+key,{headers:origin?{Origin:origin}:{}});
 assert.equal((await worker.fetch(req('example'),{})).status,503);
 const env={SKY_INVITE:'example'};
 assert.equal((await worker.fetch(req('wrong'),env)).status,403);
 assert.equal((await worker.fetch(req('example','https://foreign.example'),env)).status,403);
 const response=await worker.fetch(req('example'),env);
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
});
