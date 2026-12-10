import { createServer } from 'node:http';
import express from 'express';
import cors from 'cors';
import { WebSocketServer } from 'ws';
import { INTERVALS } from './time.js';

const DEFAULT_WATCHLIST = [
  { token: 256265, exchange: 'NSE', symbol: 'NIFTY 50', name: 'Nifty 50 Index' },
  { token: 260105, exchange: 'NSE', symbol: 'NIFTY BANK', name: 'Nifty Bank Index' },
  { token: 738561, exchange: 'NSE', symbol: 'RELIANCE', name: 'Reliance Industries' },
  { token: 341249, exchange: 'NSE', symbol: 'HDFCBANK', name: 'HDFC Bank' },
  { token: 408065, exchange: 'NSE', symbol: 'INFY', name: 'Infosys' },
  { token: 2953217, exchange: 'NSE', symbol: 'TCS', name: 'Tata Consultancy Services' },
];

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function toInt(value, name) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, `${name} must be a positive integer`);
  return n;
}

function instrumentFrom(body, provider) {
  const token = toInt(body?.token, 'token');
  const known = provider.getInstrument(token);
  const exchange = known?.exchange ?? String(body.exchange ?? '').trim();
  const symbol = known?.symbol ?? String(body.symbol ?? '').trim();
  if (!exchange || !symbol) throw new HttpError(400, 'Unknown instrument');
  return { token, exchange, symbol, name: known?.name ?? String(body.name ?? '').trim() };
}

export function createApp({ db, provider, webUrl }) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50kb' }));

  if (db.watchlist.count() === 0 && !db.kv.get('watchlist_seeded')) {
    DEFAULT_WATCHLIST.forEach((i) => db.watchlist.add(i));
    db.kv.set('watchlist_seeded', true);
  }

  const server = createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const clientTokens = new Map(); // ws -> Set<token>
  const lastTick = new Map(); // token -> tick

  function broadcast(message, filter) {
    const data = JSON.stringify(message);
    for (const ws of wss.clients) {
      if (ws.readyState === ws.OPEN && (!filter || filter(ws))) ws.send(data);
    }
  }

  function refreshSubscriptions() {
    const tokens = new Set(db.alerts.active().map((a) => a.token));
    for (const set of clientTokens.values()) for (const t of set) tokens.add(t);
    provider.subscribe([...tokens]);
  }

  provider.events.on('tick', (tick) => {
    lastTick.set(tick.token, tick);
    broadcast({ type: 'tick', ...tick }, (ws) => clientTokens.get(ws)?.has(tick.token));
    for (const alert of db.alerts.active()) {
      if (alert.token !== tick.token) continue;
      const hit = alert.op === 'above' ? tick.ltp >= alert.price : tick.ltp <= alert.price;
      if (!hit) continue;
      const fired = db.alerts.trigger(alert.id, tick.ltp);
      if (fired) {
        broadcast({ type: 'alert', alert: fired });
        refreshSubscriptions();
      }
    }
  });

  wss.on('connection', (ws) => {
    clientTokens.set(ws, new Set());
    ws.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg?.type !== 'subscribe' || !Array.isArray(msg.tokens)) return;
      const tokens = new Set(msg.tokens.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500));
      clientTokens.set(ws, tokens);
      refreshSubscriptions();
      for (const t of tokens) {
        const tick = lastTick.get(t);
        if (tick) ws.send(JSON.stringify({ type: 'tick', ...tick }));
      }
    });
    ws.on('close', () => {
      clientTokens.delete(ws);
      refreshSubscriptions();
    });
    ws.on('error', () => {});
  });

  const route = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  app.get('/api/status', (req, res) => res.json({ ...provider.status(), intervals: Object.keys(INTERVALS) }));

  // --- Zerodha login -------------------------------------------------------
  app.get('/auth/login', (req, res) => {
    if (!provider.loginUrl) return res.redirect(webUrl);
    res.redirect(provider.loginUrl());
  });

  app.get('/auth/callback', route(async (req, res) => {
    const requestToken = String(req.query.request_token ?? '');
    if (!provider.completeLogin || !requestToken) throw new HttpError(400, 'Missing request_token');
    try {
      await provider.completeLogin(requestToken);
    } catch (err) {
      console.error('[auth] Zerodha login failed:', err.message);
      return res.redirect(`${webUrl}/?login=failed`);
    }
    refreshSubscriptions();
    broadcast({ type: 'status' });
    res.redirect(`${webUrl}/?login=ok`);
  }));

  // --- Market data ---------------------------------------------------------
  app.get('/api/search', route(async (req, res) => {
    res.json(await provider.search(String(req.query.q ?? '').slice(0, 50)));
  }));

  app.get('/api/candles', route(async (req, res) => {
    const token = toInt(req.query.token, 'token');
    const interval = String(req.query.interval ?? '');
    if (!INTERVALS[interval]) throw new HttpError(400, `interval must be one of ${Object.keys(INTERVALS).join(', ')}`);
    const to = req.query.to === undefined ? undefined : toInt(req.query.to, 'to');
    res.json(await provider.candles(token, interval, to));
  }));

  app.get('/api/quotes', route(async (req, res) => {
    const tokens = String(req.query.tokens ?? '').split(',').filter(Boolean).map((t) => toInt(t, 'tokens')).slice(0, 200);
    res.json(tokens.length ? await provider.quotes(tokens) : []);
  }));

  // --- Watchlist -----------------------------------------------------------
  app.get('/api/watchlist', (req, res) => res.json(db.watchlist.all()));

  app.post('/api/watchlist', route(async (req, res) => {
    db.watchlist.add(instrumentFrom(req.body, provider));
    res.status(201).json(db.watchlist.all());
  }));

  app.delete('/api/watchlist/:token', route(async (req, res) => {
    db.watchlist.remove(toInt(req.params.token, 'token'));
    res.json(db.watchlist.all());
  }));

  // --- Alerts --------------------------------------------------------------
  app.get('/api/alerts', (req, res) => res.json(db.alerts.all()));

  app.post('/api/alerts', route(async (req, res) => {
    const inst = instrumentFrom(req.body, provider);
    const op = req.body.op;
    const price = Number(req.body.price);
    if (op !== 'above' && op !== 'below') throw new HttpError(400, "op must be 'above' or 'below'");
    if (!Number.isFinite(price) || price <= 0) throw new HttpError(400, 'price must be a positive number');
    const alert = db.alerts.add({ ...inst, op, price, note: String(req.body.note ?? '').slice(0, 200) });
    refreshSubscriptions();
    res.status(201).json(alert);
  }));

  app.delete('/api/alerts/:id', route(async (req, res) => {
    if (!db.alerts.remove(toInt(req.params.id, 'id'))) throw new HttpError(404, 'Alert not found');
    refreshSubscriptions();
    res.status(204).end();
  }));

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.code === 'login_required') return res.status(401).json({ error: err.message, code: 'login_required' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    // Kite API errors carry an error_type and a readable message.
    if (err.error_type) return res.status(502).json({ error: err.message, code: err.error_type });
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  refreshSubscriptions();
  return { app, server, wss };
}
