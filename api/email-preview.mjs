import { emailPreview } from '../lib/email-preview.mjs';

export default function handler(req, res) {
  return emailPreview(req, res);
}
