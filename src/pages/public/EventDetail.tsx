import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarPlus, CalendarX2, Check, Clock, Hourglass, ListChecks, Mail, MapPin, Share2, Users } from 'lucide-react';
import { TICKET_TIERS, TIER_LABEL, type CampusEvent } from '@/types';
import { useData } from '@/store/data';
import { applySeo, useSeo } from '@/hooks/useSeo';
import { Breadcrumbs, PublicLayout } from '@/components/public/PublicLayout';
import { EventPoster } from '@/components/event/EventPoster';
import { EventCard } from '@/components/event/EventCard';
import { LockedSection } from '@/components/ui/LockedSection';
import { ButtonLink, Button } from '@/components/ui/Button';
import { tierAvailability } from '@/components/event/TierPicker';
import { eventJsonLd, eventIcs, findPublicEvent, programmeFor, similarEvents, tierPrice } from '@/lib/publicEvents';
import { eventPhase, eventStats, registrationOpen, isUpcoming } from '@/lib/selectors';
import { cn, daysUntil, downloadText, fmtDate, money, timeRange } from '@/lib/utils';
import { toast } from '@/store/toast';
import { ContactHostModal } from '@/components/public/ContactHostModal';

export default function PublicEventDetail() {
  const { slug } = useParams();
  const events = useData((s) => s.events);
  const event = findPublicEvent(events, slug);
  if (event && slug !== event.slug) return <Navigate to={`/events/${event.slug}`} replace />; // old ID URLs → slug
  if (!event) return <EventNotFound />;
  return <Detail event={event} />;
}

function Detail({ event }: { event: CampusEvent }) {
  const venues = useData((s) => s.venues);
  const regs = useData((s) => s.registrations);
  const sessions = useData((s) => s.sessions);
  const events = useData((s) => s.events);
  const [copied, setCopied] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const venue = venues.find((v) => v.id === event.venueId);
  const st = eventStats({ registrations: regs }, event);
  const ro = registrationOpen(event, { registrations: regs });
  const phase = eventPhase(event);
  const cancelled = event.status === 'cancelled';
  const ended = phase === 'completed';
  const { vipLeft } = tierAvailability(event, regs);
  const programme = programmeFor(sessions, event);
  const similar = similarEvents(events, event);
  const tiers = TICKET_TIERS.filter((t) => t !== 'speaker' && (t !== 'vip' || (event.vipSeats ?? 0) > 0));
  const from = Math.min(...tiers.map((t) => event.prices?.[t] ?? 0));
  const d = daysUntil(event.registrationDeadline);
  const applyTo = `/events/${event.slug}/apply`;
  const inviteOnly = event.access === 'invite';

  useSeo({
    title: event.title,
    description: `${fmtDate(event.date, 'EEEE, MMMM d')} · ${venue?.name ?? 'Venue to be announced'}. ${event.tagline ?? event.description.slice(0, 120)}`,
    index: true, path: `/events/${event.slug}`, type: 'event',
  });
  // Structured data — event-level facts only (no applicant data ever appears in public markup).
  useEffect(() => {
    const el = document.createElement('script');
    el.type = 'application/ld+json'; el.id = 'event-jsonld';
    el.textContent = JSON.stringify(eventJsonLd(event, venue, regs, window.location.origin));
    document.getElementById('event-jsonld')?.remove();
    document.head.appendChild(el);
    return () => el.remove();
  }, [event, venue, regs]);

  const share = async () => {
    const url = `${window.location.origin}/events/${event.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: event.title, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); window.setTimeout(() => setCopied(false), 1800); toast.success('Link copied'); }
    } catch { /* dismissed */ }
  };
  const addToCalendar = () => { downloadText(`${event.slug}.ics`, eventIcs(event, venue, window.location.origin), 'text/calendar'); toast.success('Calendar file downloaded'); };

  const closedReason = cancelled ? 'This event was cancelled.' : ended ? 'This event has ended.' : !ro.open ? (ro.reason === 'Fully booked' ? 'Applications are full.' : 'Applications have closed.') : '';

  const stub = (
    <div className="rounded-[1.25rem] border border-line bg-surface p-5 shadow-[0_20px_40px_-32px_rgb(var(--c-shadow)/0.5)] sm:p-6">
      {closedReason ? (
        <>
          <p className="flex items-center gap-2 font-semibold text-ink">{cancelled ? <CalendarX2 className="h-5 w-5 text-danger" aria-hidden /> : <Hourglass className="h-5 w-5 text-muted" aria-hidden />}{closedReason}</p>
          <p className="mt-1 text-sm text-muted">{cancelled ? 'Applicants have been notified by the organizer.' : 'Have a look at what else is on this season.'}</p>
          <ButtonLink to="/events" variant="secondary" className="mt-4 w-full">Browse other events</ButtonLink>
        </>
      ) : inviteOnly ? (
        <>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">By invitation</p>
          <p className="mt-2 font-display text-xl leading-snug text-ink">This is a private, invitation-only evening.</p>
          <p className="mt-2 text-sm text-muted">The host invites guests personally. If you’ve received an invitation, your private RSVP link is in that email.</p>
          <ButtonLink to="/guest/access" size="lg" variant="secondary" className="mt-4 w-full" data-testid="invite-cta">I have an invitation</ButtonLink>
          <p className="mt-2.5 text-center text-xs text-muted">Applications aren’t open for this event</p>
        </>
      ) : (
        <>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Passes</p>
          <ul className="mt-3 divide-y divide-line/70">
            {tiers.map((t) => (
              <li key={t} className="flex items-baseline justify-between gap-3 py-2.5">
                <span className="min-w-0"><span className="block text-sm font-semibold">{TIER_LABEL[t]}</span>{t === 'vip' && <span className={cn('text-xs', vipLeft === 0 ? 'text-danger' : 'text-muted')}>{vipLeft === 0 ? 'Sold out' : `${vipLeft} of ${event.vipSeats} left`}</span>}</span>
                <span className="font-mono text-sm font-semibold">{tierPrice(event, t, money)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 grid grid-cols-2 gap-3 rounded-xl bg-surface2/70 p-3 text-sm">
            <div><dt className="text-xs text-muted">Seats left</dt><dd className={cn('font-semibold tabular', st.slotsLeft <= 10 && 'text-warning')}>{st.slotsLeft} of {event.maxParticipants}</dd></div>
            <div><dt className="text-xs text-muted">Apply by</dt><dd className="font-semibold">{fmtDate(event.registrationDeadline, 'MMM d')}{d >= 0 && d <= 3 && <span className="ml-1 text-xs font-normal text-warning">{d === 0 ? '· today' : `· ${d}d`}</span>}</dd></div>
          </dl>
          <ButtonLink to={applyTo} size="lg" className="mt-4 w-full" data-testid="apply-cta">Apply to attend <ArrowRight className="h-4 w-4" aria-hidden /></ButtonLink>
          <p className="mt-2.5 text-center text-xs text-muted">No account needed · reviewed by the organizer</p>
        </>
      )}
    </div>
  );

  return (
    <PublicLayout mainClassName="pb-28 lg:pb-0">
      <div className="mx-auto max-w-[1280px] px-4 pt-6 sm:px-6 lg:px-8">
        <Breadcrumbs items={[{ label: 'Events', to: '/events' }, { label: event.title }]} />

        {cancelled && (
          <div role="status" className="mt-4 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/[0.06] p-4 text-sm">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger" aria-hidden />
            <p><span className="font-semibold text-ink">This event has been cancelled.</span> <span className="text-muted">It is no longer taking applications. If you applied, the organizer will be in touch.</span></p>
          </div>
        )}

        <div className="relative mt-5 overflow-hidden rounded-[1.5rem]">
          <EventPoster event={event} size="lg" priority showTitle={false} className="aspect-[16/10] w-full sm:aspect-[21/8] lg:aspect-auto lg:h-[320px]" />
        </div>

        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">{event.category}{event.days && event.days > 1 ? ` · ${event.days} days` : ''}</p>
            <h1 className="mt-2 font-display text-[clamp(2rem,4.4vw,3.2rem)] font-semibold leading-[1.06] tracking-tight">{event.title}</h1>
            {event.tagline && <p className="mt-3 max-w-2xl text-lg leading-relaxed text-muted">{event.tagline}</p>}

            <ul className="mt-6 grid gap-3 sm:grid-cols-3">
              {[
                { icon: Clock, a: fmtDate(event.date, 'EEEE, MMMM d'), b: timeRange(event.startTime, event.endTime) },
                { icon: MapPin, a: venue?.name ?? 'Venue to be announced', b: venue?.building ?? '' },
                { icon: Users, a: ended ? `${st.attended} attended` : `${event.maxParticipants} guests`, b: ended ? 'Event ended' : cancelled ? 'Cancelled' : `${st.slotsLeft} seats left` },
              ].map(({ icon: Icon, a, b }) => (
                <li key={a} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4">
                  <Icon className="mt-0.5 h-5 w-5 shrink-0 text-forest dark:text-champagne" aria-hidden />
                  <span className="min-w-0"><span className="block text-sm font-semibold">{a}</span><span className="block text-xs text-muted">{b}</span></span>
                </li>
              ))}
            </ul>

            <section className="mt-10" aria-labelledby="about-h">
              <h2 id="about-h" className="font-display text-2xl font-semibold">About this event</h2>
              <p className="mt-3 max-w-[65ch] whitespace-pre-line leading-[1.75] text-ink/85">{event.description}</p>
            </section>

            {programme.length > 0 && (
              <section className="mt-10" aria-labelledby="prog-h">
                <h2 id="prog-h" className="font-display text-2xl font-semibold">Programme</h2>
                <ol className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
                  {programme.map((s) => (
                    <li key={s.id} className="grid gap-1 p-4 sm:grid-cols-[8.5rem_1fr] sm:gap-4">
                      <p className="font-mono text-xs font-semibold text-muted tabular">{programme.some((x) => x.date !== s.date) && <>{fmtDate(s.date, 'EEE d')} · </>}{timeRange(s.startTime, s.endTime)}</p>
                      <div className="min-w-0">
                        <p className="font-semibold">{s.title}</p>
                        {s.speaker && s.kind !== 'break' && s.kind !== 'dining' && <p className="text-sm text-muted">{s.speaker}{s.speakerRole ? `, ${s.speakerRole}` : ''}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {event.requirements.length > 0 && (
              <section className="mt-10" aria-labelledby="bring-h">
                <h2 id="bring-h" className="flex items-center gap-2 font-display text-2xl font-semibold"><ListChecks className="h-5 w-5 text-sage" aria-hidden />Good to know</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {event.requirements.map((r) => <li key={r} className="flex items-start gap-2 rounded-xl bg-surface2/70 p-3 text-sm"><Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden />{r}</li>)}
                </ul>
              </section>
            )}

            {!cancelled && !ended && (
              <LockedSection locked className="mt-10" title="Arrival & access details" reason="Visible to confirmed guests: entrance, timings on the door and your pass arrive with your RSVP invitation." />
            )}

            <section className="mt-10 rounded-[1.25rem] border border-line bg-surface p-5 sm:p-6" aria-labelledby="host-h">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-ink dark:text-champagne">Hosted by</p>
              <h2 id="host-h" className="mt-1 font-display text-xl font-semibold">{event.organizerName}</h2>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="secondary" size="md" onClick={() => setContactOpen(true)} icon={<Mail className="h-4 w-4" aria-hidden />}>Contact the host</Button>
                {!ended && !cancelled && <Button variant="secondary" size="md" onClick={addToCalendar} icon={<CalendarPlus className="h-4 w-4" aria-hidden />}>Add to calendar</Button>}
                <Button variant="secondary" size="md" onClick={share} icon={copied ? <Check className="h-4 w-4 text-success" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />}>{copied ? 'Link copied' : 'Share'}</Button>
              </div>
            </section>
          </div>

          <aside className="hidden lg:block" aria-label="Apply">
            <div className="sticky top-[9.5rem]">{stub}</div>
          </aside>
        </div>

        {similar.length > 0 && (
          <section className="mt-16" aria-labelledby="similar-h">
            <h2 id="similar-h" className="font-display text-2xl font-semibold">You might also like</h2>
            <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((e) => <li key={e.id} className="flex"><div className="w-full [&>article]:h-full"><EventCard event={e} to={`/events/${e.slug}`} /></div></li>)}
            </ul>
          </section>
        )}
      </div>

      <ContactHostModal open={contactOpen} onClose={() => setContactOpen(false)} eventId={event.id} eventTitle={event.title} />

      {/* <1024: the stub collapses to a bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur lg:hidden" style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}>
        {closedReason ? (
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{closedReason}</p><ButtonLink to="/events" variant="secondary" size="sm">Other events</ButtonLink></div>
        ) : inviteOnly ? (
          <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold">By invitation</p><p className="truncate text-xs text-muted">Private event · invited guests only</p></div><ButtonLink to="/guest/access" variant="secondary" size="sm" className="shrink-0">I have an invitation</ButtonLink></div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><p className="text-sm font-semibold">{from === 0 ? 'Free' : `From ${money(from)}`}</p><p className="truncate text-xs text-muted">No account needed · apply by {fmtDate(event.registrationDeadline, 'MMM d')}</p></div>
            <ButtonLink to={applyTo} className="shrink-0">Apply to attend</ButtonLink>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}

/** 404 for an unknown or unpublished slug, with upcoming suggestions. */
export function EventNotFound() {
  const events = useData((s) => s.events);
  const picks = events.filter((e) => e.status === 'published' && isUpcoming(e)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3);
  useEffect(() => { applySeo({ title: 'Event not found', index: false }); }, []);
  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1280px] px-4 py-16 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <p className="font-display text-6xl font-semibold text-gold">404</p>
          <h1 className="mt-3 font-display text-3xl font-semibold">This page has left the party</h1>
          <p className="mt-2 text-muted">The event may have been removed, renamed or not published yet.</p>
          <ButtonLink to="/events" className="mt-6">Browse events</ButtonLink>
        </div>
        {picks.length > 0 && (
          <section className="mt-14" aria-labelledby="sugg-h">
            <h2 id="sugg-h" className="font-display text-xl font-semibold">Coming up instead</h2>
            <ul className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{picks.map((e) => <li key={e.id} className="flex"><div className="w-full [&>article]:h-full"><EventCard event={e} to={`/events/${e.slug}`} /></div></li>)}</ul>
          </section>
        )}
      </div>
    </PublicLayout>
  );
}
