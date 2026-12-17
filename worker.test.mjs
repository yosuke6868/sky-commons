import {test} from 'node:test';import assert from 'node:assert/strict';import worker,{createSocketRoom} from './worker.mjs';import {createRoom} from './room.mjs';
class Socket extends EventTarget { messages=[]; send(text){this.messages.push(JSON.parse(text))} post(type,value,itemId){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type,value,itemId})}))} close(){this.dispatchEvent(new Event('close'))}}
test('worker sockets share movement, reject removed actions and reset presence',()=>{
 const room=createSocketRoom(),a=new Socket(),b=new Socket();room.attach(a);room.attach(b);
 assert.equal(room.count,2);a.post('pose',{x:1,y:10,z:3,yaw:0,floor:60,seated:true});
 assert.ok(b.messages.at(-1).value.players.some(p=>p.x===1&&!('seated' in p)));
 a.post('item',{x:1,y:0,z:3,yaw:0,broken:true},'cup');
 a.post('action',{kind:'order',requestId:1});
 assert.equal(a.messages.at(-1).value.ok,false);assert.deepEqual(room.snapshot().items,{});
 a.close();assert.equal(room.count,1);b.close();assert.equal(room.count,0);
 assert.deepEqual(room.snapshot().players,[]);
});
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
test('websocket location sharing relays anonymous cells and clears on revoke or disconnect',()=>{
 const room=createSocketRoom(),a=new Socket(),b=new Socket();room.attach(a);room.attach(b);
 const cell={latCell:6232,lonCell:15775};
 a.post('location',{...cell,accuracy:1});assert.deepEqual(b.messages.at(-1).value.locationCells,[{...cell,names:['player1']}]);
 assert.ok(b.messages.at(-1).value.players.every(p=>!('latCell' in p)));
 a.post('location',null);assert.deepEqual(b.messages.at(-1).value.locationCells,[]);
 a.post('location',cell);a.close();assert.deepEqual(b.messages.at(-1).value.locationCells,[]);
 b.close();
});
