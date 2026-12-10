function calendarFields(event, language, tentative) {
  const armenian = language === 'hy';
  const localized = key => (armenian && event[key + 'Hy']) || event[key] || '';
  const pending = armenian ? 'Հայտը սպասում է հաստատման' : 'Registration pending approval';
  return {
    title: tentative ? localized('title') + ' (' + pending + ')' : localized('title'),
    location: (armenian && event.location?.labelHy) || event.location?.label || '',
    description: [localized('dateLabel'), localized('description')].filter(Boolean).join('\n\n')
  };
}

function utcStamp(isoDate) {
  return new Date(isoDate).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeText(value) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[,;]/g, '\\$&');
}

// RFC 5545 limits physical lines to 75 octets, including the continuation space.
function foldLine(line) {
  const parts = [];
  let current = '';
  let length = 0;
  for (const char of line) {
    const bytes = Buffer.byteLength(char);
    if (length + bytes > 75) {
      parts.push(current);
      current = ' ';
      length = 1;
    }
    current += char;
    length += bytes;
  }
  parts.push(current);
  return parts.join('\r\n');
}

export function renderCalendar(event, language = 'en', tentative = false) {
  const { title, description, location } = calendarFields(event, language, tentative);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AAREA//Event registration//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + escapeText(event.calendarUid),
    'DTSTAMP:' + utcStamp(event.calendarUpdatedAt),
    'DTSTART:' + utcStamp(event.startsAt),
    'SEQUENCE:' + (2 * (event.calendarRevision || 0) + (tentative ? 0 : 1)),
    'STATUS:' + (tentative ? 'TENTATIVE' : 'CONFIRMED'),
    'TRANSP:' + (tentative ? 'TRANSPARENT' : 'OPAQUE'),
    'SUMMARY:' + escapeText(title),
    ...(location ? ['LOCATION:' + escapeText(location)] : []),
    'DESCRIPTION:' + escapeText(description),
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

export function googleCalendarUrl(event, language = 'en', tentative = false) {
  const { title, description, location } = calendarFields(event, language, tentative);
  const start = utcStamp(event.startsAt);
  const url = new URL('https://calendar.google.com/calendar/r/eventedit');
  // The template requires two timestamps. A zero-duration entry records the known start.
  url.search = new URLSearchParams({
    action: 'TEMPLATE', text: title, dates: start + '/' + start,
    stz: event.timeZone, etz: event.timeZone, details: description
  }).toString();
  if (location) url.searchParams.set('location', location);
  return url.href;
}
