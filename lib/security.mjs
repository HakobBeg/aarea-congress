import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function secureEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const digest = value => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

const cookieName = 'aarea_staff';
const lifetime = 8 * 60 * 60;
function signature(claim, config) {
  return createHmac('sha256', config.sessionSecret).update(config.adminPassword).update('\0').update(claim).digest('base64url');
}

export function sessionCookie(config, logout = false) {
  const claim = (Math.floor(Date.now() / 1000) + lifetime) + '.' + randomBytes(16).toString('hex');
  const token = logout ? '' : claim + '.' + signature(claim, config);
  return `${cookieName}=${token}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${logout ? 0 : lifetime}${config.local ? '' : '; Secure'}`;
}

export function signedIn(header, config) {
  const token = (header || '').split(';').map(item => item.trim()).find(item => item.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (!token) return false;
  const match = /^(\d{10})\.([0-9a-f]{32})\.([A-Za-z0-9_-]{43})$/.exec(token);
  return !!match && Number(match[1]) > Date.now() / 1000 && secureEqual(signature(match[1] + '.' + match[2], config), match[3]);
}

export function loadConfig(env, localOptions) {
  const local = !!localOptions && !env.VERCEL && env.NODE_ENV !== 'production';
  const host = env.VERCEL_ENV === 'production' ? env.VERCEL_PROJECT_PRODUCTION_URL || env.VERCEL_URL : env.VERCEL_URL;
  const publicUrl = env.PUBLIC_EVENT_URL || (env.VERCEL && host ? 'https://' + host : null);
  let publicOrigin = null;
  if (publicUrl) {
    const url = new URL(publicUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw Error('Use an HTTPS public event URL.');
    publicOrigin = url.origin;
  }
  const conf = {
    local, publicOrigin, databaseUrl: env.DATABASE_URL, sqlitePath: local ? localOptions.sqlitePath : null,
    adminPassword: env.ADMIN_PASSWORD, scannerToken: env.SCANNER_TOKEN, sessionSecret: env.SESSION_SECRET,
    emailKey: env.RESEND_API_KEY, emailFrom: env.EMAIL_FROM
  };
  if (!conf.adminPassword || !conf.scannerToken || !conf.sessionSecret) throw Error('Missing staff credentials.');
  if (!local && (!conf.databaseUrl || !conf.emailKey || !conf.emailFrom)) throw Error('Missing production database or email settings.');
  if (!local && (conf.adminPassword.length < 12 || conf.scannerToken.length < 24 || conf.sessionSecret.length < 32)) {
    throw Error('Use at least 12 characters for ADMIN_PASSWORD, 24 for SCANNER_TOKEN, and 32 for SESSION_SECRET.');
  }
  if (secureEqual(conf.adminPassword, conf.scannerToken)) throw Error('Organizer and scanner credentials must be distinct.');
  return conf;
}
