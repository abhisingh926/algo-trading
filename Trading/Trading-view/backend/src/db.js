import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS watchlist (
      token INTEGER PRIMARY KEY,
      exchange TEXT NOT NULL,
      symbol TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      position INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token INTEGER NOT NULL,
      exchange TEXT NOT NULL,
      symbol TEXT NOT NULL,
      op TEXT NOT NULL CHECK (op IN ('above', 'below')),
      price REAL NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'triggered')),
      created_at INTEGER NOT NULL,
      triggered_at INTEGER,
      triggered_price REAL
    );
  `);

  const q = {
    kvGet: db.prepare('SELECT value FROM kv WHERE key = ?'),
    kvSet: db.prepare('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),
    kvDel: db.prepare('DELETE FROM kv WHERE key = ?'),
    wlAll: db.prepare('SELECT token, exchange, symbol, name FROM watchlist ORDER BY position, rowid'),
    wlCount: db.prepare('SELECT COUNT(*) AS n FROM watchlist'),
    wlAdd: db.prepare(`INSERT INTO watchlist (token, exchange, symbol, name, position)
      VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM watchlist))
      ON CONFLICT(token) DO NOTHING`),
    wlDel: db.prepare('DELETE FROM watchlist WHERE token = ?'),
    alAll: db.prepare("SELECT * FROM alerts ORDER BY status = 'active' DESC, id DESC"),
    alActive: db.prepare("SELECT * FROM alerts WHERE status = 'active'"),
    alGet: db.prepare('SELECT * FROM alerts WHERE id = ?'),
    alAdd: db.prepare('INSERT INTO alerts (token, exchange, symbol, op, price, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    alDel: db.prepare('DELETE FROM alerts WHERE id = ?'),
    alTrigger: db.prepare("UPDATE alerts SET status = 'triggered', triggered_at = ?, triggered_price = ? WHERE id = ? AND status = 'active'"),
  };

  const nowSec = () => Math.floor(Date.now() / 1000);

  return {
    close: () => db.close(),
    kv: {
      get: (key) => {
        const row = q.kvGet.get(key);
        return row ? JSON.parse(row.value) : null;
      },
      set: (key, value) => void q.kvSet.run(key, JSON.stringify(value)),
      delete: (key) => void q.kvDel.run(key),
    },
    watchlist: {
      all: () => q.wlAll.all(),
      count: () => q.wlCount.get().n,
      add: (i) => void q.wlAdd.run(i.token, i.exchange, i.symbol, i.name ?? ''),
      remove: (token) => q.wlDel.run(token).changes > 0,
    },
    alerts: {
      all: () => q.alAll.all(),
      active: () => q.alActive.all(),
      get: (id) => q.alGet.get(id) ?? null,
      add: (a) => {
        const { lastInsertRowid } = q.alAdd.run(a.token, a.exchange, a.symbol, a.op, a.price, a.note ?? '', nowSec());
        return q.alGet.get(lastInsertRowid);
      },
      remove: (id) => q.alDel.run(id).changes > 0,
      trigger: (id, price) => (q.alTrigger.run(nowSec(), price, id).changes > 0 ? q.alGet.get(id) : null),
    },
  };
}
