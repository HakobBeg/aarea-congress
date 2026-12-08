import { createHash } from 'node:crypto';
import nodemailer from 'nodemailer';

const transports = new WeakMap();

export async function sendSmtpMessage(payload, config, deliveryKey, createTransport = nodemailer.createTransport) {
  let transport = transports.get(config);
  if (!transport) {
    const { host, port = 587, user, pass } = config.smtp || {};
    if (!host || !user || !pass) throw Error('SMTP settings are incomplete.');
    transport = createTransport({
      host, port, secure: port === 465, requireTLS: port !== 465,
      auth: { user, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 12000,
    });
    transports.set(config, transport);
  }
  const digest = createHash('sha256').update(deliveryKey).digest('hex');
  const result = await transport.sendMail({
    from: payload.from, to: payload.to, subject: payload.subject, html: payload.html, text: payload.text,
    messageId: `<congress-${digest}@aarea.am>`,
    attachments: payload.attachments.map(item => ({
      filename: item.filename, content: Buffer.from(item.content, 'base64'),
      contentType: item.content_type, ...(item.content_id ? { cid: item.content_id } : {}),
    })),
  });
  if (!result.accepted?.length || result.rejected?.length) throw Error('SMTP server did not accept the message.');
  return 'sent';
}
