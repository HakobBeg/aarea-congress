import QRCode from 'qrcode';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { googleCalendarUrl, renderCalendar } from './calendar.mjs';
import { renderEventEmail } from './email-templates.mjs';
import { publicEventBaseUrl } from './paths.mjs';
import { sendSmtpMessage } from './smtp.mjs';

export function passImage(token) {
  return QRCode.toBuffer(token, { width: 480, margin: 4, errorCorrectionLevel: 'M', type: 'png' });
}

const escapeHtml = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

// Preserve the original provider payload when an approved pass predates the new templates.
async function legacyPass(row, saved) {
  const { title: event, dateLabel, venue } = saved;
  const details = [dateLabel, venue].filter(Boolean);
  const name = row.first_name;
  const png = await passImage(row.pass_token);
  let html = `<div style="max-width:480px;margin:auto;font:16px/1.6 Arial,sans-serif;color:#142e38">
    <p style="color:#00516d">Armenian Association of Real Estate Agencies</p>
    <h1 style="font-size:28px">${escapeHtml(event)}</h1>
    ${details.map(line => '<div>' + escapeHtml(line) + '</div>').join('')}
    <p>Hello ${escapeHtml(name)},</p>
    <p>Your registration is approved. Show this personal QR code at the entrance to check in and collect your name badge.</p>
    <img alt="Your personal event check-in QR code" width="240" height="240" src="cid:event-pass">
  </div>`;
  let subject = 'Your pass for ' + event;
  let text = `Hello ${name},\n\nYour registration for ${event} is approved.\n${details.join('\n')}\n\nShow the attached QR code at the entrance to check in and collect your name badge.`;
  if (saved.version === 2) {
    const hyDetails = [saved.dateLabelHy, saved.venueHy].filter(Boolean);
    const greeting = 'Ողջույն, ' + name + '։';
    const instructions = 'Ձեր գրանցումը հաստատված է։ Մուտքի մոտ ներկայացրեք այս QR կոդը՝ մուտքը գրանցելու և ձեր անվանաքարտը ստանալու համար։';
    const armenian = `<section lang="hy" style="margin:24px 0;border-top:1px solid #d5e4e8">
      <h2>${escapeHtml(saved.titleHy || event)}</h2>
      ${hyDetails.map(line => '<div>' + escapeHtml(line) + '</div>').join('')}
      <p>${escapeHtml(greeting)}</p><p>${instructions}</p></section>`;
    html = html.replace('    <img alt=', () => armenian + '\n    <img alt=');
    text += '\n\n' + [saved.titleHy || event, ...hyDetails, greeting, instructions].join('\n');
    subject = 'Ձեր մուտքի անցագիրը / Your pass · ' + event;
  }
  return { subject, html, text,
    attachments: [{ filename: 'event-pass.png', content: png.toString('base64'), content_type: 'image/png', content_id: 'event-pass' }]
  };
}

async function compose(row, config) {
  const type = row.message_type || 'approved';
  const event = row.email_event.startsWith('{') ? JSON.parse(row.email_event) : { title: row.email_event };
  if (type === 'approved' && !(event.version >= 3)) return legacyPass(row, event);

  const calendar = type !== 'declined';
  const tentative = type === 'registered';
  const eventUrl = publicEventBaseUrl(event);
  const calendarUrl = calendar && eventUrl
    ? new URL('api/calendar?lang=en' + (tentative ? '&tentative=1' : ''), eventUrl).href
    : undefined;
  const { subject, html, text, inlineIcons } = renderEventEmail({
    type, attendee: row, event,
    googleCalendarUrl: calendar ? googleCalendarUrl(event, 'en', tentative) : undefined,
    calendarFileUrl: calendarUrl
  });
  const attachments = [];
  if (type === 'approved' || type === 'reminder') {
    const png = await passImage(row.pass_token);
    attachments.push({ filename: 'event-pass.png', content: png.toString('base64'), content_type: 'image/png', content_id: 'event-pass' });
  }
  const brandDir = resolve(dirname(config.eventFile || 'public/event.json'), 'brand');
  const logo = await readFile(resolve(brandDir, 'logo-en.png'));
  attachments.push({ filename: 'aarea.png', content: logo.toString('base64'), content_type: 'image/png', content_id: 'association-mark' });
  for (const filename of inlineIcons) {
    const icon = await readFile(resolve(brandDir, 'email-icons', filename));
    attachments.push({ filename, content: icon.toString('base64'), content_type: 'image/png', content_id: filename });
  }
  if (calendar) {
    attachments.push({
      filename: 'aarea-event.ics', content_type: 'text/calendar; charset=UTF-8',
      content: Buffer.from(renderCalendar(event, 'en', tentative)).toString('base64')
    });
  }
  return { subject, html, text, attachments };
}

export async function sendInvitation(row, config, fetchEmail = fetch, sendSmtp = sendSmtpMessage) {
  const smtp = config.emailTransport === 'smtp';
  if (!smtp && !config.emailKey && !config.emailFrom && config.local) return 'preview';
  if (!config.emailFrom || (!smtp && !config.emailKey)) throw Error('Email settings are incomplete.');
  const type = row.message_type || 'approved';
  // Freeze the body before attempting delivery, including asset bytes and the verified sender.
  // This also reproduces the original request after a timeout or a later template change.
  let payload;
  if (row.mail_payload) payload = JSON.parse(row.mail_payload);
  else {
    payload = { from: config.emailFrom, to: [row.email], ...await compose(row, config) };
    if (row.savePayload) await row.savePayload(payload);
  }
  const key = type === 'approved' ? 'event-pass/' + row.id : 'event-' + type + '/' + row.id;
  if (smtp) return sendSmtp(payload, config, key);
  const response = await fetchEmail('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.emailKey, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    signal: AbortSignal.timeout(12000), body: JSON.stringify(payload)
  });
  if (!response.ok || !(await response.json()).id) throw Error('Mail provider did not accept the message.');
  return 'sent';
}

// A separate persisted lease per attendee and template covers concurrent requests and function timeouts.
export async function deliver(store, id, type, config, send = sendInvitation) {
  const claim = await store.claimDelivery(id, type);
  if (!claim) return store.byId(id);
  claim.savePayload = payload => store.savePayload(id, type, claim.email_attempt, payload);
  let state;
  try {
    state = await send(claim, config);
  } catch {
    state = 'failed';
    console.error('Email delivery failed (%s) for registration %s.', type, id);
  }
  return store.finishDelivery(id, type, claim.email_attempt, state);
}
