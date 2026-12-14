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

// Early approval snapshots only contain a title and date, without the modern calendar fields.
async function legacyPass(row, saved) {
  const { title: event, dateLabel } = saved;
  const name = row.first_name;
  const png = await passImage(row.pass_token);
  let html = `<div style="max-width:480px;margin:auto;font:16px/1.6 Arial,sans-serif;color:#142e38">
    <p style="color:#00516d">Armenian Association of Real Estate Agencies</p>
    <h1 style="font-size:28px">${escapeHtml(event)}</h1>
    ${dateLabel ? '<div>' + escapeHtml(dateLabel) + '</div>' : ''}
    <p>Hello ${escapeHtml(name)},</p>
    <p>Your registration is approved. Show this personal QR code at the entrance to check in and collect your name badge.</p>
    <img alt="Your personal event check-in QR code" width="240" height="240" src="cid:event-pass">
  </div>`;
  let subject = 'Your pass for ' + event;
  let text = `Hello ${name},\n\nYour registration for ${event} is approved.\n${dateLabel || ''}\n\nShow the attached QR code at the entrance to check in and collect your name badge.`;
  if (saved.version === 2) {
    const greeting = 'Ողջույն, ' + name + '։';
    const instructions = 'Ձեր գրանցումը հաստատված է։ Մուտքի մոտ ներկայացրեք այս QR կոդը՝ մուտքը գրանցելու և ձեր անվանաքարտը ստանալու համար։';
    const armenian = `<section lang="hy" style="margin:24px 0;border-top:1px solid #d5e4e8">
      <h2>${escapeHtml(saved.titleHy || event)}</h2>
      ${saved.dateLabelHy ? '<div>' + escapeHtml(saved.dateLabelHy) + '</div>' : ''}
      <p>${escapeHtml(greeting)}</p><p>${instructions}</p></section>`;
    html = html.replace('    <img alt=', () => armenian + '\n    <img alt=');
    text += '\n\n' + [saved.titleHy || event, saved.dateLabelHy, greeting, instructions].filter(Boolean).join('\n');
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

  const withPass = type === 'approved' || type === 'reminder';
  const eventUrl = publicEventBaseUrl(event);
  const calendarUrl = withPass && eventUrl
    ? new URL('api/calendar?lang=en', eventUrl).href
    : undefined;
  const { subject, html, text, inlineIcons } = renderEventEmail({
    type, attendee: row, event,
    googleCalendarUrl: withPass ? googleCalendarUrl(event, 'en') : undefined,
    calendarFileUrl: calendarUrl
  });
  const attachments = [];
  if (withPass) {
    const png = await passImage(row.pass_token);
    attachments.push({ filename: 'event-pass.png', content: png.toString('base64'), content_type: 'image/png', content_id: 'event-pass' });
  }
  const brandDir = resolve(dirname(config.eventFile || 'public/event.json'), 'brand');
  const logo = await readFile(resolve(brandDir, 'logo-en.png'));
  attachments.push({ filename: 'aarea.png', content: logo.toString('base64'), content_type: 'image/png', content_id: 'association-mark' });
  if (type === 'approved') {
    const photo = await readFile(resolve(brandDir, 'business-evening.jpg'));
    attachments.push({filename: 'business-evening.jpg', content: photo.toString('base64'), content_type: 'image/jpeg', content_id: 'business-evening'});
  }
  for (const filename of inlineIcons) {
    const icon = await readFile(resolve(brandDir, 'email-icons', filename));
    attachments.push({ filename, content: icon.toString('base64'), content_type: 'image/png', content_id: filename });
  }
  if (withPass) {
    attachments.push({
      filename: 'aarea-event.ics', content_type: 'text/calendar; charset=UTF-8',
      content: Buffer.from(renderCalendar(event, 'en')).toString('base64')
    });
  }
  return { subject, html, text, attachments };
}

export async function sendInvitation(row, config, fetchEmail = fetch, sendSmtp = sendSmtpMessage) {
  const smtp = config.emailTransport === 'smtp';
  if (!smtp && !config.emailKey && !config.emailFrom && config.local) return 'preview';
  if (!config.emailFrom || (!smtp && !config.emailKey)) throw Error('Email settings are incomplete.');
  const type = row.message_type || 'approved';
  const cached = row.mail_payload ? JSON.parse(row.mail_payload) : null;
  // Unversioned requests can contain a withdrawn venue or the superseded receipt.
  // Recompose those once and freeze the exact provider body before making the request.
  const revision = row.rescheduledRevision;
  let body = cached?.version === 1 && cached.revision === revision ? cached.body : null;
  if (!body) {
    const original = cached?.version === 1 ? JSON.parse(cached.body) : cached;
    const payload = {
      from: original?.from ?? config.emailFrom,
      to: original?.to ?? [row.email],
      ...await compose(row, config)
    };
    body = JSON.stringify(payload);
    await row.savePayload?.({version: 1, revision, body});
  }
  const baseKey = type === 'approved' ? 'event-pass/' + row.id : 'event-' + type + '/' + row.id;
  const key = revision ? baseKey + '/revision-' + revision : baseKey;
  if (smtp) return sendSmtp(JSON.parse(body), config, key);
  const response = await fetchEmail('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + config.emailKey, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    signal: AbortSignal.timeout(12000), body
  });
  if (!response.ok || !(await response.json()).id) throw Error('Mail provider did not accept the message.');
  return 'sent';
}

// A separate persisted lease per attendee and template covers concurrent requests and function timeouts.
export async function deliver(store, id, type, config, send = sendInvitation, currentEvent) {
  const claim = await store.claimDelivery(id, type);
  if (!claim) return store.byId(id);
  claim.savePayload = payload => store.savePayload(id, type, claim.email_attempt, payload);
  let state;
  try {
    // Update outstanding mail for a rescheduled event, preserving the attendee's pass.
    if (currentEvent?.calendarRevision && type !== 'registered') {
      const saved = claim.email_event.startsWith('{') ? JSON.parse(claim.email_event) : {};
      if ((!saved.calendarUid || saved.calendarUid === currentEvent.calendarUid)
          && (saved.calendarRevision || 0) < currentEvent.calendarRevision) {
        claim.email_event = JSON.stringify(currentEvent);
        claim.rescheduledRevision = currentEvent.calendarRevision;
      }
    }
    state = await send(claim, config);
  } catch {
    state = 'failed';
    console.error('Email delivery failed (%s) for registration %s.', type, id);
  }
  return store.finishDelivery(id, type, claim.email_attempt, state);
}
