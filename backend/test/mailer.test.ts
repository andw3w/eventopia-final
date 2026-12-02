import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.RESEND_API_KEY = 'test-resend-key';
process.env.MAIL_FROM = 'Eventopia <invites@example.com>';

const { sendMail } = await import('../src/mailer');

test('sends invitation mail through the Resend HTTPS API', async () => {
  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(null, { status: 200 });
  };

  try {
    await sendMail({
      to: 'guest@example.com',
      toName: 'Alex Rivera',
      subject: 'Your invitation',
      body: 'Please RSVP.',
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requestUrl, 'https://api.resend.com/emails');
  assert.equal(new Headers(requestInit?.headers).get('authorization'), 'Bearer test-resend-key');
  assert.deepEqual(JSON.parse(String(requestInit?.body)), {
    from: 'Eventopia <invites@example.com>',
    to: ['guest@example.com'],
    subject: 'Your invitation',
    text: 'Please RSVP.',
  });
});

test('reports Resend API failures', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('sender domain is not verified', { status: 403 });

  try {
    await assert.rejects(
      sendMail({ to: 'guest@example.com', subject: 'Your invitation', body: 'Please RSVP.' }),
      /Resend API returned 403: sender domain is not verified/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
