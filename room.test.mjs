import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRoom } from './room.mjs';
import { createServer } from './server.mjs';

const pose={x:1,y:10,z:12,yaw:.5,floor:60};
test('room shares only player positions; the last departure empties the room',()=>{
 let n=0;const room=createRoom({makeId:()=>String(++n)}),a=room.join(),b=room.join();
 assert.notEqual(a,b);assert.equal(room.pose(a,pose),true);
 assert.deepEqual(room.snapshot().players[0],{id:a,name:'player1',...pose});
 room.leave(a);assert.equal(room.snapshot().count,1);room.leave(b);
 assert.deepEqual(room.snapshot(),{players:[],items:{},count:0,locationCells:[]});
});
test('room rejects invalid positions, ignores stale gameplay fields and isolates snapshots',()=>{
 const room=createRoom(),id=room.join();
 for(const value of [{...pose,x:NaN},{...pose,floor:62},{...pose,z:14},{...pose,y:0}])assert.equal(room.pose(id,value),false);
 assert.equal(room.pose('foreign-id',pose),false);
 assert.ok(room.pose(id,{...pose,seated:true,gesture:'throw'}));
 assert.deepEqual(room.snapshot().players[0],{id,name:'player1',...pose});
 const snap=room.snapshot();snap.players[0].x=99;snap.items.fake={};
 assert.equal(room.snapshot().players[0].x,1);assert.deepEqual(room.snapshot().items,{});
 assert.equal(room.item,undefined);assert.equal(room.action,undefined);assert.equal(room.step,undefined);
});
test('expired sessions preserve remaining visitors',()=>{
 let tick=0;const room=createRoom({now:()=>tick,ttlMs:100}),a=room.join(),b=room.join();
 tick=80;room.touch(b);tick=101;assert.deepEqual(room.sweep(),[a]);assert.equal(room.snapshot().count,1);
 tick=181;assert.deepEqual(room.sweep(),[b]);assert.equal(room.snapshot().count,0);
});

test('SSE sessions relay pose, reject retired item actions and impersonation', { timeout: 10000 }, async () => {
  const { server, room, shutdown } = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const controllers = [];
  async function connect() {
    const controller = new AbortController();
    controllers.push(controller);
    const res = await fetch(base + '/api/events', { signal: controller.signal });
    assert.equal(res.status, 200);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let residual = '';
    async function next() {
      while (!residual.includes('\n\n')) {
        const { value, done } = await reader.read();
        assert.equal(done, false, 'SSE ended early');
        residual += decoder.decode(value, { stream: true });
      }
      const index = residual.indexOf('\n\n');
      const frame = residual.slice(0, index);
      residual = residual.slice(index + 2);
      const kind = /^event: (\w+)/m.exec(frame)?.[1];
      const data = /^data: (.+)$/m.exec(frame)?.[1];
      return { kind, data: data && JSON.parse(data) };
    }
    async function until(predicate) {
      for (;;) {
        const frame = await next();
        if (predicate(frame)) return frame.data;
      }
    }
    const session = await until(x => x.kind === 'welcome');
    return { session, until, disconnect: () => controller.abort() };
  }
  function update(session, type, value, itemId) {
    return fetch(base + '/api/update', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...session, type, value, itemId }),
    });
  }
  async function waitUntil(predicate) {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return;
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    assert.fail('predicate not reached');
  }
  try {
    const a = await connect();
    const b = await connect();
    assert.notEqual(a.session.id, b.session.id);
    assert.notEqual(a.session.token, b.session.token);
    assert.equal((await update({ id: b.session.id, token: a.session.token }, 'pose', pose)).status, 404);
    assert.equal((await update(a.session, 'pose', pose)).status, 200);
    const seenPose = await b.until(f => f.kind === 'snapshot' && f.data.players.some(p => p.id === a.session.id && p.x === pose.x));
    assert.deepEqual(seenPose.players.find(p => p.id === a.session.id), { id: a.session.id, name: "player1", ...pose });
    assert.equal((await update(a.session,'item',{x:1},'cup')).status,400);
    assert.equal((await update(a.session,'action',{kind:'order'})).status,400);
    a.disconnect();
    await waitUntil(()=>room.snapshot().count===1);
    assert.deepEqual(room.snapshot().items,{});
    b.disconnect();
    await waitUntil(() => room.snapshot().count === 0);
    assert.deepEqual(room.snapshot().items, {});
    const c = await connect();
    const initial = await c.until(f => f.kind === 'snapshot');
    assert.deepEqual(initial.items, {});
    assert.equal((await update(c.session, 'leave')).status, 200);
    assert.equal(room.snapshot().count, 0);
  } finally {
    for (const controller of controllers) controller.abort();
    await shutdown();
  }
});

test('allocates smallest unused player number, keeps active names stable and releases expired numbers',()=>{
 let now=0,n=0;const room=createRoom({now:()=>now,makeId:()=>String(++n),ttlMs:100});
 const a=room.join(),b=room.join(),c=room.join();
 assert.deepEqual(room.snapshot().players.map(p=>p.name),['player1','player2','player3']);
 room.leave(b);const d=room.join();
 assert.deepEqual(room.snapshot().players.map(p=>p.name),['player1','player3','player2']);
 now=80;room.touch(c);room.touch(d);now=101;assert.deepEqual(room.sweep(),[a]);
 room.join();assert.deepEqual(room.snapshot().players.map(p=>p.name),['player3','player2','player1']);
});
