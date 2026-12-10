'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, type Instrument, type PriceAlert } from '@/lib/api';
import { live } from '@/lib/live';
import ChartPanel from './ChartPanel';

/** Chart-only view for the mobile app's web view: /embed?token=738561&exchange=NSE&symbol=RELIANCE */
export default function EmbedChart() {
  const [instrument, setInstrument] = useState<Instrument | null>(null);
  const [missing, setMissing] = useState(false);
  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const refreshAlerts = useCallback(() => api.alerts().then(setAlerts).catch(() => {}), []);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const token = Number(p.get('token'));
    const symbol = p.get('symbol') ?? '';
    if (!Number.isInteger(token) || token <= 0 || !symbol) {
      setMissing(true);
      return;
    }
    setInstrument({ token, symbol, exchange: p.get('exchange') ?? 'NSE', name: p.get('name') ?? '' });
    const release = live.use();
    void refreshAlerts();
    const offAlert = live.onAlert(() => void refreshAlerts());
    return () => {
      release();
      offAlert();
    };
  }, [refreshAlerts]);

  if (missing) return <p className="p-6 text-sm text-mute">No symbol selected.</p>;
  return <div className="h-dvh bg-bg">{instrument && <ChartPanel instrument={instrument} alerts={alerts} onAlertsChanged={refreshAlerts} />}</div>;
}
