import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApi } from './lib/api.mjs';
import { openStore } from './lib/store.mjs';
import { loadConfig } from './lib/security.mjs';
import { createWebHandler } from './lib/web.mjs';

const config = loadConfig({ ...process.env, NODE_ENV: 'production' });
if (!config.publicBaseUrl) throw Error('PUBLIC_EVENT_URL is required for self-hosting.');
config.eventFile = fileURLToPath(new URL('./public/event.json', import.meta.url));
JSON.parse(await readFile(config.eventFile, 'utf8'));
const store = await openStore(config);
const api = createApi(store, config);
const server = createServer(createWebHandler({
  publicRoot: fileURLToPath(new URL('./public/', import.meta.url)), config, api,
}));
server.requestTimeout = 30000;
server.headersTimeout = 15000;
server.listen(Number(process.env.PORT || 4173), process.env.HOST || '127.0.0.1', () => {
  console.log('Congress service ready on port %d at %s', server.address().port, config.basePath || '/');
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => { await store.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
