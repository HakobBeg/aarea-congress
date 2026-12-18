import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import test from 'node:test';
import { calendarDownload } from '../lib/calendar-download.mjs';
import { googleCalendarUrl, renderCalendar } from '../lib/calendar.mjs';

const eventFile = new URL('../public/event.json', import.meta.url);
const event = JSON.parse(await readFile(eventFile, 'utf8'));
// Early event snapshots can carry an unconfirmed venue.
const previousLocation = {
  venue: 'Unconfirmed venue', venueHy: 'Չհրապարակված վայր',
  directionsUrl: 'https://unpublished.example/route', yandexDirectionsUrl: 'https://unpublished.example/second-route'
};
const previousEvent = { ...event, ...previousLocation, venueConfirmed: false };
const unfold = file => file.replaceAll('\r\n ', '');

test('calendar import uses one UID, the complete Yerevan time range, and UTF-8-safe iCalendar content lines', () => {
  const english = renderCalendar(event);
  const armenian = renderCalendar(event, 'hy');
  const tentative = renderCalendar(event, 'hy', true);
  assert.ok(armenian.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!armenian.replaceAll('\r\n', '').includes('\n'));
  for (const line of armenian.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
  for (const file of [english, armenian, tentative]) {
    assert.ok(file.includes('UID:' + event.calendarUid + '\r\n'));
    assert.ok(file.includes('DTSTART:20261222T150000Z\r\n'));
    assert.ok(file.includes('DTEND:20261222T200000Z\r\n'));
    assert.doesNotMatch(file, /\r\n(?:DURATION|ATTENDEE|ORGANIZER):/);
    for (const value of Object.values(previousLocation)) assert.ok(!unfold(file).includes(value));
  }
  assert.ok(unfold(english).includes('LOCATION:Dvin Stage\\, 40 Paronyan Street\\, Yerevan\r\n'));
  for (const file of [armenian, tentative]) assert.ok(unfold(file).includes('LOCATION:Դվին Սթեյջ\\, Պարոնյան փողոց 40\\, Երևան\r\n'));
  assert.ok(unfold(armenian).includes(event.titleHy));
  for (const file of [english, armenian, tentative]) {
    for (const time of ['19:00', '20:00', '20:15', '20:50', '21:00', '22:00']) assert.ok(unfold(file).includes(time));
    assert.doesNotMatch(unfold(file), /20:10|20:40|21:20|21:40/);
  }
  assert.match(armenian, /SEQUENCE:15\r\nSTATUS:CONFIRMED/);
  assert.match(tentative, /SEQUENCE:14\r\nSTATUS:TENTATIVE/);
  assert.ok(unfold(tentative).includes('Հայտը սպասում է հաստատման'));
  assert.doesNotMatch(renderCalendar(previousEvent), /\r\nLOCATION:/);
  assert.equal(new URL(googleCalendarUrl(previousEvent)).searchParams.has('location'), false);
  const special = unfold(renderCalendar({ ...event, title: 'a\\b, c;\r\nATTENDEE:example' }));
  assert.ok(special.includes('SUMMARY:a\\\\b\\, c\\;\\nATTENDEE:example\r\n'));
});

test('Google Calendar template localizes the program and uses the Yerevan start and following midnight', () => {
  const url = new URL(googleCalendarUrl(event, 'hy', true));
  assert.equal(url.origin, 'https://calendar.google.com');
  assert.equal(url.searchParams.get('action'), 'TEMPLATE');
  assert.equal(url.searchParams.get('dates'), '20261222T150000Z/20261222T200000Z');
  assert.equal(url.searchParams.get('stz'), 'Asia/Yerevan');
  assert.equal(url.searchParams.get('etz'), 'Asia/Yerevan');
  assert.ok(url.searchParams.get('text').includes(event.titleHy));
  assert.ok(url.searchParams.get('text').includes('Հայտը սպասում է հաստատման'));
  assert.equal(url.searchParams.get('location'), event.venueHy);
  assert.ok(url.searchParams.get('details').includes(event.descriptionHy));
  for (const value of Object.values(previousLocation)) assert.ok(!url.searchParams.get('details').includes(value));
});

test('historical event snapshots without an end remain supported', () => {
  const legacy = { ...event, endsAt: undefined };
  assert.doesNotMatch(renderCalendar(legacy), /\r\nDTEND:/);
  assert.equal(new URL(googleCalendarUrl(legacy)).searchParams.get('dates'),
    '20261222T150000Z/20261222T150000Z');
});

test('public calendar download supports imports without an account or registration', async t => {
  const server = createServer((req, res) => calendarDownload(req, res, eventFile));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = 'http://127.0.0.1:' + server.address().port + '/api/calendar?lang=hy&tentative=1';
  const get = await fetch(url);
  assert.equal(get.status, 200);
  assert.match(get.headers.get('content-type'), /^text\/calendar/);
  assert.match(get.headers.get('content-disposition'), /attachment; filename="[^"]+\.ics"/);
  assert.equal(await get.text(), renderCalendar(event, 'hy', true));
  const head = await fetch(url, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
});
