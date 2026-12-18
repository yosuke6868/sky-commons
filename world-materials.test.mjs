import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {materials} from './world-materials.mjs';

test('tower worlds reuse deterministic raster backing but own independent texture wrappers',()=>{
  const oldDocument=globalThis.document,load=THREE.TextureLoader.prototype.loadAsync;
  let canvasCount=0,paintCount=0;
  function fakeDocument(){
    return {createElement(name){
      assert.equal(name,'canvas');canvasCount++;
      const draw=()=>{paintCount++};
      return {getContext:()=>({fillRect:draw,stroke:draw,beginPath(){},moveTo(){},bezierCurveTo(){},lineTo(){}})};
    }};
  }
  globalThis.document=fakeDocument();
  // Leave the PBR request pending to exercise only the synchronous fallback.
  THREE.TextureLoader.prototype.loadAsync=()=>new Promise(()=>{});
  try{
    const first=materials({anisotropy:1},()=>{});
    assert.equal(canvasCount,6);
    const baselinePaint=paintCount;
    assert.ok(baselinePaint>74000);
    const second=materials({anisotropy:8},()=>{});
    for(const key of ['stone','marble','deck','carpet','slate','fabric']){
      const a=first[key].map,b=second[key].map;
      assert.ok(a?.isCanvasTexture&&b?.isCanvasTexture);
      assert.notEqual(a,b);assert.equal(a.source,b.source);assert.equal(a.image,b.image);
      assert.equal(a.colorSpace,b.colorSpace);assert.equal(a.anisotropy,b.anisotropy);
    }
    assert.equal(canvasCount,6);assert.equal(paintCount,baselinePaint);
    let disposed=0;second.stone.map.addEventListener('dispose',()=>disposed++);
    first.dispose();assert.equal(disposed,0);
    second.dispose();assert.equal(disposed,1);
    globalThis.document=fakeDocument();
    materials({anisotropy:1},()=>{}).dispose();
    assert.equal(canvasCount,12);assert.equal(paintCount,2*baselinePaint);
  }finally{
    THREE.TextureLoader.prototype.loadAsync=load;
    if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
  }
});
