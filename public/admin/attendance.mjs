const timeZone = 'Asia/Yerevan';
const displayTime = new Intl.DateTimeFormat('en-GB', {
  timeZone, dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23'
});
const localTime = new Intl.DateTimeFormat('en-GB', {
  timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 3,
  hourCycle: 'h23', timeZoneName: 'longOffset'
});

export function arrivalTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;
  // Some browsers roll invalid dates such as February 30 into the next month.
  const day = value.slice(0, 10);
  const calendarDay = new Date(day + 'T00:00:00Z');
  if (!Number.isFinite(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== day) return null;
  const parts = Object.fromEntries(localTime.formatToParts(instant).map(part => [part.type, part.value]));
  const offset = parts.timeZoneName.slice(3) || 'Z';
  return {
    utc: instant.toISOString(),
    yerevan: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}.${parts.fractionalSecond}${offset}`,
    label: displayTime.format(instant) + ' Yerevan'
  };
}

function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function attendanceCsv(rows) {
  const lines = ['attendee_id,first_name,last_name,company,title,kind,registration_status,attendance_status,checked_in_at_utc,checked_in_at_yerevan'];
  for (const person of rows) {
    const arrival = arrivalTime(person.checkedInAt);
    const values = [person.id, person.firstName, person.lastName, person.company, person.title, person.kind, person.status,
      person.checkedInAt ? 'checked_in' : 'not_checked_in', arrival?.utc, arrival?.yerevan];
    lines.push(values.map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
