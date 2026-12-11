import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';

const assetExtensions = new Set([
  '.css', '.js', '.mjs', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.ico', '.woff2', '.woff',
]);

// Keep upstream source files unchanged while giving each published release its
// own asset URLs. The CDN overrides no-cache with a four-hour browser lifetime.
export function createAssetCache(publicRoot) {
  const digest = createHash('sha256');
  function visit(directory, prefix = '') {
    const entries = readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const name = prefix + entry.name;
      const file = join(directory, entry.name);
      if (entry.isDirectory()) visit(file, name + '/');
      else if (entry.isFile()) digest.update(name).update('\0').update(readFileSync(file)).update('\0');
    }
  }
  visit(publicRoot);
  const version = digest.digest('hex').slice(0, 16);

  function assetUrl(value, html = false) {
    if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(value)) return value;
    const hashAt = value.indexOf('#');
    const fragment = hashAt < 0 ? '' : value.slice(hashAt);
    const source = hashAt < 0 ? value : value.slice(0, hashAt);
    const [pathname, query = ''] = source.split('?');
    if (!assetExtensions.has(extname(pathname).toLowerCase())) return value;
    const params = new URLSearchParams(html ? query.replaceAll('&amp;', '&') : query);
    params.set('v', version);
    const search = params.toString();
    return pathname + '?' + (html ? search.replaceAll('&', '&amp;') : search) + fragment;
  }

  function rewrite(bytes, extension) {
    if (!['.html', '.css', '.js', '.mjs'].includes(extension)) return bytes;
    let source = bytes.toString('utf8');
    if (extension === '.html') {
      source = source.replace(/(\b(?:src|href|poster)=)(["'])([^"']+)\2/gi,
        (_match, prefix, quote, value) => prefix + quote + assetUrl(value, true) + quote);
    } else if (extension === '.css') {
      source = source.replace(/(\burl\(\s*)(["']?)([^\s"')]+)\2(\s*\))/gi,
        (_match, prefix, quote, value, suffix) => prefix + quote + assetUrl(value) + quote + suffix);
    } else {
      // Version dependencies too: changing only the entry script leaves imported
      // receipt/attendance modules in the browser's old cache.
      source = source.replace(/(\bfrom\s*|\bimport\s*(?:\(\s*)?)(["'])(\.{1,2}\/[^"'\r\n]+)\2/g,
        (_match, prefix, quote, value) => prefix + quote + assetUrl(value) + quote);
    }
    return Buffer.from(source);
  }

  function cacheControl(url, extension) {
    return assetExtensions.has(extension) && url.searchParams.get('v') === version
      ? 'public, max-age=31536000, immutable'
      : 'no-store';
  }

  return { version, rewrite, cacheControl };
}
