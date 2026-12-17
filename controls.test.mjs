import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createControls} from './controls.mjs';

class Target extends EventTarget {
  constructor(){super();this.style={};this.classList=new Set();this.classList.remove=this.classList.delete.bind(this.classList);this.captures=new Set()}
  setPointerCapture(id){this.captures.add(id)}
  hasPointerCapture(id){return this.captures.has(id)}
  releasePointerCapture(id){this.captures.delete(id)}
  requestPointerLock(){assert.fail('Normal controls must not capture the cursor')}
  getBoundingClientRect(){return {width:100,height:100,left:0,top:0}}
}
function fire(target,type,props={}){const event=new Event(type,{cancelable:true});Object.defineProperties(event,Object.fromEntries(Object.entries(props).map(([k,v])=>[k,{value:v}])));target.dispatchEvent(event);return event}
test('mouse drag only, cursor remains free, HUD focus does not disable keyboard',()=>{
  const win=new Target(),doc=new Target(),canvas=new Target(),stick=new Target(),knob=new Target();
  globalThis.addEventListener=win.addEventListener.bind(win);globalThis.document=doc;
  let active=true,actions=0;
  const controls=createControls(canvas,stick,knob,{isActive:()=>active,onAction:()=>actions++});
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
});
