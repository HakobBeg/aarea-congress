import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { attendee, emailTypes, openStore, registration } from './store.mjs';
import { deliver, passImage } from './invitations.mjs';
import { loadConfig, secureEqual, sessionCookie, signedIn } from './security.mjs';
import { publicEventBaseUrl } from './paths.mjs';
import { usesLatinScript } from '../public/registration-script.mjs';

const methods = {
  '/api/register': ['POST'],
  '/api/check-in': ['POST', 'GET'],
  '/api/admin/session': ['POST', 'DELETE'],
  '/api/admin/registrations': ['GET'],
  '/api/admin/decision': ['POST'],
  '/api/admin/pass': ['GET']
};
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const fail = (status, message) => { throw Object.assign(new Error(message), { httpStatus: status }); };
const send = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
};

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') fail(415, 'Send a JSON request.');
  const limit = 16384;
  if (Number(req.headers['content-length']) > limit) fail(413, 'This request is too large.');
  let value;
  try {
    if ('body' in req && req.body !== undefined) {
      value = req.body;
      if (Buffer.byteLength(JSON.stringify(value)) > limit) fail(413, 'This request is too large.');
    } else {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > limit) fail(413, 'This request is too large.');
        chunks.push(chunk);
      }
      value = JSON.parse(Buffer.concat(chunks).toString());
    }
  } catch (error) {
    if (error.httpStatus) throw error;
    fail(400, 'Invalid JSON.');
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(400, 'Expected a JSON object.');
  return value;
}

function validate(input) {
  const field = (key, label, max) => {
    const value = typeof input[key] === 'string' ? input[key].trim().normalize('NFC') : '';
    if (!value || value.length > max || /[\u0000-\u001f\u007f]/u.test(value)) fail(400, `Enter a valid ${label} (up to ${max} characters).`);
    if (!usesLatinScript(value)) fail(400, `Please use Latin letters for the ${label}.`);
    return value;
  };
  const firstName = field('firstName', 'first name', 100);
  const lastName = field('lastName', 'last name', 100);
  const company = field('company', 'company', 160);
  const title = field('title', 'job title', 160);
  const email = field('email', 'email address', 254).toLowerCase();
  if (!/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/u.test(email)) fail(400, 'Enter a valid email address.');
  const kind = input.kind;
  if (kind !== 'member' && kind !== 'guest') fail(400, 'Select Member or Guest.');
  const invitedBy = kind === 'guest' ? field('invitedBy', 'inviter name', 200) : null;
  return { firstName, lastName, company, title, email, kind, invitedBy };
}

async function eventDetails(file) {
  const event = JSON.parse(await readFile(file || 'public/event.json', 'utf8'));
  if (typeof event.title !== 'string' || !event.title.trim()) throw Error('Event title is missing.');
  return event;
}

function requestSource(req, config, purpose) {
  const address = !config.local && process.env.VERCEL
    ? req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress
    : config.trustProxy
      ? req.headers['x-forwarded-for']?.split(',').at(-1)?.trim() || req.socket.remoteAddress
      : req.socket.remoteAddress;
  return createHmac('sha256', config.sessionSecret).update(purpose + '/' + String(address)).digest('hex');
}

export function createApi(store, config, { sendEmail, getEvent = () => eventDetails(config.eventFile) } = {}) {
  const snapshot = async () => ({
    ...await getEvent(), version: 3, publicOrigin: config.publicOrigin || null,
    publicBaseUrl: publicEventBaseUrl(config),
  });
  return async function handle(req, res, path = new URL(req.url, 'http://local').pathname) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const allowed = Object.hasOwn(methods, path) && methods[path];
      if (!allowed) fail(404, 'Route not found.');
      if (!allowed.includes(req.method)) {
        res.setHeader('Allow', allowed.join(', '));
        fail(405, 'Method not allowed.');
      }
      const origin = req.headers.origin;
      if (origin && origin !== (config.local ? 'http://' : 'https://') + req.headers.host) fail(403, 'This request came from another origin.');

      if (path === '/api/admin/session') {
        if (req.method === 'DELETE') {
          res.setHeader('Set-Cookie', sessionCookie(config, true));
          return send(res, 200, { signedIn: false });
        }
        const body = await readJson(req);
        if (!await store.allowAttempts(requestSource(req, config, 'login'), 12)) fail(429, 'Too many sign-in attempts. Try again in 15 minutes.');
        if (!secureEqual(body.password, config.adminPassword)) fail(401, 'Incorrect organizer password.');
        res.setHeader('Set-Cookie', sessionCookie(config));
        return send(res, 200, { signedIn: true });
      }

      if (path.startsWith('/api/admin/') && !signedIn(req.headers.cookie, config)) fail(401, 'Organizer sign-in required.');
      if (path === '/api/admin/registrations') {
        return send(res, 200, { registrations: (await store.list()).map(registration) });
      }
      if (path === '/api/admin/pass') {
        if (!config.local) fail(404, 'Route not found.');
        const id = new URL(req.url, 'http://local').searchParams.get('id');
        const row = uuid.test(id) && await store.byId(id);
        if (!row || row.status !== 'approved') fail(404, 'Approved pass not found.');
        res.writeHead(200, { 'Content-Type': 'image/png' });
        return res.end(await passImage(row.pass_token));
      }
      if (path === '/api/admin/decision') {
        const { id, action, type: requestedType } = await readJson(req);
        if (!uuid.test(id) || !['approve', 'decline', 'remind', 'retry_email'].includes(action)) fail(400, 'Invalid registration decision.');
        const type = action === 'retry_email' ? requestedType ?? 'approved' : { approve: 'approved', decline: 'declined', remind: 'reminder' }[action];
        if (!emailTypes.includes(type)) fail(400, 'Invalid email type.');
        const event = type === 'registered' ? undefined : await snapshot();
        let row;
        if (action === 'approve' || action === 'decline') row = await store.decide(id, action === 'approve', event);
        else row = await store.byId(id);
        if (!row) fail(404, 'Registration not found.');
        const requiredStatus = type === 'registered' ? 'pending' : type === 'declined' ? 'declined' : 'approved';
        if (row.status !== requiredStatus) fail(409, 'Registration already has a different status. Refresh the guest list.');
        if (type === 'reminder') {
          if (row.checked_in_at || !(Date.parse(event.startsAt) > Date.now())) fail(409, 'Reminders apply to approved guests before check-in and before the event starts.');
          if (action === 'remind') {
            await store.queueReminder(id, event);
            row = await store.byId(id);
          }
        }
        if (!row[type + '_status']) fail(409, 'This message has not been queued for this registration.');
        row = await deliver(store, id, type, config, sendEmail, event);
        return send(res, 200, { registration: registration(row), delivery: row[type + '_status'] });
      }
      if (path === '/api/check-in') {
        if (!secureEqual(req.headers.authorization, 'Bearer ' + config.scannerToken)) fail(401, 'Invalid scanner credential.');
        if (req.method === 'GET') return send(res, 200, { version: 1, passes: await store.scannerRoster() });
        const { token, requestId, scannedAt } = await readJson(req);
        if (typeof token !== 'string' || !token || token.length > 256 || (requestId != null && (typeof requestId !== 'string' || !uuid.test(requestId)))) fail(400, 'Invalid scan request.');
        let arrivedAt;
        if (scannedAt !== undefined) {
          if (!requestId || typeof scannedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(scannedAt)
              || !Number.isFinite(Date.parse(scannedAt))) fail(400, 'Invalid recorded scan time.');
          arrivedAt = new Date(Math.min(Date.parse(scannedAt), Date.now())).toISOString();
        }
        const scan = await store.checkIn(token, requestId || null, arrivedAt);
        if (!scan) fail(404, 'This pass is not valid for this event.');
        return send(res, 200, { status: scan.duplicate ? 'already_checked_in' : 'checked_in', attendee: attendee(scan.row), checkedInAt: scan.row.checked_in_at });
      }
      const form = validate(await readJson(req));
      if (!await store.allowAttempts(requestSource(req, config, 'register'), 60)) fail(429, 'Too many registration requests. Try again in 15 minutes.');
      const newId = await store.register(form, await snapshot());
      if (newId) await deliver(store, newId, 'registered', config, sendEmail);
      return send(res, 202, { status: 'received' });
    } catch (error) {
      const status = error.httpStatus || 500;
      if (!error.httpStatus) console.error('RSVP request failed (%s).', error.code || error.name);
      return send(res, status, { error: error.httpStatus ? error.message : 'The request could not be completed. Please try again.' });
    }
  };
}

let productionApi;
export function endpoint(path) {
  return async (req, res) => {
    try {
      if (!productionApi) {
        const config = loadConfig(process.env);
        productionApi = openStore(config).then(store => createApi(store, config)).catch(error => {
          productionApi = undefined;
          throw error;
        });
      }
      await (await productionApi)(req, res, path);
    } catch (error) {
      console.error('RSVP service initialization failed (%s).', error.code || error.name);
      res.setHeader('Cache-Control', 'no-store');
      send(res, 503, { error: 'Registration service is temporarily unavailable.' });
    }
  };
}
