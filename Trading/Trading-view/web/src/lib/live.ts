import { apiBase, type PriceAlert, type Tick } from './api';

type Listener<T> = (value: T) => void;

/** One shared WebSocket to the backend; reconnects and re-subscribes on its own. */
class LiveFeed {
  private ws: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private groups = new Map<string, number[]>();
  private tickListeners = new Set<Listener<Tick>>();
  private alertListeners = new Set<Listener<PriceAlert>>();
  private statusListeners = new Set<Listener<boolean>>();
  private users = 0;
  connected = false;

  /** Call from an effect; returns the cleanup. The socket closes when the last user leaves. */
  use(): () => void {
    this.users += 1;
    if (this.users === 1) this.open();
    return () => {
      this.users -= 1;
      if (this.users === 0) this.close();
    };
  }

  /** Each part of the UI names its own token group; the feed subscribes to the union. */
  setTokens(group: string, tokens: number[]) {
    if (tokens.length) this.groups.set(group, tokens);
    else this.groups.delete(group);
    this.sendSubscription();
  }

  onTick(fn: Listener<Tick>) {
    this.tickListeners.add(fn);
    return () => void this.tickListeners.delete(fn);
  }
  onAlert(fn: Listener<PriceAlert>) {
    this.alertListeners.add(fn);
    return () => void this.alertListeners.delete(fn);
  }
  /** Fires with true/false on connect/disconnect, and on backend status changes. */
  onStatus(fn: Listener<boolean>) {
    this.statusListeners.add(fn);
    return () => void this.statusListeners.delete(fn);
  }

  private open() {
    if (this.retry) clearTimeout(this.retry);
    const ws = new WebSocket(apiBase().replace(/^http/, 'ws') + '/ws');
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.connected = true;
      this.sendSubscription();
      this.statusListeners.forEach((fn) => fn(true));
    };
    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === 'tick') this.tickListeners.forEach((fn) => fn(msg));
      else if (msg.type === 'alert') this.alertListeners.forEach((fn) => fn(msg.alert));
      else if (msg.type === 'status') this.statusListeners.forEach((fn) => fn(this.connected));
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.connected = false;
      this.ws = null;
      this.statusListeners.forEach((fn) => fn(false));
      if (this.users > 0) this.retry = setTimeout(() => this.open(), 2000);
    };
    ws.onerror = () => ws.close();
  }

  private close() {
    if (this.retry) clearTimeout(this.retry);
    const ws = this.ws;
    this.ws = null;
    this.connected = false;
    ws?.close();
  }

  private sendSubscription() {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    const tokens = [...new Set([...this.groups.values()].flat())];
    this.ws.send(JSON.stringify({ type: 'subscribe', tokens }));
  }
}

export const live = new LiveFeed();
