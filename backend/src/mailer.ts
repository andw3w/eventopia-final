/**
 * Transactional email.
 *
 * The app records every message in its `outbox` collection (so organizers can see exactly what guests
 * receive). This module delivers those records through SMTP.
 */
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from './config';

let transport: Transporter | null | undefined;

function smtp(): Transporter | null {
  if (transport !== undefined) return transport;
  if (!config.smtpUrl) {
    transport = null;
    return transport;
  }
  transport = nodemailer.createTransport(config.smtpUrl, {
    // A stalled SMTP server must never hold a connection open indefinitely: the app records the message in
    // its outbox first, and delivery is best-effort (see deliverOutbox).
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transport;
}

export interface MailMessage {
  to: string;
  toName?: string;
  subject: string;
  body: string;
}

export type MailDeliveryResult =
  | { status: 'sent' }
  | { status: 'failed'; reason: 'smtp_not_configured' | 'smtp_failed' };

export async function sendMail(message: MailMessage): Promise<void> {
  const to = message.toName ? `"${message.toName.replace(/"/g, '')}" <${message.to}>` : message.to;
  const client = smtp();
  if (!client) throw new Error('SMTP is not configured; the email was not delivered.');
  await client.sendMail({ from: config.mailFrom, to, subject: message.subject, text: message.body });
}

/** Delivers a batch of outbox records without letting one bad address break the others. */
export async function deliverOutbox(messages: Array<{ to: string; toName?: string; subject: string; body: string }>): Promise<MailDeliveryResult[]> {
  const results: MailDeliveryResult[] = [];
  for (const message of messages) {
    try {
      await sendMail(message);
      results.push({ status: 'sent' });
    } catch (error) {
      console.error(`[mail] could not deliver "${message.subject}" to ${message.to}:`, (error as Error).message);
      results.push({ status: 'failed', reason: config.smtpUrl ? 'smtp_failed' : 'smtp_not_configured' });
    }
  }
  return results;
}
