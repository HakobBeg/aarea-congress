import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { startLanTest } from '../android/lan-test.mjs';
import { openStore } from '../lib/store.mjs';

function cardCode(sheet, heading) {
  const article = sheet.split('<article>').find(card => card.startsWith('<h3>' + heading + '</h3>'));
  assert.ok(article, 'Missing test QR: ' + heading);
  const png = PNG.sync.read(Buffer.from(article.match(/src="data:image\/png;base64,([^"]+)"/)[1], 'base64'));
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data;
}

test('local test QRs check in only rehearsal guests and preserve arrivals across scanners and restarts', async t => {
  const stateDir = await mkdtemp(join(tmpdir(), 'aarea-local-rehearsal-'));
  let session;
  let store;
  t.after(async () => {
    if (session) await session.close();
    if (store) await store.close();
    await rm(stateDir, { recursive: true, force: true });
  });
  const apkPath = join(stateDir, 'test.apk');
  await writeFile(apkPath, 'fixture APK');
  const options = {stateDir, apkPath, port:0};
  session = await startLanTest(options);
  const base = () => 'http://127.0.0.1:' + session.port;
  const sheet = await (await fetch(base())).text();
  const ani = cardCode(sheet, 'Ani Test');
  const invalid = cardCode(sheet, 'Invalid pass');
  const token = (await readFile(join(stateDir,'lan-test-token'),'utf8')).trim();
  const scan = (pass, requestId = randomUUID(), key = token) => fetch(base() + '/api/check-in', {
    method:'POST', headers:{'Content-Type':'application/json', Authorization:'Bearer ' + key},
    body:JSON.stringify({token:pass, requestId})
  });
  store = await openStore({sqlitePath:join(stateDir,'rsvp.sqlite')});
  const rows = await store.list();
  assert.equal(rows.length,4);
  assert.ok(rows.every(row => row.status === 'approved' && row.approved_status === 'preview' && !row.checked_in_at));
  assert.equal((await scan(ani,randomUUID(),'wrong-token')).status,401);
  assert.equal((await scan(invalid)).status,404);
  const otherId = await store.register({firstName:'Other',lastName:'Local',company:'Example',title:'Tester',
    kind:'member',email:'outside@example.test',invitedBy:null},{title:'Example'});
  const other = await store.decide(otherId,true,{title:'Example'});
  assert.equal((await scan(other.pass_token)).status,404);
  const first = await (await scan(ani)).json();
  const duplicate = await (await scan(ani)).json();
  assert.equal(first.status,'checked_in');
  assert.equal(first.attendee.firstName,'Ani');
  assert.equal(duplicate.status,'already_checked_in');
  assert.equal(duplicate.checkedInAt,first.checkedInAt);
  assert.equal((await store.byId(rows.find(row => row.pass_token === ani).id)).checked_in_at, first.checkedInAt);
  assert.equal((await fetch(base() + '/api/admin/registrations')).status,404);
  assert.equal(await (await fetch(base() + '/AAREA-LAN-Test.apk')).text(),'fixture APK');
  await session.close();
  session = await startLanTest(options);
  assert.equal(cardCode(await (await fetch(base())).text(),'Ani Test'),ani);
  assert.equal((await (await scan(ani)).json()).checkedInAt,first.checkedInAt);
});
