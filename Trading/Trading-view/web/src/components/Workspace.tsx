'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api, apiBase, fmtChange, fmtPrice, type Instrument, type PriceAlert, type Status, type Tick } from '@/lib/api';
import { live } from '@/lib/live';
import ChartPanel from './ChartPanel';

const FALLBACK: Instrument = { token: 256265, exchange: 'NSE', symbol: 'NIFTY 50', name: 'Nifty 50 Index', type: 'INDEX' };

type Toast = { id: number; text: string };

function alertText(a: PriceAlert) {
  return `${a.symbol} ${a.op === 'above' ? 'rose above' : 'fell below'} ₹${fmtPrice(a.price)}`;
}

export default function Workspace() {
  const [status, setStatus] = useState<Status | null>(null);
  const [offline, setOffline] = useState(false);
  const [instrument, setInstrument] = useState<Instrument | null>(null);
  const [watchlist, setWatchlist] = useState<Instrument[]>([]);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [quotes, setQuotes] = useState<Record<number, Tick>>({});
  const [tab, setTab] = useState<'watchlist' | 'alerts'>('watchlist');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const pending = useRef<Record<number, Tick>>({});

  const notify = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 8000);
  }, []);

  const refreshAlerts = useCallback(() => api.alerts().then(setAlerts).catch(() => {}), []);

  const refreshAll = useCallback(async () => {
    try {
      const [st, wl, al] = await Promise.all([api.status(), api.watchlist(), api.alerts()]);
      setStatus(st);
      setWatchlist(wl);
      setAlerts(al);
      setOffline(false);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'offline') setOffline(true);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('chartdesk.instrument') ?? 'null');
      setInstrument(saved?.token ? saved : FALLBACK);
    } catch {
      setInstrument(FALLBACK);
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get('login') === 'failed') notify('Zerodha login failed. Check the API key and secret, then try again.');
    if (params.has('login')) window.history.replaceState(null, '', window.location.pathname);

    const release = live.use();
    void refreshAll();
    const offStatus = live.onStatus(() => void refreshAll());
    const offTick = live.onTick((tick) => {
      pending.current[tick.token] = tick;
    });
    const offAlert = live.onAlert((alert) => {
      void refreshAlerts();
      notify(alertText(alert));
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Price alert', { body: alertText(alert) });
      }
    });
    // Batch tick updates so a busy feed re-renders the list at most 4 times a second.
    const flush = setInterval(() => {
      const batch = pending.current;
      if (!Object.keys(batch).length) return;
      pending.current = {};
      setQuotes((q) => ({ ...q, ...batch }));
    }, 250);
    return () => {
      release();
      offStatus();
      offTick();
      offAlert();
      clearInterval(flush);
    };
  }, [notify, refreshAll, refreshAlerts]);

  const tokenKey = watchlist.map((i) => i.token).join(',');
  const dataReady = status?.connected ?? false;
  useEffect(() => {
    const tokens = tokenKey ? tokenKey.split(',').map(Number) : [];
    live.setTokens('watchlist', tokens);
    if (tokens.length && dataReady) {
      api.quotes(tokens).then((rows) => setQuotes((q) => ({ ...Object.fromEntries(rows.map((r) => [r.token, r])), ...q }))).catch(() => {});
    }
    return () => live.setTokens('watchlist', []);
  }, [tokenKey, dataReady]);

  function choose(i: Instrument) {
    setInstrument(i);
    localStorage.setItem('chartdesk.instrument', JSON.stringify(i));
    setSearchOpen(false);
    setSidebarOpen(false);
  }

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Something went wrong.');
    }
  }

  function enableNotifications() {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  }

  const activeAlerts = alerts.filter((a) => a.status === 'active').length;

  return (
    <div className="flex h-dvh flex-col bg-bg text-ink">
      <header className="flex items-center gap-3 border-b border-line bg-panel px-3 py-2">
        <span className="text-sm font-semibold tracking-tight">
          Chart<span className="text-accent">Desk</span>
        </span>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="flex-1 rounded border border-line bg-bg px-3 py-1.5 text-left text-xs text-mute hover:border-accent sm:max-w-xs"
        >
          Search symbol…
        </button>
        <div className="ml-auto flex items-center gap-2 text-xs">
          {status?.provider === 'mock' && (
            <span className="rounded bg-amber-500/15 px-2 py-1 text-amber-300" title="Synthetic prices. Add Kite keys to .env for real data.">
              Demo data
            </span>
          )}
          {status?.provider === 'kite' && status.connected && (
            <span className="rounded bg-up/15 px-2 py-1 text-up">Zerodha{status.user ? `: ${status.user}` : ''}</span>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="rounded border border-line px-2.5 py-1 text-ink hover:bg-bg lg:hidden"
            aria-expanded={sidebarOpen}
          >
            Lists
          </button>
        </div>
      </header>

      {offline && (
        <div className="border-b border-line bg-down/15 px-3 py-2 text-xs text-ink">
          Cannot reach the backend on port 4100. Start it with <code className="font-mono">npm run dev</code> in the backend folder.
        </div>
      )}
      {status?.loginRequired && (
        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-accent/15 px-3 py-2 text-xs text-ink">
          <span>Log in to Zerodha to load prices. Zerodha asks for this once each trading day.</span>
          <a href={`${apiBase()}/auth/login`} className="rounded bg-accent px-2.5 py-1 font-medium text-white">
            Connect Zerodha
          </a>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        <main className="min-w-0 flex-1">
          {instrument && (
            <ChartPanel
              key={`${instrument.token}:${status?.connected ?? ''}`}
              instrument={instrument}
              alerts={alerts}
              onAlertsChanged={() => {
                enableNotifications();
                void refreshAlerts();
                setTab('alerts');
              }}
              onSymbolClick={() => setSearchOpen(true)}
            />
          )}
        </main>

        <aside
          className={`${sidebarOpen ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-20 w-80 max-w-full flex-col border-l border-line bg-panel lg:static lg:flex`}
        >
          <div className="flex border-b border-line text-xs" role="tablist">
            {(['watchlist', 'alerts'] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`flex-1 px-3 py-2.5 ${tab === t ? 'border-b-2 border-accent text-ink' : 'text-mute hover:text-ink'}`}
              >
                {t === 'watchlist' ? 'Watchlist' : `Alerts${activeAlerts ? ` (${activeAlerts})` : ''}`}
              </button>
            ))}
          </div>

          {tab === 'watchlist' && (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {watchlist.map((i) => {
                const q = quotes[i.token];
                const change = q ? fmtChange(q.ltp, q.close) : null;
                const selected = instrument?.token === i.token;
                return (
                  <li key={i.token} className={`group flex items-center border-b border-line/60 ${selected ? 'bg-bg' : 'hover:bg-bg/60'}`}>
                    <button type="button" onClick={() => choose(i)} className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-ink">{i.symbol}</span>
                        <span className="block truncate text-[11px] text-mute">{i.name || i.exchange}</span>
                      </span>
                      <span className="shrink-0 text-right font-mono">
                        <span className="block text-sm text-ink">{q ? fmtPrice(q.ltp) : '—'}</span>
                        {change && <span className={`block text-[11px] ${change.up ? 'text-up' : 'text-down'}`}>{change.text}</span>}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => run(async () => setWatchlist(await api.removeFromWatchlist(i.token)))}
                      aria-label={`Remove ${i.symbol} from watchlist`}
                      className="px-2 py-2 text-mute opacity-60 hover:text-down group-hover:opacity-100"
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
              {!watchlist.length && <li className="p-4 text-xs text-mute">Your watchlist is empty. Search for a symbol and press + to add it.</li>}
            </ul>
          )}

          {tab === 'alerts' && (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {alerts.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-2 border-b border-line/60 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-ink">
                      {a.symbol} {a.op === 'above' ? '≥' : '≤'} <span className="font-mono">{fmtPrice(a.price)}</span>
                    </span>
                    <span className={`block text-[11px] ${a.status === 'active' ? 'text-accent' : 'text-mute'}`}>
                      {a.status === 'active'
                        ? 'Waiting'
                        : `Triggered at ₹${fmtPrice(a.triggered_price ?? a.price)} · ${new Date((a.triggered_at ?? 0) * 1000).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => run(async () => { await api.deleteAlert(a.id); await refreshAlerts(); })}
                    aria-label={`Delete alert for ${a.symbol}`}
                    className="px-1 text-mute hover:text-down"
                  >
                    ✕
                  </button>
                </li>
              ))}
              {!alerts.length && <li className="p-4 text-xs text-mute">No alerts yet. Open a chart and press “+ Alert”.</li>}
            </ul>
          )}
        </aside>
      </div>

      {searchOpen && (
        <SearchDialog
          watchlist={watchlist}
          onClose={() => setSearchOpen(false)}
          onChoose={choose}
          onAdd={(i) => run(async () => setWatchlist(await api.addToWatchlist(i)))}
        />
      )}

      <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="pointer-events-auto rounded-md border border-line bg-panel px-3 py-2 text-xs text-ink shadow-xl">
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function SearchDialog(props: { watchlist: Instrument[]; onClose: () => void; onChoose: (i: Instrument) => void; onAdd: (i: Instrument) => void }) {
  const { watchlist, onClose, onChoose, onAdd } = props;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Instrument[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      api
        .search(query)
        .then((rows) => {
          if (stale) return;
          setResults(rows);
          setMessage(rows.length ? '' : query.trim() ? `No symbols match “${query.trim()}”.` : 'Type a symbol or company name.');
        })
        .catch((err) => {
          if (stale) return;
          setResults([]);
          setMessage(err instanceof ApiError && err.code === 'login_required' ? 'Connect Zerodha to search symbols.' : 'Search is unavailable right now.');
        });
    }, 200);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const saved = new Set(watchlist.map((i) => i.token));
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center bg-black/60 p-4 pt-[10vh]" onPointerDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search symbols"
        className="flex max-h-[70vh] w-full max-w-lg flex-col rounded-lg border border-line bg-panel shadow-2xl"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search NSE / BSE symbols, e.g. RELIANCE"
          className="border-b border-line bg-transparent px-4 py-3 text-sm text-ink outline-none placeholder:text-mute"
        />
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {results.map((i) => (
            <li key={i.token} className="flex items-center border-b border-line/60 hover:bg-bg/60">
              <button type="button" onClick={() => onChoose(i)} className="flex min-w-0 flex-1 items-center justify-between gap-3 px-4 py-2 text-left">
                <span className="min-w-0">
                  <span className="block truncate text-sm text-ink">{i.symbol}</span>
                  <span className="block truncate text-[11px] text-mute">{i.name}</span>
                </span>
                <span className="shrink-0 text-[11px] text-mute">
                  {i.exchange}
                  {i.type && i.type !== 'EQ' ? ` · ${i.type}` : ''}
                </span>
              </button>
              <button
                type="button"
                disabled={saved.has(i.token)}
                onClick={() => onAdd(i)}
                aria-label={saved.has(i.token) ? `${i.symbol} is in your watchlist` : `Add ${i.symbol} to watchlist`}
                className="px-4 py-2 text-base text-accent disabled:text-mute"
              >
                {saved.has(i.token) ? '✓' : '+'}
              </button>
            </li>
          ))}
          {message && <li className="p-4 text-xs text-mute">{message}</li>}
        </ul>
      </div>
    </div>
  );
}
