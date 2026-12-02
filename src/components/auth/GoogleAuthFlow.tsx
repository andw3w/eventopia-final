import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, MailCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { authApi, errorMessage } from '@/api';
import { Field, Input } from '@/components/ui/Field';
import { useSession } from '@/store/session';
import type { User } from '@/types';

const GOOGLE_ID_SCRIPT = 'https://accounts.google.com/gsi/client';

interface GoogleCredentialResponse {
  credential: string;
}

interface GooglePromptNotification {
  isNotDisplayed: () => boolean;
  isSkippedMoment: () => boolean;
}

interface GoogleIdentityApi {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  prompt: (momentListener?: (notification: GooglePromptNotification) => void) => void;
  cancel: () => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

interface GoogleAuthFlowProps {
  buttonText: 'Sign in with Google' | 'Sign up with Google';
  onSuccess: (user: User) => void;
  onVerificationChange: (pending: boolean) => void;
}

export function GoogleAuthFlow({ buttonText, onSuccess, onVerificationChange }: GoogleAuthFlowProps) {
  const [clientId, setClientId] = useState<string | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [scriptError, setScriptError] = useState(false);
  const [step, setStep] = useState<'google' | 'verify'>('google');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [credential, setCredential] = useState('');
  const [code, setCode] = useState('');
  const [company, setCompany] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const onSuccessRef = useRef(onSuccess);
  const onVerificationChangeRef = useRef(onVerificationChange);
  const googleStart = useSession((state) => state.googleStart);
  const googleVerify = useSession((state) => state.googleVerify);

  useEffect(() => { onSuccessRef.current = onSuccess; }, [onSuccess]);
  useEffect(() => { onVerificationChangeRef.current = onVerificationChange; }, [onVerificationChange]);

  useEffect(() => {
    let active = true;
    void authApi.googleConfig().then((id) => {
      if (!active) return;
      setClientId(id);
      setConfigLoaded(true);
    }).catch((cause) => {
      if (!active) return;
      setConfigError(errorMessage(cause));
      setConfigLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_ID_SCRIPT}"]`);
    const script = existing ?? document.createElement('script');
    const ready = () => { if (active) setScriptReady(true); };
    const failed = () => { if (active) setScriptError(true); };

    if (window.google?.accounts.id) {
      setScriptReady(true);
      return () => { active = false; };
    }

    script.addEventListener('load', ready, { once: true });
    script.addEventListener('error', failed, { once: true });
    if (!existing) {
      script.src = GOOGLE_ID_SCRIPT;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
    return () => {
      active = false;
      script.removeEventListener('load', ready);
      script.removeEventListener('error', failed);
    };
  }, [clientId]);

  const receiveCredential = useCallback(async (googleCredential: string) => {
    if (!googleCredential || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await googleStart(googleCredential);
      if (!result.ok) {
        setError(result.error);
      } else if (result.result.requiresVerification) {
        setCredential(googleCredential);
        setEmail(result.result.email);
        setName(result.result.name);
        setStep('verify');
        onVerificationChangeRef.current(true);
      } else {
        onSuccessRef.current(result.result.user);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, [googleStart]);

  useEffect(() => {
    const googleId = window.google?.accounts.id;
    if (!clientId || !scriptReady || !googleId || step !== 'google') return;

    googleId.initialize({
      client_id: clientId,
      callback: (response) => { void receiveCredential(response.credential); },
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    return () => googleId.cancel();
  }, [clientId, receiveCredential, scriptReady, step]);

  const startGoogleSignIn = () => {
    setError(null);
    const googleId = window.google?.accounts.id;
    if (!googleId) {
      setError('Google sign-in is still loading. Please try again.');
      return;
    }
    googleId.prompt((notification) => {
      if (notification.isNotDisplayed()) {
        setError('Google sign-in could not open. Check that this site is an authorized JavaScript origin in Google Cloud.');
      } else if (notification.isSkippedMoment()) {
        setError('Google sign-in was not completed. Choose an account and try again.');
      }
    });
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!acceptedTerms) {
      setError('Please accept the privacy policy to create an organizer account.');
      return;
    }
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await googleVerify({ credential, code, company, jobTitle: jobTitle || undefined });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onVerificationChangeRef.current(false);
      onSuccessRef.current(result.user);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const cancelVerification = () => {
    setStep('google');
    setCredential('');
    setEmail('');
    setName('');
    setCode('');
    setCompany('');
    setJobTitle('');
    setAcceptedTerms(false);
    setError(null);
    onVerificationChangeRef.current(false);
  };

  return (
    <section className="my-5 space-y-3" aria-label="Google sign-in">
      {step === 'google' ? (
        <>
          <div className="flex items-center gap-3 text-xs font-medium text-muted">
            <span className="h-px flex-1 bg-line" />
            <span>or continue with</span>
            <span className="h-px flex-1 bg-line" />
          </div>
          {configLoaded && clientId && (
            <div className="min-h-10">
              <button
                type="button"
                disabled={!scriptReady || busy}
                onClick={startGoogleSignIn}
                className="flex min-h-14 w-full items-center justify-center gap-3 rounded-xl border border-sage/50 bg-surface px-5 text-sm font-semibold text-ink transition-[background-color,border-color,box-shadow] hover:border-champagne/55 hover:bg-surface2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-champagne/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/25 dark:bg-[#1D2223] dark:text-ivory dark:hover:bg-[#252A2B]"
              >
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.22 3.31v2.77h3.58c2.09-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.58-2.77c-.98.66-2.23 1.06-3.7 1.06-2.84 0-5.25-1.91-6.1-4.48H2.22v2.84C4.03 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.9 14.15c-.22-.66-.35-1.37-.35-2.15s.13-1.49.35-2.15V7.01H2.22C1.43 8.6 1 10.27 1 12s.43 3.4 1.22 4.99l3.68-2.84z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.27 14.97 1 12 1 7.7 1 4.03 3.47 2.22 7.01l3.68 2.84C6.75 7.28 9.16 5.38 12 5.38z" />
                </svg>
                <span>{buttonText}</span>
              </button>
              {(!scriptReady || busy) && (
                <p className="mt-2 text-center text-xs text-muted" role="status">
                  {scriptError ? 'Google sign-in could not load. Try again or use email and password.' : busy ? 'Checking your Google account…' : 'Loading Google sign-in…'}
                </p>
              )}
            </div>
          )}
          {configLoaded && !clientId && (
            <p className="rounded-xl border border-line bg-surface2/50 p-3 text-center text-xs text-muted" role="status">
              {configError ? `Google sign-in is unavailable: ${configError}` : 'Google sign-in is not configured yet. You can still use email and password.'}
            </p>
          )}
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
            </p>
          )}
        </>
      ) : (
        <form onSubmit={verifyCode} noValidate className="space-y-4 rounded-2xl border border-line bg-surface p-4">
          <div className="flex items-start gap-3">
            <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            <div>
              <p className="font-semibold text-ink">Verify your Google account</p>
              <p className="mt-1 text-sm text-muted">We sent a 6-digit code to <strong className="text-ink">{email}</strong>. It expires in 15 minutes.</p>
            </div>
          </div>
          {error && (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}
            </p>
          )}
          <Field label="6-digit email code" htmlFor="google-code">
            <Input id="google-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" className="font-mono tracking-[0.4em]" required />
          </Field>
          <Field label="Company or organisation" htmlFor="google-company">
            <Input id="google-company" value={company} onChange={(event) => setCompany(event.target.value)} autoComplete="organization" placeholder="Your company or organisation" minLength={2} maxLength={120} required />
          </Field>
          <Field label="Job title" htmlFor="google-job-title" hint="Optional">
            <Input id="google-job-title" value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} autoComplete="organization-title" placeholder="e.g. Events manager" maxLength={100} />
          </Field>
          <label className="flex min-h-[44px] items-start gap-2 text-sm">
            <input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} className="mt-1 h-4 w-4 accent-[rgb(var(--c-forest))]" />
            <span>I agree to the <Link to="/privacy" className="font-semibold underline decoration-champagne/60 underline-offset-2">privacy policy</Link>.</span>
          </label>
          <button type="submit" disabled={busy} className="flex min-h-11 w-full items-center justify-center rounded-full bg-forest px-5 text-sm font-semibold text-ivory transition-opacity hover:opacity-90 disabled:opacity-60 dark:bg-champagne dark:text-forest">
            {busy ? 'Verifying…' : 'Verify code and create account'}
          </button>
          <button type="button" onClick={cancelVerification} disabled={busy} className="w-full py-2 text-sm font-semibold text-muted hover:text-ink disabled:opacity-50">
            Use a different Google account
          </button>
          <p className="text-xs text-muted">Signed in as {name}.</p>
        </form>
      )}
    </section>
  );
}
