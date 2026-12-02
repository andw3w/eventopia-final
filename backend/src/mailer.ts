/**
 * Transactional email.
 *
 * The app records every message in its `outbox` collection (so organizers can see exactly what guests
 * receive). This module delivers those records through Resend's HTTPS API, SMTP, or the server log.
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

export async function sendMail(message: MailMessage): Promise<void> {
  if (config.resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: config.mailFrom,
        to: [message.to],
        subject: message.subject,
        text: message.body,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const details = (await response.text()).slice(0, 500);
      throw new Error(`Resend API returned ${response.status}${details ? `: ${details}` : ''}`);
    }
    return;
  }

  const to = message.toName ? `"${message.toName.replace(/"/g, '')}" <${message.to}>` : message.to;
  const client = smtp();
  if (!client) {
    console.log(`\n[mail] ─────────────────────────────────────────────\n[mail] to: ${message.to}\n[mail] subject: ${message.subject}\n[mail] ${message.body.replace(/\n/g, '\n[mail] ')}\n[mail] ─────────────────────────────────────────────`);
    return;
  }
  await client.sendMail({ from: config.mailFrom, to, subject: message.subject, text: message.body });
}

/** Delivers a batch of outbox records without letting one bad address break the others. */
export async function deliverOutbox(messages: Array<{ to: string; toName?: string; subject: string; body: string }>): Promise<void> {
  for (const message of messages) {
    try {
      await sendMail(message);
    } catch (error) {
      console.error(`[mail] could not deliver "${message.subject}" to ${message.to}:`, (error as Error).message);
    }
  }
}
