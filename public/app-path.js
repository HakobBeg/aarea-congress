// The same files work at the domain root and under /congress/.
const baseUrl = new URL('./', import.meta.url);
export const appPath = (path = '') => new URL(path.replace(/^\/+/, ''), baseUrl).pathname;

// JavaScript-created image URLs must share the version of the module release.
export function assetPath(path) {
  const url = new URL(path.replace(/^\/+/, ''), baseUrl);
  const version = new URL(import.meta.url).searchParams.get('v');
  if (version) url.searchParams.set('v', version);
  return url.pathname + url.search;
}
