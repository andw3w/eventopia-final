/**
 * Staff accounts created in the admin area arrive without a password. They get a one-time code by email
 * which they can exchange for a password with the regular "reset password" form (POST /auth/password/reset).
 */
import { config } from './config';
import { hashSecret, newResetCode } from './crypto';
import { sendMail } from './mailer';
import type { Persistence, Row } from './store/types';

export async function sendSetPasswordCode(store: Persistence, user: Row): Promise<void> {
  const email = String(user.email ?? '').trim().toLowerCase();
  if (!email) return;
  if (await store.getCredential(user.id)) return;

  const code = newResetCode();
  const secret = hashSecret(code);
  await store.putResetCode({
    email,
    salt: secret.salt,
    hash: secret.hash,
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
  });

  await sendMail({
    to: email,
    toName: String(user.name ?? ''),
    subject: 'Your Eventopia account is ready',
    body: `Hi ${String(user.name ?? '').split(' ')[0]},\n\nAn Eventopia administrator created an account for you. Use this code to set your password: ${code}\n\nIt expires in 15 minutes. Set it here: ${config.publicSiteUrl}/forgot-password (enter this email address and the code above).\n\n— Eventopia`,
  });
}
