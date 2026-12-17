import {test} from 'node:test';
import assert from 'node:assert/strict';
import {configurePlayback,createAmbience} from './ambience.mjs';
test('selects playback audio session, tolerates unsupported browsers and has no mute control',()=>{
 const navigator={audioSession:{type:'auto'}};configurePlayback(navigator);assert.equal(navigator.audioSession.type,'playback');
 assert.doesNotThrow(()=>configurePlayback({}));assert.doesNotThrow(()=>configurePlayback({get audioSession(){throw Error('unavailable')}}));
 const ambience=createAmbience();assert.equal(ambience.mute,undefined);assert.equal(ambience.running,false);
});
