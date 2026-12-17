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
 assert.ok(html.indexOf('src="location-entry.mjs?v=17"')<html.indexOf('src="main.mjs?v=17"'));
 assert.match(entry,/decide\(true\)/);assert.match(entry,/decide\(false\)/);
 assert.match(entry,/consent.showModal\(\)/);
 assert.ok(!main.includes('watchPosition'));assert.ok(main.includes('attachLocationSender'));
 assert.ok(!html.includes('E：エレベーター'));assert.ok(!main.includes('E：エレベーター'));
 assert.ok(main.includes("'エレベーター'+(desktop.matches?' [E]':''"));
});
