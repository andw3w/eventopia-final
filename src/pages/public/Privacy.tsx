import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { useSeo } from '@/hooks/useSeo';
import { PublicLayout } from '@/components/public/PublicLayout';

const SECTIONS: { id: string; title: string; body: React.ReactNode }[] = [
  { id: 'who', title: 'Who we are', body: <><p>Eventopia is the event platform used by event organizers to publish events and review applications. When you apply to an event, the <strong>organizer of that event</strong> decides what happens to your application; Eventopia processes your details on their behalf.</p></> },
  { id: 'collect', title: 'What we collect', body: <><p>When you apply we collect your name, email address and organisation, and — only if you provide them — your job title, phone number, access or dietary needs, answers to the organizer’s questions and any note you leave. We also record when you agreed to this notice.</p><p>Guests never create an account and never set a password.</p></> },
  { id: 'use', title: 'How your details are used', body: <><ul><li>To let the organizer review your application and decide whether to offer you a place.</li><li>To email you your confirmation, the decision and, if you’re approved, a private RSVP invitation.</li><li>On the day, to check you in with your pass.</li></ul><p>We don’t sell your details, use them for advertising, or share them with other organizers.</p></> },
  { id: 'public', title: 'What is public', body: <><p>Event pages show event information only — title, date, venue, programme and the host’s name. Guest lists, applicant names and answers are never published, never included in search-engine pages, and never shown to other guests.</p><p>Arrival and access details are shown only to confirmed guests through their private invitation link.</p></> },
  { id: 'links', title: 'Private links and references', body: <><p>Your invitation contains a private link unique to you. Treat it like a key: anyone with the link can view your RSVP. Links expire, can be re-sent to the email you applied with, and are invalidated when re-sent.</p><p>Your reference code only reveals your status when combined with the email address you applied with.</p></> },
  { id: 'keep', title: 'How long we keep it', body: <><p>Organizers keep applications for as long as they need them to run and follow up on the event, and typically no longer than twelve months after it. Ask the organizer to delete your details sooner at any time.</p></> },
  { id: 'rights', title: 'Your choices and rights', body: <><p>You can withdraw an application from the <Link to="/status">status page</Link> at any time. To see, correct or delete the details an organizer holds about you, contact them using the “Contact the host” link on the event page.</p></> },
  { id: 'contact', title: 'Contact', body: <><p>Questions about this notice: <a href="mailto:privacy@eventopia.app">privacy@eventopia.app</a>.</p></> },
];

export default function PrivacyPage() {
  useSeo({ title: 'Privacy notice', description: 'How Eventopia and event organizers use the details you share when applying to attend an event.', index: true, path: '/privacy' });
  return (
    <PublicLayout>
      <div className="mx-auto max-w-[1100px] px-4 pt-10 sm:px-6 sm:pt-14 lg:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-ink dark:text-champagne">Guests</p>
        <h1 className="mt-2 font-display text-[clamp(2rem,4.4vw,3rem)] font-semibold leading-tight">Privacy notice</h1>
        <p className="mt-2 text-muted">Last updated November 2026</p>

        <div role="note" className="mt-6 flex max-w-[65ch] items-start gap-3 rounded-xl border border-champagne/60 bg-champagne/[0.08] p-4 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-gold dark:text-champagne" aria-hidden />
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <nav aria-label="On this page" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">On this page</p>
            <ol className="mt-3 space-y-1.5 text-sm">
              {SECTIONS.map((s, i) => <li key={s.id}><a href={`#${s.id}`} className="text-ink/80 hover:text-ink hover:underline">{i + 1}. {s.title}</a></li>)}
            </ol>
          </nav>
          <article className="max-w-[65ch] space-y-10 leading-[1.75] text-ink/85 [&_a]:font-semibold [&_a]:text-forest [&_a]:underline dark:[&_a]:text-champagne [&_li]:ml-5 [&_li]:list-disc [&_p+p]:mt-3 [&_ul]:my-3 [&_ul]:space-y-1.5">
            {SECTIONS.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`} className="scroll-mt-24">
                <h2 id={`${s.id}-h`} className="mb-3 font-display text-2xl font-semibold text-ink">{i + 1}. {s.title}</h2>
                {s.body}
              </section>
            ))}
          </article>
        </div>
      </div>
    </PublicLayout>
  );
}
