import assert from 'node:assert/strict';
import { test } from 'node:test';

delete process.env.SMTP_URL;
process.env.DB_DRIVER = 'file';
process.env.GMAIL_USER = 'hackathon@example.com';
process.env.GMAIL_APP_PASSWORD = 'abcd efgh ijkl mnop';
delete process.env.MAIL_FROM;

const { config } = await import('../src/config');
const { deliverOutbox } = await import('../src/mailer');

test('builds Gmail SMTP settings from the account and app password', () => {
  assert.equal(
    config.smtpUrl,
    'smtps://hackathon%40example.com:abcdefghijklmnop@smtp.gmail.com:465',
  );
  assert.equal(config.mailFrom, 'Eventopia <hackathon@example.com>');
});

test('marks outbox email failed rather than logging it as delivered when SMTP is missing', async () => {
  config.smtpUrl = '';
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await deliverOutbox([{ to: 'guest@example.com', subject: 'Invitation', body: 'RSVP link' }]);
    assert.deepEqual(result, [{ status: 'failed', reason: 'smtp_not_configured' }]);
  } finally {
    console.error = originalError;
  }
});
