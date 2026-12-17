import { randomUUID } from 'node:crypto';

const floors = new Set([58, 59, 60, 61]);
const finite = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const itemPattern = /^[a-zA-Z0-9_-]{1,80}$/;
function validPosition(v) {
  return v && typeof v === 'object' && finite(v.x, -200, 200) && finite(v.y, -10, 60) &&
    finite(v.z, -200, 200) && finite(v.yaw, -10000, 10000);
}
export function validPose(v) {
  return validPosition(v) && floors.has(v.floor) && typeof v.seated === 'boolean';
}
export function validItem(id, v) {
  return typeof id === 'string' && itemPattern.test(id) && validPosition(v) && typeof v.broken === 'boolean';
}
export function createRoom({ now = Date.now, makeId = randomUUID, ttlMs = 60000 } = {}) {
  const clients = new Map();
  let items = new Map();
  const listeners = new Set();
  function snapshot() {
    return {
      players: [...clients.values()].map(({ id, pose }) => ({ id, ...pose })),
      items: Object.fromEntries([...items.entries()].map(([id, v]) => [id, { ...v }])),
      count: clients.size,
    };
  }
  function publish() {
    const s = snapshot();
    for (const listener of listeners) listener(s);
  }
  function join() {
    const id = makeId();
    clients.set(id, { id, seen: now(), pose: { x: -10, y: 10, z: -8.4, yaw: -Math.PI/2, floor: 60, seated: false } });
    publish();
    return id;
  }
  function leave(id) {
    if (!clients.delete(id)) return false;
    if (clients.size === 0) items = new Map();
    publish();
    return true;
  }
  function touch(id) {
    const client = clients.get(id);
    if (!client) return false;
    client.seen = now();
    return true;
  }
  function pose(id, value) {
    if (!validPose(value) || !touch(id)) return false;
    const { x, y, z, yaw, floor, seated } = value;
    clients.get(id).pose = { x, y, z, yaw, floor, seated };
    publish();
    return true;
  }
  function item(id, itemId, value) {
    if (!validItem(itemId, value) || !clients.has(id)) return false;
    if (!items.has(itemId) && items.size >= 4096) return false;
    touch(id);
    const { x, y, z, yaw, broken } = value;
    items.set(itemId, { x, y, z, yaw, broken });
    publish();
    return true;
  }
  function sweep() {
    const cutoff = now() - ttlMs;
    const expired = [];
    for (const [id, client] of clients) if (client.seen <= cutoff) {
      clients.delete(id);
      expired.push(id);
    }
    if (expired.length) {
      if (!clients.size) items = new Map();
      publish();
    }
    return expired;
  }
  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }
  return { join, leave, touch, pose, item, sweep, snapshot, subscribe };
}
