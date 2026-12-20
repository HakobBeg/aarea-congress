import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('launching the dev entry from another directory still approves using the project event', { timeout: 15000 }, async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const fixture = await mkdtemp(join(tmpdir(), 'rsvp-dev-entry-'));
  let server;
  t.after(async () => {
    if (server && server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, 'exit');
      server.kill();
      await stopped;
    }
    await rm(fixture, { recursive: true, force: true });
  });
  await mkdir(join(fixture, 'public'));
  await Promise.all([
    cp(join(root, 'dev.mjs'), join(fixture, 'dev.mjs')),
    cp(join(root, 'lib'), join(fixture, 'lib'), { recursive: true }),
    cp(join(root, 'public/event.json'), join(fixture, 'public/event.json')),
    cp(join(root, 'public/registration-receipt.mjs'), join(fixture, 'public/registration-receipt.mjs')),
    cp(join(root, 'public/registration-script.mjs'), join(fixture, 'public/registration-script.mjs')),
    cp(join(root, 'public/brand/logo-en.png'), join(fixture, 'public/brand/logo-en.png')),
    cp(join(root, 'public/brand/business-evening.jpg'), join(fixture, 'public/brand/business-evening.jpg')),
    cp(join(root, 'public/brand/email-icons'), join(fixture, 'public/brand/email-icons'), { recursive: true }),
    symlink(join(root, 'node_modules'), join(fixture, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir')
  ]);
  server = spawn(process.execPath, [join(fixture, 'dev.mjs')], {
    cwd: tmpdir(), env: { PORT: '0', ADMIN_PASSWORD: 'dev-entry-test', PATH: process.env.PATH },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let base;
  for await (const chunk of server.stdout) {
    base = /http:\/\/127\.0\.0\.1:\d+/.exec(chunk.toString())?.[0];
    if (base) break;
  }
  assert.ok(base, 'dev server announced its local URL');
  const call = (path, data, cookie) => fetch(base + '/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', cookie: cookie || '' },
    body: data ? JSON.stringify(data) : undefined
  });
  const preview = await call('email-preview?type=registered');
  assert.equal(preview.status, 200);
  const receipt = await preview.json();
  assert.match(receipt.text, /^Ողջույն!\n\n/);
  assert.ok(receipt.html.includes('Hello!'));
  assert.doesNotMatch(receipt.html, /Example Realty|Անի|Google Calendar|Google Maps|Yandex Maps/);
  const approvedPreview = await call('email-preview?type=approved');
  assert.equal(approvedPreview.status, 200);
  const {html} = await approvedPreview.json();
  assert.match(html, /Google Calendar/);
  assert.ok(html.includes('src="/brand/business-evening.jpg"'));
  const dressCodePhoto = await fetch(base + '/brand/business-evening.jpg');
  assert.equal(dressCodePhoto.status, 200);
  assert.equal(dressCodePhoto.headers.get('content-type'), 'image/jpeg');
  const reminder = await (await call('email-preview?type=reminder')).json();
  const declined = await (await call('email-preview?type=declined')).json();
  const partnerImages = [
    'partner-ameriabank.png', 'partner-toon-expo.png', 'partner-builders-association.png',
    'partner-alex-r.png', 'partner-argo.png', 'partner-banali.png', 'partner-red-invest-group.png',
    'partner-silver-rea.png', 'partner-demar.png', 'partner-meri-movs.png'
  ];
  for (const icon of [...partnerImages, 'google-calendar.png', 'apple-calendar.png', 'outlook.png', 'google-maps.png', 'yandex-maps.png']) {
    const path = '/brand/email-icons/' + icon;
    assert.ok(html.includes(`src="${path}"`));
    assert.ok(reminder.html.includes(`src="${path}"`));
    if (icon.startsWith('partner-')) {
      assert.ok(receipt.html.includes(`src="${path}"`));
      assert.ok(declined.html.includes(`src="${path}"`));
    }
    const image = await fetch(base + path);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
  }
  const calendar = await call('calendar?lang=hy&tentative=1');
  assert.equal(calendar.status, 200);
  const calendarText = await calendar.text();
  assert.match(calendarText, /STATUS:TENTATIVE/);
  assert.match(calendarText, /\r\nLOCATION:Դվին Սթեյջ/);
  const request = await call('register', { firstName: 'Ani', lastName: 'Sahakyan', email: 'entry@example.test', company: 'AAREA', title: 'Director', kind: 'member' });
  assert.equal(request.status, 202);
  const auth = await call('admin/session', { password: 'dev-entry-test' });
  const cookie = auth.headers.get('set-cookie').split(';')[0];
  const { registrations } = await (await call('admin/registrations', undefined, cookie)).json();
  const approved = await call('admin/decision', { id: registrations[0].id, action: 'approve' }, cookie);
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).delivery, 'preview');
});
