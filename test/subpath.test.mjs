import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { createApi } from '../lib/api.mjs';
import { openStore } from '../lib/store.mjs';
import { loadConfig, sessionCookie } from '../lib/security.mjs';
import { sendInvitation } from '../lib/invitations.mjs';
import { normalizeBasePath } from '../lib/paths.mjs';
import { createWebHandler } from '../lib/web.mjs';

test('event URL keeps its subdirectory and scopes the organizer cookie', () => {
  const config = loadConfig({
    ADMIN_PASSWORD: 'test-admin', SCANNER_TOKEN: 'test-scanner', SESSION_SECRET: 'test-session',
    PUBLIC_EVENT_URL: 'https://aarea.am/congress/', BASE_PATH: '/congress',
  }, { sqlitePath: ':memory:' });
  assert.equal(config.publicOrigin, 'https://aarea.am');
  assert.equal(config.publicBaseUrl, 'https://aarea.am/congress/');
  assert.equal(config.basePath, '/congress');
  assert.match(sessionCookie(config), /Path=\/congress\/api\/admin;/);
  assert.match(sessionCookie(config, true), /Path=\/congress\/api\/admin;.*Max-Age=0/);
  for (const path of ['//example.com', '/../api', '/congress?x=1', '/%2e%2e']) {
    assert.throws(() => normalizeBasePath(path));
  }
  assert.throws(() => loadConfig({
    PUBLIC_EVENT_URL: 'https://aarea.am/other', BASE_PATH: '/congress',
  }, { sqlitePath: ':memory:' }), /same path/);
});

test('congress routes serve assets, keep staff login, send prefixed calendar links and check in a QR pass', async t => {
  const config = {
    local: true, basePath: '/congress', adminPassword: 'test-organizer', scannerToken: 'test-scanner',
    sessionSecret: 'test-session', emailFrom: 'test@example.test', emailKey: 'test-key',
    publicOrigin: 'https://aarea.am', publicBaseUrl: 'https://aarea.am/congress/',
    eventFile: fileURLToPath(new URL('../public/event.json', import.meta.url)),
  };
  const event = JSON.parse(await readFile(config.eventFile, 'utf8'));
  event.startsAt = new Date(Date.now() + 86400000).toISOString();
  const store = await openStore({ sqlitePath: ':memory:' });
  const messages = [];
  const api = createApi(store, config, {
    getEvent: async () => event,
    sendEmail: (row, conf) => sendInvitation(row, conf, async (_url, options) => {
      messages.push(JSON.parse(options.body));
      return Response.json({ id: randomUUID() });
    }),
  });
  const server = createServer(createWebHandler({
    publicRoot: fileURLToPath(new URL('../public/', import.meta.url)), config, api,
  }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await store.close();
  });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const base = origin + '/congress/';
  const request = (path, body, headers = {}, method = body === undefined ? 'GET' : 'POST') => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const redirect = await fetch(origin + '/congress?lang=hy', { redirect: 'manual' });
  assert.equal(redirect.status, 308);
  assert.equal(redirect.headers.get('location'), '/congress/?lang=hy');
  for (const path of ['/', '/api/admin/registrations', '/congress-other/', '/congress/../package.json', '/congress/%2Eenv']) {
    assert.equal((await fetch(origin + path)).status, 404, path);
  }
  for (const path of ['', 'admin/', 'admin/emails/']) {
    const page = await request(path);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('cache-control'), 'no-store');
    const html = await page.text();
    if (path === '') {
      const sponsors = html.match(/<div class="sponsors">([\s\S]*?)<aside id="programme"/)[1];
      const tiers = [...sponsors.matchAll(/<section\b[^>]*>([\s\S]*?)<\/section>/g)].map(([, tier]) => tier);
      assert.deepEqual(tiers.map(tier => tier.match(/<h2[^>]*>([^<]+)/)[1]), [
        'General Sponsor', 'General Partner', 'Official Partner', 'Key Partner', 'Strategic Partner',
      ]);
      assert.deepEqual(tiers.map(tier => [...tier.matchAll(/alt="([^"]+)"/g)].map(([, alt]) => alt)), [
        ['Ameriabank'], ['Toon Expo'], ['Կառուցապատողների միություն / Builders Association'],
        ['ALEX-R', 'ARGO Realty Company', 'Banali', 'RED Invest Group', 'Silver REA'], ['DEMAR', 'MERI MOVS'],
      ]);
      assert.match(html, /src="\.\/brand\/sponsors\/banali\.svg\?v=[a-f0-9]{16}" alt="Banali"/);
      assert.match(html, /id="invitation-artwork"[^>]+congress-invitation-en\.png/);
      assert.doesNotMatch(html, /class="invitation-collage"|class="invitation-inner"/);
      assert.match(html, /class="sponsors"[\s\S]*?<aside id="programme"/);
      assert.doesNotMatch(html, /id="show-program"|id="program-dialog"/);
      assert.match(html, /<canvas id="sticker"/);
    }
    for (const [, attr] of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
      const url = new URL(attr.replaceAll('&amp;', '&'), base + path);
      if (url.origin !== origin || !/\.(?:css|m?js|png|svg|webp|woff2)$/.test(url.pathname)) continue;
      assert.ok(url.pathname.startsWith('/congress/'), url.href);
      assert.match(url.searchParams.get('v'), /^[a-f0-9]{16}$/, url.href);
      const asset = await fetch(url);
      assert.equal(asset.status, 200, url.href);
      assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable', url.href);
      if (url.pathname.endsWith('registration.js')) {
        const source = await asset.text();
        for (const file of ['registration-receipt.mjs', 'registration-script.mjs', 'sticker-preview.js']) {
          const module = `${file}?v=${url.searchParams.get('v')}`;
          assert.ok(source.includes('./' + module));
          const dependency = await request(module);
          assert.equal(dependency.status, 200);
          assert.equal(dependency.headers.get('content-type'), 'text/javascript');
          assert.equal(dependency.headers.get('cache-control'), 'public, max-age=31536000, immutable');
        }
      }
    }
  }
  for (const [path, width, height] of [
    ['brand/congress-invitation-en.png', 1327, 724], ['brand/congress-invitation-hy.png', 1240, 800],
    ['brand/sponsors/banali.png', 365, 181], ['brand/sponsors/silver-rea.png', 494, 279],
    ['brand/sponsors/argo.png', 1010, 1280],
    ['brand/sponsors/meri-movs.png', 362, 299],
  ]) {
    const artwork = await request(path);
    assert.equal(artwork.status, 200);
    assert.equal(artwork.headers.get('content-type'), 'image/png');
    const bytes = Buffer.from(await artwork.arrayBuffer());
    assert.equal(bytes.readUInt32BE(16), width);
    assert.equal(bytes.readUInt32BE(20), height);
  }
  const adminRedirect = await fetch(base + 'admin?filter=pending', { redirect: 'manual' });
  assert.equal(adminRedirect.headers.get('location'), '/congress/admin/?filter=pending');
  assert.equal((await request('api/admin/registrations')).status, 401);
  assert.equal((await request('healthz')).status, 200);

  const form = {
    firstName: 'Ani', lastName: 'Test', email: 'congress@example.test', company: 'Test Realty',
    title: 'Agent', kind: 'guest', invitedBy: 'Test host',
  };
  assert.equal((await request('api/register', form)).status, 202);
  assert.doesNotMatch(messages[0].html, /api\/calendar|cid:event-pass/);
  assert.ok(messages[0].html.includes('Thank you for registering!'));
  const login = await request('api/admin/session', { password: config.adminPassword });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie');
  assert.match(cookie, /Path=\/congress\/api\/admin;/);
  const staff = { cookie: cookie.split(';')[0] };
  const { registrations } = await (await request('api/admin/registrations', undefined, staff)).json();
  assert.equal(registrations.length, 1);
  const approved = await request('api/admin/decision', { id: registrations[0].id, action: 'approve' }, staff);
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).delivery, 'sent');
  assert.ok(messages[1].attachments.some(item => item.filename === 'event-pass.png'));
  assert.ok(messages[1].html.includes('https://aarea.am/congress/api/calendar'));
  const row = await store.byId(registrations[0].id);
  const scanner = { authorization: 'Bearer ' + config.scannerToken };
  assert.equal((await request('api/check-in')).status, 401);
  const roster = await request('api/check-in', undefined, scanner);
  assert.equal(roster.status, 200);
  assert.equal(roster.headers.get('cache-control'), 'private, no-store');
  const { passes } = await roster.json();
  assert.equal(passes.length, 1);
  assert.equal(passes[0].firstName, form.firstName);
  assert.equal(passes[0].checkedInAt, null);
  const sample = await request('brand/sticker-sample-qr.png');
  assert.equal(sample.status, 200);
  assert.equal(sample.headers.get('content-type'), 'image/png');
  const sampleImage = PNG.sync.read(Buffer.from(await sample.arrayBuffer()));
  const sampleCode = jsQR(new Uint8ClampedArray(sampleImage.data), sampleImage.width, sampleImage.height)?.data;
  assert.equal(sampleCode, 'AAREA sticker preview: sample attendee identifier');
  assert.equal((await request('api/check-in', { token: sampleCode }, scanner)).status, 404);
  assert.equal((await request('api/check-in', { token: row.pass_token })).status, 401);
  const scannedAt = new Date(Date.now() - 60000).toISOString();
  const scan = await request('api/check-in', { token: row.pass_token, requestId: randomUUID(), scannedAt }, scanner);
  const arrival = await scan.json();
  assert.equal(arrival.status, 'checked_in');
  assert.equal(arrival.checkedInAt, scannedAt);
  const repeated = await request('api/check-in', { token: row.pass_token, requestId: randomUUID() }, scanner);
  const duplicate = await repeated.json();
  assert.equal(duplicate.status, 'already_checked_in');
  assert.equal(duplicate.checkedInAt, scannedAt);
  const refreshed = await (await request('api/check-in', undefined, scanner)).json();
  assert.equal(refreshed.passes[0].checkedInAt, scannedAt);
  const calendar = await request('api/calendar?lang=hy');
  assert.equal(calendar.status, 200);
  assert.match(calendar.headers.get('content-type'), /^text\/calendar/);
  assert.match(await calendar.text(), /DTSTART:20261222T150000Z\r\nDTEND:20261222T200000Z/);
  const preview = await (await request('api/email-preview?type=approved')).json();
  assert.ok(preview.html.includes('/congress/brand/logo-en.png'));
  assert.ok(preview.html.includes('/congress/api/calendar'));
  assert.ok(preview.html.includes('src="/congress/brand/business-evening.jpg"'));
  assert.doesNotMatch(preview.html, /cid:business-evening/);
  const reminder = await (await request('api/email-preview?type=reminder')).json();
  const receipt = await (await request('api/email-preview?type=registered')).json();
  const decline = await (await request('api/email-preview?type=declined')).json();
  for (const partner of ['ameriabank', 'toon-expo', 'builders-association', 'alex-r', 'argo',
    'banali', 'red-invest-group', 'silver-rea', 'demar', 'meri-movs']) {
    const path = `brand/email-icons/partner-${partner}.png`;
    for (const template of [preview, reminder, receipt, decline]) assert.ok(template.html.includes(`src="/congress/${path}"`));
    const logo = await request(path);
    assert.equal(logo.status, 200);
    assert.equal(logo.headers.get('content-type'), 'image/png');
  }
  const dressCodePhoto = await request('brand/business-evening.jpg');
  assert.equal(dressCodePhoto.status, 200);
  assert.equal(dressCodePhoto.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await dressCodePhoto.arrayBuffer()),
    await readFile(new URL('../public/brand/business-evening.jpg', import.meta.url)));
  const logout = await request('api/admin/session', undefined, staff, 'DELETE');
  assert.match(logout.headers.get('set-cookie'), /Path=\/congress\/api\/admin;.*Max-Age=0/);
});
