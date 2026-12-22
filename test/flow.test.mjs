import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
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
const receiptParagraphs = [
  'Ողջույն!',
  'Շնորհակալություն գրանցվելու համար։ Մենք արդեն աշխատում ենք Ձեր QR անցագրի վրա և կուղարկենք այն այս նույն հասցեով պատրաստ լինելուն պես։',
  'Hello!',
  'Thank you for registering! We are already preparing your QR pass and will send it to this same email address as soon as it is ready.'
];

const partners = [
  ['Ameriabank', 'partner-ameriabank.png'], ['Toon Expo', 'partner-toon-expo.png'],
  ['Կառուցապատողների միություն / Builders Association', 'partner-builders-association.png'],
  ['ALEX-R', 'partner-alex-r.png'], ['ARGO Realty Company', 'partner-argo.png'],
  ['Banali', 'partner-banali.png'], ['RED Invest Group', 'partner-red-invest-group.png'],
  ['Silver REA', 'partner-silver-rea.png'], ['DEMAR', 'partner-demar.png'], ['MERI MOVS', 'partner-meri-movs.png']
];
const partnerIcons = partners.map(([, filename]) => filename);
const partnerText = [
  'Գլխավոր հովանավոր / General Sponsor\nAmeriabank',
  'Գլխավոր գործընկեր / General Partner\nToon Expo',
  'Պաշտոնական գործընկեր / Official Partner\nԿառուցապատողների միություն / Builders Association',
  'Հիմնական գործընկերներ / Key Partner\nALEX-R · ARGO Realty Company · Banali · RED Invest Group · Silver REA',
  'Ստրատեգիական գործընկերներ / Strategic Partner\nDEMAR · MERI MOVS'
].join('\n\n');

async function checkPartnerPayload({html, text, attachments}) {
  assert.ok(text.includes(partnerText));
  const images = [...html.matchAll(/<img\b[^>]*\bsrc="cid:(partner-[^"]+)"[^>]*>/g)];
  assert.deepEqual(images.map(([, cid]) => cid), partnerIcons);
  const cids = [...html.matchAll(/src="cid:([^"]+)"/g)].map(([, cid]) => cid);
  assert.deepEqual(cids.sort(), attachments.map(item => item.content_id).filter(Boolean).sort());
  for (const [i, [name, filename]] of partners.entries()) {
    assert.ok(images[i][0].includes(`alt="${name}"`));
    const image = attachments.find(item => item.content_id === filename);
    assert.equal(image.filename, filename);
    assert.equal(image.content_type, 'image/png');
    const bytes = Buffer.from(image.content, 'base64');
    assert.deepEqual(bytes, await readFile(new URL('../public/brand/email-icons/' + filename, import.meta.url)));
    assert.ok(PNG.sync.read(bytes).width > 0);
  }
}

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
    const fixtureStart = new Date(Date.now() + 86400000);
    const fixtureEnd = new Date(fixtureStart.valueOf() + 5 * 60 * 60 * 1000);
    event.startsAt = fixtureStart.toISOString();
    event.endsAt = fixtureEnd.toISOString();
    const stamp = date => date.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
    const [start, end] = [fixtureStart, fixtureEnd].map(stamp);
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
    const form = { firstName: 'Ani', lastName: 'Sahakyan', email: 'Ani@Example.com', company: 'Société & Co. 24', title: 'Director', kind: 'guest' };
    assert.equal((await call('register', form)).status, 400);
    for (const key of ['firstName', 'lastName', 'company', 'title', 'email', 'invitedBy']) {
      const invalid = { ...form, invitedBy: 'Ara', [key]: key === 'email' ? 'Անի@example.com' : 'AniԱ' };
      const rejected = await call('register', invalid);
      assert.equal(rejected.status, 400);
      assert.match((await rejected.json()).error, /Latin letters/);
    }
    assert.equal((await call('register', { ...form, invitedBy: 'Ara' })).status, 202);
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
    assert.equal(guest.checkedInAt, null);
    assert.equal(guest.firstName, form.firstName);
    assert.equal(guest.invitedBy, 'Ara');
    const id = guest.id;
    assert.equal(guest.emails.registered.status, 'failed');
    assert.equal(guest.emails.reminder, null);
    assert.equal(sent('registered').length, 1);
    const retry = type => call('admin/decision', { id, action: 'retry_email', type }, staff);
    assert.equal((await (await retry('registered')).json()).delivery, 'sent');
    assert.deepEqual(sent('registered')[0], sent('registered')[1]);
    const receipt = sent('registered')[0].payload;
    const calendar = payload => Buffer.from(payload.attachments.find(item => item.filename.endsWith('.ics')).content, 'base64').toString();
    assert.equal(receipt.text, [...receiptParagraphs, partnerText].join('\n\n'));
    for (const paragraph of receiptParagraphs) assert.ok(receipt.html.includes(paragraph));
    assert.deepEqual(receipt.attachments.map(item => item.content_id), ['association-mark', ...partnerIcons]);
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
    assert.match(invitation.html, /22 December/);
    assert.ok(invitation.text.includes(event.dateLabel));
    assert.match(calendar(invitation), /STATUS:CONFIRMED/);
    assert.ok(invitation.html.includes(event.dateLabelHy));
    assert.equal(invitation.to[0], 'ani@example.com');
    const bytes = Buffer.from(invitation.attachments.find(item => item.content_id === 'event-pass').content, 'base64');
    const remind = () => call('admin/decision', {id, action:'remind'}, staff);
    const futureStart = event.startsAt;
    event.startsAt = new Date(0).toISOString();
    assert.equal((await remind()).status, 409);
    event.startsAt = futureStart;
    assert.equal((await (await remind()).json()).delivery, 'failed');
    const originalTitle = event.title;
    event.title = 'Changed title after first attempt';
    await Promise.all([retry('reminder'), remind(), retry('reminder')]);
    assert.equal(sent('reminder').length, 2);
    assert.deepEqual(sent('reminder')[0], sent('reminder')[1]);
    assert.ok(sent('reminder')[0].payload.text.includes(originalTitle));
    assert.equal(sent('reminder')[0].payload.attachments.find(a => a.content_id === 'event-pass').content, bytes.toString('base64'));
    event.title = originalTitle;
    assert.equal((await retry('registered')).status, 409);
    assert.equal((await (await remind()).json()).delivery, 'sent');
    const png = PNG.sync.read(bytes);
    const token = jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data;
    assert.match(token, /^aarea1\.[\w-]{43}$/);
    assert.equal((await call('admin/pass?id=' + id)).status, 401);
    const pass = await call('admin/pass?id=' + id, undefined, staff);
    assert.deepEqual(Buffer.from(await pass.arrayBuffer()), bytes);
    assert.equal((await call('check-in', { token })).status, 401);
    assert.equal((await call('check-in')).status, 401);
    assert.equal((await call('check-in', undefined, { Authorization: 'Bearer wrong' })).status, 401);
    const download = await call('check-in', undefined, auth);
    assert.equal(download.status, 200);
    assert.match(download.headers.get('cache-control'), /private, no-store/);
    const roster = await download.json();
    assert.deepEqual(roster, { version: 1, passes: [{
      passHash: createHash('sha256').update(token).digest('base64'),
      firstName: form.firstName, lastName: form.lastName, company: form.company, title: form.title, checkedInAt: null
    }] });
    assert.equal((await call('check-in', { token, scannedAt: new Date().toISOString() }, auth)).status, 400);
    assert.equal((await call('check-in', { token, requestId: randomUUID(), scannedAt: 'invalid' }, auth)).status, 400);
    const scanStartedAt = Date.now();
    const scans = await Promise.all(Array.from({ length: 8 }, async () => {
      const requestId = randomUUID();
      const response = await call('check-in', { token, requestId, checkedInAt: '2000-01-01T00:00:00.000Z' }, auth);
      assert.equal(response.status, 200);
      return { requestId, ...await response.json() };
    }));
    assert.equal(scans.filter(scan => scan.status === 'already_checked_in').length, 7);
    const winner = scans.find(scan => scan.status === 'checked_in');
    const refreshed = await (await call('check-in', undefined, auth)).json();
    assert.equal(refreshed.passes[0].checkedInAt, winner.checkedInAt);
    const firstArrival = new Date(winner.checkedInAt);
    assert.equal(firstArrival.toISOString(), winner.checkedInAt);
    assert.ok(firstArrival.getTime() >= scanStartedAt && firstArrival.getTime() <= Date.now());
    for (const scan of scans) assert.equal(scan.checkedInAt, winner.checkedInAt);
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
    assert.deepEqual(sent('declined')[0].payload.attachments.map(a => a.content_id), ['association-mark', ...partnerIcons]);
    const declined = sent('declined')[0].payload;
    assert.doesNotMatch(declined.html, /cid:event-pass|calendar\.google\.com|\/api\/calendar/);
    for (const type of ['registered', 'approved', 'reminder', 'declined']) {
      const {html, text, attachments} = sent(type)[0].payload;
      await checkPartnerPayload({html, text, attachments});
      if (type !== 'registered') {
        assert.ok(html.includes(event.venueHy) && text.includes(event.venue));
        for (const name of ['Բաբկեն Թունյան', 'Babken Tunyan', 'Մերի Մովսիսյան', 'Meri Movsisyan']) {
          assert.ok(html.includes(name) && text.includes(name), `${type} must include the speaker in both formats`);
        }
      }
      assert.equal(attachments.some(item => item.filename.endsWith('-maps.png')), type === 'approved' || type === 'reminder');
      for (const heading of ['Դրես կոդը՝ «բիզնես-երեկոյան»', '“Business Evening” Dress Code']) {
        assert.equal(html.includes(heading), type === 'approved');
        assert.equal(text.includes(heading), type === 'approved');
      }
      const photo = attachments.find(item => item.content_id === 'business-evening');
      assert.equal(html.includes('src="cid:business-evening"'), type === 'approved');
      assert.equal(Boolean(photo), type === 'approved');
      if (photo) {
        assert.equal(photo.filename, 'business-evening.jpg');
        assert.equal(photo.content_type, 'image/jpeg');
        assert.deepEqual(Buffer.from(photo.content, 'base64'),
          await readFile(new URL('../public/brand/business-evening.jpg', import.meta.url)));
      }
    }
    for (const type of ['approved', 'reminder']) {
      const {html, text, attachments} = sent(type)[0].payload;
      const pass = attachments.find(item => item.content_id === 'event-pass');
      assert.equal(pass.filename, 'event-pass.png');
      assert.equal(pass.content_type, 'image/png');
      assert.deepEqual(Buffer.from(pass.content, 'base64'), bytes);
      const qr = html.indexOf('src="cid:event-pass"');
      const instructions = html.indexOf('Show this QR code at the entrance');
      const greeting = html.indexOf('class="parallel-hy"');
      assert.ok(qr >= 0 && instructions > qr && greeting > instructions);
      const strip = html.slice(instructions, greeting);
      assert.deepEqual([...strip.matchAll(/src="cid:(partner-[^"]+)"/g)].map(([, cid]) => cid), partnerIcons);
      for (const detail of [
        'Arsen Avetisyan | Board Member, AAREA | RED Invest Group Founder & CEO',
        'Ara Jujukyan | Board Member, AAREA | Banali CEO'
      ]) {
        assert.ok(text.includes(detail));
        assert.ok(html.includes(detail.replaceAll('&', '&amp;')));
      }
      const fileUrl = config.publicOrigin + '/api/calendar?lang=en';
      const imported = calendar(sent(type)[0].payload).replaceAll('\r\n ', '');
      assert.ok(imported.includes('LOCATION:Dvin Stage\\, 40 Paronyan Street\\, Yerevan'));
      assert.ok(imported.includes(`\r\nDTSTART:${start}\r\nDTEND:${end}\r\n`));
      const buttons = [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
      const found = new Set();
      for (const [label, url, icon] of [
        ['Google Maps', event.directionsUrl, 'google-maps.png'],
        ['Yandex Maps', event.yandexDirectionsUrl, 'yandex-maps.png'],
        ['Google Calendar', googleCalendarUrl(event), 'google-calendar.png'],
        ['Apple Calendar', fileUrl, 'apple-calendar.png'],
        ['Outlook', fileUrl, 'outlook.png']
      ]) {
        const iconSrc = `src="cid:${icon}"`;
        const button = buttons.find(([, , body]) => body.includes(iconSrc));
        assert.ok(button, `${type} HTML is missing the ${label} button`);
        assert.ok(!found.has(button), `${label} needs its own button`);
        found.add(button);
        const [, href, body] = button;
        const destination = href.replaceAll('&amp;', '&');
        assert.equal(destination, url);
        if (label === 'Google Calendar') {
          assert.equal(new URL(destination).searchParams.get('dates'),
            `${start}/${end}`);
        }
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

test('an unversioned failed receipt is refreshed once, keeping its recipients, sender and idempotency key', async t => {
  const store = await openStore({sqlitePath: ':memory:'});
  t.after(() => store.close());
  const config = { emailKey: 'fake', emailFrom: 'new-sender@example.test' };
  const event = {version: 3, title: 'Conference', venue: 'Former venue'};
  const id = await store.register({
    firstName: 'Անի', lastName: 'Սահակյան', email: 'ani@example.test', company: 'AAREA', title: 'Director', kind: 'member', invitedBy: null
  }, event);
  const old = await store.claimDelivery(id, 'registered');
  const original = {
    from: 'original-sender@example.test', to: ['original-recipient@example.test'],
    subject: 'Old receipt', html: '<p>Former venue</p>', text: 'Old receipt text', attachments: []
  };
  await store.savePayload(id, 'registered', old.email_attempt, original);
  await store.finishDelivery(id, 'registered', old.email_attempt, 'failed');
  const calls = [];
  const sender = (row, conf) => sendInvitation(row, conf, async (_, request) => {
    calls.push({key: request.headers['Idempotency-Key'], body: request.body});
    return calls.length === 1 ? new Response(null, {status: 409}) : Response.json({id: 'test'});
  });
  const first = await deliver(store, id, 'registered', config, sender);
  assert.equal(registration(first).emails.registered.status, 'failed');
  assert.equal(calls[0].key, 'event-registered/' + id);
  const body = JSON.parse(calls[0].body);
  assert.equal(body.from, original.from);
  assert.deepEqual(body.to, original.to);
  assert.equal(body.text, [...receiptParagraphs, partnerText].join('\n\n'));
  assert.doesNotMatch(body.html, /Former venue|Old receipt/);
  assert.deepEqual(body.attachments.map(item => item.content_id), ['association-mark', ...partnerIcons]);
  // Even if assets become unavailable, this retry uses the saved, refreshed bytes.
  const second = await deliver(store, id, 'registered', {...config, eventFile: '/missing/event.json'}, sender);
  assert.equal(registration(second).emails.registered.status, 'sent');
  await deliver(store, id, 'registered', config, sender);
  assert.deepEqual(calls, [calls[0], calls[0]]);
});

test('a legacy approval omits its withdrawn venue and retains the original pass, key and sent state', async t => {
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
    calls.push({ key: request.headers['Idempotency-Key'], body: JSON.parse(request.body) });
    return Response.json({id: 'test'});
  });
  await deliver(store, approved, 'approved', config, sender);
  await deliver(store, sent, 'approved', config, sender);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].key, 'event-pass/' + approved);
  const body = calls[0].body;
  assert.deepEqual(body.to, ['ani@example.test']);
  assert.match(body.text, /17 December/);
  assert.doesNotMatch(body.text + body.html, /Yerevan|Երևան/);
  const png = PNG.sync.read(Buffer.from(body.attachments[0].content, 'base64'));
  assert.equal(jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data, 'aarea1.old-pass');
  assert.equal(registration(await store.byId(approved)).emails.approved.status, 'sent');
});

test('retrying an outstanding approval after rescheduling updates the details and preserves the pass', async t => {
  const store = await openStore({sqlitePath: ':memory:'});
  t.after(() => store.close());
  const config = {emailKey: 'test', emailFrom: 'organizer@example.test'};
  const event = { ...JSON.parse(await readFile(new URL('../public/event.json', import.meta.url))), version: 3 };
  const old = { ...event, calendarRevision: 0, startsAt: '2026-12-17T19:00:00+04:00', endsAt: undefined,
    dateLabel: '17 December 2026', dateLabelHy: 'Դեկտեմբերի 17', venueConfirmed: false };
  const id = await store.register({firstName: 'Ani', lastName: 'Example', email: 'ani@example.test',
    company: 'Example Realty', title: 'Agent', kind: 'member', invitedBy: null}, old);
  await store.decide(id, true, old);
  const attempts = [];
  const sender = (row, settings) => sendInvitation(row, settings, async (_, req) => {
    attempts.push({key: req.headers['Idempotency-Key'], body: JSON.parse(req.body)});
    return attempts.length < 3 ? new Response(null, {status:503}) : Response.json({id:'sent'});
  });
  await deliver(store, id, 'approved', config, sender, old);
  for (let i = 0; i < 3; i++) await deliver(store, id, 'approved', config, sender, event);
  assert.equal(attempts.length, 3);
  const [initial, updated, replay] = attempts;
  assert.match(initial.body.text, /17 December/);
  assert.notEqual(initial.key, updated.key);
  assert.deepEqual(replay, updated);
  assert.deepEqual(initial.body.to, updated.body.to);
  assert.equal(initial.body.attachments.find(a => a.content_id === 'event-pass').content,
    updated.body.attachments.find(a => a.content_id === 'event-pass').content);
  assert.ok(updated.body.text.includes(event.dateLabel) && updated.body.text.includes(event.venue));
  assert.doesNotMatch(updated.body.text, /17 December/);
});


for (const [engine, databaseUrl] of engines) {
  test(`${engine}: offline arrivals retain the original scan time and only approved guests are downloaded`, async t => {
    const store = await testDatabase(t, databaseUrl);
    t.after(() => store.close());
    const guest = { firstName: 'Sam', lastName: 'Test', title: 'Director', company: 'Test', kind: 'member', invitedBy: null };
    const id = await store.register({ ...guest, email: 'one@example.org' }, {});
    await store.register({ ...guest, email: 'pending@example.org' }, {});
    const declined = await store.register({ ...guest, email: 'declined@example.org' }, {});
    await store.decide(declined, false, {});
    await store.decide(id, true, {});
    const { pass_token: token } = await store.byId(id);
    const scannerToken = randomUUID();
    const server = createServer(createApi(store, { local: true, scannerToken }));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => server.close());
    const url = 'http://127.0.0.1:' + server.address().port + '/api/check-in';
    const headers = { authorization: 'Bearer ' + scannerToken, 'content-type': 'application/json' };
    const scannedAt = new Date(Date.now() - 600000).toISOString();
    const body = JSON.stringify({ token, requestId: randomUUID(), scannedAt });
    for (let i = 0; i < 2; i++) {
      const result = await (await fetch(url, { method: 'POST', headers, body })).json();
      assert.equal(result.status, 'checked_in');
      assert.equal(result.checkedInAt, scannedAt);
    }
    const roster = await (await fetch(url, { headers })).json();
    assert.equal(roster.passes.length, 1);
    assert.equal(roster.passes[0].checkedInAt, scannedAt);
  });
}
