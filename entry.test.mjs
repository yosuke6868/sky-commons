import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('direct entry; location consent and four-choice floor selection only',async()=>{
 const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
 assert.equal([...html.matchAll(/<dialog\b/g)].length,2);
 for(const id of ['welcome','enter','help','menu','cancel-lift'])assert.ok(!html.includes('id="'+id+'"'));
 assert.deepEqual([...html.matchAll(/data-floor="(\d+)"/g)].map(x=>Number(x[1])),[61,60,59,58]);
 assert.ok(!html.includes('M：メニュー'));
});

test('always-on ambience has no sound toggle',async()=>{
 const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
 assert.ok(!html.includes('id="sound"'));
});

test('location consent is prompted on entry, with an explicit opt-out and no initial share button; control hint omits elevator',async()=>{
 const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
 const main=await readFile(new URL('./main.mjs',import.meta.url),'utf8');
 assert.match(html,/<dialog open id="location-consent"/);assert.match(html,/<button id="location-decline" autofocus>共有しない/);
 assert.match(html,/<button id="share-location" hidden>共有停止/);
 const entry=await readFile(new URL('./location-entry.mjs',import.meta.url),'utf8');
 const consentURL=html.match(/src="(location-entry\.mjs\?v=\d+)"/)?.[1];
 assert.ok(consentURL&&main.includes("from './"+consentURL+"'"),'one consent module for HTML and main');
 const entryScript=html.search(/src="location-entry\.mjs\?v=\d+"/),mainScript=html.search(/src="main\.mjs\?v=\d+"/);
 assert.ok(entryScript>=0&&mainScript>entryScript);
 assert.match(entry,/decide\(true\)/);assert.match(entry,/decide\(false\)/);
 assert.match(entry,/consent.showModal\(\)/);
 assert.ok(!main.includes('watchPosition'));assert.ok(main.includes('attachLocationSender'));
 assert.ok(!html.includes('E：エレベーター'));assert.ok(!main.includes('E：エレベーター'));
 assert.ok(main.includes("'エレベーター'+(desktop.matches?' [E]':''"));
});

test('no fixed control captions remain while the actual controls and model credits remain',async()=>{
 const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
 const main=await readFile(new URL('./main.mjs',import.meta.url),'utf8');
 const css=await readFile(new URL('./style.css',import.meta.url),'utf8');
 for(const source of [html,main,css])assert.doesNotMatch(source,/control-hint|WASD：移動|画面クリック：視点操作|Esc：マウス解除/);
 assert.match(html,/class="credits"/);assert.match(html,/id="stick"/);
 assert.match(main,/createControls\(renderer.domElement/);
});

test('entry consent directly requests the stable view pointer lock before location permission',async()=>{
 const entry=await readFile(new URL('./location-entry.mjs',import.meta.url),'utf8');
 const main=await readFile(new URL('./main.mjs',import.meta.url),'utf8');
 assert.ok(entry.indexOf("document.getElementById('view').requestPointerLock")<entry.indexOf('navigator.geolocation.watchPosition'));
 assert.match(main,/lockTarget:view,autoLookOnEntry:desktop.matches/);
});
