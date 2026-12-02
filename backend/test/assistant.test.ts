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
      collection: 'registrations',
      id: 'reg2',
      data: { id: 'reg2', eventId: 'mine', userId: 'guest2', status: 'approved', rsvp: 'accepted', checkedInAt: null },
    },
    {
      collection: 'reservations',
      id: 'reservation1',
      data: { id: 'reservation1', eventId: 'mine', requestedBy: 'org-1', venueId: 'v1', title: 'My venue booking', date: '2026-12-10', startTime: '09:00', endTime: '12:00', attendees: 60, status: 'approved' },
    },
    {
      collection: 'reservations',
      id: 'reservation2',
      data: { id: 'reservation2', eventId: 'other', requestedBy: 'org-2', venueId: 'v1', title: 'Other organizer private booking', date: '2026-12-11', startTime: '09:00', endTime: '12:00', attendees: 20, status: 'pending' },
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
  const systemInstructions: string[] = [];
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    const requestBody = JSON.parse(String(init?.body));
    systemInstructions.push(requestBody.system_instruction.parts[0].text);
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
    await generateAssistantReply(
      { id: 'org-1', email: 'organizer@example.test', role: 'organizer', status: 'active' },
      'What can you help me with?',
      [],
      'concierge',
    );
    assert.equal(reply, 'Use Grand Hall for your event.');
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(requestUrl, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test-model:generateContent');
  assert.equal(new Headers(requestInit?.headers).get('x-goog-api-key'), 'test-gemini-key');
  const planningInstruction = systemInstructions[0];
  const conciergeInstruction = systemInstructions[1];
  assert.match(planningInstruction, /My demo event/);
  assert.match(planningInstruction, /Grand Hall/);
  assert.match(planningInstruction, /My venue booking/);
  assert.match(planningInstruction, /"confirmed":1/);
  assert.match(planningInstruction, /Help plan events using the actual venues/);
  assert.match(conciergeInstruction, /approvals, attendance, schedules, venues, and budgets/);
  assert.doesNotMatch(planningInstruction, /Other organizer private event|Other organizer private booking|Private Guest Name|private-guest@example\.test/);
  assert.doesNotMatch(conciergeInstruction, /Other organizer private event|Other organizer private booking|Private Guest Name|private-guest@example\.test/);
});
