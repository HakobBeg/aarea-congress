import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const target = resolve(root, '.env.local');
if (existsSync(target)) {
  chmodSync(target, 0o600);
  console.log('Existing congress environment preserved.');
} else {
  const source = process.argv[2];
  if (!source) throw Error('Pass the existing AAREA backend environment file.');
  const settings = parseEnv(readFileSync(source, 'utf8'));
  for (const key of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) {
    if (!settings[key]) throw Error('Existing AAREA configuration is missing ' + key);
  }
  const values = {
    CONGRESS_POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    ADMIN_PASSWORD: randomBytes(24).toString('base64url'),
    SCANNER_TOKEN: randomBytes(32).toString('base64url'),
    SESSION_SECRET: randomBytes(32).toString('base64url'),
    MAIL_TRANSPORT: 'smtp',
    SMTP_HOST: settings.SMTP_HOST,
    SMTP_PORT: settings.SMTP_PORT || '587',
    SMTP_USER: settings.SMTP_USER,
    SMTP_PASS: settings.SMTP_PASS,
    SMTP_FROM: settings.SMTP_FROM,
    AAREA_DOCKER_NETWORK: 'aarea_default',
  };
  // Compose decodes quoted escapes; $$ preserves literal dollar signs.
  const quote = value => JSON.stringify(value.replaceAll('$', () => '$$'));
  const content = Object.entries(values).map(([key, value]) => key + '=' + quote(value)).join('\n') + '\n';
  writeFileSync(target, content, { mode: 0o600, flag: 'wx' });
  const privateDir = resolve(root, '.local');
  mkdirSync(privateDir, { recursive: true, mode: 0o700 });
  writeFileSync(resolve(privateDir, 'production-access.txt'), [
    'AAREA Congress',
    'Registration: https://aarea.am/congress/',
    'Organizer desk: https://aarea.am/congress/admin/',
    'Organizer password: ' + values.ADMIN_PASSWORD,
    '',
    'Scanner event address: https://aarea.am/congress',
    'Scanner token: ' + values.SCANNER_TOKEN,
    '',
    'Keep these credentials private. The organizer password is separate from the AAREA CMS login.',
  ].join('\n'), { mode: 0o600, flag: 'wx' });
  console.log('Congress environment created with existing AAREA SMTP settings and new event credentials.');
}
