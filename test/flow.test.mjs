import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { Pool } from 'pg';
import { createApi } from '../lib/api.mjs';
import { googleCalendarUrl } from '../lib/calendar.mjs';
import { openStore, registration } from '../lib/store.mjs';
import { deliver, sendInvitation } from '../lib/invitations.mjs';
import { loadConfig } from '../lib/security.mjs';

async function testDatabase(t, databaseUrl) {
  if (!databaseUrl) return openStore({ sqlitePath: ':memory:' });
  // A unique schema lets the same flow test both SQL engines without touching event data.
  const schema = 'rsvp_test_' + randomUUID().replaceAll('-', '');
  const pool = new Pool({ connectionString: databaseUrl });
  await pool.query('CREATE SCHEMA ' + schema);
  t.after(async () => {
    await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
    await pool.end();
  });
  const uri = new URL(databaseUrl);
  uri.searchParams.set('options', '-c search_path=' + schema);
  return openStore({ databaseUrl: uri.toString() });
}

const engines = [['SQLite', null]];
if (process.env.RSVP_TEST_DATABASE_URL) engines.push(['PostgreSQL', process.env.RSVP_TEST_DATABASE_URL]);

for (const [engine, databaseUrl] of engines) {
  test(`${engine}: registration, approval, email retry, QR scan, concurrent check-in`, async t => {
    const store = await testDatabase(t, databaseUrl);
    const config = {
      local: true, adminPassword: 'organizer-test', scannerToken: 'scanner-test', sessionSecret: 'test-secret',
      emailFrom: 'test@example.org', emailKey: 'test-mail', publicOrigin: 'https://event.example.org',
      eventFile: fileURLToPath(new URL('../public/event.json', import.meta.url))
    };
    const mail = [];
    const failNext = new Set(['registered','approved','declined','reminder']);
    const sendEmail = (row, conf) => sendInvitation(row, conf, async (url, init) => {
      assert.equal(url, 'https://api.resend.com/emails');
      mail.push({ type: row.message_type, idempotency: init.headers['Idempotency-Key'], payload: JSON.parse(init.body) });
      return failNext.delete(row.message_type) ? new Response(null, { status: 503 }) : Response.json({ id: randomUUID() });
    });
    const sent = type => mail.filter(message => message.type === type);
    const event = JSON.parse(await readFile(new URL('../public/event.json', import.meta.url), 'utf8'));
    event.startsAt = new Date(Date.now() + 86400000).toISOString();
    const api = createApi(store, config, { sendEmail, getEvent: async () => event });
    const server = createServer(api);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
      await new Promise(resolve => server.close(resolve));
      await store.close();
    });
    const base = 'http://127.0.0.1:' + server.address().port;
    const call = (path, body, headers = {}, method = body === undefined ? 'GET' : 'POST') => fetch(base + '/api/' + path, {
      method, headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body)
    });
    const form = { firstName: 'Անի', lastName: 'Սահակյան', email: 'Ani@Example.com', company: 'Ընկերություն', title: 'Տնօրեն', kind: 'guest' };
    assert.equal((await call('register', form)).status, 400);
    assert.equal((await call('register', { ...form, invitedBy: 'Արա' })).status, 202);
    assert.equal((await call('register', { ...form, firstName: 'Changed', email: 'ani@example.com', invitedBy: 'Another person' })).status, 202);
    assert.equal((await call('admin/registrations')).status, 401);
    assert.equal((await call('admin/session', { password: config.scannerToken })).status, 401);
    const login = await call('admin/session', { password: config.adminPassword });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    const staff = { cookie: cookie.split(';')[0] };
    const auth = { authorization: 'Bearer ' + config.scannerToken };
    const list = await (await call('admin/registrations', undefined, staff)).json();
    assert.equal(list.registrations.length, 1);
    const guest = list.registrations[0];
    assert.equal(guest.status, 'pending');
    assert.equal(guest.firstName, form.firstName);
    assert.equal(guest.invitedBy, 'Արա');
    const id = guest.id;
    assert.equal(guest.emails.registered.status, 'failed');
    assert.equal(guest.emails.reminder, null);
    assert.equal(sent('registered').length, 1);
    const retry = type => call('admin/decision', { id, action: 'retry_email', type }, staff);
    assert.equal((await (await retry('registered')).json()).delivery, 'sent');
    assert.deepEqual(sent('registered')[0], sent('registered')[1]);
    const receipt = sent('registered')[0].payload;
    const calendar = payload => Buffer.from(payload.attachments.find(item => item.filename.endsWith('.ics')).content, 'base64').toString();
    assert.match(calendar(receipt), /STATUS:TENTATIVE/);
    assert.match(receipt.html, /event.example.org\/api\/calendar/);
    assert.doesNotMatch(receipt.html, /cid:event-pass/);
    assert.equal((await call('admin/decision', {id, action:'remind'}, staff)).status, 409);
    assert.equal((await call('check-in', { token: id }, auth)).status, 404);
    assert.equal((await call('admin/decision', { id, action: 'approve' }, { ...staff, Origin: 'https://outside.example' })).status, 403);
    const approve = await (await call('admin/decision', { id, action: 'approve' }, staff)).json();
    assert.equal(approve.registration.status, 'approved');
    assert.equal(approve.delivery, 'failed');
    assert.equal((await call('admin/decision', { id, action: 'decline' }, staff)).status, 409);
    await Promise.all(Array.from({ length: 3 }, () => call('admin/decision', { id, action: 'retry_email' }, staff)));
    assert.equal(sent('approved').length, 2);
    assert.deepEqual(sent('approved')[0], sent('approved')[1]);
    const invitation = sent('approved')[1].payload;
    assert.match(invitation.html, /17 December/);
    assert.match(invitation.text, /Yerevan/);
    assert.match(calendar(invitation), /STATUS:CONFIRMED/);
    assert.match(invitation.html, /Երևան/);
    assert.equal(invitation.to[0], 'ani@example.com');
    const bytes = Buffer.from(invitation.attachments[0].content, 'base64');
    const remind = () => call('admin/decision', {id, action:'remind'}, staff);
    const futureStart = event.startsAt;
    event.startsAt = new Date(0).toISOString();
    assert.equal((await remind()).status, 409);
    event.startsAt = futureStart;
    assert.equal((await (await remind()).json()).delivery, 'failed');
    const originalVenue = event.venue;
    event.venue = 'Changed venue after first attempt';
    await Promise.all([retry('reminder'), remind(), retry('reminder')]);
    assert.equal(sent('reminder').length, 2);
    assert.deepEqual(sent('reminder')[0], sent('reminder')[1]);
    assert.match(sent('reminder')[0].payload.text, /O₂ Gardens/);
    assert.equal(sent('reminder')[0].payload.attachments.find(a => a.content_id === 'event-pass').content, bytes.toString('base64'));
    event.venue = originalVenue;
    assert.equal((await retry('registered')).status, 409);
    assert.equal((await (await remind()).json()).delivery, 'sent');
    const png = PNG.sync.read(bytes);
    const token = jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data;
    assert.match(token, /^aarea1\.[\w-]{43}$/);
    assert.equal((await call('admin/pass?id=' + id)).status, 401);
    const pass = await call('admin/pass?id=' + id, undefined, staff);
    assert.deepEqual(Buffer.from(await pass.arrayBuffer()), bytes);
    assert.equal((await call('check-in', { token })).status, 401);
    const scans = await Promise.all(Array.from({ length: 8 }, async () => {
      const requestId = randomUUID();
      const response = await call('check-in', { token, requestId }, auth);
      assert.equal(response.status, 200);
      return { requestId, ...await response.json() };
    }));
    assert.equal(scans.filter(scan => scan.status === 'already_checked_in').length, 7);
    const winner = scans.find(scan => scan.status === 'checked_in');
    assert.deepEqual(winner.attendee, { firstName: form.firstName, lastName: form.lastName, title: form.title, company: form.company });
    const replay = await (await call('check-in', { token, requestId: winner.requestId }, auth)).json();
    assert.equal(replay.status, 'checked_in');
    assert.equal(replay.checkedInAt, winner.checkedInAt);
    const after = (await (await call('admin/registrations', undefined, staff)).json()).registrations[0];
    assert.equal(after.emailStatus, 'sent');
    assert.equal(after.checkedInAt, winner.checkedInAt);
    assert.equal(after.emails.reminder.status, 'sent');
    assert.equal((await remind()).status, 409);
    assert.ok(!JSON.stringify(after).includes(token));
    assert.equal((await call('register', { ...form, kind: 'member', email: 'second@example.com', invitedBy: 'Stale field' })).status, 202);
    const second = (await (await call('admin/registrations', undefined, staff)).json()).registrations.find(row => row.email === 'second@example.com');
    assert.equal(second.invitedBy, null);
    const decline = await (await call('admin/decision', { id: second.id, action: 'decline' }, staff)).json();
    assert.equal(decline.registration.status, 'declined');
    assert.equal(decline.delivery, 'failed');
    assert.equal((await (await call('admin/decision', {id:second.id,action:'retry_email',type:'declined'}, staff)).json()).delivery,'sent');
    assert.deepEqual(sent('declined')[0], sent('declined')[1]);
    assert.deepEqual(sent('declined')[0].payload.attachments.map(a => a.content_id), ['association-mark']);
    const declined = sent('declined')[0].payload;
    assert.doesNotMatch(declined.html, /cid:event-pass|calendar\.google\.com|\/api\/calendar/);
    for (const type of ['registered', 'approved', 'reminder']) {
      const {html, text, attachments} = sent(type)[0].payload;
      const tentative = type === 'registered';
      const fileUrl = config.publicOrigin + '/api/calendar?lang=en' + (tentative ? '&tentative=1' : '');
      const buttons = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
      const found = new Set();
      for (const [label, url, icon] of [
        ['Google Maps', event.directionsUrl, 'google-maps.png'],
        ['Yandex Maps', event.yandexDirectionsUrl, 'yandex-maps.png'],
        ['Google Calendar', googleCalendarUrl(event, 'en', tentative), 'google-calendar.png'],
        ['Apple Calendar', fileUrl, 'apple-calendar.png'],
        ['Outlook', fileUrl, 'outlook.png']
      ]) {
        const iconSrc = `src="cid:${icon}"`;
        const button = buttons.find(([, , body]) => body.includes(iconSrc));
        assert.ok(button, `${type} HTML is missing the ${label} button`);
        assert.ok(!found.has(button), `${label} needs its own button`);
        found.add(button);
        const [, href, body] = button;
        assert.equal(href.replaceAll('&amp;', '&'), url);
        assert.ok(body.includes(label));
        const attachment = attachments.find(item => item.content_id === icon);
        assert.equal(attachment?.content_type, 'image/png');
        assert.match(attachment.content, /^iVBORw0KGgo/);
        assert.ok(text.includes(label) && text.includes(url), `${type} text is missing ${label}`);
        assert.ok(!declined.html.includes(iconSrc));
        assert.ok(!declined.html.includes(`href="${href}"`));
        assert.ok(!declined.text.includes(url));
      }
    }
    assert.equal((await call('admin/pass?id=' + second.id, undefined, staff)).status, 404);
    assert.equal((await call('admin/decision', { id: second.id, action: 'approve' }, staff)).status, 409);
  });
}

test('production refuses local credentials and database fallbacks', () => {
  const partial = { NODE_ENV: 'production', ADMIN_PASSWORD: 'private', SCANNER_TOKEN: 'scan', SESSION_SECRET: 'session' };
  assert.throws(() => loadConfig(partial, { sqlitePath: '/tmp/never-opened' }), /production database/);
  assert.throws(() => loadConfig({ ...partial, VERCEL: '1', NODE_ENV: 'development' }, { sqlitePath: ':memory:' }), /production database/);
});

test('historical approval retry preserves the original provider request, key, QR, and sent state', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'aarea-mail-migration-'));
  let store;
  t.after(async () => {
    if (store) await store.close();
    await rm(temp, { recursive: true, force: true });
  });
  const sqlitePath = join(temp, 'old.sqlite');
  await (await openStore({ sqlitePath })).close();
  const previous = new DatabaseSync(sqlitePath);
  previous.exec('DROP TABLE aarea_rsvp_mail');
  const snapshot = JSON.stringify({
    version:2, title:'Old party', titleHy:'Հին երեկո', dateLabel:'17 December', dateLabelHy:'Դեկտեմբերի 17', venue:'Yerevan', venueHy:'Երևան'
  });
  const approved = '00000000-0000-4000-a000-000000000001';
  const sent = '00000000-0000-4000-a000-000000000002';
  const insert = previous.prepare(`INSERT INTO aarea_rsvp
    (id,first_name,last_name,email,company,title,kind,status,created_at,pass_token,email_event,email_status)
    VALUES (?, 'Անի', 'Սահակյան', ?, 'Company', 'Director', 'member', 'approved', ?, ?, ?, ?)`);
  insert.run(approved, 'ani@example.test', new Date(0).toISOString(), 'aarea1.old-pass', snapshot, 'failed');
  insert.run(sent, 'other@example.test', new Date(0).toISOString(), 'aarea1.sent-pass', 'Old party', 'sent');
  const oldDecline = '00000000-0000-4000-a000-000000000003';
  previous.prepare(`INSERT INTO aarea_rsvp
    (id,first_name,last_name,email,company,title,kind,status,created_at)
    VALUES (?, 'Անի', 'Սահակյան', 'declined@example.test', 'AAREA', 'Director', 'member', 'declined', ?)`).run(oldDecline, new Date(0).toISOString());
  previous.close();
  store = await openStore({ sqlitePath });
  const legacy = registration(await store.byId(approved));
  assert.equal(legacy.emails.registered, null);
  assert.equal(legacy.emails.reminder, null);
  assert.equal(legacy.emails.approved.status, 'failed');
  const config = { emailKey:'fake', emailFrom:'organizer@example.test' };
  for (const approve of [true, false]) {
    const historical = registration(await store.decide(oldDecline, approve, {version:3,title:'Today'}));
    assert.equal(historical.status, 'declined');
    assert.deepEqual(historical.emails, {registered:null,approved:null,declined:null,reminder:null});
  }
  const calls = [];
  const sender = (row, conf) => sendInvitation(row, conf, async (_, request) => {
    calls.push({ key: request.headers['Idempotency-Key'], digest: createHash('sha256').update(request.body).digest('hex') });
    return Response.json({id: 'test'});
  });
  await deliver(store, approved, 'approved', config, sender);
  await deliver(store, sent, 'approved', config, sender);
  assert.deepEqual(calls, [{key:'event-pass/' + approved, digest:'5c59757b575918b47b82d2547e40eb0076b5da245bf91bc9926a07e115cf31cd'}]);
  assert.equal(registration(await store.byId(approved)).emails.approved.status, 'sent');
});
