import { createContext, forwardRef, useContext, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Eye, EyeOff, Search, X, ChevronDown, AlertCircle, AlertTriangle, Check, CheckCircle2 } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { message as messageV } from '@/animations/variants';
import { cn } from '@/lib/utils';

/*
 * Field ⇄ control wiring. A Field generates one id and hands it to the Input/Textarea/Select/PasswordInput
 * inside it, so every label is programmatically associated (WCAG 1.3.1 / 4.1.2) and hint/error text is
 * announced through aria-describedby — without each call site having to thread ids by hand.
 * A control's own explicit `id` / `aria-describedby` always win.
 */
interface FieldCtx { id: string; describedBy?: string; invalid: boolean; required?: boolean }
const FieldContext = createContext<FieldCtx | null>(null);
function useFieldProps<T extends { id?: string; 'aria-describedby'?: string; required?: boolean }>(rest: T, invalid?: boolean) {
  const ctx = useContext(FieldContext);
  return {
    id: rest.id ?? ctx?.id,
    'aria-describedby': rest['aria-describedby'] ?? ctx?.describedBy,
    'aria-invalid': invalid || ctx?.invalid || undefined,
    'aria-required': rest.required || ctx?.required || undefined,
  };
}

export function Field({ label, hint, error, warning, success, valid, children, htmlFor, required, className }: { label?: ReactNode; hint?: ReactNode; error?: string; /** Amber heads-up that doesn't block (e.g. close to a limit). An error wins over it. */ warning?: ReactNode; /** Quiet check beside the label once the value is valid (sign-in / sign-up). */ valid?: boolean; /** Positive confirmation once a field is valid (shown once, no repeat animation) */ success?: ReactNode; children: ReactNode; htmlFor?: string; required?: boolean; className?: string }) {
  const auto = useId();
  const fid = htmlFor ?? auto;
  const describedBy = error ? `${fid}-error` : warning ? `${fid}-warning` : success ? `${fid}-success` : hint ? `${fid}-hint` : undefined;
  // Error nudge (auth forms): the control shifts a few pixels side to side when a new error appears.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!error || !el?.closest('.auth-form, .team-add-form')) return;
    if (document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctl = el.querySelector<HTMLElement>('.input');
    ctl?.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.36,.07,.19,.97)' });
  }, [error]);
  return (
    <FieldContext.Provider value={{ id: fid, describedBy, invalid: !!error, required }}>
    <div ref={box} className={cn('field flex flex-col gap-1.5', className)}>
      {label && (
        <label htmlFor={fid} className="field-label flex items-center gap-1.5 text-sm font-medium text-ink/90">
          <span className="min-w-0 flex-1">{label} {required && <span className="text-danger" aria-hidden>*</span>}</span>
          <AnimatePresence initial={false}>
            {valid && !error && (
              <motion.span key="ok" aria-hidden initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.5 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="field-ok inline-flex h-4 w-4 items-center justify-center rounded-full"><Check className="h-2.5 w-2.5" strokeWidth={3.2} /></motion.span>
            )}
          </AnimatePresence>
        </label>
      )}
      {children}
      {/* Validation messages fade/slide in beside the field; aria-live via role=alert (errors) or status (success). */}
      <AnimatePresence initial={false} mode="wait">
        {error ? (
          <motion.p key={'e:' + error} role="alert" id={`${fid}-error`} variants={messageV} initial="initial" animate="enter" exit="exit" className="flex items-start gap-1.5 text-[0.8rem] font-medium text-danger">
            <AlertCircle className="mt-[1px] h-3.5 w-3.5 shrink-0" aria-hidden />{error}
          </motion.p>
        ) : warning ? (
          <motion.p key="w" role="status" id={`${fid}-warning`} variants={messageV} initial="initial" animate="enter" exit="exit" className="field-warning flex items-start gap-1.5 text-[0.8rem] font-medium text-warning">
            <AlertTriangle className="mt-[1px] h-3.5 w-3.5 shrink-0" aria-hidden /><span>{warning}</span>
          </motion.p>
        ) : success ? (
          <motion.p key="s" id={`${fid}-success`} role="status" variants={messageV} initial="initial" animate="enter" exit="exit" className="flex items-center gap-1.5 text-[0.8rem] font-medium text-success">
            <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.2, delay: 0.05 }} className="inline-flex"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /></motion.span>{success}
          </motion.p>
        ) : hint ? (
          <motion.p key="h" id={`${fid}-hint`} variants={messageV} initial="initial" animate="enter" exit="exit" className="text-[0.8rem] text-muted">{hint}</motion.p>
        ) : null}
      </AnimatePresence>
    </div>
    </FieldContext.Provider>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function Input({ className, invalid, ...rest }, ref) {
  const f = useFieldProps(rest, invalid);
  return <input ref={ref} className={cn('input', className)} {...rest} {...f} />;
});

/**
 * Whole-number input without native number-field quirks: an empty field shows its placeholder instead of a
 * static "0", leading zeros are dropped as you type ("05" → "5"), and the value handed back is always a clean
 * number (empty = 0). `free` shows the word "Free" in place of 0 — for prices.
 */
export const NumberInput = forwardRef<HTMLInputElement, Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'max'> & { value: number; onValue: (n: number) => void; invalid?: boolean; max?: number; free?: boolean }>(function NumberInput({ value, onValue, invalid, className, free, max, ...rest }, ref) {
  const f = useFieldProps(rest, invalid);
  const show = (n: number) => (n ? String(n) : '');
  const [text, setText] = useState(() => show(value));
  // Follow outside changes (defaults, resets) without fighting what the user is typing.
  if ((text === '' ? 0 : Number(text)) !== (value || 0)) setText(show(value));
  return (
    <div className="relative">
      <input ref={ref} type="text" inputMode="numeric" autoComplete="off" className={cn('input', free && 'placeholder:font-semibold placeholder:text-success placeholder:opacity-100', className)} {...rest} {...f}
        placeholder={free ? 'Free' : rest.placeholder}
        value={text}
        onChange={(e) => {
          // Free fields: a 0 is shown as the word "Free" itself, so a lone 0 clears to the placeholder.
          let digits = e.target.value.replace(/\D/g, '').replace(free ? /^0+/ : /^0+(?=\d)/, '');
          if (max != null && digits && Number(digits) > max) digits = String(max);
          setText(digits); onValue(digits === '' ? 0 : Number(digits));
        }} />
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(function Textarea({ className, invalid, ...rest }, ref) {
  const f = useFieldProps(rest, invalid);
  return <textarea ref={ref} className={cn('input min-h-[110px] resize-y leading-relaxed', className)} {...rest} {...f} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(function Select({ className, invalid, children, ...rest }, ref) {
  const f = useFieldProps(rest, invalid);
  return (
    <div className="relative min-w-0">
      <select ref={ref} className={cn('input appearance-none pr-10', className)} {...rest} {...f}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
    </div>
  );
});

export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(function PasswordInput({ className, invalid, ...rest }, ref) {
  const [show, setShow] = useState(false);
  const f = useFieldProps(rest, invalid);
  return (
    <div className="relative">
      <input ref={ref} type={show ? 'text' : 'password'} className={cn('input pr-12', className)} {...rest} {...f} />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors duration-[var(--motion-fast)] hover:text-ink active:scale-90" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}>
        {show ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
      </button>
    </div>
  );
});

export function SearchInput({ value, onChange, placeholder = 'Search…', className, label = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; label?: string }) {
  const id = useId();
  return (
    <div className={cn('relative min-w-0', className)}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
      <input id={id} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden" />
      {value && (
        <button type="button" onClick={() => onChange('')} className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:text-ink" aria-label="Clear search">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Switch({ checked, onChange, label, description, id }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; description?: ReactNode; id?: string }) {
  const autoId = useId();
  const sid = id ?? autoId;
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <div className="min-w-0">
        <label id={`${sid}-label`} htmlFor={sid} className="text-sm font-medium text-ink">{label}</label>
        {description && <p id={`${sid}-desc`} className="mt-0.5 text-[0.8rem] text-muted">{description}</p>}
      </div>
      <button
        id={sid} type="button" role="switch" aria-checked={checked} aria-labelledby={`${sid}-label`} aria-describedby={description ? `${sid}-desc` : undefined} onClick={(e) => { e.currentTarget.dataset.touched = ''; onChange(!checked); }}
        className={cn('group relative mt-0.5 inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-[var(--motion-standard)] ease-[var(--ease-standard)]', checked ? 'border-gold bg-brand' : 'border-line bg-surface2 hover:border-ink/25')}
      >
        {/* Thumb: slides across and stretches like a drop mid-way (two identical keyframes alternate so every toggle replays it). */}
        <span className={cn('switch-thumb inline-block h-5 w-5 rounded-full shadow transition-[transform,background-color,width] duration-[var(--motion-standard)] ease-[var(--ease-standard)] group-active:w-6', checked ? 'switch-on translate-x-6 bg-brand-ink group-active:translate-x-5' : 'switch-off translate-x-1 bg-surface')} />
      </button>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, className, indeterminate, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; className?: string; indeterminate?: boolean; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex items-center justify-center', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer', className)}>
      <span className="sr-only">{label}</span>
      <input
        type="checkbox" checked={checked} disabled={disabled}
        ref={(el) => { if (el) el.indeterminate = !!indeterminate; }}
        onChange={(e) => onChange(e.target.checked)}
        className={cn('h-[18px] w-[18px] rounded border-line accent-[rgb(var(--c-brand))]', !disabled && 'cursor-pointer')}
      />
    </label>
  );
}
