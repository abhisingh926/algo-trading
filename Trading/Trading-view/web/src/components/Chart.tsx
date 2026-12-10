'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CandlestickSeries,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type SeriesType,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  ApiError,
  INTERVAL_SECONDS,
  IST_OFFSET,
  api,
  bucketStart,
  fmtPrice,
  fmtVolume,
  type Candle,
  type Instrument,
  type Interval,
  type PriceAlert,
} from '@/lib/api';
import { bollinger, ema, macd, rsi, sma, vwap, type Series } from '@/lib/indicators';
import { live } from '@/lib/live';

export const INDICATORS = [
  { id: 'vol', label: 'Volume' },
  { id: 'ema20', label: 'EMA 20' },
  { id: 'ema50', label: 'EMA 50' },
  { id: 'sma200', label: 'SMA 200' },
  { id: 'bb', label: 'Bollinger Bands (20, 2)' },
  { id: 'vwap', label: 'VWAP (intraday)' },
  { id: 'rsi', label: 'RSI 14' },
  { id: 'macd', label: 'MACD (12, 26, 9)' },
] as const;
export type IndicatorId = (typeof INDICATORS)[number]['id'];

const UP = '#26a269';
const DOWN = '#e5484d';
const MAX_BARS = 6000;
const INITIAL_VISIBLE_BARS = 160;

// The chart library has no time zones: shift timestamps so the axis reads in IST.
const T = (t: number) => (t + IST_OFFSET) as UTCTimestamp;

type Group = { id: IndicatorId; series: ISeriesApi<SeriesType>[] };
type Legend = { time: number; open: number; high: number; low: number; close: number; volume: number };

function legendTime(t: number, interval: Interval) {
  const iso = new Date((t + IST_OFFSET) * 1000).toISOString();
  return interval === '1D' ? iso.slice(0, 10) : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

type Props = {
  instrument: Instrument;
  interval: Interval;
  indicators: IndicatorId[];
  alerts: PriceAlert[];
};

export default function Chart({ instrument, interval, indicators, alerts }: Props) {
  const token = instrument.token;
  const hostRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const dataRef = useRef<Candle[]>([]);
  const groupsRef = useRef<Group[]>([]);
  const linesRef = useRef<IPriceLine[]>([]);
  const s = useRef({
    token,
    interval,
    indicators,
    gen: 0,
    loadingMore: false,
    exhausted: false,
    dirty: false,
    hovering: false,
    lastVolume: null as number | null,
  });
  const [legend, setLegend] = useState<Legend | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);

  function lastLegend() {
    const last = dataRef.current.at(-1);
    setLegend(last ? { ...last } : null);
  }

  function refreshIndicators() {
    const data = dataRef.current;
    const closes = data.map((c) => c.close);
    const points = (values: Series) => {
      const out: { time: UTCTimestamp; value: number }[] = [];
      for (let i = 0; i < values.length; i++) if (values[i] !== null) out.push({ time: T(data[i].time), value: values[i]! });
      return out;
    };
    for (const g of groupsRef.current) {
      if (g.id === 'ema20') g.series[0].setData(points(ema(closes, 20)));
      else if (g.id === 'ema50') g.series[0].setData(points(ema(closes, 50)));
      else if (g.id === 'sma200') g.series[0].setData(points(sma(closes, 200)));
      else if (g.id === 'vwap') g.series[0].setData(s.current.interval === '1D' ? [] : points(vwap(data)));
      else if (g.id === 'rsi') g.series[0].setData(points(rsi(closes, 14)));
      else if (g.id === 'bb') {
        const bb = bollinger(closes, 20, 2);
        g.series[0].setData(points(bb.upper));
        g.series[1].setData(points(bb.middle));
        g.series[2].setData(points(bb.lower));
      } else if (g.id === 'macd') {
        const m = macd(closes);
        g.series[0].setData(points(m.histogram).map((p) => ({ ...p, color: p.value >= 0 ? `${UP}99` : `${DOWN}99` })));
        g.series[1].setData(points(m.line));
        g.series[2].setData(points(m.signal));
      }
    }
  }

  function rebuildIndicators() {
    const chart = chartRef.current;
    if (!chart) return;
    for (const g of groupsRef.current) g.series.forEach((series) => chart.removeSeries(series));
    groupsRef.current = [];
    const wanted = s.current.indicators;
    volumeRef.current?.applyOptions({ visible: wanted.includes('vol') });

    const line = (color: string, pane = 0, lastValueVisible = false) =>
      chart.addSeries(
        LineSeries,
        { color, lineWidth: 1, priceLineVisible: false, lastValueVisible, crosshairMarkerVisible: false },
        pane,
      );
    let nextPane = 1;
    for (const { id } of INDICATORS) {
      if (!wanted.includes(id) || id === 'vol') continue;
      if (id === 'ema20') groupsRef.current.push({ id, series: [line('#f5a524')] });
      else if (id === 'ema50') groupsRef.current.push({ id, series: [line('#4c9aff')] });
      else if (id === 'sma200') groupsRef.current.push({ id, series: [line('#c084fc')] });
      else if (id === 'vwap') groupsRef.current.push({ id, series: [line('#eab308')] });
      else if (id === 'bb') groupsRef.current.push({ id, series: [line('#5b8a9a'), line('#3d5a66'), line('#5b8a9a')] });
      else if (id === 'rsi') {
        const series = line('#a78bfa', nextPane++, true);
        for (const price of [70, 30]) {
          series.createPriceLine({ price, color: '#3a4354', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false });
        }
        groupsRef.current.push({ id, series: [series] });
      } else if (id === 'macd') {
        const pane = nextPane++;
        const histogram = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pane);
        groupsRef.current.push({ id, series: [histogram, line('#4c9aff', pane), line('#f5a524', pane)] });
      }
    }
    chart.panes().forEach((pane, i) => {
      if (i > 0) pane.setHeight(120);
    });
    refreshIndicators();
  }

  function applyData() {
    const data = dataRef.current;
    candleRef.current?.setData(data.map((c) => ({ time: T(c.time), open: c.open, high: c.high, low: c.low, close: c.close })));
    volumeRef.current?.setData(
      data.map((c) => ({ time: T(c.time), value: c.volume, color: c.close >= c.open ? `${UP}55` : `${DOWN}55` })),
    );
    refreshIndicators();
    if (!s.current.hovering) lastLegend();
  }

  async function loadOlder() {
    const state = s.current;
    const first = dataRef.current[0];
    if (!first || state.loadingMore || state.exhausted || dataRef.current.length >= MAX_BARS) return;
    state.loadingMore = true;
    const gen = state.gen;
    try {
      const rows = await api.candles(state.token, state.interval, first.time - 1);
      if (gen !== state.gen) return;
      const older = rows.filter((r) => r.time < first.time);
      if (!older.length) state.exhausted = true;
      else {
        dataRef.current = [...older, ...dataRef.current];
        applyData();
      }
    } catch {
      if (gen === state.gen) state.exhausted = true;
    } finally {
      if (gen === state.gen) state.loadingMore = false;
    }
  }

  // Create the chart once.
  useEffect(() => {
    const chart = createChart(hostRef.current!, {
      autoSize: true,
      layout: {
        background: { color: '#0b0e14' },
        textColor: '#8691a3',
        fontSize: 11,
        panes: { separatorColor: '#1e2530', separatorHoverColor: '#2a3342', enableResize: true },
        attributionLogo: true,
      },
      grid: { vertLines: { color: '#141a23' }, horzLines: { color: '#141a23' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#1e2530' },
      timeScale: { borderColor: '#1e2530', timeVisible: true, secondsVisible: false, rightOffset: 6 },
      localization: { locale: 'en-IN' },
    });
    chartRef.current = chart;
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      wickUpColor: UP,
      wickDownColor: DOWN,
      borderVisible: false,
    });
    candleRef.current = candles;
    const volume = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: 'volume',
      priceLineVisible: false,
      lastValueVisible: false,
    });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volumeRef.current = volume;

    chart.subscribeCrosshairMove((param) => {
      const bar = param.time !== undefined ? (param.seriesData.get(candles) as { open: number; high: number; low: number; close: number } | undefined) : undefined;
      if (!bar) {
        s.current.hovering = false;
        lastLegend();
        return;
      }
      s.current.hovering = true;
      const vol = param.seriesData.get(volume) as { value: number } | undefined;
      setLegend({ time: (param.time as number) - IST_OFFSET, ...bar, volume: vol?.value ?? 0 });
    });
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (range && range.from < 10) void loadOlder();
    });

    // Live ticks update the candle immediately; indicators catch up twice a second.
    const flush = setInterval(() => {
      if (!s.current.dirty) return;
      s.current.dirty = false;
      refreshIndicators();
      if (!s.current.hovering) lastLegend();
    }, 500);

    rebuildIndicators();
    return () => {
      clearInterval(flush);
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
      volumeRef.current = null;
      groupsRef.current = [];
      linesRef.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load history whenever the symbol or timeframe changes.
  useEffect(() => {
    const state = s.current;
    const gen = ++state.gen;
    Object.assign(state, { token, interval, loadingMore: false, exhausted: false, dirty: false, lastVolume: null });
    setLoading(true);
    setError(null);
    chartRef.current?.applyOptions({ timeScale: { timeVisible: interval !== '1D' } });
    live.setTokens('chart', [token]);
    api
      .candles(token, interval)
      .then((rows) => {
        if (gen !== state.gen) return;
        dataRef.current = rows;
        applyData();
        chartRef.current?.timeScale().setVisibleLogicalRange({ from: rows.length - INITIAL_VISIBLE_BARS, to: rows.length + 5 });
        setLoading(false);
      })
      .catch((err) => {
        if (gen !== state.gen) return;
        dataRef.current = [];
        applyData();
        setError(err instanceof ApiError ? err : new ApiError(String(err), 0));
        setLoading(false);
      });
    return () => live.setTokens('chart', []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, interval]);

  // Build the current candle from live ticks.
  useEffect(() => {
    return live.onTick((tick) => {
      if (tick.token !== token) return;
      const data = dataRef.current;
      const last = data.at(-1);
      if (!last) return;
      const state = s.current;
      const traded = state.lastVolume === null ? 0 : Math.max(0, tick.volume - state.lastVolume);
      state.lastVolume = tick.volume;
      const start = bucketStart(tick.ts, INTERVAL_SECONDS[interval]);
      let bar: Candle;
      if (start === last.time) {
        last.close = tick.ltp;
        last.high = Math.max(last.high, tick.ltp);
        last.low = Math.min(last.low, tick.ltp);
        last.volume += traded;
        bar = last;
      } else if (start > last.time) {
        bar = { time: start, open: tick.ltp, high: tick.ltp, low: tick.ltp, close: tick.ltp, volume: traded };
        data.push(bar);
      } else return;
      candleRef.current?.update({ time: T(bar.time), open: bar.open, high: bar.high, low: bar.low, close: bar.close });
      volumeRef.current?.update({ time: T(bar.time), value: bar.volume, color: bar.close >= bar.open ? `${UP}55` : `${DOWN}55` });
      state.dirty = true;
    });
  }, [token, interval]);

  const indicatorKey = indicators.join(',');
  useEffect(() => {
    s.current.indicators = indicators;
    rebuildIndicators();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indicatorKey]);

  // Active price alerts for this symbol show as dashed lines.
  useEffect(() => {
    const series = candleRef.current;
    if (!series) return;
    linesRef.current.forEach((l) => series.removePriceLine(l));
    linesRef.current = alerts
      .filter((a) => a.token === token && a.status === 'active')
      .map((a) =>
        series.createPriceLine({
          price: a.price,
          color: '#f5a524',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: a.op === 'above' ? 'Alert ▲' : 'Alert ▼',
        }),
      );
  }, [alerts, token]);

  const up = legend ? legend.close >= legend.open : true;
  return (
    <div className="relative h-full w-full">
      <div ref={hostRef} className="absolute inset-0" />
      {legend && (
        <div className="pointer-events-none absolute left-3 top-2 z-10 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] text-mute">
          <span>{legendTime(legend.time, interval)}</span>
          {(['open', 'high', 'low', 'close'] as const).map((k) => (
            <span key={k}>
              {k[0].toUpperCase()} <span className={up ? 'text-up' : 'text-down'}>{fmtPrice(legend[k])}</span>
            </span>
          ))}
          {legend.volume > 0 && <span>Vol {fmtVolume(legend.volume)}</span>}
        </div>
      )}
      {loading && <div className="absolute inset-0 z-10 grid place-items-center text-sm text-mute">Loading {instrument.symbol}…</div>}
      {error && !loading && (
        <div className="absolute inset-0 z-10 grid place-items-center p-6 text-center text-sm text-mute">
          <div>
            <p className="text-ink">Could not load this chart</p>
            <p className="mt-1">{error.code === 'login_required' ? 'Connect your Zerodha account to load prices.' : error.message}</p>
          </div>
        </div>
      )}
    </div>
  );
}
