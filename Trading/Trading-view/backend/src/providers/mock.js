// Demo data provider: deterministic synthetic prices so the app works without
// a broker login. The demo market trades around the clock. NOT real prices.
import { EventEmitter } from 'node:events';
import { INTERVALS, bucketStart } from '../time.js';

const I = (token, exchange, symbol, name, base, type = 'EQ') => ({ token, exchange, symbol, name, type, base });
const INSTRUMENTS = [
  I(256265, 'NSE', 'NIFTY 50', 'Nifty 50 Index', 24500, 'INDEX'),
  I(260105, 'NSE', 'NIFTY BANK', 'Nifty Bank Index', 52000, 'INDEX'),
  I(738561, 'NSE', 'RELIANCE', 'Reliance Industries', 1290),
  I(2953217, 'NSE', 'TCS', 'Tata Consultancy Services', 4100),
  I(341249, 'NSE', 'HDFCBANK', 'HDFC Bank', 1750),
  I(408065, 'NSE', 'INFY', 'Infosys', 1850),
  I(1270529, 'NSE', 'ICICIBANK', 'ICICI Bank', 1300),
  I(779521, 'NSE', 'SBIN', 'State Bank of India', 830),
  I(424961, 'NSE', 'ITC', 'ITC', 470),
  I(2939649, 'NSE', 'LT', 'Larsen & Toubro', 3700),
  I(2714625, 'NSE', 'BHARTIARTL', 'Bharti Airtel', 1600),
  I(884737, 'NSE', 'TATAMOTORS', 'Tata Motors', 790),
  I(1510401, 'NSE', 'AXISBANK', 'Axis Bank', 1150),
  I(492033, 'NSE', 'KOTAKBANK', 'Kotak Mahindra Bank', 1760),
  I(2815745, 'NSE', 'MARUTI', 'Maruti Suzuki India', 11200),
  I(969473, 'NSE', 'WIPRO', 'Wipro', 295),
  I(356865, 'NSE', 'HINDUNILVR', 'Hindustan Unilever', 2450),
  I(81153, 'NSE', 'BAJFINANCE', 'Bajaj Finance', 6700),
  I(60417, 'NSE', 'ASIANPAINT', 'Asian Paints', 2480),
  I(857857, 'NSE', 'SUNPHARMA', 'Sun Pharmaceutical', 1790),
  I(897537, 'NSE', 'TITAN', 'Titan Company', 3300),
  I(6401, 'NSE', 'ADANIENT', 'Adani Enterprises', 2450),
  I(895745, 'NSE', 'TATASTEEL', 'Tata Steel', 146),
  I(2977281, 'NSE', 'NTPC', 'NTPC', 365),
  I(633601, 'NSE', 'ONGC', 'Oil & Natural Gas Corporation', 258),
];

function hash(n, seed) {
  let x = Math.imul((n | 0) ^ (seed | 0), 0x9e3779b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function noise(t, period, seed) {
  const x = t / period;
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i, seed);
  const b = hash(i + 1, seed);
  return (a + (b - a) * f * f * (3 - 2 * f)) * 2 - 1;
}

// [period seconds, amplitude]: slow trends down to second-by-second jitter.
const OCTAVES = [
  [86400 * 90, 0.25], [86400 * 20, 0.1], [86400 * 4, 0.05], [86400, 0.025],
  [7200, 0.01], [900, 0.004], [120, 0.0015], [15, 0.0006],
];

function priceAt(inst, t) {
  let s = 0;
  for (let k = 0; k < OCTAVES.length; k++) s += OCTAVES[k][1] * noise(t, OCTAVES[k][0], inst.token * 31 + k);
  return Math.round((inst.base * Math.exp(s)) / 0.05) * 0.05;
}

const round2 = (n) => Math.round(n * 100) / 100;
const volumeRate = (inst) => (inst.type === 'INDEX' ? 0 : 4e6 / inst.base); // shares per second

function candle(inst, start, seconds, now) {
  const end = Math.min(start + seconds, now);
  const steps = seconds >= 86400 ? 48 : 12;
  const open = priceAt(inst, start);
  const close = priceAt(inst, end);
  let high = Math.max(open, close);
  let low = Math.min(open, close);
  for (let i = 1; i < steps; i++) {
    const t = start + (seconds * i) / steps;
    if (t >= end) break;
    const p = priceAt(inst, t);
    if (p > high) high = p;
    if (p < low) low = p;
  }
  const volume = Math.round(volumeRate(inst) * (end - start) * (0.4 + 1.2 * hash(start, inst.token)));
  return { time: start, open: round2(open), high: round2(high), low: round2(low), close: round2(close), volume };
}

export function createMockProvider() {
  const events = new EventEmitter();
  const byToken = new Map(INSTRUMENTS.map((i) => [i.token, i]));
  let subscribed = new Set();
  let timer = null;

  const pub = ({ base, ...rest }) => rest;

  function quote(inst, now = Date.now() / 1000) {
    const dayStart = bucketStart(now, 86400);
    return {
      token: inst.token,
      ltp: round2(priceAt(inst, now)),
      close: round2(priceAt(inst, dayStart)),
      volume: Math.round(volumeRate(inst) * (now - dayStart)),
      ts: Math.floor(now),
    };
  }

  return {
    name: 'mock',
    events,
    status: () => ({ provider: 'mock', connected: true, loginRequired: false }),
    async start() {
      timer = setInterval(() => {
        const now = Date.now() / 1000;
        for (const token of subscribed) {
          const inst = byToken.get(token);
          if (inst) events.emit('tick', quote(inst, now));
        }
      }, 1000);
    },
    stop() {
      clearInterval(timer);
    },
    getInstrument: (token) => {
      const inst = byToken.get(token);
      return inst ? pub(inst) : null;
    },
    async search(query, limit = 30) {
      const q = query.trim().toUpperCase();
      return INSTRUMENTS.filter((i) => !q || i.symbol.includes(q) || i.name.toUpperCase().includes(q))
        .slice(0, limit)
        .map(pub);
    },
    async candles(token, interval, to, count = 500) {
      const inst = byToken.get(token);
      if (!inst) return [];
      const { seconds } = INTERVALS[interval];
      const now = Date.now() / 1000;
      const last = bucketStart(Math.min(to ?? now, now), seconds);
      const out = [];
      for (let i = count - 1; i >= 0; i--) out.push(candle(inst, last - i * seconds, seconds, now));
      return out;
    },
    async quotes(tokens) {
      return tokens.map((t) => byToken.get(t)).filter(Boolean).map((inst) => quote(inst));
    },
    subscribe(tokens) {
      subscribed = new Set(tokens);
    },
  };
}
