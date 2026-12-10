'use client';

import { useEffect, useRef, useState } from 'react';
import { ApiError, INTERVALS, api, fmtChange, fmtPrice, type Instrument, type Interval, type PriceAlert, type Tick } from '@/lib/api';
import { live } from '@/lib/live';
import Chart, { INDICATORS, type IndicatorId } from './Chart';

const DEFAULT_INDICATORS: IndicatorId[] = ['vol', 'ema20'];

function loadPrefs(): { interval: Interval; indicators: IndicatorId[] } {
  try {
    const saved = JSON.parse(localStorage.getItem('chartdesk.chart') ?? 'null');
    const known = INDICATORS.map((i) => i.id) as string[];
    if (saved && (INTERVALS as readonly string[]).includes(saved.interval) && Array.isArray(saved.indicators)) {
      return { interval: saved.interval, indicators: saved.indicators.filter((i: string) => known.includes(i)) };
    }
  } catch {}
  return { interval: '5m', indicators: DEFAULT_INDICATORS };
}

/** Closes a popover when the user clicks outside it or presses Escape. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
}

type Props = {
  instrument: Instrument;
  alerts: PriceAlert[];
  onAlertsChanged: () => void;
  onSymbolClick?: () => void;
};

export default function ChartPanel({ instrument, alerts, onAlertsChanged, onSymbolClick }: Props) {
  const [prefs, setPrefs] = useState<{ interval: Interval; indicators: IndicatorId[] } | null>(null);
  const [quote, setQuote] = useState<Tick | null>(null);
  const [menu, setMenu] = useState<'indicators' | 'alert' | null>(null);
  const [alertOp, setAlertOp] = useState<'above' | 'below'>('above');
  const [alertPrice, setAlertPrice] = useState('');
  const [alertError, setAlertError] = useState('');
  const [saving, setSaving] = useState(false);
  const menuRef = useDismiss(menu !== null, () => setMenu(null));

  useEffect(() => setPrefs(loadPrefs()), []);
  useEffect(() => {
    if (prefs) localStorage.setItem('chartdesk.chart', JSON.stringify(prefs));
  }, [prefs]);

  // Header price: one snapshot now, then live ticks.
  useEffect(() => {
    setQuote(null);
    let stale = false;
    api.quotes([instrument.token]).then((rows) => !stale && rows[0] && setQuote((q) => q ?? rows[0])).catch(() => {});
    const off = live.onTick((tick) => tick.token === instrument.token && setQuote(tick));
    return () => {
      stale = true;
      off();
    };
  }, [instrument.token]);

  function openAlertForm() {
    setAlertError('');
    setAlertOp('above');
    setAlertPrice(quote ? quote.ltp.toFixed(2) : '');
    setMenu(menu === 'alert' ? null : 'alert');
  }

  async function saveAlert(e: React.FormEvent) {
    e.preventDefault();
    const price = Number(alertPrice);
    if (!Number.isFinite(price) || price <= 0) return setAlertError('Enter a price above 0.');
    setSaving(true);
    try {
      await api.createAlert(instrument, alertOp, price);
      setMenu(null);
      onAlertsChanged();
    } catch (err) {
      setAlertError(err instanceof ApiError ? err.message : 'Could not save the alert.');
    } finally {
      setSaving(false);
    }
  }

  const change = quote ? fmtChange(quote.ltp, quote.close) : null;
  const toggle = (id: IndicatorId) =>
    setPrefs((p) => p && { ...p, indicators: p.indicators.includes(id) ? p.indicators.filter((i) => i !== id) : [...p.indicators, id] });

  return (
    <section className="flex h-full min-h-0 flex-col bg-bg">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2">
        <button
          type="button"
          onClick={onSymbolClick}
          disabled={!onSymbolClick}
          className="flex items-baseline gap-2 rounded px-1 text-left enabled:hover:bg-panel"
          title={onSymbolClick ? 'Change symbol' : undefined}
        >
          <span className="text-base font-semibold text-ink">{instrument.symbol}</span>
          <span className="text-xs text-mute">{instrument.exchange}</span>
        </button>
        <div className="flex items-baseline gap-2 font-mono">
          <span className="text-base text-ink">{quote ? fmtPrice(quote.ltp) : '—'}</span>
          {change && <span className={`text-xs ${change.up ? 'text-up' : 'text-down'}`}>{change.text}</span>}
        </div>

        <div className="flex items-center gap-0.5" role="group" aria-label="Timeframe">
          {INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => setPrefs((p) => p && { ...p, interval: iv })}
              aria-pressed={prefs?.interval === iv}
              className={`rounded px-2 py-1 text-xs ${prefs?.interval === iv ? 'bg-accent text-white' : 'text-mute hover:bg-panel hover:text-ink'}`}
            >
              {iv}
            </button>
          ))}
        </div>

        <div ref={menuRef} className="relative ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMenu(menu === 'indicators' ? null : 'indicators')}
            aria-expanded={menu === 'indicators'}
            className="rounded border border-line px-2.5 py-1 text-xs text-ink hover:bg-panel"
          >
            Indicators
          </button>
          <button
            type="button"
            onClick={openAlertForm}
            aria-expanded={menu === 'alert'}
            className="rounded border border-line px-2.5 py-1 text-xs text-ink hover:bg-panel"
          >
            + Alert
          </button>

          {menu === 'indicators' && prefs && (
            <div className="absolute right-0 top-full z-30 mt-1 w-60 rounded-md border border-line bg-panel p-1 shadow-xl">
              {INDICATORS.map((ind) => (
                <label key={ind.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs text-ink hover:bg-bg">
                  <input type="checkbox" className="accent-accent" checked={prefs.indicators.includes(ind.id)} onChange={() => toggle(ind.id)} />
                  {ind.label}
                </label>
              ))}
            </div>
          )}

          {menu === 'alert' && (
            <form onSubmit={saveAlert} className="absolute right-0 top-full z-30 mt-1 w-64 rounded-md border border-line bg-panel p-3 shadow-xl">
              <p className="text-xs text-mute">Alert me when {instrument.symbol} goes</p>
              <div className="mt-2 grid grid-cols-2 gap-1">
                {(['above', 'below'] as const).map((op) => (
                  <button
                    key={op}
                    type="button"
                    onClick={() => setAlertOp(op)}
                    aria-pressed={alertOp === op}
                    className={`rounded px-2 py-1.5 text-xs ${alertOp === op ? 'bg-accent text-white' : 'border border-line text-ink hover:bg-bg'}`}
                  >
                    {op === 'above' ? 'Above' : 'Below'}
                  </button>
                ))}
              </div>
              <label className="mt-2 block text-xs text-mute">
                Price (₹)
                <input
                  autoFocus
                  inputMode="decimal"
                  value={alertPrice}
                  onChange={(e) => setAlertPrice(e.target.value)}
                  className="mt-1 w-full rounded border border-line bg-bg px-2 py-1.5 font-mono text-sm text-ink outline-none focus:border-accent"
                />
              </label>
              {alertError && <p className="mt-1.5 text-xs text-down">{alertError}</p>}
              <button type="submit" disabled={saving} className="mt-3 w-full rounded bg-accent px-2 py-1.5 text-xs font-medium text-white disabled:opacity-60">
                {saving ? 'Saving…' : 'Create alert'}
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1">
        {prefs && <Chart instrument={instrument} interval={prefs.interval} indicators={prefs.indicators} alerts={alerts} />}
      </div>
    </section>
  );
}
