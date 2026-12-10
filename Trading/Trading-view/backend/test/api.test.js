import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { createMockProvider } from '../src/providers/mock.js';
import { bucketStart, formatIst, lastTokenResetTs, IST_OFFSET } from '../src/time.js';

async function boot() {
  const db = openDb(':memory:');
  const provider = createMockProvider();
  const { server } = createApp({ db, provider, webUrl: 'http://localhost:3100' });
  await provider.start();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = async (path, init) => {
    const res = await fetch(base + path, init && { ...init, headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) });
    return { status: res.status, body: res.status === 204 ? null : await res.json() };
  };
  const close = async () => {
    provider.stop();
    server.closeAllConnections();
    server.close();
    db.close();
  };
  return { base, api, close, provider };
}

test('time helpers', () => {
  // 2026-12-02 10:07:30 IST
  const ts = Date.UTC(2026, 11, 2, 10, 7, 30) / 1000 - IST_OFFSET;
  assert.equal(formatIst(ts), '2026-12-02 10:07:30');
  assert.equal(formatIst(bucketStart(ts, 300)), '2026-12-02 10:05:00');
  assert.equal(formatIst(bucketStart(ts, 1800)), '2026-12-02 09:45:00'); // anchored to 09:15
  assert.equal(formatIst(bucketStart(ts, 3600)), '2026-12-02 09:15:00');
  assert.equal(formatIst(bucketStart(ts, 86400)), '2026-12-02 00:00:00');
  assert.equal(formatIst(lastTokenResetTs(ts)), '2026-12-02 06:00:00');
  assert.equal(formatIst(lastTokenResetTs(ts - 5 * 3600)), '2026-12-01 06:00:00');
});

test('candles are ordered, contiguous and well formed', async () => {
  const t = await boot();
  try {
    for (const interval of ['1m', '30m', '1D']) {
      const { status, body } = await t.api(`/api/candles?token=738561&interval=${interval}`);
      assert.equal(status, 200);
      assert.equal(body.length, 500);
      for (let i = 0; i < body.length; i++) {
        const c = body[i];
        assert.ok(c.high >= Math.max(c.open, c.close) && c.low <= Math.min(c.open, c.close));
        if (i) {
          assert.ok(c.time > body[i - 1].time);
          assert.equal(c.open, body[i - 1].close);
        }
      }
    }
    const older = await t.api('/api/candles?token=738561&interval=1D&to=1700000000');
    assert.ok(older.body.at(-1).time <= 1700000000);
    assert.equal((await t.api('/api/candles?token=738561&interval=2m')).status, 400);
    assert.equal((await t.api('/api/candles?token=abc&interval=1m')).status, 400);
  } finally {
    await t.close();
  }
});

test('search, watchlist and quotes', async () => {
  const t = await boot();
  try {
    const hits = await t.api('/api/search?q=tata');
    assert.ok(hits.body.some((i) => i.symbol === 'TATAMOTORS'));
    assert.equal(hits.body[0].base, undefined);

    const initial = await t.api('/api/watchlist');
    assert.ok(initial.body.length > 0);
    const added = await t.api('/api/watchlist', { method: 'POST', body: { token: 884737 } });
    assert.equal(added.status, 201);
    assert.equal(added.body.at(-1).symbol, 'TATAMOTORS');
    const again = await t.api('/api/watchlist', { method: 'POST', body: { token: 884737 } });
    assert.equal(again.body.length, added.body.length);
    const removed = await t.api('/api/watchlist/884737', { method: 'DELETE' });
    assert.equal(removed.body.length, initial.body.length);
    assert.equal((await t.api('/api/watchlist', { method: 'POST', body: { token: 999 } })).status, 400);

    const quotes = await t.api('/api/quotes?tokens=738561,256265');
    assert.equal(quotes.body.length, 2);
    assert.ok(quotes.body[0].ltp > 0 && quotes.body[0].close > 0);
  } finally {
    await t.close();
  }
});

test('live ticks stream and price alerts fire once', async () => {
  const t = await boot();
  try {
    const bad = await t.api('/api/alerts', { method: 'POST', body: { token: 738561, op: 'sideways', price: 10 } });
    assert.equal(bad.status, 400);
    const created = await t.api('/api/alerts', { method: 'POST', body: { token: 738561, op: 'above', price: 1 } });
    assert.equal(created.status, 201);
    assert.equal(created.body.status, 'active');
    const never = await t.api('/api/alerts', { method: 'POST', body: { token: 738561, op: 'below', price: 1 } });

    const ws = new WebSocket(t.base.replace('http', 'ws') + '/ws');
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'subscribe', tokens: [408065] }));
    const seen = { tick: null, alerts: [] };
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('no tick/alert within 4s')), 4000);
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'tick') seen.tick = msg;
        if (msg.type === 'alert') seen.alerts.push(msg.alert);
        if (seen.tick && seen.alerts.length === 1 && !seen.done) {
          seen.done = true;
          clearTimeout(timer);
          setTimeout(resolve, 1200); // one more tick cycle: the alert must not fire again
        }
      });
    });
    ws.close();
    assert.equal(seen.tick.token, 408065);
    assert.ok(seen.tick.ltp > 0);
    assert.equal(seen.alerts.length, 1);
    assert.equal(seen.alerts[0].id, created.body.id);

    const all = await t.api('/api/alerts');
    assert.equal(all.body.find((a) => a.id === created.body.id).status, 'triggered');
    assert.equal(all.body.find((a) => a.id === never.body.id).status, 'active');
    assert.equal((await t.api(`/api/alerts/${never.body.id}`, { method: 'DELETE' })).status, 204);
    assert.equal((await t.api(`/api/alerts/${never.body.id}`, { method: 'DELETE' })).status, 404);
  } finally {
    await t.close();
  }
});
