import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('direct entry; the only modal is floor selection with four choices',async()=>{
 const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
 assert.equal([...html.matchAll(/<dialog\b/g)].length,1);
 for(const id of ['welcome','enter','help','menu','cancel-lift'])assert.ok(!html.includes('id="'+id+'"'));
 assert.deepEqual([...html.matchAll(/data-floor="(\d+)"/g)].map(x=>Number(x[1])),[61,60,59,58]);
 assert.ok(!html.includes('M：メニュー'));
});

test('always-on ambience has no sound toggle',async()=>{
 const html=await readFile(new URL('./index.html',import.meta.url),'utf8');
 assert.ok(!html.includes('id="sound"'));
});
