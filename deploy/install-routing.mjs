import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const configFile = resolve(process.argv[2] || '../Caddyfile');
const original = readFileSync(configFile, 'utf8');
const existing = '    root * /srv/frontend\n    file_server\n    try_files {path} /index.html';
const route = [
  '    @congress path /congress /congress/*',
  '    handle @congress {',
  '        header X-Frame-Options SAMEORIGIN',
  '        reverse_proxy congress:4173',
  '    }',
  '    handle {',
  '        root * /srv/frontend',
  '        try_files {path} /index.html',
  '        file_server',
  '    }',
].join('\n');
const normalized = original.replaceAll('\r\n', '\n');
if (!normalized.includes('aarea.am, www.aarea.am {')) throw Error('AAREA site block was not found.');
let changed = false;
if (!normalized.includes('@congress')) {
  if (normalized.split(existing).length !== 2) throw Error('Expected frontend routing block is ambiguous or has changed.');
  const backup = configFile + '.before-congress-' + new Date().toISOString().replaceAll(':', '-');
  writeFileSync(backup, original, { flag: 'wx' });
  // Preserve the existing inode because Caddy bind-mounts this file.
  writeFileSync(configFile, normalized.replace(existing, route));
  changed = true;
  console.log('Routing backup: ' + backup);
} else if (!normalized.includes('reverse_proxy congress:4173')) {
  throw Error('An existing congress route needs review before it can be updated.');
}
function caddy(command) {
  return spawnSync('docker', ['exec', 'aarea-caddy-1', 'caddy', command,
    '--config', '/etc/caddy/Caddyfile', '--adapter', 'caddyfile'], { stdio: 'inherit' }).status === 0;
}
if (!caddy('validate') || !caddy('reload')) {
  if (changed) {
    writeFileSync(configFile, original);
    caddy('reload');
  }
  throw Error('Congress routing was not activated; the original configuration was restored.');
}
console.log('Congress routing activated.');
