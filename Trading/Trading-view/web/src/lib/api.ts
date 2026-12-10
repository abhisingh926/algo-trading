export type Instrument = { token: number; exchange: string; symbol: string; name: string; type?: string };
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export type Tick = { token: number; ltp: number; close: number | null; volume: number; ts: number };
export type PriceAlert = {
  id: number;
  token: number;
  exchange: string;
  symbol: string;
  op: 'above' | 'below';
  price: number;
  note: string;
  status: 'active' | 'triggered';
  created_at: number;
  triggered_at: number | null;
  triggered_price: number | null;
};
export type Status = {
  provider: 'mock' | 'kite';
  connected: boolean;
  loginRequired: boolean;
  user?: string | null;
  intervals: string[];
};

export const INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '1D'] as const;
export type Interval = (typeof INTERVALS)[number];
export const INTERVAL_SECONDS: Record<Interval, number> = {
  '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '1D': 86400,
};

export const IST_OFFSET = 19800;
const SESSION_ANCHOR = 9 * 3600 + 15 * 60;

/** Start of the candle containing `ts`; must match backend/src/time.js. */
export function bucketStart(ts: number, seconds: number): number {
  const local = ts + IST_OFFSET;
  if (seconds >= 86400) return Math.floor(local / 86400) * 86400 - IST_OFFSET;
  return Math.floor((local - SESSION_ANCHOR) / seconds) * seconds + SESSION_ANCHOR - IST_OFFSET;
}

/** The backend runs on port 4100 of whichever host served this page (works from a phone on the same Wi-Fi). */
export function apiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) return process.env.NEXT_PUBLIC_API_URL.replace(/\/$/, '');
  return `${window.location.protocol}//${window.location.hostname}:4100`;
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(apiBase() + path, {
      method: init?.method ?? 'GET',
      headers: init?.body ? { 'content-type': 'application/json' } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the ChartDesk backend. Is it running on port 4100?', 0, 'offline');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? `Request failed (${res.status})`, res.status, data?.code);
  return data as T;
}

export const api = {
  status: () => request<Status>('/api/status'),
  search: (q: string) => request<Instrument[]>(`/api/search?q=${encodeURIComponent(q)}`),
  candles: (token: number, interval: Interval, to?: number) =>
    request<Candle[]>(`/api/candles?token=${token}&interval=${interval}${to ? `&to=${to}` : ''}`),
  quotes: (tokens: number[]) => request<Tick[]>(`/api/quotes?tokens=${tokens.join(',')}`),
  watchlist: () => request<Instrument[]>('/api/watchlist'),
  addToWatchlist: (i: Instrument) => request<Instrument[]>('/api/watchlist', { method: 'POST', body: i }),
  removeFromWatchlist: (token: number) => request<Instrument[]>(`/api/watchlist/${token}`, { method: 'DELETE' }),
  alerts: () => request<PriceAlert[]>('/api/alerts'),
  createAlert: (i: Instrument, op: 'above' | 'below', price: number) =>
    request<PriceAlert>('/api/alerts', { method: 'POST', body: { ...i, op, price } }),
  deleteAlert: (id: number) => request<void>(`/api/alerts/${id}`, { method: 'DELETE' }),
};

const priceFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compactFmt = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 2 });
export const fmtPrice = (n: number) => priceFmt.format(n);
export const fmtVolume = (n: number) => compactFmt.format(n);
export function fmtChange(ltp: number, close: number | null): { text: string; up: boolean } | null {
  if (!close) return null;
  const diff = ltp - close;
  const pct = (diff / close) * 100;
  const sign = diff >= 0 ? '+' : '−';
  return { text: `${sign}${priceFmt.format(Math.abs(diff))} (${sign}${Math.abs(pct).toFixed(2)}%)`, up: diff >= 0 };
}
