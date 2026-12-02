import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { KeyRound, MailCheck } from 'lucide-react';
import { useData } from '@/store/data';
import { useSeo } from '@/hooks/useSeo';
import { Field, Input } from '@/components/ui/Field';
import { lookupCooldown, normalizeReference, recordLookup } from '@/lib/publicEvents';
import { sleep } from '@/lib/utils';
import { GuestShell, Ornament } from './GuestShell';

/**
 * /guest/access — lost your invitation email? Enter the email you were invited with and your
 * reference; if they match a live invitation, a fresh link is sent (the old one stops working).
 * The response is identical whether or not anything matched, so the form can't be used to probe
 * who is on a guest list. Attempts share the /status limiter (5 per minute, per browser — client-side only).
 */
export default function GuestAccess() {
  useSeo({ title: 'Open your invitation', description: 'Get a fresh link to your Eventopia invitation or event page.', index: false });
  const requestAccessLink = useData((s) => s.requestAccessLink);
  const [email, setEmail] = useState('');
  const [ref, setRef] = useState('');
  const [errors, setErrors] = useState<{ email?: string; ref?: string }>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [wait, setWait] = useState(0);

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const e: typeof errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) e.email = 'Enter the email address your invitation was sent to.';
    if (!/^EVT-[A-Z0-9]{6}$/.test(normalizeReference(ref))) e.ref = 'References look like EVT-7K2Q9M.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const cd = lookupCooldown();
    if (cd > 0) { setWait(cd); return; }
    recordLookup();
    setBusy(true);
    await sleep(700);
    requestAccessLink(email, normalizeReference(ref));
    setBusy(false);
    setDone(true);
  };

  return (
    <GuestShell>
      <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} className="glass glow-edge mx-auto max-w-lg rounded-[30px] px-6 py-10 sm:px-10">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-champagne/[0.12] text-gold-ink ring-1 ring-champagne/30 dark:text-champagne"><KeyRound className="h-6 w-6" aria-hidden /></span>
        <h1 className="mt-5 text-center font-display text-[2.1rem] leading-tight text-ink">Open your invitation</h1>
        <p className="mt-2 text-center text-muted">Lost the email? We’ll send a fresh private link to your inbox. No account needed.</p>
        <Ornament className="my-6" />
        {done ? (
          <div role="status" className="text-center">
            <MailCheck className="mx-auto h-10 w-10 text-success" aria-hidden />
            <p className="mt-3 font-semibold text-ink">Check your inbox</p>
            <p className="mt-1 text-sm text-muted">If those details match an invitation, a fresh link is on its way. Earlier links stop working once a new one is sent.</p>
            <div className="mt-6 flex flex-col justify-center gap-3 xs:flex-row">
              <button type="button" className="pill-outline !h-12 !text-[0.95rem]" onClick={() => { setDone(false); setRef(''); }}>Try other details</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4">
            <Field label="Email address" htmlFor="ga-email" error={errors.email} required>
              <Input id="ga-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!errors.email} placeholder="you@example.com" />
            </Field>
            <Field label="Reference" htmlFor="ga-ref" error={errors.ref} hint="From your application or invitation email, e.g. EVT-7K2Q9M." required>
              <Input id="ga-ref" value={ref} onChange={(e) => setRef(e.target.value.toUpperCase())} invalid={!!errors.ref} placeholder="EVT-XXXXXX" className="font-mono uppercase" autoCapitalize="characters" />
            </Field>
            {wait > 0 && <p role="alert" className="text-sm font-semibold text-danger">Too many attempts — please wait {wait} seconds.</p>}
            <button type="submit" className="pill-champagne w-full !h-12 !text-[0.95rem]" disabled={busy} aria-busy={busy}>{busy ? 'Sending…' : 'Send me a fresh link'}</button>
            <p className="text-center text-sm text-muted">Still waiting on a decision? <Link to="/status" className="font-semibold text-ink underline decoration-champagne/50 underline-offset-4">Check your application</Link></p>
          </form>
        )}
      </motion.div>
    </GuestShell>
  );
}
