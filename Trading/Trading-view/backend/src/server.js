import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { createMockProvider } from './providers/mock.js';
import { createKiteProvider } from './providers/kite.js';

const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const PORT = Number(process.env.PORT || 4100);
const WEB_URL = (process.env.WEB_URL || 'http://localhost:3100').replace(/\/$/, '');
const DB_PATH = process.env.DB_PATH || fileURLToPath(new URL('../data/chartdesk.db', import.meta.url));
const { KITE_API_KEY = '', KITE_API_SECRET = '' } = process.env;
const wantKite = (process.env.DATA_PROVIDER || (KITE_API_KEY ? 'kite' : 'mock')) === 'kite';

if (wantKite && (!KITE_API_KEY || !KITE_API_SECRET)) {
  console.error('DATA_PROVIDER=kite needs KITE_API_KEY and KITE_API_SECRET in Trading-view/.env');
  process.exit(1);
}

const db = openDb(DB_PATH);
const provider = wantKite
  ? createKiteProvider({ apiKey: KITE_API_KEY, apiSecret: KITE_API_SECRET, kv: db.kv })
  : createMockProvider();

const { server } = createApp({ db, provider, webUrl: WEB_URL });
await provider.start();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`ChartDesk backend on http://localhost:${PORT} (data: ${provider.name})`);
  if (provider.name === 'mock') console.log('Demo data only. Add Kite keys to Trading-view/.env for real NSE/BSE prices.');
  else if (provider.status().loginRequired) console.log(`Zerodha login needed: open http://localhost:${PORT}/auth/login`);
});

function shutdown() {
  provider.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
