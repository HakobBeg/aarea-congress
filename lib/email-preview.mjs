import { readFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { googleCalendarUrl } from './calendar.mjs';
import { renderEventEmail } from './email-templates.mjs';

const types = new Set(['registered', 'approved', 'declined', 'reminder']);
const attendee = {
  firstName: 'Անի', lastName: 'Սահակյան', company: 'Example Realty',
  title: 'Գործակալ', kind: 'guest', invitedBy: 'Արամ'
};

// Public samples never read the guest list or issue an admission credential.
export async function emailPreview(req, res, eventFile = 'public/event.json') {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.writeHead(405).end(JSON.stringify({error:'Use GET for template previews.'}));
    return;
  }
  const requestUrl = new URL(req.url, 'http://local');
  const type = requestUrl.searchParams.get('type') || 'approved';
  if (!types.has(type)) {
    res.writeHead(400).end(JSON.stringify({error:'Unknown email template.'}));
    return;
  }
  try {
    const event = JSON.parse(await readFile(eventFile, 'utf8'));
    const withPass = type === 'approved' || type === 'reminder';
    const previewOrigin = 'https://preview.invalid';
    const {subject, html, text} = renderEventEmail({
      type, event, attendee, iconBase: new URL('../brand/email-icons/', requestUrl).pathname,
      googleCalendarUrl: withPass ? googleCalendarUrl(event, 'en') : undefined,
      calendarFileUrl: withPass ? previewOrigin + '/api/calendar?lang=en' : undefined
    });
    let previewHtml = html.replace('</head>', '<link rel="stylesheet" href="/brand-type.css"></head>')
      .replaceAll('cid:association-mark', '/brand/logo-en.png')
      .replaceAll('cid:business-evening', new URL('../brand/business-evening.jpg', requestUrl).pathname)
      .replaceAll(previewOrigin, '');
    if (previewHtml.includes('cid:event-pass')) {
      const qr = await QRCode.toDataURL('AAREA email design sample', { width: 480, margin: 4, errorCorrectionLevel: 'M' });
      previewHtml = previewHtml.replaceAll('cid:event-pass', qr);
    }
    res.end(JSON.stringify({subject, html:previewHtml, text:text.replaceAll(previewOrigin, '')}));
  } catch (error) {
    console.error('Email preview unavailable (%s).', error.name);
    res.writeHead(500).end(JSON.stringify({error:'The email preview could not be rendered.'}));
  }
}
