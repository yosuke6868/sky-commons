import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createRoom } from './room.mjs';
import { createServer } from './server.mjs';

const sofa = { x: 4, y: 10, z: 12, yaw: 0.2, broken: true };
const pose = { x: 1, y: 10, z: 14, yaw: 0.5, floor: 60, seated: false };

test('room identity, pose, shared object retention, and empty-room reset', () => {
  let number = 0;
  const room = createRoom({ legacyItems:true, makeId: () => String(++number) });
  const a = room.join();
  const b = room.join();
  assert.notEqual(a, b);
  assert.equal(room.pose(a, pose), true);
  assert.deepEqual(room.snapshot().players[0], { id: a, ...pose });
  assert.equal(room.item(a, 'sofa', sofa), true);
  room.leave(a);
  assert.deepEqual(room.snapshot().items.sofa, sofa);
  room.leave(b);
  assert.deepEqual(room.snapshot(), { players: [], items: {}, count: 0 });
  room.join();
  assert.deepEqual(room.snapshot().items, {});
});

test('room rejects invalid, untrusted fields; snapshots are isolated', () => {
  const room = createRoom({legacyItems:true});
  const id = room.join();
  assert.equal(room.pose('foreign-id', pose), false);
  assert.equal(room.pose(id, { ...pose, x: NaN }), false);
  assert.equal(room.pose(id, { ...pose, floor: 62 }), false);
  assert.equal(room.item(id, '../sofa', sofa), false);
  assert.equal(room.item(id, 'sofa', { ...sofa, broken: 'true' }), false);
  assert.equal(room.item(id, 'sofa', sofa), true);
  room.snapshot().items.sofa.x = 38;
  assert.equal(room.snapshot().items.sofa.x, 4);
});

test('expired sessions reset world only after final session', () => {
  let tick = 0;
  const room = createRoom({ legacyItems:true, now: () => tick, ttlMs: 100 });
  const a = room.join();
  const b = room.join();
  room.item(a, 'sofa', sofa);
  tick = 80;
  room.touch(b);
  tick = 101;
  assert.deepEqual(room.sweep(), [a]);
  assert.deepEqual(room.snapshot().items.sofa, sofa);
  tick = 181;
  assert.deepEqual(room.sweep(), [b]);
  assert.deepEqual(room.snapshot().items, {});
});

test('SSE sessions relay pose and items, reject impersonation, reset on last departure', { timeout: 10000 }, async () => {
  const { server, room, shutdown } = createServer({room:createRoom({legacyItems:true})});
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
    assert.deepEqual(seenPose.players.find(p => p.id === a.session.id), { id: a.session.id, ...pose });
    assert.equal((await update(a.session, 'item', sofa, 'sofa')).status, 200);
    const seenItem = await b.until(f => f.kind === 'snapshot' && f.data.items.sofa?.broken);
    assert.deepEqual(seenItem.items.sofa, sofa);
    a.disconnect();
    await waitUntil(() => room.snapshot().count === 1);
    assert.deepEqual(room.snapshot().items.sofa, sofa);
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
