import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../lib/security.mjs';
import { sendSmtpMessage } from '../lib/smtp.mjs';
import { deliver, sendInvitation } from '../lib/invitations.mjs';
import { openStore } from '../lib/store.mjs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';

test('production accepts the existing AAREA SMTP configuration without a Resend key', () => {
  const env = {
    NODE_ENV: 'production', DATABASE_URL: 'postgres://local.test/congress',
    ADMIN_PASSWORD: 'test-organizer-password', SCANNER_TOKEN: 'test-scanner-credential-long-enough',
    SESSION_SECRET: 'test-session-secret-long-enough-for-config',
    PUBLIC_EVENT_URL: 'https://aarea.am/congress', BASE_PATH: '/congress', MAIL_TRANSPORT: 'smtp',
    SMTP_HOST: 'mail.example.test', SMTP_PORT: '587', SMTP_USER: 'test-user', SMTP_PASS: 'test-password',
    SMTP_FROM: 'info@example.test',
  };
  const config = loadConfig(env);
  assert.equal(config.emailTransport, 'smtp');
  assert.equal(config.emailFrom, env.SMTP_FROM);
  assert.equal(config.smtp.port, 587);
  assert.throws(() => loadConfig({ ...env, SMTP_PASS: '' }), /production database or email/);
  assert.throws(() => loadConfig({ ...env, MAIL_TRANSPORT: 'resend' }), /production database or email/);
});

test('SMTP preserves bilingual content, inline QR images, calendar attachments and retry Message-ID', async () => {
  const messages = [];
  const config = {
    emailTransport: 'smtp', emailFrom: 'info@example.test',
    smtp: { host: 'mail.example.test', port: 587, user: 'test', pass: 'test' },
  };
  const payload = {
    from: config.emailFrom, to: ['attendee@example.test'], subject: 'Անցագիր / Event pass',
    html: '<p>Ձեր անցագիրը</p><img src="cid:event-pass">', text: 'Ձեր անցագիրը / Your event pass',
    attachments: [
      { filename: 'event-pass.png', content: Buffer.from('qr-image-bytes').toString('base64'), content_type: 'image/png', content_id: 'event-pass' },
      { filename: 'event.ics', content: Buffer.from('BEGIN:VCALENDAR\r\nEND:VCALENDAR').toString('base64'), content_type: 'text/calendar; charset=UTF-8' },
    ],
  };
  let options;
  const factory = settings => {
    options = settings;
    return { sendMail: async message => { messages.push(message); return { accepted: payload.to, rejected: [] }; } };
  };
  const smtp = (body, conf, key) => sendSmtpMessage(body, conf, key, factory);
  const row = {
    id: 'test-recipient', message_type: 'approved',
    mail_payload: JSON.stringify({ version: 1, body: JSON.stringify(payload) }),
  };
  const noHttp = () => { throw Error('SMTP must not call Resend'); };
  assert.equal(await sendInvitation(row, config, noHttp, smtp), 'sent');
  assert.equal(await sendInvitation(row, config, noHttp, smtp), 'sent');
  assert.equal(options.requireTLS, true);
  assert.equal(messages[0].html, payload.html);
  assert.equal(messages[0].attachments[0].cid, 'event-pass');
  assert.equal(messages[0].attachments[0].content.toString(), 'qr-image-bytes');
  assert.equal(messages[0].attachments[1].contentType, 'text/calendar; charset=UTF-8');
  assert.equal(messages[0].messageId, messages[1].messageId);
  const refused = { ...config };
  await assert.rejects(sendSmtpMessage(payload, refused, 'rejected', () => ({
    sendMail: async () => ({ accepted: [], rejected: payload.to }),
  })), /did not accept/);
});

test('SMTP retries after rescheduling retain the pass and sender while updating the congress date and links', async t => {
  const store = await openStore({ sqlitePath: ':memory:' });
  t.after(() => store.close());
  const eventFile = fileURLToPath(new URL('../public/event.json', import.meta.url));
  const current = {
    ...JSON.parse(await readFile(eventFile, 'utf8')), version: 3,
    publicOrigin: 'https://aarea.am', publicBaseUrl: 'https://aarea.am/congress/',
  };
  const old = { ...current, calendarRevision: 0, startsAt: '2026-12-17T19:00:00+04:00', endsAt: undefined,
    dateLabel: '17 December 2026', dateLabelHy: 'Դեկտեմբերի 17',
    venue: 'Dvin, 40 Paronyan Street, Yerevan',
    directionsUrl: 'https://www.google.com/maps/dir/?api=1&destination=Seven+Visions+Resort',
    yandexDirectionsUrl: 'https://yandex.com/maps/org/seven_visions_resort_and_places_the_dvin/188160876591/' };
  const config = { emailTransport: 'smtp', emailFrom: 'evetns@aarea.am', eventFile };
  const id = await store.register({ firstName: 'Ani', lastName: 'Test', company: 'Test', title: 'Agent',
    email: 'qa@example.test', kind: 'member', invitedBy: null }, old);
  await store.decide(id, true, old);
  const attempts = [];
  const send = (row, conf) => sendInvitation(row, conf, () => { throw Error('SMTP must not call Resend'); },
    async (payload, _conf, key) => {
      attempts.push({ key, payload });
      if (attempts.length < 3) throw Error('Simulated SMTP failure');
      return 'sent';
    });
  await deliver(store, id, 'approved', config, send, old);
  await deliver(store, id, 'approved', config, send, current);
  await deliver(store, id, 'approved', config, send, current);
  await deliver(store, id, 'approved', config, send, current);
  assert.equal(attempts.length, 3);
  assert.notEqual(attempts[0].key, attempts[1].key);
  assert.deepEqual(attempts[1], attempts[2]);
  assert.equal(attempts[0].payload.attachments[0].content, attempts[1].payload.attachments[0].content);
  const updated = attempts[1].payload;
  assert.equal(updated.from, 'evetns@aarea.am');
  assert.ok(updated.text.includes(current.dateLabel));
  assert.ok(updated.text.includes(current.venue));
  assert.ok(updated.text.includes(current.directionsUrl));
  assert.ok(updated.text.includes(current.yandexDirectionsUrl));
  assert.doesNotMatch(updated.html, /Seven\+Visions|188160876591/);
  assert.ok(updated.html.includes('https://aarea.am/congress/api/calendar'));
  assert.doesNotMatch(updated.text, /17 December/);
});

test('the actual SMTP approval message embeds the dress-code photo, partner logos and a scannable QR', async () => {
  const eventUrl = new URL('../public/event.json', import.meta.url);
  const event = JSON.parse(await readFile(eventUrl, 'utf8'));
  const config = {
    emailTransport: 'smtp', emailFrom: 'events@example.test', eventFile: fileURLToPath(eventUrl),
    smtp: { host: 'smtp.example.test', port: 587, user: 'test', pass: 'unused' },
  };
  const row = {
    id: 'approval-mime-test', email: 'attendee@example.test', first_name: 'Test', last_name: 'Guest',
    message_type: 'approved', pass_token: 'aarea1.approval-mime-test-pass',
    email_event: JSON.stringify({ ...event, version: 3, publicBaseUrl: 'https://aarea.am/congress/' }),
  };
  const sink = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  const partners = ['ameriabank', 'toon-expo', 'builders-association', 'alex-r', 'argo',
    'banali', 'red-invest-group', 'silver-rea', 'demar', 'meri-movs'];
  let raw;
  const send = (payload, conf, key) => sendSmtpMessage(payload, conf, key, () => ({
    sendMail: async options => {
      const { html, text } = options;
      const detailsAt = html.indexOf('Event details');
      const photoAt = html.indexOf('src="cid:business-evening"');
      assert.ok(detailsAt >= 0 && detailsAt < photoAt && photoAt < html.indexOf('Add to calendar'));
      assert.match(html, /src="cid:event-pass"/);
      assert.match(html, /src="cid:event-pass"[\s\S]*General Sponsor[\s\S]*Strategic Partner[\s\S]*class="parallel-hy"/);
      assert.deepEqual([...html.matchAll(/src="cid:partner-([^"]+)\.png"/g)].map(match => match[1]), partners);
      assert.ok(text.includes('“Business Evening” Dress Code'));
      assert.ok(text.includes('Meri Movsisyan') && html.includes('Մերի Մովսիսյան'));
      assert.ok(text.includes('22:00'));
      raw = (await sink.sendMail(options)).message.toString('utf8');
      return { accepted: [row.email], rejected: [] };
    },
  }));
  assert.equal(await sendInvitation(row, config, () => { throw Error('Unexpected HTTP delivery'); }, send), 'sent');
  assert.match(raw, /Content-Type: multipart\/related/i);
  const parts = raw.split(/\r\n--[^\r\n]+\r\n/);
  const inline = (id, mime) => {
    const part = parts.find(value => value.includes(`Content-ID: <${id}>`));
    assert.ok(part, `missing inline ${id}`);
    const split = part.indexOf('\r\n\r\n');
    assert.ok(split > 0);
    const headers = part.slice(0, split);
    assert.ok(headers.includes(`Content-Type: ${mime}`));
    assert.match(headers, /Content-Disposition: inline/i);
    return Buffer.from(part.slice(split + 4), 'base64');
  };
  assert.deepEqual(inline('business-evening', 'image/jpeg'),
    await readFile(new URL('../public/brand/business-evening.jpg', import.meta.url)));
  for (const partner of partners) {
    const filename = `partner-${partner}.png`;
    assert.deepEqual(inline(filename, 'image/png'),
      await readFile(new URL(`../public/brand/email-icons/${filename}`, import.meta.url)));
  }
  const qr = PNG.sync.read(inline('event-pass', 'image/png'));
  assert.equal(jsQR(new Uint8ClampedArray(qr.data), qr.width, qr.height)?.data, row.pass_token);
  assert.match(raw, /Content-Type: text\/calendar/);
});
