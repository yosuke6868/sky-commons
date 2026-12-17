import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoom} from './room.mjs';
import {createSocketRoom} from './worker.mjs';
import {PROPS,PROP_BY_ID,initialProp} from './sandbox.mjs';
import {createWorld} from './world.mjs';
import {createPerson} from './graphics.mjs';
import {animatePerson,createHands,handPose} from './motion.mjs';
import * as THREE from 'three';

const poseFor=p=>({x:p.x-1,y:(p.floor-58)*5,z:p.z+.2,yaw:-Math.PI/2,pitch:0,floor:p.floor,seated:false,gesture:'reach',gestureSeq:1});
test('authoritative inventory, proximity, exclusivity, disconnect, reset and legacy rejection',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),b=r.join(),p=PROP_BY_ID.get('cup-observatory-0');const pose=poseFor(p);
 assert.equal(r.item(a,p.id,{...initialProp(p)}),false);
 assert.equal(r.action(a,{kind:'take',itemId:'unknown'}),false);
 r.pose(a,{...pose,x:15});assert.equal(r.action(a,{kind:'take',itemId:p.id}),false);
 assert.ok(r.pose(a,pose));assert.ok(r.pose(b,pose));assert.ok(r.action(a,{kind:'take',itemId:p.id}));
 assert.equal(r.action(b,{kind:'take',itemId:p.id}),false);
 assert.equal(r.snapshot().items[p.id].owner,a);
 t+=150;assert.ok(r.action(a,{kind:'drink',itemId:p.id}));assert.equal(r.snapshot().items[p.id].drunk,true);
 assert.equal(r.action(b,{kind:'throw',itemId:p.id}),false);
 assert.equal(r.pose(a,{...pose,x:99}),false);
 assert.equal(r.action(a,{kind:'effect',itemId:p.id}),false);
 r.leave(a);assert.equal(r.snapshot().items[p.id].owner,null);assert.equal(r.snapshot().items[p.id].moving,true);
 for(let i=0;i<200;i++){t+=50;r.step()}
 assert.equal(r.snapshot().items[p.id].moving,false);
 r.leave(b);assert.deepEqual(r.snapshot().items,{});r.join();assert.deepEqual(r.snapshot().items,{});
});
test('E placement is gentle and does not break the object',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),p=PROP_BY_ID.get('cup-cafe-0');r.pose(a,poseFor(p));assert.ok(r.action(a,{kind:'take',itemId:p.id}));t+=200;assert.ok(r.action(a,{kind:'place',itemId:p.id}));for(let i=0;i<200;i++){t+=50;r.step()}const state=r.snapshot().items[p.id];assert.equal(state.broken,false);assert.equal(state.moving,false);assert.equal(state.owner,null);
});
test('throw rotates, moves and breaks ceramic coffee cups within bounds',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),p=PROP_BY_ID.get('cup-observatory-0');
 r.pose(a,poseFor(p));assert.ok(r.action(a,{kind:'take',itemId:p.id}));const start=r.snapshot().items[p.id];
 t+=200;assert.ok(r.action(a,{kind:'throw',itemId:p.id}));r.step();
 let mid=r.snapshot().items[p.id];assert.ok(Math.hypot(mid.x-start.x,mid.z-start.z)>.1);assert.ok(mid.roll!==0);
 for(let i=0;i<180;i++){t+=50;r.step()}
 let end=r.snapshot().items[p.id];assert.equal(end.broken,true);assert.equal(end.moving,false);assert.ok(Math.abs(end.x)<16&&Math.abs(end.z)<13);

});
test('worker two clients share actions and action result, invalid commands cannot edit another object',()=>{
 class S extends EventTarget{messages=[];send(s){this.messages.push(JSON.parse(s))}post(type,value){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type,value})}))}close(){this.dispatchEvent(new Event('close'))}}
 let t=0;const room=createSocketRoom({room:createRoom({now:()=>t}),now:()=>t});const a=new S(),b=new S();room.attach(a);room.attach(b);
 const p=PROP_BY_ID.get('cup-lounge-0');a.post('pose',poseFor(p));b.post('pose',poseFor(p));
 a.post('action',{kind:'take',itemId:p.id,requestId:1});assert.equal(a.messages.at(-1).value.ok,true);
 assert.ok(b.messages.at(-1).value.items[p.id].owner);
 b.post('action',{kind:'take',itemId:p.id,requestId:2});assert.equal(b.messages.at(-1).value.ok,false);
 t+=200;a.post('action',{kind:'drink',itemId:p.id,requestId:3});assert.equal(b.messages.at(-1).value.items[p.id].drunk,true);
 a.close();assert.ok(room.snapshot().items[p.id]);b.close();assert.deepEqual(room.snapshot().items,{});
});
test('catalogue and displayed props match exact floor and initial position; avatar joints animate independently',()=>{
 const world=createWorld(new THREE.Scene());
 const items=world.interactables.filter(i=>i.kind==='item');
 assert.equal(items.length,PROPS.length);
 for(const p of PROPS){const i=items.find(i=>i.id===p.id);assert.ok(i);assert.equal(i.floor,p.floor);assert.deepEqual(i.mesh.position.toArray(),[p.x,p.y,p.z]);assert.equal(i.mesh.visible,!p.order)}
 const g=createPerson(),other=createPerson();const angle=other.getObjectByName('legL').rotation.x;
 for(let i=0;i<20;i++)animatePerson(g,{gesture:'walk',speed:3},.05);
 assert.notEqual(g.getObjectByName('legL').rotation.x,angle);assert.equal(other.getObjectByName('legL').rotation.x,angle);
 for(let i=0;i<20;i++)animatePerson(g,{gesture:'sit',gestureSeq:1,seated:true},.05);
 assert.ok(g.getObjectByName('kneeL').rotation.x>1);
 const camera=new THREE.PerspectiveCamera();const hands=createHands(camera);hands.update({gesture:'reach',gestureSeq:1,held:true},.05);assert.equal(camera.children[0].visible,true);
});

test('first-person throw winds up, opens the grip, follows through, then returns smoothly',()=>{
 const start=handPose('throw',0,true,false);
 const wind=handPose('throw',.18,true,false);
 const release=handPose('throw',.34,false,false);
 const rest=handPose('throw',.7,false,false);
 assert.ok(wind[2]>start[2]);assert.ok(wind[5]>start[5]);
 assert.ok(release[2]<start[2]);assert.ok(release[5]<.2);
 assert.deepEqual(rest,handPose('idle',1,false,false));
 for(let t=0;t<.7;t+=.01){
   const a=handPose('throw',t,true,false),b=handPose('throw',t+.001,true,false);
   assert.ok(Math.max(...a.map((v,i)=>Math.abs(v-b[i])))<.03);
 }
});

test('café orders are shared throwable coffee, unavailable away from the counter',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),b=r.join();
 assert.equal(r.action(a,{kind:'order'}),false);
 const pose={x:9.7,y:0,z:-7.9,yaw:0,pitch:0,floor:58,seated:false};
 r.pose(a,pose);r.pose(b,pose);
 assert.ok(r.action(a,{kind:'order'}));assert.ok(r.action(b,{kind:'order'}));
 const items=Object.entries(r.snapshot().items);
 const cup=items.find(([id,s])=>s.owner===a),other=items.find(([id,s])=>s.owner===b);
 assert.ok(cup[0].startsWith('cup-order-'));assert.notEqual(cup[0],other[0]);assert.equal(cup[1].inactive,false);
 t+=200;assert.equal(r.action(a,{kind:'order'}),false);assert.ok(r.action(a,{kind:'throw',itemId:cup[0]}));
 for(let i=0;i<180;i++){t+=50;r.step()}
 assert.equal(r.snapshot().items[cup[0]].broken,true);
 assert.ok(r.action(a,{kind:'order'}));
});
