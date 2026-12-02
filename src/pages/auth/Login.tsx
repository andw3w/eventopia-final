import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm, type Resolver } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { AnimatePresence, motion, type MotionStyle } from 'framer-motion';
import { AlertCircle, Check, Compass, Search } from 'lucide-react';
import { AuthLayout } from './AuthLayout';
import { Field, Input, PasswordInput } from '@/components/ui/Field';
import { MagneticButton } from '@/components/motion/MotionPrimitives';
import { homeFor, useSession } from '@/store/session';
import { toast } from '@/store/toast';
import { cn } from '@/lib/utils';
import { useSeo } from '@/hooks/useSeo';
import { SwitchPill } from '@/components/motion/SwitchPill';
import { useReducedMotionPref } from '@/animations/MotionProvider';
import { preloadShell } from '@/routes/shell';
import { GoogleAuthFlow } from '@/components/auth/GoogleAuthFlow';
import type { User } from '@/types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Animates its height to fit the content (sign-in ⇄ sign-up), clipping only during the change. */
function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionPref();
  const [h, setH] = useState<number | 'auto'>('auto');
  useEffect(() => {
    const el = inner.current; if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <motion.div animate={{ height: h }} initial={false} transition={{ duration: reduced ? 0 : 0.34, ease: [0.22, 1, 0.36, 1] }}
      style={{ overflow: 'clip', overflowClipMargin: 12 } as MotionStyle}>
      <div ref={inner}>{children}</div>
    </motion.div>
  );
}

type Mode = 'login' | 'register';

/** Guests never need an account: this note routes them to the public flow from both auth screens. */
function GuestNote() {
  return (
    <aside className="mt-8 rounded-2xl border border-dashed border-sage/60 bg-surface2/50 p-4 text-sm" aria-label="Attending an event?">
      <p className="font-semibold text-ink">Attending an event?</p>
      <p className="mt-1 text-muted">Guests don’t need an account. Apply from the event page; once the organizer approves you, your private RSVP invitation arrives by email.</p>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-semibold">
        <Link to="/events" className="inline-flex items-center gap-1.5 text-forest hover:underline dark:text-champagne"><Compass className="h-4 w-4" aria-hidden />Browse events</Link>
        <Link to="/status" className="inline-flex items-center gap-1.5 text-forest hover:underline dark:text-champagne"><Search className="h-4 w-4" aria-hidden />Check an application</Link>
      </div>
    </aside>
  );
}

/** One screen for sign-in and registration — /login and /signup both render it, so the toggle morphs instead of remounting. */
export default function AuthScreen() {
  // Fetch the workspace shell while the visitor types, so the dashboard opens without a loading state.
  useEffect(() => { const id = window.setTimeout(preloadShell, 400); return () => window.clearTimeout(id); }, []);
  const loc = useLocation();
  const navigate = useNavigate();
  const mode: Mode = loc.pathname.startsWith('/signup') ? 'register' : 'login';
  // Auth pages are never indexed.
  useSeo({ title: mode === 'login' ? 'Organizer sign in' : 'Create an organizer account' });
  const setMode = (m: Mode) => navigate(m === 'login' ? '/login' : '/signup', { replace: true, state: loc.state });

  return (
    <AuthLayout
      top={
        <div className="mb-8 flex rounded-full border border-sage/45 bg-surface p-1" role="tablist" aria-label="Sign in or register">
          {(['login', 'register'] as Mode[]).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cn('relative h-10 flex-1 rounded-full text-sm font-semibold transition-colors', mode === m ? 'text-ivory dark:text-forest' : 'text-muted hover:text-ink')} data-testid={`auth-${m}`}>
              {mode === m && <SwitchPill layoutId="auth-mode" className="absolute inset-0 rounded-full bg-forest dark:bg-champagne" />}
              <span className="relative">{m === 'login' ? 'Sign in' : 'Sign up'}</span>
            </button>
          ))}
        </div>
      }
      title={<AnimatePresence mode="wait" initial={false}><motion.span key={mode} className="block" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>{mode === 'login' ? 'Welcome back' : 'Host with Eventopia'}</motion.span></AnimatePresence>}
      subtitle={mode === 'login' ? 'For organizers and the Eventopia team. Sign in with your email and password.' : 'Create an organizer account to publish events, review applications and check guests in.'}
    >
      <AutoHeight>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mode} initial={{ opacity: 0, x: mode === 'login' ? -16 : 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: mode === 'login' ? 16 : -16 }} transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}>
          {mode === 'login' ? <LoginForm /> : <RegisterForm />}
        </motion.div>
      </AnimatePresence>
      </AutoHeight>
      <GuestNote />
    </AuthLayout>
  );
}

const loginSchema = z.object({ email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'), password: z.string().min(1, 'Password is required.'), remember: z.boolean() });
type LV = z.infer<typeof loginSchema>;

function LoginForm() {
  const { login } = useSession();
  const navigate = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [error, setError] = useState<string | null>(null);
  // Set once the credentials are accepted, so the button keeps its done state while the dashboard opens.
  const [welcome, setWelcome] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<LV>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '', remember: false } });

  const doLogin = async (email: string, password: string, remember: boolean) => {
    setError(null);
    const res = await login(email, password, remember);
    if (!res.ok) { setError(res.error); return; }
    setWelcome(true);
    const from = loc.state?.from;
    navigate(from && from.startsWith(homeFor(res.user.role)) ? from : homeFor(res.user.role), { replace: true });
    toast.success(`Welcome back, ${res.user.name.split(' ')[0]}`);
  };
  const finishGoogleLogin = (user: User) => {
    setWelcome(true);
    const from = loc.state?.from;
    navigate(from && from.startsWith(homeFor(user.role)) ? from : homeFor(user.role), { replace: true });
    toast.success(`Welcome back, ${user.name.split(' ')[0]}`);
  };

  return (
    <>
      {!googlePending && <form onSubmit={handleSubmit((v) => doLogin(v.email, v.password, v.remember))} noValidate className="auth-form space-y-4">
        <AnimatePresence>
          {error && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} role="alert" className="flex items-start gap-2 overflow-hidden rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
            </motion.div>
          )}
        </AnimatePresence>
        <Field label="Email" htmlFor="email" error={errors.email?.message} valid={EMAIL_RE.test(watch('email') || '')}><Input id="email" type="email" autoComplete="email" inputMode="email" placeholder="you@company.com" {...register('email')} invalid={!!errors.email} /></Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="current-password" placeholder="Enter your password" {...register('password')} invalid={!!errors.password} />
        </Field>
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="remember" className="group inline-flex min-h-[44px] cursor-pointer select-none items-center gap-2.5 text-sm text-muted transition-colors hover:text-ink">
            <input id="remember" type="checkbox" {...register('remember')} className="peer sr-only" />
            <span aria-hidden className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border border-ink/25 bg-surface text-[#151717] transition-[background-color,border-color,box-shadow] duration-200 group-hover:border-ink/45 peer-checked:border-[#B49574] peer-checked:bg-[#B49574] peer-focus-visible:ring-2 peer-focus-visible:ring-[#B49574]/50 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-bg dark:peer-checked:border-[#CFB68F] dark:peer-checked:bg-[#CFB68F] peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100">
              <Check className="h-3 w-3 scale-50 opacity-0 transition-[transform,opacity] duration-200" strokeWidth={3} />
            </span>
            Remember me
          </label>
          <Link to="/forgot-password" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-gold-ink hover:underline dark:text-champagne">Forgot password?</Link>
        </div>
        <MagneticButton type="submit" size="lg" fullWidth loading={isSubmitting && !welcome} done={!!welcome} strength={0} radius={0} className="active:translate-y-px">Sign in</MagneticButton>
      </form>}
      <GoogleAuthFlow buttonText="Sign in with Google" onSuccess={finishGoogleLogin} onVerificationChange={setGooglePending} />
    </>
  );
}

const regSchema = z.object({
  name: z.string().trim().min(3, 'Enter your full name.'),
  email: z.string().trim().email('Enter a valid email address.'),
  company: z.string().trim().min(2, 'Add your company or organisation.'),
  jobTitle: z.string().trim().optional(),
  password: z.string().min(8, 'Use at least 8 characters.').regex(/[0-9]/, 'Include at least one number.'),
  confirmPassword: z.string().min(1, 'Confirm your password.'),
  terms: z.literal(true, { errorMap: () => ({ message: 'Please accept the privacy policy.' }) }),
}).refine((v) => v.password === v.confirmPassword, { path: ['confirmPassword'], message: 'Passwords don’t match.' });
type RV = z.infer<typeof regSchema>;
// zod skips object-level refinements while any other field is invalid, so the "passwords match" check
// is also applied here — the mismatch shows together with the other errors on the first submit.
const baseRegResolver = zodResolver(regSchema);
const regResolver: Resolver<RV> = async (values, ctx, opts) => {
  const r = await baseRegResolver(values, ctx, opts);
  if (values.confirmPassword && values.password !== values.confirmPassword && !r.errors.confirmPassword) {
    return { values: {}, errors: { ...r.errors, confirmPassword: { type: 'match', message: 'Passwords don’t match.' } } };
  }
  return r;
};

/**
 * Password strength as a percentage (0–100): length earns up to 40 (full at 12 characters), plus
 * lowercase 10, uppercase 15, a number 15 and a symbol 20. Shown as one progress bar + percentage.
 */
function strengthPct(p: string) {
  if (!p) return 0;
  const score = (Math.min(p.length, 12) / 12) * 40 + (/[a-z]/.test(p) ? 10 : 0) + (/[A-Z]/.test(p) ? 15 : 0) + (/[0-9]/.test(p) ? 15 : 0) + (/[^A-Za-z0-9]/.test(p) ? 20 : 0);
  return Math.round(Math.min(100, score));
}
const strengthTier = (pct: number) =>
  pct === 0 ? { label: 'Not set', tone: 'bg-line' }
  : pct < 35 ? { label: 'Too weak', tone: 'bg-danger' }
  : pct < 55 ? { label: 'Weak', tone: 'bg-danger' }
  : pct < 75 ? { label: 'Fair', tone: 'bg-warning' }
  : pct < 90 ? { label: 'Good', tone: 'bg-success' }
  : { label: 'Strong', tone: 'bg-success' };

function StrengthBar({ pct }: { pct: number }) {
  const t = strengthTier(pct);
  return (
    <div className="mt-1.5" data-testid="pw-strength">
      <div role="progressbar" aria-label="Password strength" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-valuetext={`${t.label}, ${pct}%`}
        className="relative h-1.5 overflow-hidden rounded-full bg-line">
        {/* scaleX (not width) so the fill glides on the compositor as you type */}
        <span className={cn('absolute inset-0 origin-left rounded-full transition-[transform,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]', t.tone)}
          style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      <p className="mt-1.5 flex items-center justify-between text-xs text-muted">
        <span aria-live="polite">Strength: <span className="font-semibold text-ink/80">{t.label}</span></span>
        <span className="tabular-nums font-semibold text-ink/80" aria-hidden>{pct}%</span>
      </p>
    </div>
  );
}

function RegisterForm() {
  const registerAccount = useSession((s) => s.register);
  const navigate = useNavigate();
  const [error, setFormError] = useState<string | null>(null);
  const [googlePending, setGooglePending] = useState(false);
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<RV>({ resolver: regResolver, defaultValues: { name: '', email: '', company: '', jobTitle: '', password: '', confirmPassword: '' } });
  const pw = watch('password') || '';
  const confirm = watch('confirmPassword') || '';
  const pct = strengthPct(pw);
  const [welcome, setWelcome] = useState(false);

  const submit = async (v: RV) => {
    setFormError(null);
    const res = await registerAccount({ name: v.name.trim(), email: v.email, password: v.password, company: v.company.trim(), jobTitle: v.jobTitle?.trim() || undefined });
    if (!res.ok) { setFormError(res.error); return; }
    setWelcome(true);
    navigate(homeFor('organizer'), { replace: true });
    toast.success('Organizer account created', `Welcome to Eventopia, ${res.user.name.split(' ')[0]}.`);
  };
  const finishGoogleSignup = (user: User) => {
    navigate(homeFor(user.role), { replace: true });
    toast.success('Organizer account created', `Welcome to Eventopia, ${user.name.split(' ')[0]}.`);
  };

  return (
    <>
      <GoogleAuthFlow buttonText="Sign up with Google" onSuccess={finishGoogleSignup} onVerificationChange={setGooglePending} />
      {!googlePending && (
        <>
          <div className="flex items-center gap-3 text-xs font-medium text-muted">
            <span className="h-px flex-1 bg-line" />
            <span>or sign up with email</span>
            <span className="h-px flex-1 bg-line" />
          </div>
          <form onSubmit={handleSubmit(submit)} noValidate className="auth-form space-y-4">
            <AnimatePresence>
              {error && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} role="alert" className="flex items-start gap-2 overflow-hidden rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
                </motion.div>
              )}
            </AnimatePresence>
            <Field label="Full name" htmlFor="name" error={errors.name?.message} required valid={(watch('name') || '').trim().length >= 3}><Input id="name" autoComplete="name" placeholder="Your full name" {...register('name')} invalid={!!errors.name} /></Field>
            <Field label="Work email" htmlFor="email" error={errors.email?.message} required valid={EMAIL_RE.test(watch('email') || '')}><Input id="email" type="email" inputMode="email" autoComplete="email" placeholder="you@company.com" {...register('email')} invalid={!!errors.email} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Company" htmlFor="company" error={errors.company?.message} required valid={(watch('company') || '').trim().length >= 2}><Input id="company" autoComplete="organization" placeholder="Your company or organisation" {...register('company')} invalid={!!errors.company} /></Field>
              <Field label="Title" htmlFor="jobTitle" hint="Optional"><Input id="jobTitle" autoComplete="organization-title" placeholder="e.g. Events manager" {...register('jobTitle')} /></Field>
            </div>
            <Field label="Password" htmlFor="password" error={errors.password?.message} required>
              <PasswordInput id="password" autoComplete="new-password" placeholder="8+ characters, with a number" {...register('password', { deps: 'confirmPassword' })} invalid={!!errors.password} />
              <StrengthBar pct={pct} />
            </Field>
            <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword?.message} required valid={!!confirm && confirm === pw}>
              <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="Re-enter your password" {...register('confirmPassword')} invalid={!!errors.confirmPassword} />
            </Field>
            <div>
              <label className="flex min-h-[44px] items-start gap-2 text-sm"><input type="checkbox" {...register('terms')} className="mt-1 h-4 w-4 accent-[rgb(var(--c-forest))]" /><span>I agree to the <Link to="/privacy" className="font-semibold underline decoration-champagne/60 underline-offset-2">privacy policy</Link>.</span></label>
              {errors.terms && <p role="alert" className="text-[0.8rem] font-medium text-danger">{errors.terms.message}</p>}
            </div>
            <MagneticButton type="submit" size="lg" variant="forest" fullWidth loading={isSubmitting && !welcome} done={!!welcome} strength={0} radius={0} className="active:translate-y-px">Create organizer account</MagneticButton>
          </form>
        </>
      )}
    </>
  );
}
