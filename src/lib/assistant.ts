/**
 * Rule-based planning assistant.
 * Parses keywords from the prompt and scores the loaded venues, events and bookings.
 * No model and no network — the UI labels it as rule-based.
 */
import type { CampusEvent, EventCategory, ExpenseCategory, Reservation, Venue } from '@/types';
import { addDaysYMD, fmtDate, overlaps, parseYMD, money, todayYMD } from '@/lib/utils';

export type Scenario = 'wedding' | 'seminar' | 'sports' | 'conference';
export type Intent = 'venue' | 'budget' | 'plan' | 'schedule';

export interface Ctx { scenario: Scenario; pax: number; budget: number | null; date: string | null; hours: number }

export interface RecCard {
  id: string;
  kind: Intent;
  title: string;
  description: string;
  price: number;
  priceNote: string;
  score: number; // 0–100 suitability
  reasons: string[];
  availability: { ok: boolean; text: string };
  details: [string, string][];
  meta?: { venueId?: string; date?: string; budget?: number; tasks?: { title: string; daysBefore: number; priority: 'low' | 'medium' | 'high' }[] };
  badge?: string;
}

export interface Reply { text: string; ctx: Ctx; intents: Intent[]; cards: RecCard[]; followUps: string[] }

export const SCENARIOS: Record<Scenario, { label: string; pax: number; hours: number; budget: number; types: Venue['type'][]; facilities: string[]; days: number[]; start: string; category: EventCategory; split: Partial<Record<ExpenseCategory, number>> }> = {
  wedding: { label: 'Appreciation night / launch party', pax: 150, hours: 5, budget: 5200000, types: ['Atrium', 'Mezzanine'], facilities: ['Banquet kitchen', 'Champagne bar', 'Festoon lighting', 'Acoustic piano', 'Wireless PA', 'Retractable glass roof'], days: [5, 6], start: '18:30', category: 'Team-Building & Appreciation Events',
    split: { Catering: 0.44, Venue: 0.22, 'Production/AV': 0.14, Speakers: 0.1, Marketing: 0.1 } },
  seminar: { label: 'Board meeting / networking', pax: 70, hours: 3, budget: 870000, types: ['Mezzanine', 'Pavilion'], facilities: ['Discreet PA', 'Wireless mics ×8', 'LED wall', 'Ceiling speakers', 'Acoustic piano'], days: [2, 3, 4], start: '18:00', category: 'Board, Shareholder & Networking Events',
    split: { Venue: 0.28, Catering: 0.3, Speakers: 0.22, 'Production/AV': 0.1, Marketing: 0.1 } },
  sports: { label: 'Workshop / training', pax: 40, hours: 5, budget: 810000, types: ['Pavilion', 'Atrium'], facilities: ['Breakout dividers', 'Garden terrace access', 'Banquet kitchen', 'LED wall'], days: [6, 0], start: '10:00', category: 'Workshops & Training',
    split: { Venue: 0.3, Speakers: 0.3, Catering: 0.2, 'Production/AV': 0.08, Marketing: 0.12 } },
  conference: { label: 'Conference / trade show', pax: 200, hours: 8, budget: 9300000, types: ['Hall', 'Pavilion'], facilities: ['Line-array sound', 'Dual 4K projection', 'Livestream kit', 'Simultaneous interpretation', 'Stage lighting rig'], days: [3, 4], start: '09:00', category: 'Conferences & Conventions',
    split: { Venue: 0.26, Catering: 0.2, 'Production/AV': 0.18, Speakers: 0.26, Marketing: 0.1 } },
};

export const scenarioFromCategory = (c: EventCategory): Scenario =>
  c === 'Workshops & Training' ? 'sports'
    : c === 'Conferences & Conventions' || c === 'Trade Shows & Exhibitions' ? 'conference'
    : c === 'Product Launches' || c === 'Team-Building & Appreciation Events' ? 'wedding'
    : 'seminar';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

export function parse(text: string, prev?: Ctx): { ctx: Ctx; intents: Intent[]; scenarioExplicit: boolean } {
  const t = text.toLowerCase();
  let scenario: Scenario | null = null;
  if (/wedding|gala|dinner|reception|bridal|celebration|concert|launch|appreciation|team.?building|awards?|party/.test(t)) scenario = 'wedding';
  else if (/masterclass|workshop|atelier|class|retreat|hands.?on|training|bootcamp/.test(t)) scenario = 'sports';
  else if (/conference|congress|summit|convention|symposium|forum|trade.?show|exhibit|expo/.test(t)) scenario = 'conference';
  else if (/seminar|salon|talk|lecture|breakfast|panel|webinar|board|shareholder|networking|agm/.test(t)) scenario = 'seminar';
  const sc = scenario ?? prev?.scenario ?? 'seminar';
  const def = SCENARIOS[sc];

  let pax: number | null = null;
  const pm = t.match(/(\d[\d,]*)\s*(?:\+\s*)?(pax|guests?|people|participants?|attendees?|students?|persons?|delegates?|players?|athletes?|heads?)/) ?? t.match(/\bfor\s+(\d[\d,]{1,})\b/);
  if (pm) pax = Number(pm[1].replace(/,/g, ''));

  let budget: number | null = null;
  const bm = t.match(/(?:₱\s?|\bphp\s?|\bp(?=\d)|\$\s?)(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b/) ?? t.match(/(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\s*(?:pesos?|php)\b/) ?? t.match(/budget\D{0,12}(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b/) ?? t.match(/(\d+(?:\.\d+)?)\s*(k|m)\b(?!\s*(pax|guests|people))/);
  if (bm) { budget = Number(bm[1].replace(/,/g, '')) * (bm[2] === 'k' ? 1e3 : bm[2] === 'm' ? 1e6 : 1); if (budget < 5000) budget = null; }

  let date: string | null = null;
  const today = todayYMD();
  const iso = t.match(/(20\d\d-\d\d-\d\d)/);
  const md = t.match(new RegExp(`\\b(${MONTHS.join('|')})[a-z]*\\.?\\s+(\\d{1,2})\\b`));
  if (iso) date = iso[1];
  else if (md) {
    const now = parseYMD(today);
    let d = new Date(now.getFullYear(), MONTHS.indexOf(md[1]), Number(md[2]));
    if (d < now) d = new Date(now.getFullYear() + 1, MONTHS.indexOf(md[1]), Number(md[2]));
    date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  } else if (/tomorrow/.test(t)) date = addDaysYMD(today, 1);
  else if (/next week/.test(t)) date = addDaysYMD(today, 7);
  else if (/next month/.test(t)) date = addDaysYMD(today, 30);
  else if (/in (\d+) (day|week)s?/.test(t)) { const m = t.match(/in (\d+) (day|week)s?/)!; date = addDaysYMD(today, Number(m[1]) * (m[2] === 'week' ? 7 : 1)); }

  const intents: Intent[] = [];
  if (/venue|where|place|hall|room|location|space|gym|auditorium|chapel/.test(t)) intents.push('venue');
  if (/budget|cost|price|expens|how much|afford|package|spend|cheap/.test(t)) intents.push('budget');
  if (/plan|checklist|prepar|task|to-?do|organi[sz]e|steps|what do i need/.test(t)) intents.push('plan');
  if (/schedule|when|date|timeline|program|agenda|run of show|time/.test(t)) intents.push('schedule');

  const keepPrev = !scenario || scenario === prev?.scenario;
  return {
    ctx: {
      scenario: sc,
      pax: pax ?? (keepPrev && prev ? prev.pax : def.pax),
      budget: budget ?? (keepPrev && prev ? prev.budget : null),
      date: date ?? (keepPrev && prev ? prev.date : null),
      hours: def.hours,
    },
    intents: intents.length ? intents : ['venue', 'budget'],
    scenarioExplicit: !!scenario,
  };
}

interface Data { venues: Venue[]; events: CampusEvent[]; reservations: Reservation[] }

function bookingsOn(d: Data, venueId: string, date: string, start: string, end: string) {
  const ev = d.events.filter((e) => e.venueId === venueId && e.date === date && e.status === 'published' && overlaps(e.startTime, e.endTime, start, end)).map((e) => e.title);
  const rs = d.reservations.filter((r) => r.venueId === venueId && r.date === date && (r.status === 'approved' || r.status === 'pending') && !r.eventId && overlaps(r.startTime, r.endTime, start, end)).map((r) => r.title);
  return [...ev, ...rs];
}
const endTime = (start: string, hours: number) => { const [h, m] = start.split(':').map(Number); const e = Math.min(23 * 60 + 30, h * 60 + m + hours * 60); return `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; };

function nextFree(d: Data, venueId: string, ctx: Ctx, from: string) {
  const def = SCENARIOS[ctx.scenario];
  for (let i = 0; i < 60; i++) {
    const day = addDaysYMD(from, i);
    if (!def.days.includes(parseYMD(day).getDay())) continue;
    if (!bookingsOn(d, venueId, day, def.start, endTime(def.start, ctx.hours)).length) return day;
  }
  return null;
}

export function venueCards(d: Data, ctx: Ctx): RecCard[] {
  const def = SCENARIOS[ctx.scenario];
  const start = def.start, end = endTime(start, ctx.hours);
  const from = ctx.date ?? addDaysYMD(todayYMD(), 7);
  return d.venues.map((v) => {
    const reasons: string[] = [];
    let score = 0;
    if (v.capacity < ctx.pax) { score += Math.round((v.capacity / ctx.pax) * 25); reasons.push(`Holds ${v.capacity} — short of ${ctx.pax}; would need overflow space`); }
    else {
      const fit = ctx.pax / v.capacity;
      score += fit >= 0.55 ? 38 : fit >= 0.3 ? 30 : 18;
      reasons.push(fit >= 0.55 ? `Right-sized: ${ctx.pax} guests fill ${Math.round(fit * 100)}% of ${v.capacity} seats` : `Fits comfortably (capacity ${v.capacity}) ${fit < 0.3 ? '— may feel empty' : ''}`.trim());
    }
    if (def.types.includes(v.type)) { score += 25; reasons.push(`${v.type} suits a ${def.label.toLowerCase()}`); }
    else score += 6;
    const fac = v.facilities.filter((f) => def.facilities.includes(f));
    score += Math.min(20, fac.length * 6);
    if (fac.length) reasons.push(`Has ${fac.slice(0, 3).join(', ').toLowerCase()}`);
    let availability: RecCard['availability'];
    let date: string | undefined;
    if (v.status === 'maintenance') { availability = { ok: false, text: 'Under maintenance' }; score = Math.round(score * 0.3); }
    else if (ctx.date) {
      const clash = bookingsOn(d, v.id, ctx.date, start, end);
      if (clash.length) { const alt = nextFree(d, v.id, ctx, addDaysYMD(ctx.date, 1)); availability = { ok: false, text: `Booked ${fmtDate(ctx.date, 'MMM d')} (${clash[0]})${alt ? ` · next free ${fmtDate(alt, 'EEE MMM d')}` : ''}` }; date = alt ?? undefined; score -= 8; }
      else { availability = { ok: true, text: `Available ${fmtDate(ctx.date, 'EEE, MMM d')} · ${start}–${end}` }; date = ctx.date; score += 15; reasons.push('Free on your preferred date'); }
    } else {
      const nf = nextFree(d, v.id, ctx, from);
      availability = nf ? { ok: true, text: `Next free ${fmtDate(nf, 'EEE, MMM d')}` } : { ok: false, text: 'Fully booked for 60 days' };
      date = nf ?? undefined; score += nf ? 12 : 0;
    }
    const price = v.hourlyRate * ctx.hours;
    if (ctx.budget && price > ctx.budget * 0.3) { score -= 10; reasons.push(`Venue alone is ${Math.round((price / ctx.budget) * 100)}% of your budget`); }
    if (v.partner) reasons.push('Off-site partner venue');
    return {
      id: `v-${v.id}`, kind: 'venue' as const, title: v.name, description: v.description, price, priceNote: `${ctx.hours} h × ${money(v.hourlyRate)}/h${v.partner ? ' (partner rate)' : ' (internal rate)'}`,
      score: Math.max(5, Math.min(99, score)), reasons: reasons.slice(0, 4), availability,
      details: [['Type', v.type], ['Capacity', `${v.capacity}`], ['Location', v.location], ['Facilities', v.facilities.slice(0, 4).join(', ')]],
      meta: { venueId: v.id, date }, badge: v.partner ? 'Partner' : 'In house',
    } satisfies RecCard;
  }).sort((a, b) => b.score - a.score).slice(0, 3);
}

export function budgetCards(ctx: Ctx): RecCard[] {
  const def = SCENARIOS[ctx.scenario];
  const base = ctx.budget ?? Math.round((def.budget * Math.max(0.4, ctx.pax / def.pax)) / 1000) * 1000;
  const tiers = [
    { k: 'Lean', f: ctx.budget ? 0.78 : 0.7, d: 'Covers the essentials with in-house resources, a volunteer crew and simple florals.' },
    { k: 'Balanced', f: 1, d: 'Recommended mix of quality and cost — the typical choice for events of this size.' },
    { k: 'Premium', f: 1.3, d: 'Elevated food, production and souvenirs for a showcase event.' },
  ];
  return tiers.map((t) => {
    const total = Math.round((base * t.f) / 500) * 500;
    const lines = (Object.entries(def.split) as [ExpenseCategory, number][]).sort((a, b) => b[1] - a[1]).map(([c, p]) => [c, money(Math.round(total * p))] as [string, string]);
    let score = t.k === 'Balanced' ? 88 : 72;
    const reasons = [`≈ ${money(Math.round(total / Math.max(1, ctx.pax)))} per head for ${ctx.pax} people`, `Biggest line: ${lines[0][0].toLowerCase()} (${Math.round(Object.values(def.split).sort((a, b) => b - a)[0] * 100)}%)`];
    let availability: RecCard['availability'] = { ok: true, text: 'No budget stated — benchmark estimate' };
    if (ctx.budget) {
      const diff = ctx.budget - total;
      availability = diff >= 0 ? { ok: true, text: `Within budget · ${money(diff)} buffer` } : { ok: false, text: `${money(-diff)} over your ${money(ctx.budget)}` };
      score = diff >= 0 ? (diff / ctx.budget < 0.3 ? 94 : 80) : Math.max(25, 70 - Math.round((-diff / ctx.budget) * 100));
      if (diff >= 0 && diff / ctx.budget >= 0.1) reasons.push('Leaves a 10%+ contingency reserve');
    }
    if (t.k === 'Lean') reasons.push('Use in-house AV and the house caterer to save');
    if (t.k === 'Premium') reasons.push('Consider sponsors or registration fees to offset');
    return { id: `b-${t.k}`, kind: 'budget' as const, title: `${t.k} package`, description: t.d, price: total, priceNote: 'estimated total', score, reasons, availability, details: lines, meta: { budget: total }, badge: t.k === 'Balanced' ? 'Recommended' : undefined } satisfies RecCard;
  });
}

const PLANS: Record<Scenario, { phase: string; daysBefore: number; share: number; tasks: [string, 'low' | 'medium' | 'high'][]; why: string }[]> = {
  wedding: [
    { phase: 'Book & budget', daysBefore: 90, share: 0.35, why: 'Chapels and receptions on Saturdays book out early.', tasks: [['Reserve chapel and reception venue', 'high'], ['Set budget with families', 'high'], ['Shortlist caterers and request tastings', 'medium']] },
    { phase: 'Suppliers & invites', daysBefore: 45, share: 0.4, why: 'Locks in suppliers and gives guests a month to RSVP.', tasks: [['Send invitations with QR RSVP', 'high'], ['Confirm florist, photo & video', 'medium'], ['Arrange guest transportation', 'low']] },
    { phase: 'Final details', daysBefore: 10, share: 0.2, why: 'Confirms headcount for catering and seating.', tasks: [['Finalize seating plan', 'medium'], ['Confirm final headcount with caterer', 'high'], ['Rehearsal with officiant', 'medium']] },
    { phase: 'Wedding day', daysBefore: 0, share: 0.05, why: 'A coordinator keeps the program on time.', tasks: [['Brief day-of coordinator and ushers', 'high'], ['Set up QR guest check-in', 'low']] },
  ],
  seminar: [
    { phase: 'Concept & speakers', daysBefore: 30, share: 0.3, why: 'Speakers need lead time; venue requests need approval.', tasks: [['Confirm speakers and topics', 'high'], ['Request venue reservation', 'high'], ['Draft program flow', 'medium']] },
    { phase: 'Promotion', daysBefore: 14, share: 0.25, why: 'Two weeks of promotion drives registrations.', tasks: [['Publish event on Eventopia', 'high'], ['Post on college pages and group chats', 'medium'], ['Prepare certificates template', 'low']] },
    { phase: 'Logistics', daysBefore: 3, share: 0.35, why: 'Locks in snacks and tech based on approved count.', tasks: [['Order snacks for approved count', 'medium'], ['Tech check: mics, projector, slides', 'high'], ['Print attendance backup list', 'low']] },
    { phase: 'Event day & after', daysBefore: 0, share: 0.1, why: 'Feedback is freshest the same day.', tasks: [['Run QR check-in at the door', 'high'], ['Publish evaluation form', 'medium'], ['Release certificates', 'medium']] },
  ],
  sports: [
    { phase: 'Rules & venue', daysBefore: 45, share: 0.25, why: 'Gym and quad slots are contested during intramurals season.', tasks: [['Reserve gym/quad and backup dates', 'high'], ['Publish rules and eligibility', 'high'], ['Recruit referees and marshals', 'medium']] },
    { phase: 'Teams & safety', daysBefore: 21, share: 0.3, why: 'Medical standby and waivers are mandatory for contact sports.', tasks: [['Collect team rosters and waivers', 'high'], ['Book medical standby team', 'high'], ['Order medals and trophies', 'medium']] },
    { phase: 'Equipment & bracket', daysBefore: 5, share: 0.35, why: 'Brackets depend on final team count.', tasks: [['Finalize brackets and schedule', 'high'], ['Inspect equipment and scoreboard', 'medium'], ['Arrange hydration stations', 'medium']] },
    { phase: 'Game day', daysBefore: 0, share: 0.1, why: 'Smooth ingress keeps games on schedule.', tasks: [['QR check-in for athletes', 'high'], ['Post live results', 'low']] },
  ],
  conference: [
    { phase: 'Program & partners', daysBefore: 75, share: 0.3, why: 'Keynotes and sponsors commit months ahead.', tasks: [['Secure keynote speakers', 'high'], ['Reserve auditorium and breakout rooms', 'high'], ['Open call for papers/presenters', 'medium']] },
    { phase: 'Registration', daysBefore: 40, share: 0.25, why: 'Early registration helps size catering and kits.', tasks: [['Open registration on Eventopia', 'high'], ['Prepare delegate kits', 'medium'], ['Coordinate accommodation for guests', 'low']] },
    { phase: 'Production', daysBefore: 7, share: 0.35, why: 'AV rehearsal prevents day-one delays.', tasks: [['AV and livestream rehearsal', 'high'], ['Finalize catering for approved count', 'high'], ['Print program and IDs', 'medium']] },
    { phase: 'Conference days', daysBefore: 0, share: 0.1, why: 'Fast ingress sets the tone.', tasks: [['Run QR registration desks', 'high'], ['Publish session evaluations', 'medium'], ['Issue certificates of attendance', 'medium']] },
  ],
};

export function planCards(ctx: Ctx): RecCard[] {
  const total = ctx.budget ?? SCENARIOS[ctx.scenario].budget;
  return PLANS[ctx.scenario].map((p, i) => {
    const due = ctx.date ? addDaysYMD(ctx.date, -p.daysBefore) : null;
    const late = due ? due < todayYMD() : false;
    return {
      id: `p-${i}`, kind: 'plan' as const, title: p.daysBefore ? `${p.phase} · ${p.daysBefore} days before` : p.phase, description: p.why,
      price: Math.round((total * p.share) / 500) * 500, priceNote: 'expected spend in this phase', score: Math.round(100 - i * 6 - (late ? 10 : 0)),
      reasons: p.tasks.map(([t]) => t), availability: due ? { ok: !late, text: late ? `Start now — target was ${fmtDate(due, 'MMM d')}` : `Start by ${fmtDate(due, 'EEE, MMM d')}` } : { ok: true, text: 'Set an event date for deadlines' },
      details: p.tasks.map(([t, pr]) => [t, pr]), meta: { tasks: p.tasks.map(([title, priority]) => ({ title, priority, daysBefore: p.daysBefore })) },
      badge: i === 0 ? 'Start here' : undefined,
    } satisfies RecCard;
  });
}

const RUN_OF_SHOW: Record<Scenario, [string, string][]> = {
  wedding: [['15:00', 'Guest arrival & QR check-in'], ['15:30', 'Ceremony at the chapel'], ['16:30', 'Photos & cocktail hour'], ['18:00', 'Reception program & dinner'], ['20:00', 'Dancing / send-off']],
  seminar: [['13:00', 'Registration & QR check-in'], ['13:30', 'Opening & invocation'], ['13:45', 'Talk 1'], ['14:45', 'Break & snacks'], ['15:00', 'Talk 2 + open forum'], ['16:30', 'Evaluation & certificates']],
  sports: [['07:00', 'Athlete check-in & warm-up'], ['08:00', 'Opening parade'], ['09:00', 'Eliminations'], ['12:00', 'Lunch break'], ['13:00', 'Semifinals'], ['15:00', 'Finals & awarding']],
  conference: [['08:00', 'Delegate registration'], ['09:00', 'Opening & keynote'], ['10:30', 'Plenary panel'], ['12:00', 'Lunch & exhibits'], ['13:30', 'Breakout sessions'], ['16:00', 'Synthesis & closing']],
};

export function scheduleCards(d: Data, ctx: Ctx, preferredVenue?: string): RecCard[] {
  const def = SCENARIOS[ctx.scenario];
  const venueId = preferredVenue ?? venueCards(d, ctx)[0]?.meta?.venueId;
  const venue = d.venues.find((v) => v.id === venueId);
  const start = ctx.date && ctx.date > todayYMD() ? addDaysYMD(ctx.date, -7) : addDaysYMD(todayYMD(), 10);
  const out: RecCard[] = [];
  for (let i = 0; i < 45 && out.length < 3; i++) {
    const day = addDaysYMD(start, i);
    const dow = parseYMD(day).getDay();
    if (!def.days.includes(dow) || day <= todayYMD()) continue;
    const clash = venue ? bookingsOn(d, venue.id, day, def.start, endTime(def.start, ctx.hours)) : [];
    if (clash.length) continue;
    const same = d.events.filter((e) => e.date === day && e.status === 'published');
    const score = Math.max(40, 95 - same.length * 12 - (ctx.date ? Math.abs((+parseYMD(day) - +parseYMD(ctx.date)) / 864e5) * 2 : i));
    out.push({
      id: `s-${day}`, kind: 'schedule', title: fmtDate(day, 'EEEE, MMMM d'), description: `${def.start}–${endTime(def.start, ctx.hours)}${venue ? ` at ${venue.name}` : ''}`,
      price: venue ? venue.hourlyRate * ctx.hours : 0, priceNote: venue ? 'venue cost that day' : '—', score: Math.round(score),
      reasons: [same.length ? `${same.length} other house event(s) that day` : 'No competing house events', `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow]} is ideal for ${def.label.toLowerCase()}s`, ctx.date && day === ctx.date ? 'Matches your preferred date' : ''].filter(Boolean),
      availability: { ok: true, text: venue ? `${venue.name} is free` : 'Open date' },
      details: RUN_OF_SHOW[ctx.scenario].map(([t, a]) => [t, a]), meta: { venueId: venue?.id, date: day },
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function respond(text: string, d: Data, prev?: Ctx): Reply {
  const { ctx, intents } = parse(text, prev);
  const def = SCENARIOS[ctx.scenario];
  const cards: RecCard[] = [];
  const parts: string[] = [];
  const summary = `${def.label} · about ${ctx.pax.toLocaleString()} people${ctx.budget ? ` · ${money(ctx.budget)} budget` : ''}${ctx.date ? ` · ${fmtDate(ctx.date, 'EEE, MMM d')}` : ''}`;
  if (intents.includes('venue')) { const v = venueCards(d, ctx); cards.push(...v); parts.push(v[0] ? `Top venue pick: ${v[0].title} (${v[0].score}% match).` : 'I could not find a matching venue.'); }
  if (intents.includes('budget')) { const b = budgetCards(ctx); cards.push(...b); parts.push(`The Balanced package comes to ${money(b[1].price)}.`); }
  if (intents.includes('plan')) { cards.push(...planCards(ctx)); parts.push(`Here is a ${PLANS[ctx.scenario].length}-phase plan you can add straight to your task board.`); }
  if (intents.includes('schedule')) { const s = scheduleCards(d, ctx, cards.find((c) => c.kind === 'venue')?.meta?.venueId); cards.push(...s); parts.push(s[0] ? `Best date option: ${s[0].title}.` : 'No open dates found in the next weeks — try another venue.'); }
  const followUps = [
    !intents.includes('budget') && `What budget do I need for ${ctx.pax} people?`,
    !intents.includes('plan') && 'Give me a planning checklist',
    !intents.includes('schedule') && 'Suggest the best dates and a program',
    !intents.includes('venue') && 'Which venue fits best?',
    ctx.budget ? `What if my budget is ${money(Math.round(ctx.budget * 0.7))}?` : `Plan it with a ${money(def.budget / 2)} budget`,
  ].filter(Boolean).slice(0, 3) as string[];
  return { text: `Here's what I understood: ${summary}. ${parts.join(' ')}`, ctx, intents, cards, followUps };
}
