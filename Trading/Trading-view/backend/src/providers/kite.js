// Zerodha Kite Connect provider: login, instruments, historical candles, live ticks.
import { EventEmitter } from 'node:events';
import { KiteConnect, KiteTicker } from 'kiteconnect';
import { INTERVALS, formatIst, lastTokenResetTs } from '../time.js';

export class LoginRequiredError extends Error {
  constructor() {
    super('Zerodha login required');
    this.code = 'login_required';
  }
}

const SEARCH_TYPES = new Set(['EQ', 'FUT']);

export function createKiteProvider({ apiKey, apiSecret, kv }) {
  const events = new EventEmitter();
  const kc = new KiteConnect({ api_key: apiKey });
  let accessToken = null;
  let userName = null;
  let ticker = null;
  let tickerConnected = false;
  let wanted = new Set(); // tokens the app wants
  let live = new Set(); // tokens subscribed on the ticker
  let instruments = []; // searchable list
  let byToken = new Map();
  let instrumentsLoadedAt = 0;

  function stopTicker() {
    if (ticker) {
      try {
        ticker.autoReconnect(false);
        ticker.disconnect();
      } catch {}
    }
    ticker = null;
    tickerConnected = false;
    live = new Set();
  }

  function logout() {
    accessToken = null;
    userName = null;
    kv.delete('kite_session');
    stopTicker();
  }
  kc.setSessionExpiryHook(logout);

  function requireLogin() {
    if (!accessToken) throw new LoginRequiredError();
  }

  async function loadInstruments() {
    const rows = await kc.getInstruments();
    const list = [];
    for (const r of rows) {
      const isIndex = r.segment === 'INDICES';
      if (!isIndex && !SEARCH_TYPES.has(r.instrument_type)) continue;
      list.push({
        token: Number(r.instrument_token),
        exchange: r.exchange,
        symbol: r.tradingsymbol,
        name: r.name || r.tradingsymbol,
        type: isIndex ? 'INDEX' : r.instrument_type,
      });
    }
    instruments = list;
    byToken = new Map(list.map((i) => [i.token, i]));
    instrumentsLoadedAt = Date.now();
  }

  async function ensureInstruments() {
    requireLogin();
    if (!instruments.length || Date.now() - instrumentsLoadedAt > 12 * 3600 * 1000) await loadInstruments();
  }

  function syncSubscriptions() {
    if (!ticker || !tickerConnected) return;
    const add = [...wanted].filter((t) => !live.has(t));
    const drop = [...live].filter((t) => !wanted.has(t));
    if (drop.length) ticker.unsubscribe(drop);
    if (add.length) {
      ticker.subscribe(add);
      ticker.setMode(ticker.modeQuote, add);
    }
    live = new Set(wanted);
  }

  function startTicker() {
    stopTicker();
    const t = new KiteTicker({ api_key: apiKey, access_token: accessToken });
    ticker = t;
    t.autoReconnect(true, 50, 5);
    t.on('connect', () => {
      if (ticker !== t) return;
      tickerConnected = true;
      live = new Set();
      syncSubscriptions();
    });
    t.on('disconnect', () => {
      if (ticker === t) tickerConnected = false;
    });
    t.on('error', (err) => console.error('[kite] ticker error:', err?.message ?? err));
    t.on('ticks', (ticks) => {
      const now = Math.floor(Date.now() / 1000);
      for (const k of ticks) {
        events.emit('tick', {
          token: k.instrument_token,
          ltp: k.last_price,
          close: k.ohlc?.close ?? null,
          volume: k.volume_traded ?? 0,
          ts: k.exchange_timestamp ? Math.floor(new Date(k.exchange_timestamp).getTime() / 1000) : now,
        });
      }
    });
    t.connect();
  }

  async function useToken(token) {
    kc.setAccessToken(token);
    const profile = await kc.getProfile(); // throws if the token is no longer valid
    accessToken = token;
    userName = profile.user_shortname || profile.user_name || profile.user_id;
    startTicker();
    loadInstruments().catch((err) => console.error('[kite] instruments load failed:', err.message));
  }

  return {
    name: 'kite',
    events,
    status: () => ({
      provider: 'kite',
      connected: Boolean(accessToken),
      loginRequired: !accessToken,
      user: userName,
      streaming: tickerConnected,
    }),
    loginUrl: () => kc.getLoginURL(),
    async start() {
      const saved = kv.get('kite_session');
      if (!saved || saved.savedAt < lastTokenResetTs()) return;
      try {
        await useToken(saved.accessToken);
      } catch (err) {
        console.warn('[kite] saved session is no longer valid:', err.message);
        logout();
      }
    },
    stop: stopTicker,
    async completeLogin(requestToken) {
      const session = await kc.generateSession(requestToken, apiSecret);
      await useToken(session.access_token);
      kv.set('kite_session', { accessToken: session.access_token, savedAt: Math.floor(Date.now() / 1000) });
    },
    getInstrument: (token) => byToken.get(token) ?? null,
    async search(query, limit = 30) {
      await ensureInstruments();
      const q = query.trim().toUpperCase();
      if (!q) return [];
      const rank = (i) => {
        const exch = i.exchange === 'NSE' ? 0 : i.exchange === 'BSE' ? 1 : 2;
        if (i.symbol === q) return exch;
        if (i.symbol.startsWith(q)) return 10 + exch;
        if (i.symbol.includes(q)) return 20 + exch;
        if (i.name.toUpperCase().includes(q)) return 30 + exch;
        return -1;
      };
      const hits = [];
      for (const i of instruments) {
        const r = rank(i);
        if (r >= 0) hits.push([r, i]);
      }
      hits.sort((a, b) => a[0] - b[0] || a[1].symbol.length - b[1].symbol.length || a[1].symbol.localeCompare(b[1].symbol));
      return hits.slice(0, limit).map((h) => h[1]);
    },
    async candles(token, interval, to) {
      requireLogin();
      const cfg = INTERVALS[interval];
      const end = Math.floor(to ?? Date.now() / 1000);
      const start = end - cfg.lookbackDays * 86400;
      const rows = await kc.getHistoricalData(token, cfg.kite, formatIst(start), formatIst(end));
      return rows.map((r) => ({
        time: Math.floor(new Date(r.date).getTime() / 1000),
        open: r.open,
        high: r.high,
        low: r.low,
        close: r.close,
        volume: r.volume ?? 0,
      }));
    },
    async quotes(tokens) {
      await ensureInstruments();
      const keys = new Map();
      for (const t of tokens) {
        const inst = byToken.get(t);
        if (inst) keys.set(`${inst.exchange}:${inst.symbol}`, t);
      }
      if (!keys.size) return [];
      const data = await kc.getQuote([...keys.keys()]);
      const now = Math.floor(Date.now() / 1000);
      return Object.entries(data).map(([key, d]) => ({
        token: keys.get(key) ?? d.instrument_token,
        ltp: d.last_price,
        close: d.ohlc?.close ?? null,
        volume: d.volume ?? 0,
        ts: now,
      }));
    },
    subscribe(tokens) {
      wanted = new Set(tokens);
      syncSubscriptions();
    },
  };
}
