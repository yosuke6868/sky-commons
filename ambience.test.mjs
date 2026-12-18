import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configurePlayback,createAmbience} from './ambience.mjs';
test('selects playback audio session, tolerates unsupported browsers and has no mute control',()=>{
 const navigator={audioSession:{type:'auto'}};configurePlayback(navigator);assert.equal(navigator.audioSession.type,'playback');
 assert.doesNotThrow(()=>configurePlayback({}));assert.doesNotThrow(()=>configurePlayback({get audioSession(){throw Error('unavailable')}}));
 const ambience=createAmbience();assert.equal(ambience.mute,undefined);assert.equal(ambience.running,false);
});
test('window proximity blends indoor exposure without exceeding roof or indoor cap',async()=>{
 const {ambienceExposure}=await import('./ambience.mjs');
 assert.equal(ambienceExposure({roof:true}),1);assert.equal(ambienceExposure({x:0,z:0}),0);
 const near=ambienceExposure({x:14,z:0,width:32,depth:26});assert.ok(near>0&&near<=.34);
 assert.ok(ambienceExposure({x:7,z:7,width:20,depth:20,round:true})>ambienceExposure({x:7,z:7,width:20,depth:20}));
 assert.equal(ambienceExposure({x:1e5}),.34);
});
