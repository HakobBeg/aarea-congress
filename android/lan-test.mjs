import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import QRCode from 'qrcode';
import { createApi } from '../lib/api.mjs';
import { deliver } from '../lib/invitations.mjs';
import { openStore } from '../lib/store.mjs';

const project = fileURLToPath(new URL('../', import.meta.url));
const apkRoute = '/AAREA-LAN-Test.apk';
const defaultApk = join(project, 'android/app/build/outputs/apk/lanTest/app-lanTest.apk');
const people = [
  ['ani', 'Ani', 'Test', 'LAN Test Realty', 'Agent'],
  ['davit', 'Դավիթ', 'Փորձնական', 'Թեստ Ռիելթի', 'Տնօրեն'],
  ['mariam', 'Mariam', 'Test', 'LAN Test Group', 'Guest Relations'],
  ['aram', 'Aram', 'Test', 'LAN Test Partners', 'Managing Director']
];
const invalidPass = 'aarea1.unissued-lan-rehearsal-pass';
const qr = value => QRCode.toDataURL(value, {width: 300, margin: 4, errorCorrectionLevel: 'M'});
const html = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function privateIp(ip) {
  if (!isIPv4(ip)) return false;
  const [first, second] = ip.split('.').map(Number);
  return first === 10 || (first === 192 && second === 168) || (first === 172 && second >= 16 && second <= 31);
}

function connections() {
  return Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    addresses.filter(a => a.family === 'IPv4' && !a.internal && privateIp(a.address))
      .map(a => ({name, ip: a.address})));
}

async function loadTestKey(dir) {
  const file = join(dir, 'lan-test-token');
  try {
    await writeFile(file, randomBytes(32).toString('base64url'), {flag: 'wx', mode: 0o600});
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  const key = (await readFile(file, 'utf8')).trim();
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw Error('Invalid local test token file.');
  return key;
}

async function seedPasses(store, batch) {
  const existing = new Map((await store.list()).map(row => [row.email, row.id]));
  const event = {...JSON.parse(await readFile(join(project, 'public/event.json'), 'utf8')), version: 3};
  const passes = [];
  for (const [key, firstName, lastName, company, title] of people) {
    const email = key + '.' + batch + '@lan-test.invalid';
    const kind = key === 'mariam' ? 'guest' : 'member';
    const attendee = {firstName, lastName, email, company, title, kind, invitedBy: kind === 'guest' ? 'LAN Test Team' : null};
    const id = existing.get(email) || await store.register(attendee, event);
    if (!id) throw Error('Another rehearsal is starting. Run the command again.');
    // Use normal approval and pass issuance, with local preview delivery only.
    const preview = {local: true};
    await deliver(store, id, 'registered', preview);
    const row = await store.decide(id, true, event);
    if (row.status !== 'approved' || !row.pass_token) continue;
    await deliver(store, id, 'approved', preview);
    passes.push({id, name: row.first_name + ' ' + row.last_name, company: row.company,
      title: row.title, token: row.pass_token, image: await qr(row.pass_token)});
  }
  return passes;
}

const style = `*{box-sizing:border-box}body{margin:0;color:#19363f;background:#f3f6f6;font:16px/1.45 system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:26px 22px 44px}header{border-top:4px solid #00536b;padding-top:14px}h1{font-size:clamp(30px,4vw,44px);letter-spacing:-.045em;margin:0}h2{font-size:23px;margin:24px 0 8px}h3{font-size:18px;line-height:1.3;margin:0}p{margin:6px 0 12px}a{color:#00546c;font-weight:650;text-underline-offset:3px}.links{display:flex;gap:8px 20px;flex-wrap:wrap}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px}article{border:1px solid #cddee0;border-radius:10px;padding:15px;background:white;min-width:0}img{display:block;width:min(100%,200px);height:auto;aspect-ratio:1;margin:6px auto}article p,small{font-size:14px}article p{margin-bottom:0;overflow-wrap:anywhere}code{font-size:.95em;overflow-wrap:anywhere}.yes{color:#17623d}.no{color:#9b292c}.network{margin:12px 0}`;
function page(title, content) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    title + '</title><style>' + style + '</style><main><header><h1>' + title + '</h1></header>' + content + '</main></html>';
}
function card(title, image, caption) {
  return '<article><h3>' + html(title) + '</h3><img src="' + image + '" width="300" height="300" alt="' +
    html(title) + ' QR code"><p>' + caption + '</p></article>';
}

export async function startLanTest({stateDir = join(project, '.local'), port = 4175, batch = 1, apkPath = defaultApk} = {}) {
  if (!Number.isInteger(batch) || batch < 1 || !Number.isInteger(port) || port < 0 || port > 65535) throw Error('Invalid batch or port.');
  const apk = await readFile(apkPath).catch(() => { throw Error('Build the LAN test APK with ./gradlew assembleLanTest in android/ first.'); });
  await mkdir(stateDir, {recursive:true, mode:0o700});
  const scannerToken = await loadTestKey(stateDir);
  const store = await openStore({sqlitePath: join(stateDir, 'rsvp.sqlite')});
  let server;
  try {
    const passes = await seedPasses(store, batch);
    const tokens = new Set(passes.map(p => p.token));
    const api = createApi({checkIn: (token, id) => tokens.has(token) ? store.checkIn(token, id) : null},
      {local:true, scannerToken});
    const tokenQr = await qr(scannerToken);
    const negativeQr = await qr(invalidPass);

    async function handle(req, res) {
      const ip = req.socket.localAddress;
      const local = ip === '127.0.0.1' && req.socket.remoteAddress === '127.0.0.1';
      const port = req.socket.localPort;
      res.setHeader('Cache-Control', 'private, no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
      if (!local && !(privateIp(ip) && privateIp(req.socket.remoteAddress))) return res.writeHead(403).end();
      if (req.headers.host !== ip + ':' + port && !(local && req.headers.host === 'localhost:' + port)) return res.writeHead(403).end();

      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/check-in') return api(req, res, url.pathname);
      if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, {Allow:'GET, HEAD'}).end();
      if (url.pathname === apkRoute) {
        res.writeHead(200, {'Content-Type':'application/vnd.android.package-archive','Content-Length':apk.length,
          'Content-Disposition':'attachment; filename="AAREA-LAN-Test.apk"'});
        return res.end(req.method === 'HEAD' ? undefined : apk);
      }
      if (url.pathname !== '/' && !(url.pathname === '/setup' && !local)) return res.writeHead(404).end();
      let body;
      if (!local) {
        const address = 'http://' + ip + ':' + port;
        const openSettings = 'aarea-lan://station/setup?address=' + encodeURIComponent(address);
        body = page('AAREA LAN Test', '<h2>Install or update the offline app</h2><p><a href="' + apkRoute + '">Download AAREA LAN Test</a></p>' +
          '<p>After installation, return to this page on the PDA.</p><h2>Connect to the Mac</h2>' +
          '<p><a href="' + openSettings + '">Open offline station settings</a></p><p>The event address will be filled in. Scan the test token from the Mac and enter the printer IP.</p>' +
          '<p>For manual setup, open <strong>AAREA LAN Test → Station settings</strong> and enter <code>' + address + '</code>.</p>');
      } else {
        const networks = connections();
        const selected = networks.find(n => n.ip === url.searchParams.get('lan')) || networks.find(n => n.name === 'en0') || networks[0];
        let content = '<p>Connect this Mac, the scanner and the printer to the same router. Keep the Mac awake during the test.</p>';
        content += '<nav class="links"><a href="' + (selected ? '/?lan=' + selected.ip : '/') + '">Refresh addresses and arrivals</a><a href="http://127.0.0.1:4173/admin/">Local organizer desk</a></nav>';
        if (networks.length > 1) {
          content += '<p class="network">Choose the Mac connection on the printer’s router: ' +
            networks.map(n => '<a href="/?lan=' + n.ip + '">' + html(n.name) + ' · ' + n.ip + '</a>').join(' &nbsp; ') + '</p>';
        }
        if (!selected) content += '<p>Connect the Mac to the router, then refresh this page for the setup codes.</p>';
        else {
          const base = 'http://' + selected.ip + ':' + port;
          const setupUrl = base + '/setup';
          const [setupQr, eventQr] = await Promise.all([qr(setupUrl), qr(base)]);
          content += '<h2>Set up the scanner</h2><div class="grid">' +
            card('Set up this PDA', setupQr, 'Scan with the PDA camera or open <a href="' + setupUrl + '">' + setupUrl + '</a> in its browser. Install <strong>AAREA LAN Test</strong>, then tap <strong>Open offline station settings</strong> on the PDA page.') +
            card('Event address', eventQr, 'If entering the address manually in <strong>AAREA LAN Test</strong>, scan this code or type <code>' + base + '</code>. An HTTPS prompt belongs to the live app.') +
            card('Test scanner token', tokenQr, 'Scan into <strong>Scanner token</strong>, enter the printer IP, choose your label size and tap <strong>Save</strong>.') + '</div>';
        }
        content += '<h2>Test attendee passes</h2><p>In the app’s <strong>Attendee pass</strong> field, scan a guest once for a green check-in and a badge. Scan the same code again for <strong>Already checked in</strong>.</p><div class="grid">';
        for (const pass of passes) {
          const row = await store.byId(pass.id);
          const status = row.checked_in_at ? '<strong class="yes">Checked in</strong>' : '<strong class="no">Not checked in</strong>';
          content += card(pass.name, pass.image, status + '<br>' + html(pass.company) + ' · ' + html(pass.title));
        }
        content += card('Invalid pass', negativeQr, 'Expect a red <strong>Pass declined</strong> result and no sticker.') + '</div>';
        body = page('Offline scanner test', content);
      }
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      res.end(req.method === 'HEAD' ? undefined : body);
    }
    server = createServer((req, res) => handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(500);
      res.end('Local test service unavailable.');
    }));
    await new Promise((ok, fail) => server.once('error', fail).listen(port,'0.0.0.0',ok));
    return {port:server.address().port, async close() {
      await new Promise(ok => server.close(ok));
      await store.close();
    }};
  } catch (error) {
    if (server?.listening) await new Promise(ok => server.close(ok));
    await store.close();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const {values} = parseArgs({options:{batch:{type:'string',default:'1'}}});
  const session = await startLanTest({batch:Number(values.batch)});
  console.log('Offline scanner test: http://127.0.0.1:' + session.port + '/');
  for (const signal of ['SIGTERM','SIGINT']) process.once(signal, async () => {await session.close(); process.exit(0);});
}
