export function normalizeBasePath(value = '') {
  if (value === '' || value === '/') return '';
  if (typeof value !== 'string' || !/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\/?$/.test(value)) {
    throw Error('BASE_PATH must be a path such as /congress.');
  }
  return value.replace(/\/$/, '');
}

export function appPath(basePath, path = '/') {
  return normalizeBasePath(basePath) + '/' + path.replace(/^\/+/, '');
}

export function publicEventBaseUrl(config) {
  return config.publicBaseUrl || (config.publicOrigin ? config.publicOrigin + appPath(config.basePath || '') : null);
}
