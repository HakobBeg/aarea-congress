import assert from 'node:assert/strict';
import test from 'node:test';
import { arrivalTime, attendanceCsv } from '../public/admin/attendance.mjs';

test('first arrival displays the Yerevan calendar day and exports the same instant in both time zones', () => {
  const utc = '2026-12-17T20:05:09.123Z';
  const local = '2026-12-18T00:05:09.123+04:00';
  const arrival = arrivalTime(utc);
  assert.equal(arrival.utc, utc);
  assert.equal(arrival.yerevan, local);
  assert.deepEqual(arrivalTime(local), arrival);
  assert.match(arrival.label, /18 Dec 2026/);
  assert.match(arrival.label, /00:05:09.*Yerevan/);
  for (const value of [null, '', '2026-12-17T20:05:09', '2026-02-30T13:14:15Z', 'invalid']) {
    assert.equal(arrivalTime(value), null);
  }
});

test('attendance CSV preserves roster fields, escapes spreadsheet input and leaves unavailable times empty', () => {
  const guest = {
    id: 'id-1', firstName: 'Անի', lastName: 'Սահակյան', company: 'Armenia, "North"',
    title: '  =1+1', kind: 'guest', status: 'approved'
  };
  const csv = attendanceCsv([
    { ...guest, checkedInAt: '2026-12-17T20:05:09.123Z' },
    { id: 'id-2', status: 'pending', checkedInAt: null },
    { id: 'id-3', status: 'approved', checkedInAt: 'invalid' }
  ]);
  assert.deepEqual(csv.trimEnd().split('\r\n'), [
    'attendee_id,first_name,last_name,company,title,kind,registration_status,attendance_status,checked_in_at_utc,checked_in_at_yerevan',
    `"id-1","Անի","Սահակյան","Armenia, ""North""","'  =1+1","guest","approved","checked_in","2026-12-17T20:05:09.123Z","2026-12-18T00:05:09.123+04:00"`,
    '"id-2","","","","","","pending","not_checked_in","",""',
    '"id-3","","","","","","approved","checked_in","",""'
  ]);
  const multiline = attendanceCsv([{ firstName: 'First\nSecond', company: '\t+1' }]);
  assert.ok(multiline.includes('"First\nSecond"'));
  assert.ok(multiline.includes('"\'\t+1"'));
});
