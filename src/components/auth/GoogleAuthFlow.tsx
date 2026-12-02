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

interface GoogleIdentityApi {
  initialize: (options: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (element: HTMLElement, options: {
    theme: 'outline';
    size: 'large';
    text: 'continue_with';
    shape: 'rectangular';
    width: number;
  }) => void;
  cancel: () => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentityApi } };
  }
}

interface GoogleAuthFlowProps {
  onSuccess: (user: User) => void;
  onVerificationChange: (pending: boolean) => void;
}

export function GoogleAuthFlow({ onSuccess, onVerificationChange }: GoogleAuthFlowProps) {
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
  const button = useRef<HTMLDivElement>(null);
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
    const element = button.current;
    const googleId = window.google?.accounts.id;
    if (!clientId || !scriptReady || !element || !googleId || step !== 'google') return;

    googleId.initialize({
      client_id: clientId,
      callback: (response) => { void receiveCredential(response.credential); },
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    googleId.renderButton(element, {
      theme: 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width: Math.floor(element.getBoundingClientRect().width) || 320,
    });
    return () => {
      googleId.cancel();
      element.replaceChildren();
    };
  }, [clientId, receiveCredential, scriptReady, step]);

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
              <div ref={button} className="flex justify-center" />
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
