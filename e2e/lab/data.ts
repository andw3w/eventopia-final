/**
 * Fixed demo data for the lab runs (performance + visual regression). Everything a page shows must be the same on
 * every run and every machine: fixed titles, fixed dates, and a frozen browser clock (LAB_NOW).
 */
export const LAB_NOW = new Date('2026-11-27T10:00:00+08:00');
export const LAB_STORAGE = 'e2e/.output/auth/lab-organizer.json';

export const LAB_VENUE = { name: 'Grand Ballroom', building: 'Marco Polo Plaza', location: 'Level 2', type: 'Function Hall', capacity: 400, facilities: ['Projector', 'Stage', 'Sound system'], description: 'A pillarless ballroom with a stage and full sound system.', hourlyRate: 0, status: 'available', hue: 30 };

export const LAB_EVENTS = [
  { title: 'Visayas Business Summit', category: 'Conferences & Conventions', date: '2027-02-18', startTime: '09:00', endTime: '17:00', tags: ['Executive'], general: 0, vip: 2500, tagline: 'Two days of ideas for the region’s business leaders.' },
  { title: 'Cebu Product Week', category: 'Product Launches', date: '2027-03-04', startTime: '13:00', endTime: '19:00', tags: ['AI & Tech'], general: 1200, vip: 3500, tagline: 'Launch nights with the teams behind the products.' },
  { title: 'Leadership Studio', category: 'Workshops & Training', date: '2027-03-20', startTime: '08:30', endTime: '16:30', tags: ['Design'], general: 800, vip: 2000, tagline: 'A hands-on day of coaching for new managers.' },
  { title: 'Harbour Trade Expo', category: 'Trade Shows & Exhibitions', date: '2027-04-09', startTime: '10:00', endTime: '18:00', tags: ['Sustainability'], general: 0, vip: 1500, tagline: 'Suppliers, makers and buyers under one roof.' },
] as const;

/** Slug of the event used for the event detail page. */
export const LAB_DETAIL = '/events/visayas-business-summit';
