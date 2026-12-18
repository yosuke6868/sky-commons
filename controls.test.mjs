import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createControls} from './controls.mjs';

class Target extends EventTarget {
  constructor(){super();this.style={};this.classList=new Set();this.classList.remove=this.classList.delete.bind(this.classList);this.captures=new Set()}
  setPointerCapture(id){this.captures.add(id)}
  hasPointerCapture(id){return this.captures.has(id)}
  releasePointerCapture(id){this.captures.delete(id)}
  requestPointerLock(){if(this.allowLock){document.pointerLockElement=this;fire(document,'pointerlockchange')}else return Promise.reject(new Error('unavailable'))}
  getBoundingClientRect(){return {width:100,height:100,left:0,top:0}}
}
function fire(target,type,props={}){const event=new Event(type,{cancelable:true});Object.defineProperties(event,Object.fromEntries(Object.entries(props).map(([k,v])=>[k,{value:v}])));target.dispatchEvent(event);return event}
test('automatic mouse look, keyboard actions, unlocked drag fallback and touch',()=>{
  const win=new Target(),doc=new Target(),canvas=new Target(),stick=new Target(),knob=new Target();
  globalThis.addEventListener=win.addEventListener.bind(win);globalThis.document=doc;doc.pointerLockElement=null;doc.exitPointerLock=()=>{doc.pointerLockElement=null;fire(doc,'pointerlockchange')};
  let active=true,actions=0,locked=false,time=0;
  const controls=createControls(canvas,stick,knob,{isActive:()=>active,onAction:()=>actions++,onLockChange:value=>locked=value,now:()=>time});
  const mouse={pointerId:1,pointerType:'mouse',button:0,buttons:1,clientX:100,clientY:100};
  fire(canvas,'pointermove',mouse);assert.equal(controls.yaw,0);
  fire(canvas,'pointerdown',mouse);assert.ok(canvas.hasPointerCapture(1));
  fire(canvas,'pointermove',{...mouse,clientX:140,clientY:120});assert.equal(controls.yaw,-.12);assert.equal(controls.pitch,-.06);
  fire(canvas,'pointerup',{...mouse,buttons:0});assert.equal(canvas.hasPointerCapture(1),false);
  fire(canvas,'pointermove',{...mouse,clientX:180,buttons:0});assert.equal(controls.yaw,-.12);
  const button={matches:()=>false};fire(win,'keydown',{code:'KeyW',target:button});assert.equal(controls.move.z,1);
  fire(win,'keyup',{code:'KeyW'});fire(win,'keydown',{code:'KeyE',target:button});assert.equal(actions,1);
  active=false;fire(win,'keydown',{code:'KeyE',target:button});assert.equal(actions,1);
  active=true;fire(canvas,'pointerdown',mouse);fire(win,'keydown',{code:'KeyW',target:button});controls.reset();
  assert.deepEqual(controls.move,{x:0,z:0});assert.equal(canvas.hasPointerCapture(1),false);
  const touch={pointerType:'touch',button:0,buttons:1};
  fire(stick,'pointerdown',{...touch,pointerId:2,clientX:50,clientY:10});
  fire(canvas,'pointerdown',{...touch,pointerId:3,clientX:100,clientY:100});
  fire(canvas,'pointermove',{...touch,pointerId:3,clientX:120,clientY:100});
  assert.equal(controls.move.z,1);assert.equal(controls.yaw,-.18);
  fire(stick,'pointercancel',{pointerId:2});assert.equal(controls.move.z,0);
  fire(canvas,'lostpointercapture',{pointerId:3});assert.equal(canvas.classList.has('dragging'),false);
  // On entry/canvas click mouse motion tracks without any drag. E and M
  // remain independent of pointer lock and modal opening restores the cursor.
  canvas.allowLock=true;controls.lock();assert.equal(locked,true);
  const yaw=controls.yaw;
  fire(doc,'mousemove',{movementX:120,movementY:80});assert.equal(controls.yaw,yaw);time+=251;
  fire(doc,'mousemove',{movementX:100,movementY:20});
  assert.ok(Math.abs(controls.yaw-yaw+.3)<1e-9);
  fire(win,'keydown',{code:'KeyE',target:button});assert.equal(actions,2);
  fire(win,'keydown',{code:'KeyM',target:button});assert.equal(actions,2);
  fire(win,'keydown',{code:'Escape',target:button});assert.equal(locked,false);
  const unlockedYaw=controls.yaw;
  fire(doc,'mousemove',{movementX:100,movementY:20});assert.equal(controls.yaw,unlockedYaw);

});

test('entry auto-look works without canvas click and Escape releases it; view-level lock remains supported',()=>{
 const win=new Target(),doc=new Target(),canvas=new Target(),view=new Target(),stick=new Target(),knob=new Target();
 globalThis.addEventListener=win.addEventListener.bind(win);globalThis.document=doc;doc.pointerLockElement=null;doc.exitPointerLock=()=>{doc.pointerLockElement=null;fire(doc,'pointerlockchange')};
 let active=false,time=0;
 const controls=createControls(canvas,stick,knob,{isActive:()=>active,onAction(){},lockTarget:view,autoLookOnEntry:true,now:()=>time});
 const move={target:canvas,movementX:100,movementY:20};
 fire(doc,'mousemove',move);assert.equal(controls.yaw,0);
 active=true;fire(doc,'sky-entry-look');fire(doc,'mousemove',move);assert.equal(controls.yaw,0);time+=251;fire(doc,'mousemove',move);assert.equal(controls.yaw,-.3);
 fire(win,'keydown',{code:'Escape'});fire(doc,'mousemove',move);assert.equal(controls.yaw,-.3);
 // A browser may change pointerLockElement before dispatching pointerlockchange.
 doc.pointerLockElement=view;fire(doc,'mousemove',{target:view,movementX:-153,movementY:-228});assert.equal(controls.yaw,-.3);
 doc.pointerLockElement=null;view.allowLock=true;controls.lock();assert.equal(doc.pointerLockElement,view);
 fire(doc,'mousemove',{target:view,movementX:100,movementY:100});assert.equal(controls.yaw,-.3);time+=251;
 fire(doc,'mousemove',{target:view,movementX:100,movementY:0});assert.equal(controls.yaw,-.6);
 fire(win,'keydown',{code:'Escape'});assert.equal(doc.pointerLockElement,null);
 fire(doc,'mousemove',move);assert.equal(controls.yaw,-.6);
});

test('stick time excludes pre-contact stalls, is bounded and resets on release',()=>{
 const win=new Target(),doc=new Target(),canvas=new Target(),stick=new Target(),knob=new Target();
 globalThis.addEventListener=win.addEventListener.bind(win);globalThis.document=doc;
 let t=2000;
 const c=createControls(canvas,stick,knob,{isActive:()=>true,onAction(){},now:()=>t});
 const finger={pointerType:'touch',button:0,pointerId:4,clientX:50,clientY:50};
 fire(stick,'pointerdown',finger);
 t+=600;
 fire(stick,'pointermove',{...finger,clientY:10});
 t+=10;assert.equal(c.walkTime(.05,.7),.01);
 t+=100;assert.equal(c.walkTime(.05,.10),.10);
 t+=1200;assert.equal(c.walkTime(.05,1.2),.15);
 fire(stick,'pointerup',finger);
 assert.equal(c.move.z,0);
 assert.equal(c.walkTime(.05,.1),.05);
 fire(stick,'pointerdown',{...finger,clientY:10});
 assert.equal(c.walkTime(.05,.1),0);
 c.reset();assert.equal(c.move.z,0);
});
