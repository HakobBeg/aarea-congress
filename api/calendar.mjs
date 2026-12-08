import { calendarDownload } from '../lib/calendar-download.mjs';

export default function calendar(req, res) {
  return calendarDownload(req, res);
}
