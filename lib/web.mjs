import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { emailPreview } from './email-preview.mjs';
import { calendarDownload } from './calendar-download.mjs';
import { appPath, normalizeBasePath } from './paths.mjs';
import { createAssetCache } from './asset-cache.mjs';

const media = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff'
};

export function createWebHandler({ publicRoot, config, api }) {
  const root = resolve(publicRoot);
  const assets = createAssetCache(root);
  const basePath = normalizeBasePath(config.basePath || '');
  return async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const url = new URL(req.url, 'http://local');
      const externalPath = decodeURIComponent(url.pathname);
      if (basePath && externalPath === basePath) {
        res.writeHead(308, { Location: appPath(basePath) + url.search });
        return res.end();
      }
      if (basePath && !externalPath.startsWith(basePath + '/')) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const path = externalPath.slice(basePath.length) || '/';
      if (path === '/api/email-preview') return await emailPreview(req, res, config.eventFile, basePath);
      if (path === '/api/calendar') return await calendarDownload(req, res, config.eventFile);
      if (path.startsWith('/api/')) return await api(req, res, path);
      if (!['GET', 'HEAD'].includes(req.method)) {
        res.writeHead(405, { Allow: 'GET, HEAD' });
        return res.end();
      }
      if (path === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(req.method === 'HEAD' ? undefined : JSON.stringify({ status: 'ok' }));
      }
      let file = resolve(root, '.' + path);
      if ((file !== root && !file.startsWith(root + sep)) || path.split('/').some(part => part.startsWith('.'))) {
        res.writeHead(404);
        return res.end('Not found');
      }
      if ((await stat(file)).isDirectory()) {
        if (!path.endsWith('/')) {
          res.writeHead(308, { Location: appPath(basePath, path + '/') + url.search });
          return res.end();
        }
        file = resolve(file, 'index.html');
      }
      const extension = extname(file);
      const bytes = assets.rewrite(await readFile(file), extension);
      res.writeHead(200, {
        'Content-Type': media[extension] || 'application/octet-stream',
        'Cache-Control': assets.cacheControl(url, extension),
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      if (['ENOENT', 'ENOTDIR'].includes(error.code) || error instanceof URIError) {
        res.writeHead(404);
        return res.end('Not found');
      }
      console.error('Congress web request failed (%s).', error.code || error.name);
      if (!res.headersSent) res.writeHead(500);
      res.end('The request could not be completed.');
    }
  };
}
