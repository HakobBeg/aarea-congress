import { registrationReceiptCard, registrationReceiptText } from '../public/registration-receipt.mjs';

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

const dressCode = {
  hy: 'Դրես կոդը՝ «բիզնես-երեկոյան»',
  en: '“Business Evening” Dress Code'
};

const featuredPartners = [
  {hy: 'Գլխավոր հովանավոր', en: 'General Sponsor', group: 'main', logos: [
    {label: 'Ameriabank', icon: 'partner-ameriabank.png', width: 278}
  ]},
  {hy: 'Գլխավոր գործընկեր', en: 'General Partner', group: 'toon', logos: [
    {label: 'Toon Expo', icon: 'partner-toon-expo.png', width: 141}
  ]},
  {hy: 'Պաշտոնական գործընկեր', en: 'Official Partner', group: 'builders', logos: [
    {label: 'Կառուցապատողների միություն / Builders Association', icon: 'partner-builders-association.png', width: 196}
  ]}
];

// Columns compensate for the different padding in the original logo files.
const partnerGroups = [
  {hy: 'Հիմնական գործընկերներ', en: 'Key Partner', group: 'key', column: 64, logos: [
    {label: 'ALEX-R', icon: 'partner-alex-r.png', width: 80, column: 20, mobile: 'compact'},
    {label: 'ARGO Realty Company', icon: 'partner-argo.png', width: 80, column: 18, mobile: 'compact'},
    {label: 'Banali', icon: 'partner-banali.png', width: 92, column: 24, mobile: 'wide'},
    {label: 'Red Invest Group', icon: 'partner-red-invest-group.png', width: 80, column: 20, mobile: 'half'},
    {label: 'Silver REA', icon: 'partner-silver-rea.png', width: 74, column: 18, mobile: 'half'}
  ]},
  {hy: 'Ստրատեգիական գործընկերներ', en: 'Strategic Partner', group: 'strategic', column: 36, logos: [
    {label: 'DEMAR', icon: 'partner-demar.png', width: 87, column: 55, mobile: 'full'},
    {label: 'MERI MOVS', icon: 'partner-meri-movs.png', width: 92, column: 45, mobile: 'full'}
  ]}
];
const partnerTiers = [...featuredPartners, ...partnerGroups];
const partnerIcons = partnerTiers.flatMap(tier => tier.logos.map(logo => logo.icon));
const partnerText = partnerTiers.map(({hy, en, logos}) =>
  `${hy} / ${en}\n${logos.map(logo => logo.label).join(' · ')}`
).join('\n\n');

const messages = {
  registered: {
    hy: 'Ձեր հայտը ստացվել է',
    en: 'Registration received'
  },
  approved: {
    hy: 'Բարի Գալուստ AAREA-Համաժողով և Ռիելթորական Մեգափարթի։',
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
    previewHy: 'Ձեր մասնակցությունը հաստատված է։ Ձեր QR անցագիրը կցված է։',
    previewEn: 'Your QR pass and the event start time are inside.',
    bodyHy: 'Սպասում ենք ձեզ համաժողովին։ Կրկին ուղարկում ենք ձեր մուտքի անցագիրը և հիշեցնում միջոցառման ժամը։',
    bodyEn: 'We look forward to seeing you at the conference. Your entry pass and the event start time are below.'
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

function attendeeCard(person, qrSrc) {
  const lines = [person.work, person.attendance, person.invitation].filter(Boolean);
  return `<tr><td class="inset" style="padding:24px 34px 0;">
    <table ${table} width="100%" bgcolor="${paper}" style="background:${paper};border-left:4px solid ${navy};">
      <tr><td class="pass-inset" style="padding:18px 20px 16px;">
        <div style="font-size:0;">
          <!--[if mso]><table role="presentation" width="100%" border="0" cellpadding="0" cellspacing="0"><tr><td valign="middle"><![endif]-->
          <div class="ticket-info" style="display:inline-block;vertical-align:middle;width:100%;max-width:335px;font:14px/21px ${sans};color:${muted};overflow-wrap:anywhere;word-break:break-word;">
            <h2 style="margin:0 0 10px;color:${navy};font:700 12px/18px ${sans};">${pairedLabel('Մուտքի անցագիր', 'Entry pass')}</h2>
            <p style="margin:0 0 5px;color:${ink};font:bold 22px/28px ${sans};">${escapeHtml(person.fullName)}</p>
            ${lines.map(line => `<p style="margin:3px 0;">${escapeHtml(line)}</p>`).join('')}
          </div>
          <!--[if mso]></td><td width="158" valign="middle"><![endif]-->
          <div class="ticket-code" style="display:inline-block;vertical-align:middle;width:100%;max-width:158px;padding:5px 0;">
            <img src="${escapeHtml(qrSrc)}" width="150" height="150" alt="Անձնական QR անցագիր / Personal entry QR code" style="display:block;width:150px;max-width:100%;height:auto;border:0;background:#fff;font:13px/18px ${sans};color:${ink};">
          </div>
          <!--[if mso]></td></tr></table><![endif]-->
        </div>
      </td></tr>
      <tr><td class="pass-inset" style="padding:12px 20px;border-top:1px dashed ${rule};color:${ink};font:14px/21px ${sans};">
        ${bilingual('Մուտքի մոտ ներկայացրեք այս QR կոդը՝ գրանցելու ձեր ժամանումը և ստանալու անվանաքարտը։', 'Show this QR code at the entrance to check in and collect your name badge.')}
      </td></tr>
    </table>
  </td></tr>`;
}

function partnerLogos(iconBase) {
  const label = ({hy, en}) => `<span lang="hy">${escapeHtml(hy)}</span><br><span lang="en" style="color:${muted};font-size:12px;font-weight:600;">${escapeHtml(en)}</span>`;
  const image = ({icon, label, width}) => `<img src="${escapeHtml(iconBase + icon)}" alt="${escapeHtml(label)}" width="${width}" style="display:inline-block;vertical-align:middle;width:${width}px;max-width:98%;height:auto;border:0;color:${ink};font:12px/16px ${sans};">`;
  const featured = featuredPartners.map(tier => `<tr>
    <td class="partner-title" valign="middle" width="43%" style="width:43%;padding:9px 0 9px 15px;border-bottom:1px solid ${rule};font:700 13px/18px ${sans};color:${navy};">${label(tier)}</td>
    <td class="partner-${tier.group}" align="center" valign="middle" height="90" style="height:90px;border-bottom:1px solid ${rule};font-size:0;line-height:0;">${image(tier.logos[0])}</td>
  </tr>`).join('');

  // Shared heading and logo rows keep both groups aligned even when captions wrap.
  const divider = i => i ? `border-left:1px solid ${rule};` : '';
  const headings = partnerGroups.map((tier, i) => `<td class="partner-heading partner-${tier.group}" align="center" valign="middle" width="${tier.column}%" style="width:${tier.column}%;padding:0 2px 8px;font:700 12px/17px ${sans};color:${navy};${divider(i)}">${label(tier)}</td>`).join('');
  const groups = partnerGroups.map(({logos}, i) => `<td valign="top" style="${divider(i)}">
    <table ${table} width="100%" style="width:100%;table-layout:fixed;"><tr class="partner-row">
      ${logos.map(logo => `<td class="partner-cell partner-${logo.mobile}" align="center" valign="middle" width="${logo.column}%" height="58" style="width:${logo.column}%;height:58px;line-height:58px;font-size:0;">${image(logo)}</td>`).join('')}
    </tr></table>
  </td>`).join('');
  return `<tr><td class="partner-section" bgcolor="#ffffff" style="padding:0 10px 20px;border-top:1px solid ${rule};background:#ffffff;word-break:normal;">
    <table ${table} width="100%" style="width:100%;table-layout:fixed;">${featured}</table>
    <table ${table} width="100%" style="width:100%;table-layout:fixed;margin-top:18px;"><tr>${headings}</tr><tr>${groups}</tr></table>
  </td></tr>`;
}

function providerButtons(links, iconBase) {
  return links.map(({label, url, icon, color}) => `<div style="display:inline-block;vertical-align:top;padding:0 5px 6px 0;">
    <table ${table}><tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid #dadce0;border-radius:6px;mso-padding-alt:11px 12px;">
      <a href="${escapeHtml(url)}" style="display:inline-block;padding:11px 12px;color:${color};font:700 14px/22px ${sans};text-decoration:none;white-space:nowrap;"><img src="${escapeHtml(iconBase + icon)}" width="22" height="22" alt="" style="width:22px;height:22px;vertical-align:middle;border:0;">&nbsp; ${label}</a>
    </td></tr></table>
  </div>`).join(' ');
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
    event.venueConfirmed ? factsRow('Որտեղ', 'Where', event.venueHy, event.venue, directions) : ''
  ].join('');
  return rows ? `<tr><td class="inset" style="padding:0 34px 20px;">
    ${sectionTitle('Միջոցառման մանրամասներ', 'Event details')}
    <table ${table} width="100%" style="margin-top:13px;table-layout:fixed;">${rows}</table>
  </td></tr>` : '';
}

function dressCodeSection() {
  return `<tr><td class="inset" style="padding:0 34px 26px;">
    <h2 style="margin:0 0 12px;color:${ink};font:700 19px/26px ${sans};">
      <span lang="hy">${dressCode.hy}</span><br>
      <span lang="en" style="color:${muted};font-size:16px;">${dressCode.en}</span>
    </h2>
    <img src="cid:business-evening" width="570" alt="Գործարար-երեկոյան հագուստի օրինակներ / Business evening attire examples" style="display:block;width:100%;max-width:570px;height:auto;border:0;">
  </td></tr>`;
}

function agendaCopy(item) {
  return {
    en: [item.title || item.titleHy, item.detail || item.detailHy].filter(Boolean).join(' · '),
    hy: [item.titleHy || item.title, item.detailHy || item.detail].filter(Boolean).join(' · ')
  };
}

function agendaItems(event) {
  if (!Array.isArray(event.agenda)) return [];
  return event.agenda.filter(item => item && (item.title || item.titleHy)).map(item => {
    const time = item.time || '';
    const timeHy = item.timeHy || time;
    return {time, timeHy, ...agendaCopy(item), entries: (item.entries || []).map(agendaCopy)};
  });
}

function program(event, agenda) {
  if (!agenda.length && !event.description && !event.descriptionHy) return '';
  const rows = agenda.map(({time, timeHy, en, hy, entries}) => {
    const details = entries.map(entry => `<div style="padding-top:10px;">${bilingual(entry.hy, entry.en)}</div>`).join('');
    return `<tr>
      <td class="time-cell" width="22%" valign="top" style="width:22%;border-top:1px solid ${rule};padding:12px 10px 12px 0;color:${navy};font:bold 15px/22px ${sans};">
        ${escapeHtml(timeHy)}${timeHy !== time ? `<br><span lang="en" style="color:${muted};font-size:12px;">${escapeHtml(time)}</span>` : ''}
      </td>
      <td valign="top" style="border-top:1px solid ${rule};padding:12px 0;color:${ink};font:14px/21px ${sans};">${bilingual(hy, en, entries.length ? 'font-weight:bold;' : '')}${details}</td>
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

function calendarSection(buttons, fileUrl) {
  return `<tr><td class="inset" style="padding:0 34px 26px;color:${ink};">
    ${sectionTitle('Ավելացնել օրացույցին', 'Add to calendar')}
    <div style="margin:8px 0 13px;font:14px/21px ${sans};">${bilingual('Պահպանեք միջոցառման ժամը ձեր օրացույցում։', 'Save the event time to your calendar.')}</div>
    ${buttons ? `<div style="font-size:0;">${buttons}</div>` : ''}
    ${fileUrl ? '' : `<div style="margin:5px 0 0;color:${muted};font:13px/20px ${sans};">${bilingual('Apple Calendar-ում կամ Outlook-ում ավելացնելու համար բացեք կից .ics ֆայլը։', 'For Apple Calendar or Outlook, open the attached .ics file.')}</div>`}
  </td></tr>`;
}

function emailDocument(subject, copy, card) {
  return `<!doctype html>
<html lang="hy" xmlns="http://www.w3.org/1999/xhtml"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(subject)}</title>
  <style>
    body,table,td{margin:0;padding:0}table{border-spacing:0}a{color:${blue}}
    body,td,p,div,h1,h2{overflow-wrap:anywhere}
    @media only screen and (max-width:620px){
      .partner-section{padding-left:4px!important;padding-right:4px!important}
      .partner-title{padding-left:6px!important}
      .partner-main img{width:259px!important;max-width:99%!important}
      .partner-toon img{width:129px!important}
      .partner-builders img{width:171px!important;max-width:83%!important}
      .partner-key{width:61%!important}.partner-strategic{width:39%!important}
      .partner-row{display:block;text-align:center;font-size:0;line-height:0}
      .partner-cell{display:inline-block;vertical-align:middle}
      .partner-compact{width:28%!important}.partner-wide{width:43%!important}
      .partner-half{width:49%!important}.partner-full{width:100%!important}
    }
    @media only screen and (max-width:370px){
      .partner-heading,.partner-title{font-size:11.5px!important}
      .partner-toon img{width:118px!important}
      .partner-cell{height:56px!important;line-height:56px!important}
    }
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
  <div aria-hidden="true" style="display:none!important;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(copy.previewHy || copy.hy)} &nbsp; ${escapeHtml(copy.previewEn || copy.en)}</div>
  <table ${table} width="100%" bgcolor="${paper}"><tr><td class="outer" align="center" style="padding:25px 8px;background:${paper};">
  <!--[if mso]><table role="presentation" width="640" border="0" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
  ${card}
  <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table>
</body></html>`;
}

function eventCard(logoSrc, content) {
  return `<table ${table} width="100%" bgcolor="#ffffff" style="width:100%;max-width:640px;table-layout:fixed;text-align:left;background:#fff;border:1px solid ${rule};border-top:4px solid ${blue};color:${ink};overflow-wrap:anywhere;word-break:break-word;">
    <tr><td class="inset" style="padding:17px 34px;background:#fff;">
      <table ${table} width="100%" style="table-layout:fixed;"><tr>
        <td width="122" valign="middle" style="width:122px;"><img src="${escapeHtml(logoSrc)}" alt="${host.en}" width="104" height="55" style="display:block;width:104px;height:auto;max-width:100%;border:0;color:${blue};font:700 12px/17px ${sans};"></td>
        <td lang="hy" valign="middle" align="right" style="text-align:right;font:700 13px/20px ${sans};color:${navy};">${host.hy}</td>
      </tr></table>
    </td></tr>
    ${content}
  </table>`;
}

/** Render one bilingual transactional message. Attendee content is HTML-escaped. */
export function renderEventEmail({type, attendee, event, googleCalendarUrl, calendarFileUrl, logoSrc = 'cid:association-mark', qrSrc = 'cid:event-pass', iconBase = 'cid:'}) {
  if (!Object.hasOwn(messages, type)) throw new TypeError('Unknown event email type.');
  const copy = messages[type];
  const enTitle = event.title || event.titleHy;
  const hyTitle = event.titleHy || enTitle;
  const subject = `${copy.hy} / ${copy.en} · ${enTitle}`;
  if (type === 'registered') {
    const content = registrationReceiptCard(logoSrc, partnerLogos(iconBase));
    return {subject, text: registrationReceiptText + '\n\n' + partnerText, html: emailDocument(subject, copy, content), inlineIcons: [...partnerIcons]};
  }

  const person = attendeeDetails(attendee);
  const withPass = type === 'approved' || type === 'reminder';
  const maps = withPass && event.venueConfirmed ? [
    {label: 'Google Maps', url: safeLink(event.directionsUrl), icon: 'google-maps.png', color: '#174ea6'},
    {label: 'Yandex Maps', url: safeLink(event.yandexDirectionsUrl), icon: 'yandex-maps.png', color: '#ad261b'}
  ].filter(({url}) => url) : [];
  const google = withPass ? safeLink(googleCalendarUrl) : '';
  const calendar = withPass ? safeLink(calendarFileUrl) : '';
  const calendars = [
    {label: 'Google Calendar', url: google, icon: 'google-calendar.png', color: '#174ea6'},
    {label: 'Apple Calendar', url: calendar, icon: 'apple-calendar.png', color: '#a82b24'},
    {label: 'Outlook', url: calendar, icon: 'outlook.png', color: '#005a9e'}
  ].filter(({url}) => url);
  const greetingHy = person.first ? `Բարև, ${person.first}։` : 'Բարև։';
  const greetingEn = person.first ? `Hello ${person.first},` : 'Hello,';
  const agenda = agendaItems(event);
  const programLines = agenda.length
    ? agenda.flatMap(({time, timeHy, en, hy, entries}) => [
        [timeHy, hy].filter(Boolean).join(' · '), [time, en].filter(Boolean).join(' · '),
        ...entries.flatMap(entry => [entry.hy, entry.en])
      ])
    : [event.descriptionHy, event.description].filter(Boolean);
  const text = [
    hyTitle, enTitle, '', copy.hy, copy.en, '', greetingHy, copy.bodyHy, '', greetingEn, copy.bodyEn,
    ...(withPass ? ['', person.fullName, person.work, person.attendance, person.invitation].filter((line, index) => index === 0 || line) : []),
    ...(withPass ? ['', 'Մուտքի մոտ ներկայացրեք կից QR կոդը և ստացեք ձեր անվանաքարտը։', 'Show the attached QR code at the entrance to check in and collect your name badge.'] : []),
    '', partnerText,
    '', 'Միջոցառման մանրամասներ / Event details', event.dateLabelHy, event.dateLabel, ...(event.venueConfirmed ? [event.venueHy, event.venue] : []),
    ...maps.map(({label, url}) => `${label} · ${url}`),
    ...(type === 'approved' ? ['', dressCode.hy, dressCode.en, ''] : []),
    ...programLines,
    ...(withPass ? ['', 'Ավելացնել օրացույցին / Add to calendar',
      ...(google ? [`Google Calendar · ${google}`] : []),
      ...(calendar ? [`Apple Calendar / Outlook (.ics) · ${calendar}`] : ['Apple Calendar-ում կամ Outlook-ում ավելացնելու համար բացեք կից .ics ֆայլը։', 'For Apple Calendar or Outlook, open the attached .ics file.'])] : []),
    '', host.hy, host.en
  ].filter(line => line !== undefined && line !== null).join('\n');
  const content = [
    hero(copy, event),
    withPass ? attendeeCard(person, qrSrc) : '',
    partnerLogos(iconBase),
    greetings(copy, greetingHy, greetingEn),
    eventFacts(event, providerButtons(maps, iconBase)),
    type === 'approved' ? dressCodeSection() : '',
    withPass ? calendarSection(providerButtons(calendars, iconBase), calendar) : '',
    program(event, agenda)
  ].join('');
  const inlineIcons = [...partnerIcons, ...[...maps, ...calendars].map(({icon}) => icon)];
  return {subject, text, html: emailDocument(subject, copy, eventCard(logoSrc, content)), inlineIcons};
}
