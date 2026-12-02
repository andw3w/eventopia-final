import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, MailCheck, KeyRound, CheckCircle2 } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Field, Input, PasswordInput } from '@/components/ui/Field';
import { Button } from '@/components/ui/Button';
import { useSeo } from '@/hooks/useSeo';
import { authApi, errorMessage } from '@/api';

export default function ForgotPassword() {
  const [step, setStep] = useState<'email' | 'code' | 'done'>('email');
  useSeo({ title: 'Reset your password' });
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const send = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (!/^\S+@\S+\.\S+$/.test(email)) return setErr('Enter a valid email address.');
    setBusy(true);
    try { await authApi.requestPasswordReset(email.trim().toLowerCase()); setStep('code'); }
    catch (error) { setErr(errorMessage(error)); }
    finally { setBusy(false); }
  };
  const reset = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null);
    if (!/^\d{6}$/.test(code)) return setErr('Enter the 6-digit code from the email.');
    if (pw.length < 8) return setErr('New password must be at least 8 characters.');
    setBusy(true);
    try { await authApi.resetPassword({ email: email.trim().toLowerCase(), code, password: pw }); setStep('done'); }
    catch (error) { setErr(errorMessage(error)); }
    finally { setBusy(false); }
  };

  return (
    <AuthLayout back={{ to: '/login', label: 'Sign in' }} title="Reset your password" subtitle="We’ll help you get back to your events." footer={<Link to="/login" className="inline-flex items-center gap-1 font-semibold text-gold-ink hover:underline"><ArrowLeft className="h-4 w-4" />Back to sign in</Link>}>
      <AnimatePresence mode="wait">
        {step === 'email' && (
          <motion.form key="e" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} onSubmit={send} noValidate className="space-y-4">
            <Field label="Account email" htmlFor="fp-email" error={err ?? undefined}><Input id="fp-email" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!err} placeholder="you@company.com" /></Field>
            <Button type="submit" size="lg" className="w-full" loading={busy} loadingText="Sending code…">Send reset code</Button>
          </motion.form>
        )}
        {step === 'code' && (
          <motion.form key="c" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} onSubmit={reset} noValidate className="space-y-4">
            <div className="flex gap-3 rounded-2xl border border-line bg-surface p-4">
              <MailCheck className="h-5 w-5 shrink-0 text-success" />
              <p className="text-sm">If <strong>{email}</strong> has an account, a 6-digit code is on its way.</p>
            </div>
            {err && <p role="alert" className="text-sm font-medium text-danger">{err}</p>}
            <Field label="6-digit code" htmlFor="fp-code"><Input placeholder="000000" id="fp-code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="font-mono tracking-[0.4em]" autoComplete="one-time-code" /></Field>
            <Field label="New password" htmlFor="fp-pw" hint="At least 8 characters."><PasswordInput placeholder="At least 8 characters" id="fp-pw" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" /></Field>
            <Button type="submit" size="lg" className="w-full" loading={busy} loadingText="Updating…" icon={<KeyRound className="h-4 w-4" />}>Update password</Button>
          </motion.form>
        )}
        {step === 'done' && (
          <motion.div key="d" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="rounded-3xl border border-success/30 bg-success/5 p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
            <p className="mt-3 font-display text-xl font-semibold">Password updated</p>
            <p className="mt-1 text-sm text-muted">Use your new password next time you sign in.</p>
            <Button className="mt-5 w-full" onClick={() => navigate('/login')}>Go to sign in</Button>
          </motion.div>
        )}
      </AnimatePresence>
    </AuthLayout>
  );
}
