import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { parseArgs } from 'node:util';
import QRCode from 'qrcode';

// The setup sheet is shown on this computer. PDAs on its Wi-Fi can fetch the APK.
const { values } = parseArgs({ options: {
  host: { type: 'string' }, event: { type: 'string' }, port: { type: 'string', default: '4174' }
} });
const host = values.host;
const port = Number(values.port);
if (!isIPv4(host ?? '') || host === '0.0.0.0' || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Supply the computer’s Wi-Fi IPv4 address with --host and a valid TCP port.');
}
const event = new URL(values.event);
if (event.protocol !== 'https:' || event.username || event.password || event.search || event.hash) {
  throw new Error('Supply the HTTPS event address with --event.');
}
if (process.stdin.isTTY) throw new Error('Pipe the scanner token to this command on standard input.');
let token = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) {
  token += chunk;
  if (token.length > 4096) throw new Error('Scanner token is too long.');
}
token = token.trim();
if (!token || /\s/.test(token)) throw new Error('Supply one scanner token on standard input.');

const build = new URL('./app/build/outputs/apk/debug/', import.meta.url);
const metadata = JSON.parse(await readFile(new URL('output-metadata.json', build), 'utf8'));
const { versionName, outputFile } = metadata.elements[0];
if (!/^[\d.]+$/.test(versionName) || outputFile !== 'app-debug.apk') throw new Error('Unexpected APK metadata.');
const apk = await readFile(new URL(outputFile, build));
const template = await readFile(new URL('./setup-page.html', import.meta.url), 'utf8');
const route = '/AAREA-Check-in.apk';
const lan = 'http://' + host + ':' + port;
const png = value => QRCode.toDataURL(value, { width: 320, margin: 4, errorCorrectionLevel: 'M' });
const [installQr, eventQr, tokenQr] = await Promise.all([png(lan + route), png(values.event), png(token)]);
token = '';
function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
function page(onMac) {
  const fields = { VERSION: versionName, INSTALL_QR: installQr, EVENT_QR: eventQr, TOKEN_QR: tokenQr,
    EVENT_URL: escapeHtml(values.event) };
  const html = template.replace(/<!-- MAC -->([\s\S]*?)<!-- END MAC -->/g, onMac ? '$1' : '')
    .replace(/<!-- PDA -->([\s\S]*?)<!-- END PDA -->/g, onMac ? '' : '$1')
    .replace(/\{\{(\w+)\}\}/g, (_, key) => fields[key]);
  return Buffer.from(html);
}
const privatePage = page(true);
const installPage = page(false);
const localAddresses = new Set([host, '127.0.0.1']);
const servers = [];
for (const address of localAddresses) {
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    response.setHeader('Content-Security-Policy', "default-src 'none'; img-src data:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (request.headers.host !== address + ':' + port) return response.writeHead(403).end();
    if (!['GET', 'HEAD'].includes(request.method)) return response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    const path = request.url.split('?')[0];
    const download = path === route;
    if (!download && path !== '/' && path !== '/install') return response.writeHead(404).end();
    const loopback = address === '127.0.0.1' && request.socket.remoteAddress === '127.0.0.1';
    // An old download-page bookmark on the Mac still opens the complete setup sheet.
    if (path === '/' && address !== '127.0.0.1' && request.socket.remoteAddress === host) {
      return response.writeHead(302, { Location: 'http://127.0.0.1:' + port + '/' }).end();
    }
    const showSetup = loopback && path === '/';
    const bytes = download ? apk : showSetup ? privatePage : installPage;
    if (download) response.setHeader('Content-Disposition', 'attachment; filename="AAREA-Check-in-' + versionName + '.apk"');
    response.writeHead(200, { 'Content-Length': bytes.length, 'Content-Type': download
      ? 'application/vnd.android.package-archive' : 'text/html; charset=utf-8' });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, address, resolve));
  servers.push(server);
}
console.log('Setup sheet: http://127.0.0.1:' + port + '/');
console.log('Scanner download: ' + lan + '/install');
setTimeout(() => servers.forEach(server => server.close()), 2 * 60 * 60 * 1000).unref();
