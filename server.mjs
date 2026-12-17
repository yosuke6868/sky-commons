import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRoom } from './room.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const defaultThree = resolve(root, 'node_modules/three');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.b3dm': 'application/octet-stream', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json' };

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': MIME['.json'], 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(data));
}
async function body(req) {
  const lengthLimit = 8192;
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > lengthLimit) throw new Error('body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  return origin === `http://${req.headers.host}`;
}
function event(res, type, data) {
  if (res.destroyed || res.writableEnded) return false;
  return res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}
function allowedStatic(path, threeRoot) {
  if (path === '/city-runtime.mjs') return resolve(root, 'dist/city-runtime.mjs');
  if (path === '/') return resolve(root, 'index.html');
  if (path.startsWith('/vendor/three/')) {
    const rel = path.slice('/vendor/three/'.length);
    if (!/^(?:build|examples\/jsm)\/[\w./-]+\.(?:js|wasm)$/.test(rel) || rel.split('/').includes('..')) return null;
    const file = resolve(threeRoot, rel);
    return file.startsWith(threeRoot + sep) ? file : null;
  }
  if (!/^\/(?:[\w.-]+\.(?:html|css|mjs|js)|assets\/[\w./-]+\.(?:png|jpe?g|webp|b3dm|glb|gltf|json))$/.test(path) ||
      path.split('/').includes('..') || /\/(?:server|room|room\.test)\.mjs$/.test(path)) return null;
  const file = resolve(root, path.slice(1));
  return file.startsWith(root + sep) ? file : null;
}
export function createServer({ room = createRoom({legacyItems:false}), threeRoot = defaultThree, sweepEvery = 10000 } = {}) {
  threeRoot = resolve(threeRoot);
  const connections = new Map();
  const sessionTokens = new Map();
  const unsubscribe = room.subscribe(snapshot => {
    for (const res of connections.values()) {
      if (!event(res, 'snapshot', snapshot) && res.writableLength > 128 * 1024) res.destroy();
    }
  });
  const timer = setInterval(() => {
    for (const id of room.sweep()) {
      const res = connections.get(id);
      connections.delete(id);
      sessionTokens.delete(id);
      res?.end();
    }
    for (const res of connections.values()) if (!res.destroyed) res.write(': heartbeat\n\n');
  }, sweepEvery);
  timer.unref();const physicsTimer=setInterval(()=>room.step(.05),50);physicsTimer.unref();
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      const path = decodeURIComponent(url.pathname);
      if (!sameOrigin(req)) return json(res, 403, { error: 'origin' });
      if (req.method === 'GET' && path === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.flushHeaders();
        const id = room.join();
        connections.set(id, res);
        const token = randomUUID();
        sessionTokens.set(id, token);
        event(res, 'welcome', { id, token });
        event(res, 'snapshot', room.snapshot());
        res.on('close', () => {
          connections.delete(id);
          sessionTokens.delete(id);
          room.leave(id);
        });
        return;
      }
      if (req.method === 'POST' && path === '/api/update') {
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'json required' });
        const data = await body(req);
        if (!data || typeof data.id !== 'string' || (!connections.has(data.id) || data.token !== sessionTokens.get(data.id))) return json(res, 404, { error: 'session' });
        let ok = false;
        if (data.type === 'pose') ok = room.pose(data.id, data.value);
        else if (data.type === 'item') ok = room.item(data.id, data.itemId, data.value);
        else if (data.type === 'action') ok = room.action(data.id, data.value);
        else if (data.type === 'ping') ok = room.touch(data.id);
        else if (data.type === 'leave') {
          const stream = connections.get(data.id);
          connections.delete(data.id);
          sessionTokens.delete(data.id);
          ok = room.leave(data.id);
          stream?.end();
        }
        return json(res, ok ? 200 : 400, ok ? { ok: true } : { error: 'invalid update' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' });
      const file = allowedStatic(path, threeRoot);
      if (!file) return json(res, 404, { error: 'not found' });
      const info = await stat(file).catch(() => null);
      if (!info?.isFile()) return json(res, 404, { error: file.startsWith(threeRoot + sep) ? 'Install the repository dependencies (npm ci) before starting.' : 'not found' });
      res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream', 'Content-Length': info.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      if (req.method === 'HEAD') return res.end();
      createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } catch {
      if (!res.headersSent) json(res, 400, { error: 'invalid request' });
      else res.end();
    }
  });
  server.on('close', () => {
    clearInterval(timer);clearInterval(physicsTimer);
    unsubscribe();
  });
  function shutdown() {
    for (const [id, res] of connections) {
      connections.delete(id);
      sessionTokens.delete(id);
      room.leave(id);
      res.end();
    }
    return new Promise(resolve => server.close(resolve));
  }
  return { server, room, shutdown };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const flags = new Set(process.argv.slice(2));
  const host = flags.has('--lan') ? '0.0.0.0' : '127.0.0.1';
  const port = Number(process.env.PORT || 4178);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error('Invalid PORT');
  const { server, shutdown } = createServer();
  server.listen(port, host, () => {
    console.log(`Harukas Commons prototype: http://${host}:${port}/`);
    if (flags.has('--lan')) console.warn('LAN mode: no accounts or access control. Use only a trusted private network. Do not expose this prototype to the internet.');
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await shutdown(); });
}
