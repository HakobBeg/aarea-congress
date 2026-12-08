// Keep the layout and its essential styles inline for email clients that strip the head.
const ink = '#19313c';
const blue = '#00526f';
const navy = '#194459';
const muted = '#526b75';
const rule = '#c6dde4';
const paper = '#eaf2f4';
const sans = "'Noto Sans Armenian','Noto Sans',Arial,sans-serif";
const host = {
  hy: 'Հայաստանի անշարժ գույքի գործակալությունների ասոցիացիա',
  en: 'Armenian Association of Real Estate Agencies'
};

const messages = {
  registered: {
    hy: 'Ձեր հայտը ստացվել է',
    en: 'Registration received',
    previewHy: 'Կազմակերպիչը կդիտարկի ձեր հայտը։',
    previewEn: 'Your request is awaiting review.',
    bodyHy: 'Շնորհակալություն գրանցվելու համար։ Կազմակերպիչը կդիտարկի ձեր հայտը։ Որոշման մասին կտեղեկացնենք էլեկտրոնային նամակով։ Հաստատվելու դեպքում կստանաք նաև ձեր անձնական QR անցագիրը։',
    bodyEn: 'Thank you for registering. The organizer will review your request and email you the decision. If approved, you’ll receive your personal QR entry pass.'
  },
  approved: {
    hy: 'Ձեր հայտը հաստատվել է',
    en: 'You’re on the guest list',
    previewHy: 'Ձեր անձնական QR անցագիրը կգտնեք այս նամակում։',
    previewEn: 'Your QR entry pass is inside.',
    bodyHy: 'Ուրախ ենք ձեզ հյուրընկալել։ Ձեր անձնական անցագիրը նախատեսված է մեկ հյուրի համար։',
    bodyEn: 'We look forward to welcoming you. This personal entry pass is valid for one guest.'
  },
  declined: {
    hy: 'Ձեր հայտը չի հաստատվել',
    en: 'Registration declined',
    previewHy: 'Կազմակերպիչը դիտարկել է ձեր մասնակցության հայտը։',
    previewEn: 'The organizer has reviewed your request.',
    bodyHy: 'Շնորհակալություն միջոցառման հանդեպ հետաքրքրության համար։ Կազմակերպիչը դիտարկել է ձեր հայտը։ Ցավոք, այս անգամ չենք կարող ձեզ տեղ առաջարկել։ Եթե միջոցառումը նախապես նշել եք ձեր օրացույցում, կարող եք հեռացնել այդ նշումը։',
    bodyEn: 'Thank you for your interest in the event. The organizer has reviewed your request. We’re unable to offer you a place this time. If you saved a tentative calendar entry, you can remove it.'
  },
  reminder: {
    hy: 'Հիշեցում միջոցառման մասին',
    en: 'A reminder for your evening',
    previewHy: 'Ձեր մասնակցությունը հաստատված է։ Անցագիրն ու երթուղին՝ ստորև։',
    previewEn: 'Your QR pass, start time and directions are inside.',
    bodyHy: 'Սպասում ենք ձեզ համաժողովին։ Կրկին ուղարկում ենք ձեր մուտքի անցագիրը, միջոցառման ժամը և հասցեն։',
    bodyEn: 'We look forward to seeing you at the conference. Your entry pass, the start time and directions are below.'
  }
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function safeLink(input) {
  if (!input) return '';
  try {
    const url = new URL(input);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function bilingual(hy, en, style = '') {
  return `<p lang="hy" style="margin:0;${style}">${escapeHtml(hy)}</p>
    <p lang="en" style="margin:5px 0 0;color:${muted};${style}">${escapeHtml(en)}</p>`;
}

function pairedLabel(hy, en) {
  return `<span lang="hy">${escapeHtml(hy)}</span> <span aria-hidden="true" style="color:${muted};">/</span> <span lang="en">${escapeHtml(en)}</span>`;
}

function sectionTitle(hy, en) {
  return `<h2 style="margin:0;color:${ink};font:700 19px/26px ${sans};">${pairedLabel(hy, en)}</h2>`;
}

function attendeeDetails(attendee) {
  const first = attendee.firstName || attendee.first_name || '';
  const last = attendee.lastName || attendee.last_name || '';
  const fullName = [first, last].filter(Boolean).join(' ');
  const work = [attendee.title, attendee.company].filter(Boolean).join(' · ');
  const isGuest = attendee.kind === 'guest';
  const inviter = attendee.invitedBy || attendee.invited_by;
  let attendance = '';
  if (isGuest) attendance = 'Հյուր / Guest';
  if (attendee.kind === 'member') attendance = 'Անդամ / Member';
  const invitation = (isGuest && inviter) ? `Հրավիրող / Invited by · ${inviter}` : '';
  return {first, fullName, work, attendance, invitation};
}

const table = 'role="presentation" border="0" cellpadding="0" cellspacing="0"';
function dateStamp(event) {
  const date = new Date(event.startsAt);
  if (!Number.isFinite(date.getTime())) return '';
  const options = {timeZone: event.timeZone || 'Asia/Yerevan'};
  const day = new Intl.DateTimeFormat('en', {...options, day: 'numeric'}).format(date);
  const month = lang => new Intl.DateTimeFormat(lang, {...options, month: 'short'}).format(date).replace(/\.$/, '').toLocaleUpperCase(lang);
  return `<td width="86" valign="top" align="right" style="width:86px;padding-left:10px;">
    <table ${table} width="76" bgcolor="${paper}" style="width:76px;background:${paper};border-bottom:3px solid ${rule};">
      <tr><td align="center" style="padding:9px 2px 0;font:700 10px/16px ${sans};letter-spacing:.04em;color:${navy};">${month('hy')} / ${month('en')}</td></tr>
      <tr><td align="center" style="padding:0 2px 6px;font:700 34px/40px ${sans};color:${navy};">${day}</td></tr>
    </table>
  </td>`;
}

function hero(copy, event) {
  const en = event.title || event.titleHy || '';
  const hy = event.titleHy || en;
  return `<tr><td class="inset hero" bgcolor="${navy}" style="background:${navy};padding:24px 34px 28px;color:#fff;">
    <table ${table} width="100%"><tr>
      <td valign="top" style="font:600 14px/21px ${sans};color:#ffffff;">
        <div lang="hy">${escapeHtml(hy)}</div>${en === hy ? '' : `<div lang="en" style="font-weight:400;color:${rule};">${escapeHtml(en)}</div>`}
      </td>
      ${dateStamp(event)}
    </tr></table>
    <h1 class="hero-type" lang="hy" style="margin:19px 0 0;color:#fff;font:700 33px/1.25 ${sans};letter-spacing:-.015em;overflow-wrap:anywhere;word-break:break-word;">${escapeHtml(copy.hy)}</h1>
    <p lang="en" style="margin:6px 0 0;color:${rule};font:600 22px/1.35 ${sans};">${escapeHtml(copy.en)}</p>
  </td></tr>`;
}

function greetings(copy, greetingHy, greetingEn) {
  return `<tr><td class="inset" style="padding:25px 34px 24px;">
    <div style="font-size:0;text-align:left;">
      <!--[if mso]><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td width="278" valign="top"><![endif]-->
      <div class="parallel-hy" lang="hy" style="display:inline-block;width:100%;max-width:278px;vertical-align:top;color:${ink};font:15px/23px ${sans};">
        <div style="padding:0 14px 12px 0;"><p style="margin:0 0 6px;font-weight:bold;">${escapeHtml(greetingHy)}</p><p style="margin:0;">${escapeHtml(copy.bodyHy)}</p></div>
      </div>
      <!--[if mso]></td><td width="278" valign="top"><![endif]-->
      <div class="parallel-en" lang="en" style="display:inline-block;width:100%;max-width:278px;vertical-align:top;color:${muted};font:15px/23px ${sans};">
        <p style="margin:0 0 6px;font-weight:bold;">${escapeHtml(greetingEn)}</p><p style="margin:0;">${escapeHtml(copy.bodyEn)}</p>
      </div>
      <!--[if mso]></td></tr></table><![endif]-->
    </div>
  </td></tr>`;
}

function attendeeCard(person, withPass, qrSrc) {
  const lines = [person.work, person.attendance, person.invitation].filter(Boolean);
  const title = withPass ? pairedLabel('Մուտքի անցագիր', 'Entry pass') : pairedLabel('Ձեր հայտը', 'Your registration');
  return `<tr><td class="inset" style="padding:${withPass ? '24px' : '0'} 34px ${withPass ? '0' : '22px'};">
    <table ${table} width="100%" bgcolor="${paper}" style="background:${paper};border-left:4px solid ${navy};">
      <tr><td class="pass-inset" style="padding:18px 20px 16px;">
        <div style="font-size:0;">
          <!--[if mso]><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td valign="middle"><![endif]-->
          <div class="ticket-info" style="display:inline-block;vertical-align:middle;width:100%;max-width:${withPass ? '335px' : '100%'};font:14px/21px ${sans};color:${muted};overflow-wrap:anywhere;word-break:break-word;">
            <h2 style="margin:0 0 10px;color:${navy};font:700 12px/18px ${sans};">${title}</h2>
            <p style="margin:0 0 5px;color:${ink};font:bold 22px/28px ${sans};">${escapeHtml(person.fullName)}</p>
            ${lines.map(line => `<p style="margin:3px 0;">${escapeHtml(line)}</p>`).join('')}
          </div>
          ${withPass ? `<!--[if mso]></td><td width="158" valign="middle"><![endif]-->
          <div class="ticket-code" style="display:inline-block;vertical-align:middle;width:100%;max-width:158px;padding:5px 0;">
            <img src="${escapeHtml(qrSrc)}" width="150" height="150" alt="Անձնական QR անցագիր / Personal entry QR code" style="display:block;width:150px;max-width:100%;height:auto;border:0;background:#fff;font:13px/18px ${sans};color:${ink};">
          </div>` : ''}
          <!--[if mso]></td></tr></table><![endif]-->
        </div>
      </td></tr>
      ${withPass ? `<tr><td class="pass-inset" style="padding:12px 20px;border-top:1px dashed ${rule};color:${ink};font:14px/21px ${sans};">
        ${bilingual('Մուտքի մոտ ներկայացրեք այս QR կոդը՝ գրանցելու ձեր ժամանումը և ստանալու անվանաքարտը։', 'Show this QR code at the entrance to check in and collect your name badge.')}
      </td></tr>` : ''}
    </table>
  </td></tr>`;
}

function mapDirections(maps, iconBase) {
  if (!maps.length) return '';
  const buttons = maps.map(({label, url, icon, color}) =>
    `<a href="${escapeHtml(url)}" style="display:inline-block;vertical-align:top;margin:0 5px 6px 0;padding:10px 12px;border:1px solid #dadce0;border-radius:6px;background:#ffffff;color:${color};font:700 14px/22px ${sans};text-decoration:none;white-space:nowrap;"><img src="${escapeHtml(iconBase + icon)}" width="22" height="22" alt="" style="width:22px;height:22px;vertical-align:middle;border:0;">&nbsp; ${label}</a>`
  ).join(' ');
  return `<p style="margin:9px 0 5px;font:700 14px/20px ${sans};">${pairedLabel('Բացել երթուղին', 'Get directions')}</p><div>${buttons}</div>`;
}

function factsRow(hyLabel, enLabel, hyValue, enValue, actions = '') {
  if (!hyValue && !enValue && !actions) return '';
  const hy = hyValue || enValue;
  const en = enValue || hyValue;
  return `<tr>
    <td class="facts-key" valign="top" width="22%" style="width:22%;border-top:1px solid ${rule};padding:13px 8px 13px 0;color:${muted};font:bold 12px/18px ${sans};">${pairedLabel(hyLabel, enLabel)}</td>
    <td class="facts-value" valign="top" style="border-top:1px solid ${rule};padding:13px 0;color:${ink};font:15px/22px ${sans};">
      ${hy === en ? `<p style="margin:0;">${escapeHtml(en)}</p>` : bilingual(hy, en)}
      ${actions}
    </td>
  </tr>`;
}

function eventFacts(event, directions) {
  const rows = [
    factsRow('Երբ', 'When', event.dateLabelHy, event.dateLabel),
    factsRow('Որտեղ', 'Where', event.venueHy, event.venue, directions)
  ].join('');
  return rows ? `<tr><td class="inset" style="padding:0 34px 20px;">
    ${sectionTitle('Միջոցառման մանրամասներ', 'Event details')}
    <table ${table} width="100%" style="margin-top:13px;table-layout:fixed;">${rows}</table>
  </td></tr>` : '';
}

function agendaItems(event) {
  if (!Array.isArray(event.agenda)) return [];
  return event.agenda.filter(item => item && (item.title || item.titleHy)).map(item => {
    const time = item.time || '';
    const timeHy = item.timeHy || time;
    const en = [item.title || item.titleHy, item.detail || item.detailHy].filter(Boolean).join(' · ');
    const hy = [item.titleHy || item.title, item.detailHy || item.detail].filter(Boolean).join(' · ');
    return {time, timeHy, en, hy};
  });
}

function program(event, agenda) {
  if (!agenda.length && !event.description && !event.descriptionHy) return '';
  const rows = agenda.map(({time, timeHy, en, hy}) => {
    return `<tr>
      <td class="time-cell" width="22%" valign="top" style="width:22%;border-top:1px solid ${rule};padding:12px 10px 12px 0;color:${navy};font:bold 15px/22px ${sans};">
        ${escapeHtml(timeHy)}${timeHy !== time ? `<br><span lang="en" style="color:${muted};font-size:12px;">${escapeHtml(time)}</span>` : ''}
      </td>
      <td valign="top" style="border-top:1px solid ${rule};padding:12px 0;color:${ink};font:14px/21px ${sans};">${bilingual(hy, en)}</td>
    </tr>`;
  }).join('');
  const content = rows ? `<table ${table} width="100%" style="margin-top:15px;table-layout:fixed;">${rows}</table>`
    : `<div style="margin-top:12px;color:${ink};font:15px/23px ${sans};">${bilingual(event.descriptionHy || event.description, event.description || event.descriptionHy)}</div>`;
  return `<tr><td class="inset" style="padding:0 34px 24px;">
    <table ${table} width="100%" bgcolor="${paper}" style="background:${paper};"><tr>
      <td class="agenda-inset" style="padding:18px 20px 7px;">
        ${sectionTitle('Միջոցառման ծրագիր', 'Event program')}${content}
      </td>
    </tr></table>
  </td></tr>`;
}

function calendarButton(url, label, primary) {
  if (!url) return '';
  const bg = primary ? blue : '#ffffff';
  const color = primary ? '#ffffff' : blue;
  return `<div class="calendar-action" style="display:inline-block;vertical-align:top;padding:0 8px 7px 0;">
    <table ${table}><tr><td align="center" bgcolor="${bg}" style="background:${bg};border:1px solid ${blue};border-radius:5px;mso-padding-alt:11px 16px;">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 16px;color:${color};font:bold 14px/20px ${sans};text-decoration:none;">${label}</a>
    </td></tr></table>
  </div>`;
}

function calendarSection(googleUrl, fileUrl, tentative) {
  const hy = tentative ? 'Մինչև հայտի հաստատումը կարող եք օրացույցում նախապես նշել ամսաթիվը։' : 'Պահպանեք միջոցառման ժամը և հասցեն ձեր օրացույցում։';
  const en = tentative ? 'You can hold the date tentatively while the organizer reviews your request.' : 'Save the event time and venue to your calendar.';
  const actions = [calendarButton(googleUrl, 'Google Calendar', true), calendarButton(fileUrl, 'Apple Calendar / Outlook (.ics)', !googleUrl)].join('');
  return `<tr><td class="inset" style="padding:0 34px 26px;color:${ink};">
    ${sectionTitle('Ավելացնել օրացույցին', 'Add to calendar')}
    <div style="margin:8px 0 13px;font:14px/21px ${sans};">${bilingual(hy, en)}</div>
    ${actions ? `<div style="font-size:0;">${actions}</div>` : ''}
    ${fileUrl ? '' : `<div style="margin:5px 0 0;color:${muted};font:13px/20px ${sans};">${bilingual('Apple Calendar-ում կամ Outlook-ում ավելացնելու համար բացեք կից .ics ֆայլը։', 'For Apple Calendar or Outlook, open the attached .ics file.')}</div>`}
  </td></tr>`;
}

/** Render one bilingual transactional message. Attendee content is HTML-escaped. */
export function renderEventEmail({type, attendee, event, googleCalendarUrl, calendarFileUrl, logoSrc = 'cid:association-mark', qrSrc = 'cid:event-pass', mapIconBase = 'cid:'}) {
  if (!Object.hasOwn(messages, type)) throw new TypeError('Unknown event email type.');
  const copy = messages[type];
  const person = attendeeDetails(attendee);
  const enTitle = event.title || event.titleHy;
  const hyTitle = event.titleHy || enTitle;
  const withPass = type === 'approved' || type === 'reminder';
  const canPlan = type !== 'declined';
  const maps = canPlan ? [
    {label: 'Google Maps', url: safeLink(event.directionsUrl), icon: 'google-maps.png', color: '#174ea6'},
    {label: 'Yandex Maps', url: safeLink(event.yandexDirectionsUrl), icon: 'yandex-maps.png', color: '#ad261b'}
  ].filter(({url}) => url) : [];
  const google = canPlan ? safeLink(googleCalendarUrl) : '';
  const calendar = canPlan ? safeLink(calendarFileUrl) : '';
  const greetingHy = person.first ? `Բարև, ${person.first}։` : 'Բարև։';
  const greetingEn = person.first ? `Hello ${person.first},` : 'Hello,';
  const subject = `${copy.hy} / ${copy.en} · ${enTitle}`;
  const agenda = agendaItems(event);
  const programLines = agenda.length
    ? agenda.flatMap(({time, timeHy, en, hy}) => [[timeHy, hy].filter(Boolean).join(' · '), [time, en].filter(Boolean).join(' · ')])
    : [event.descriptionHy, event.description].filter(Boolean);
  const text = [
    hyTitle, enTitle, '', copy.hy, copy.en, '', greetingHy, copy.bodyHy, '', greetingEn, copy.bodyEn,
    ...(type === 'declined' ? [] : ['', person.fullName, person.work, person.attendance, person.invitation].filter((line, index) => index === 0 || line)),
    ...(withPass ? ['', 'Մուտքի մոտ ներկայացրեք կից QR կոդը և ստացեք ձեր անվանաքարտը։', 'Show the attached QR code at the entrance to check in and collect your name badge.'] : []),
    '', 'Միջոցառման մանրամասներ / Event details', event.dateLabelHy, event.dateLabel, event.venueHy, event.venue,
    ...(maps.length ? ['Բացել երթուղին / Get directions', ...maps.map(({label, url}) => `${label} · ${url}`)] : []), ...programLines,
    ...(canPlan ? ['', 'Ավելացնել օրացույցին / Add to calendar',
      ...(type === 'registered' ? ['Մինչև հաստատումը օրացույցի նշումը նախնական է։', 'The calendar hold is tentative until you receive approval.'] : []),
      ...(google ? [`Google Calendar · ${google}`] : []),
      ...(calendar ? [`Apple Calendar / Outlook (.ics) · ${calendar}`] : ['Apple Calendar-ում կամ Outlook-ում ավելացնելու համար բացեք կից .ics ֆայլը։', 'For Apple Calendar or Outlook, open the attached .ics file.'])] : []),
    '', host.hy, host.en
  ].filter(line => line !== undefined && line !== null).join('\n');
  const html = `<!doctype html>
<html lang="hy" xmlns="http://www.w3.org/1999/xhtml"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(subject)}</title>
  <style>
    body,table,td{margin:0;padding:0}table{border-spacing:0}a{color:${blue}}
    body,td,p,div,h1,h2{overflow-wrap:anywhere}
    @media only screen and (max-width:570px){
      .outer{padding:10px 5px!important}.inset{padding-left:20px!important;padding-right:20px!important}
      .hero-type{font-size:30px!important}.parallel-hy,.parallel-en{max-width:100%!important}
      .ticket-info{max-width:100%!important}.ticket-code{padding-top:14px!important}
      .pass-inset,.agenda-inset{padding-left:14px!important;padding-right:14px!important}
      .facts-key,.facts-value{display:block;width:auto!important}
      .facts-key{padding-bottom:3px!important}.facts-value{border-top:0!important;padding-top:0!important}
      .time-cell{width:25%!important}
    }
  </style>
</head><body style="margin:0;padding:0;background:${paper};color:${ink};font:15px/23px ${sans};">
  <div aria-hidden="true" style="display:none!important;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(copy.previewHy)} &nbsp; ${escapeHtml(copy.previewEn)}</div>
  <table ${table} width="100%" bgcolor="${paper}"><tr><td class="outer" align="center" style="padding:25px 8px;background:${paper};">
  <!--[if mso]><table role="presentation" width="640" border="0" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
  <table ${table} width="100%" bgcolor="#ffffff" style="width:100%;max-width:640px;table-layout:fixed;text-align:left;background:#fff;border:1px solid ${rule};border-top:4px solid ${blue};color:${ink};overflow-wrap:anywhere;word-break:break-word;">
    <tr><td class="inset" style="padding:17px 34px;background:#fff;">
      <table ${table} width="100%" style="table-layout:fixed;"><tr>
        <td width="122" valign="middle" style="width:122px;"><img src="${escapeHtml(logoSrc)}" alt="${host.en}" width="104" height="55" style="display:block;width:104px;height:auto;max-width:100%;border:0;color:${blue};font:700 12px/17px ${sans};"></td>
        <td lang="hy" valign="middle" align="right" style="text-align:right;font:700 13px/20px ${sans};color:${navy};">${host.hy}</td>
      </tr></table>
    </td></tr>
    ${hero(copy, event)}
    ${withPass ? attendeeCard(person, true, qrSrc) : ''}
    ${greetings(copy, greetingHy, greetingEn)}
    ${type === 'registered' ? attendeeCard(person, false, qrSrc) : ''}
    ${eventFacts(event, mapDirections(maps, mapIconBase))}
    ${canPlan ? calendarSection(google, calendar, type === 'registered') : ''}
    ${program(event, agenda)}
  </table>
  <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table>
</body></html>`;
  return {subject, html, text, mapIcons: maps.map(({icon}) => icon)};
}
