import { test as setup, expect } from '@playwright/test';
import { apiAs } from '../support/fixtures';
import { LAB_EVENTS, LAB_STORAGE, LAB_VENUE } from './data';

/** Fills the lab backend (fresh database each run) with the fixed demo data and saves an organizer session. */
setup('seed the lab data', async ({ baseURL, request }) => {
  const api = await apiAs(baseURL!, 'organizer');
  await api.action('saveVenue', LAB_VENUE, api.userId);
  const venue = (await api.workspace()).venues.find((v) => v.name === LAB_VENUE.name)!;
  for (const e of LAB_EVENTS) {
    await api.action('createEvent', {
      title: e.title, tagline: e.tagline, category: e.category, date: e.date, startTime: e.startTime, endTime: e.endTime,
      description: `${e.tagline} Join us at the ${LAB_VENUE.name} for talks, workshops and an evening reception.`,
      poster: null, venueId: venue.id, organizerId: api.userId, organizerName: 'Olivia Santos', organizerContact: 'organizer@eventopia.test',
      maxParticipants: 240, registrationDeadline: '2027-01-31', requirements: [], status: 'published', access: 'application',
      budget: 100000, budgetPlan: { Venue: 30000, Catering: 28000, 'Production/AV': 20000, Speakers: 14000, Marketing: 8000 },
      tags: [...e.tags], prices: { general: e.general, vip: e.vip, speaker: 0 }, vipSeats: 20,
    }, api.userId);
  }
  const ws = await api.workspace();
  expect(ws.events.filter((e) => e.status === 'published')).toHaveLength(LAB_EVENTS.length);
  await api.ctx.dispose();

  const r = await request.post('/api/auth/login', { data: { email: 'organizer@eventopia.test', password: 'Organizer#2026', remember: true } });
  expect(r.ok()).toBeTruthy();
  await request.storageState({ path: LAB_STORAGE });
});
