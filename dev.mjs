import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWebHandler } from './lib/web.mjs';
import { createApi } from './lib/api.mjs';
import { openStore } from './lib/store.mjs';
import { loadConfig } from './lib/security.mjs';

const project = dirname(fileURLToPath(import.meta.url));
const publicRoot = resolve(project, 'public');
const localRoot = resolve(project, '.local');
if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw Error('Use the Vercel functions for a production deployment.');
}
await mkdir(localRoot, { recursive: true, mode: 0o700 });
const credentialsFile = resolve(localRoot, 'credentials.json');
try {
  const credentials = Object.fromEntries(['ADMIN_PASSWORD', 'SCANNER_TOKEN', 'SESSION_SECRET'].map(key => [key, randomBytes(32).toString('base64url')]));
  await writeFile(credentialsFile, JSON.stringify(credentials, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
const credentials = JSON.parse(await readFile(credentialsFile, 'utf8'));
const takesPrecedence = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value));
const config = loadConfig({ ...credentials, ...takesPrecedence }, { sqlitePath: resolve(localRoot, 'rsvp.sqlite') });
config.eventFile = resolve(publicRoot, 'event.json');
const store = await openStore(config);
const api = createApi(store, config);
const server = createServer(createWebHandler({ publicRoot, config, api }));
const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => {
  console.log('RSVP is ready at http://127.0.0.1:%d%s/ · staff at %s/admin/', server.address().port, config.basePath, config.basePath);
  console.log('Local organizer and scanner credentials: %s (environment overrides take precedence).', credentialsFile);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => { await store.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
