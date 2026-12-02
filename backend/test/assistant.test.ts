import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.DB_DRIVER = 'file';
process.env.GEMINI_API_KEY = 'test-gemini-key';
process.env.GEMINI_MODEL = 'gemini-test-model';

const [{ generateAssistantReply }, { hydrateSnapshot }] = await Promise.all([
  import('../src/assistant'),
  import('../src/domain'),
]);

test('sends only role-scoped aggregate Eventopia data to Gemini', async () => {
  hydrateSnapshot([
    {
      collection: 'events',
      id: 'mine',
      data: { id: 'mine', organizerId: 'org-1', title: 'My demo event', date: '2026-12-10', status: 'published', category: 'Conference', venueId: 'v1', maxParticipants: 80, budget: 120000 },
    },
    {
      collection: 'events',
      id: 'other',
      data: { id: 'other', organizerId: 'org-2', title: 'Other organizer private event', date: '2026-12-11', status: 'draft', venueId: 'v1', maxParticipants: 20, budget: 50000 },
    },
    {
      collection: 'venues',
      id: 'v1',
      data: { id: 'v1', name: 'Grand Hall', location: 'North Campus', type: 'Hall', capacity: 100, status: 'available', facilities: ['Projector'] },
    },
    {
      collection: 'registrations',
      id: 'reg1',
      data: { id: 'reg1', eventId: 'mine', userId: 'guest1', status: 'pending', checkedInAt: null },
    },
    {
      collection: 'users',
      id: 'guest1',
      data: { id: 'guest1', name: 'Private Guest Name', email: 'private-guest@example.test' },
    },
  ]);

  const originalFetch = globalThis.fetch;
  let requestUrl = '';
  let requestInit: RequestInit | undefined;
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Use Grand Hall for your event.' }] } }] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    const reply = await generateAssistantReply(
      { id: 'org-1', email: 'organizer@example.test', role: 'organizer', status: 'active' },
      'Which venue fits my demo?',
      [{ role: 'user', text: 'I need help planning.' }],
      'planning',
    );
    assert.equal(reply, 'Use Grand Hall for your event.');
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requestUrl, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent');
  assert.equal(new Headers(requestInit?.headers).get('x-goog-api-key'), 'test-gemini-key');
  const payload = JSON.parse(String(requestInit?.body));
  const systemInstruction = payload.system_instruction.parts[0].text as string;
  assert.match(systemInstruction, /My demo event/);
  assert.match(systemInstruction, /Grand Hall/);
  assert.doesNotMatch(systemInstruction, /Other organizer private event|Private Guest Name|private-guest@example\.test/);
});
