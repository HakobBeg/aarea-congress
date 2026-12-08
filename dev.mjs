import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile, mkdir, writeFile, stat } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emailPreview } from './lib/email-preview.mjs';
import { createApi } from './lib/api.mjs';
import { calendarDownload } from './lib/calendar-download.mjs';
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
const media = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff'
};
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    if (path === '/api/email-preview') return await emailPreview(req, res, config.eventFile);
    if (path === '/api/calendar') return await calendarDownload(req, res, config.eventFile);
    if (path.startsWith('/api/')) return await api(req, res, path);
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      return res.end();
    }
    let file = resolve(publicRoot, '.' + path);
    if (file !== publicRoot && !file.startsWith(publicRoot + sep)) {
      res.writeHead(404);
      return res.end();
    }
    if ((await stat(file)).isDirectory()) {
      if (!path.endsWith('/')) {
        res.writeHead(308, { Location: path + '/' });
        return res.end();
      }
      file = resolve(file, 'index.html');
    }
    const bytes = await readFile(file);
    res.writeHead(200, { 'Content-Type': media[extname(file)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, '127.0.0.1', () => {
  console.log('RSVP is ready at http://127.0.0.1:%d/ · staff at /admin/', server.address().port);
  console.log('Local organizer and scanner credentials: %s (environment overrides take precedence).', credentialsFile);
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(async () => { await store.close(); process.exit(0); });
    server.closeIdleConnections();
  });
}
