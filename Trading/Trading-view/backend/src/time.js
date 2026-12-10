// Indian market time helpers. All API timestamps are real epoch seconds (UTC).
export const IST_OFFSET = 19800; // +05:30
const SESSION_ANCHOR = 9 * 3600 + 15 * 60; // intraday candles are anchored to 09:15 IST

export const INTERVALS = {
  '1m': { seconds: 60, kite: 'minute', lookbackDays: 7 },
  '3m': { seconds: 180, kite: '3minute', lookbackDays: 20 },
  '5m': { seconds: 300, kite: '5minute', lookbackDays: 30 },
  '15m': { seconds: 900, kite: '15minute', lookbackDays: 90 },
  '30m': { seconds: 1800, kite: '30minute', lookbackDays: 180 },
  '1h': { seconds: 3600, kite: '60minute', lookbackDays: 365 },
  '1D': { seconds: 86400, kite: 'day', lookbackDays: 2000 },
};

/** Start (epoch seconds) of the candle that contains `ts`. */
export function bucketStart(ts, seconds) {
  const local = ts + IST_OFFSET;
  if (seconds >= 86400) return Math.floor(local / 86400) * 86400 - IST_OFFSET;
  return Math.floor((local - SESSION_ANCHOR) / seconds) * seconds + SESSION_ANCHOR - IST_OFFSET;
}

/** 'yyyy-mm-dd HH:MM:SS' in IST, the format Kite expects. */
export function formatIst(ts) {
  return new Date((ts + IST_OFFSET) * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

/** Kite access tokens are flushed around 06:00 IST each day. */
export function lastTokenResetTs(now = Date.now() / 1000) {
  const local = now + IST_OFFSET;
  let reset = Math.floor(local / 86400) * 86400 + 6 * 3600;
  if (reset > local) reset -= 86400;
  return reset - IST_OFFSET;
}
