import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRoom} from './room.mjs';
import {createSocketRoom} from './worker.mjs';
import {PROPS,PROP_BY_ID,initialProp} from './sandbox.mjs';
import {createWorld} from './world.mjs';
import {createPerson} from './graphics.mjs';
import {animatePerson,createHands} from './motion.mjs';
import * as THREE from 'three';

const poseFor=p=>({x:p.x-1,y:(p.floor-58)*5,z:p.z+.2,yaw:-Math.PI/2,pitch:0,floor:p.floor,seated:false,gesture:'reach',gestureSeq:1});
test('authoritative inventory, proximity, exclusivity, disconnect, reset and legacy rejection',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),b=r.join(),p=PROP_BY_ID.get('orb-60');const pose=poseFor(p);
 assert.equal(r.item(a,p.id,{...initialProp(p)}),false);
 assert.equal(r.action(a,{kind:'take',itemId:'unknown'}),false);
 r.pose(a,{...pose,x:15});assert.equal(r.action(a,{kind:'take',itemId:p.id}),false);
 assert.ok(r.pose(a,pose));assert.ok(r.pose(b,pose));assert.ok(r.action(a,{kind:'take',itemId:p.id}));
 assert.equal(r.action(b,{kind:'take',itemId:p.id}),false);
 assert.equal(r.snapshot().items[p.id].owner,a);
 t+=150;assert.ok(r.action(a,{kind:'effect',itemId:p.id}));assert.equal(r.snapshot().items[p.id].effect,true);
 assert.equal(r.action(b,{kind:'throw',itemId:p.id}),false);
 assert.equal(r.pose(a,{...pose,x:99}),false);
 t+=7000;r.step();assert.equal(r.snapshot().items[p.id].effect,false);
 r.leave(a);assert.equal(r.snapshot().items[p.id].owner,null);assert.equal(r.snapshot().items[p.id].moving,true);
 for(let i=0;i<200;i++){t+=50;r.step()}
 assert.equal(r.snapshot().items[p.id].moving,false);
 r.leave(b);assert.deepEqual(r.snapshot().items,{});r.join();assert.deepEqual(r.snapshot().items,{});
});
test('E placement is gentle and does not break the object',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),p=PROP_BY_ID.get('cup-cafe-0');r.pose(a,poseFor(p));assert.ok(r.action(a,{kind:'take',itemId:p.id}));t+=200;assert.ok(r.action(a,{kind:'place',itemId:p.id}));for(let i=0;i<200;i++){t+=50;r.step()}const state=r.snapshot().items[p.id];assert.equal(state.broken,false);assert.equal(state.moving,false);assert.equal(state.owner,null);
});
test('throw rotates, moves, breaks game props while orb stays intact, bounds enforced',()=>{
 let t=0;const r=createRoom({now:()=>t}),a=r.join(),p=PROP_BY_ID.get('ornament-60');
 r.pose(a,poseFor(p));assert.ok(r.action(a,{kind:'take',itemId:p.id}));const start=r.snapshot().items[p.id];
 t+=200;assert.ok(r.action(a,{kind:'throw',itemId:p.id}));r.step();
 let mid=r.snapshot().items[p.id];assert.ok(Math.hypot(mid.x-start.x,mid.z-start.z)>.1);assert.ok(mid.roll!==0);
 for(let i=0;i<180;i++){t+=50;r.step()}
 let end=r.snapshot().items[p.id];assert.equal(end.broken,true);assert.equal(end.moving,false);assert.ok(Math.abs(end.x)<16&&Math.abs(end.z)<13);
 const orb=PROP_BY_ID.get('orb-60');r.pose(a,poseFor(orb));assert.ok(r.action(a,{kind:'take',itemId:orb.id}));t+=200;assert.ok(r.action(a,{kind:'throw',itemId:orb.id}));for(let i=0;i<180;i++){t+=50;r.step()}
 assert.equal(r.snapshot().items[orb.id].broken,false);
});
test('worker two clients share actions and action result, invalid commands cannot edit another object',()=>{
 class S extends EventTarget{messages=[];send(s){this.messages.push(JSON.parse(s))}post(type,value){this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type,value})}))}close(){this.dispatchEvent(new Event('close'))}}
 let t=0;const room=createSocketRoom({room:createRoom({now:()=>t}),now:()=>t});const a=new S(),b=new S();room.attach(a);room.attach(b);
 const p=PROP_BY_ID.get('orb-59');a.post('pose',poseFor(p));b.post('pose',poseFor(p));
 a.post('action',{kind:'take',itemId:p.id,requestId:1});assert.equal(a.messages.at(-1).value.ok,true);
 assert.ok(b.messages.at(-1).value.items[p.id].owner);
 b.post('action',{kind:'take',itemId:p.id,requestId:2});assert.equal(b.messages.at(-1).value.ok,false);
 t+=200;a.post('action',{kind:'effect',itemId:p.id,requestId:3});assert.equal(b.messages.at(-1).value.items[p.id].effect,true);
 t+=7000;room.step();assert.equal(b.messages.at(-1).value.items[p.id].effect,false);
 a.close();assert.ok(room.snapshot().items[p.id]);b.close();assert.deepEqual(room.snapshot().items,{});
});
test('catalogue and displayed props match exact floor and initial position; avatar joints animate independently',()=>{
 const world=createWorld(new THREE.Scene());
 const items=world.interactables.filter(i=>i.kind==='item');
 assert.equal(items.length,PROPS.length);
 for(const p of PROPS){const i=items.find(i=>i.id===p.id);assert.ok(i);assert.equal(i.floor,p.floor);assert.deepEqual(i.mesh.position.toArray(),[p.x,p.y,p.z])}
 const g=createPerson(),other=createPerson();const angle=other.getObjectByName('legL').rotation.x;
 for(let i=0;i<20;i++)animatePerson(g,{gesture:'walk',speed:3},.05);
 assert.notEqual(g.getObjectByName('legL').rotation.x,angle);assert.equal(other.getObjectByName('legL').rotation.x,angle);
 for(let i=0;i<20;i++)animatePerson(g,{gesture:'sit',gestureSeq:1,seated:true},.05);
 assert.ok(g.getObjectByName('kneeL').rotation.x>1);
 const camera=new THREE.PerspectiveCamera();const hands=createHands(camera);hands.update({gesture:'reach',gestureSeq:1,held:true},.05);assert.equal(camera.children[0].visible,true);
});
