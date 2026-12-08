import { readFile } from 'node:fs/promises';
import { renderCalendar } from './calendar.mjs';

export async function calendarDownload(req, res, eventFile = 'public/event.json') {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  try {
    const query = new URL(req.url, 'http://local').searchParams;
    const language = query.get('lang') === 'hy' ? 'hy' : 'en';
    const event = JSON.parse(await readFile(eventFile, 'utf8'));
    const calendar = renderCalendar(event, language, query.get('tentative') === '1');
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=UTF-8',
      'Content-Disposition': 'attachment; filename="aarea-event.ics"',
      'Content-Language': language
    });
    return res.end(req.method === 'HEAD' ? undefined : calendar);
  } catch {
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=UTF-8' });
    return res.end('The event calendar is temporarily unavailable.');
  }
}
