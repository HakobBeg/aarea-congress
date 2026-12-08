import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { appPath, normalizeBasePath } from './paths.mjs';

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
  return `${cookieName}=${token}; Path=${appPath(config.basePath || '', 'api/admin')}; HttpOnly; SameSite=Strict; Max-Age=${logout ? 0 : lifetime}${config.local ? '' : '; Secure'}`;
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
  let publicBaseUrl = null;
  let basePath = normalizeBasePath(env.BASE_PATH || '');
  if (publicUrl) {
    const url = new URL(publicUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error('Use an HTTPS public event URL without a query or fragment.');
    publicOrigin = url.origin;
    const urlPath = normalizeBasePath(url.pathname);
    if (env.BASE_PATH !== undefined && urlPath !== basePath) throw Error('PUBLIC_EVENT_URL must use the same path as BASE_PATH.');
    basePath = urlPath;
    publicBaseUrl = url.origin + appPath(basePath);
  }
  const hasSmtp = !!env.SMTP_HOST && !!env.SMTP_USER && !!env.SMTP_PASS;
  const emailTransport = env.MAIL_TRANSPORT || (hasSmtp ? 'smtp' : 'resend');
  if (!['smtp', 'resend'].includes(emailTransport)) throw Error('MAIL_TRANSPORT must be smtp or resend.');
  const smtpPort = Number(env.SMTP_PORT || 587);
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) throw Error('Use a valid SMTP_PORT.');
  const conf = {
    local, publicOrigin, publicBaseUrl, basePath, trustProxy: env.TRUST_PROXY === 'true',
    databaseUrl: env.DATABASE_URL, sqlitePath: local ? localOptions.sqlitePath : null,
    adminPassword: env.ADMIN_PASSWORD, scannerToken: env.SCANNER_TOKEN, sessionSecret: env.SESSION_SECRET,
    emailTransport, emailKey: env.RESEND_API_KEY, emailFrom: env.EMAIL_FROM || env.SMTP_FROM,
    smtp: { host: env.SMTP_HOST, port: smtpPort, user: env.SMTP_USER, pass: env.SMTP_PASS },
  };
  if (!conf.adminPassword || !conf.scannerToken || !conf.sessionSecret) throw Error('Missing staff credentials.');
  const hasEmail = !!conf.emailFrom && (emailTransport === 'smtp' ? hasSmtp : !!conf.emailKey);
  if (!local && (!conf.databaseUrl || !hasEmail)) throw Error('Missing production database or email settings.');
  if (!local && (conf.adminPassword.length < 12 || conf.scannerToken.length < 24 || conf.sessionSecret.length < 32)) {
    throw Error('Use at least 12 characters for ADMIN_PASSWORD, 24 for SCANNER_TOKEN, and 32 for SESSION_SECRET.');
  }
  if (secureEqual(conf.adminPassword, conf.scannerToken)) throw Error('Organizer and scanner credentials must be distinct.');
  return conf;
}
