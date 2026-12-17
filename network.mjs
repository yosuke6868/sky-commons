export function connectRoom({ onSnapshot = () => {}, onStatus = () => {} } = {}) {
  let id = null, token = null, isClosed = false, pendingPose = null, poseBusy = false;
  let lastPoseSent = 0;
  const source = new EventSource('/api/events');
  onStatus('connecting');
  source.addEventListener('welcome', e => {
    try {
      const welcome = JSON.parse(e.data);
      id = welcome.id;
      token = welcome.token;
      onStatus('connected');
    } catch { onStatus('error'); }
  });
  source.addEventListener('snapshot', e => {
    try { onSnapshot(JSON.parse(e.data)); } catch { onStatus('error'); }
  });
  source.addEventListener('error', () => {
    if (!isClosed) {
      id = null;
      token = null;
      onStatus('reconnecting');
    }
  });
  async function send(type, value, itemId) {
    const session = id, auth = token;
    if (!session || isClosed) return false;
    try {
      const res = await fetch('/api/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: session, token: auth, type, value, itemId }),
        keepalive: type === 'leave',
      });
      if (!res.ok && res.status === 404 && id === session && !isClosed) {
        onStatus('reconnecting');
      }
      return res.ok;
    } catch {
      if (!isClosed) onStatus('reconnecting');
      return false;
    }
  }
  const poseTimer = setInterval(async () => {
    if (poseBusy || !pendingPose || !id || Date.now() - lastPoseSent < 50) return;
    const pose = pendingPose;
    pendingPose = null;
    poseBusy = true;
    lastPoseSent = Date.now();
    try { await send('pose', pose); } finally { poseBusy = false; }
  }, 50);
  const heartbeat = setInterval(() => { void send('ping'); }, 12000);
  function close() {
    if (isClosed) return;
    void send('leave');
    isClosed = true;
    source.close();
    id = null;
    token = null;
    clearInterval(poseTimer);
    clearInterval(heartbeat);
    globalThis.removeEventListener?.('pagehide', close);
    onStatus('closed');
  }
  globalThis.addEventListener?.('pagehide', close);
  return {
    get id() { return id; },
    sendPose(value) { pendingPose = { ...value }; },
    async sendAction(value,pose){if(pose&&!await send('pose',pose))return false;return send('action',value)},
    sendItem(itemId, value) { return send('item', { ...value }, itemId); },
    close,
  };
}
