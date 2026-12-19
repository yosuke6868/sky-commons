import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=(await readFile(new URL('./location-entry.mjs',import.meta.url),'utf8'))
  .replace(/^import .*\n/,'').replace(/^export /gm,'');
function setup(fine=true){
  const document=new EventTarget(),window=new EventTarget(),desktop=new EventTarget();
  desktop.matches=fine;
  const controls=new Map();
  for(const id of ['view','location-consent','share-location','location-status','location-accept','location-decline']){
    const element=new EventTarget(),attrs=new Map();
    Object.assign(element,{hidden:true,textContent:'',open:false,attrs,showModal(){this.open=true},close(){this.open=false},
      setAttribute(k,v){attrs.set(k,v)},removeAttribute(k){attrs.delete(k)}});
    controls.set(id,element);
  }
  document.getElementById=id=>controls.get(id);
  const sent=[],cleared=[];let watchCount=0,publish;
  const ctx={document,Event,matchMedia:()=>desktop,addEventListener:window.addEventListener.bind(window),
    navigator:{geolocation:{watchPosition(fn){watchCount++;publish=fn;return 7},clearWatch(id){cleared.push(id)}}},
    locationCell:()=>({latCell:123,lonCell:456})};
  runInNewContext(source,ctx);
  ctx.attachLocationSender(cell=>sent.push(cell));
  const click=id=>controls.get(id).dispatchEvent(new Event('click'));
  function key(code,props={}){
    const e=Object.assign(new Event('keydown',{cancelable:true}),{code},props);
    window.dispatchEvent(e);return e.defaultPrevented;
  }
  return {ctx,desktop,controls,sent,cleared,click,key,watches:()=>watchCount,publish:()=>publish({coords:{latitude:35,longitude:139}})};
}
test('G only stops an active share, publishes null and ignores late geolocation',()=>{
  const t=setup();
  assert.equal(t.key('KeyG'),false);
  assert.equal(t.watches(),0);
  t.click('location-accept');t.publish();
  assert.equal(t.sent.at(-1).latCell,123);
  assert.equal(t.key('KeyG'),true);
  assert.deepEqual(t.cleared,[7]);assert.equal(t.sent.at(-1),null);
  assert.equal(t.controls.get('share-location').hidden,true);
  const count=t.sent.length;t.publish();t.key('KeyG');
  assert.equal(t.sent.length,count);assert.equal(t.watches(),1);
});
test('ignored shortcuts cannot stop sharing, while displayed hints track the pointer',()=>{
  const t=setup();
  const share=t.controls.get('share-location');
  assert.equal(share.textContent,'共有停止 [G]');assert.equal(share.attrs.get('aria-keyshortcuts'),'G');
  t.click('location-accept');
  for(const props of [{repeat:true},{isComposing:true},{ctrlKey:true},{shiftKey:true},{metaKey:true},{altKey:true},
    {composedPath:()=>[{isContentEditable:true}]},{composedPath:()=>[{matches:()=>true}]}]){
    assert.equal(t.key('KeyG',props),false);
  }
  t.desktop.matches=false;t.desktop.dispatchEvent(new Event('change'));
  assert.equal(share.textContent,'共有停止');assert.equal(share.attrs.has('aria-keyshortcuts'),false);
  assert.equal(t.key('KeyG'),false);assert.equal(share.hidden,false);
});
test('normal T is permitted but never modifiers or default-prevented events',()=>{
  const {ctx}=setup();
  assert.equal(ctx.isSkyShortcut({code:'KeyT'},'KeyT'),true);
  assert.equal(ctx.isSkyShortcut({code:'KeyT',defaultPrevented:true},'KeyT'),false);
  assert.equal(ctx.isSkyShortcut({code:'KeyT',altKey:true},'KeyT'),false);
});

test('failed entry before consent cannot acquire pointer lock or start location sharing',()=>{
  for(const action of ['location-accept','location-decline']){
    const t=setup();
    t.controls.set('trip',{dataset:{failed:'true'}});
    let locks=0;
    t.controls.get('view').requestPointerLock=()=>{locks++};
    t.click(action);
    assert.equal(t.controls.get('location-consent').open,false);
    assert.equal(t.watches(),0);
    assert.equal(locks,0);
  }
});
