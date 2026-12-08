// The same files work at the domain root and under /congress/.
const baseUrl = new URL('./', import.meta.url);
export const appPath = (path = '') => new URL(path.replace(/^\/+/, ''), baseUrl).pathname;
