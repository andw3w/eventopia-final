import { clsx, type ClassValue } from 'clsx';
import { format, parseISO, differenceInCalendarDays, isValid } from 'date-fns';

export const cn = (...inputs: ClassValue[]) => clsx(inputs);

export const uid = (prefix = 'id') =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

export const ticketCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 8; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return `EV-${s.slice(0, 4)}-${s.slice(4)}`;
};

/** Local YYYY-MM-DD */
export const toYMD = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
export const todayYMD = () => toYMD(new Date());
export const addDaysYMD = (ymd: string, n: number) => {
  const d = parseYMD(ymd);
  d.setDate(d.getDate() + n);
  return toYMD(d);
};
export const parseYMD = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const fmtDate = (ymd: string, pattern = 'MMM d, yyyy') => {
  if (!ymd) return '—';
  const d = ymd.length <= 10 ? parseYMD(ymd) : parseISO(ymd);
  return isValid(d) ? format(d, pattern) : '—';
};
export const fmtDateTime = (iso: string) => {
  const d = parseISO(iso);
  return isValid(d) ? format(d, 'MMM d, yyyy · h:mm a') : '—';
};
export const fmtTime = (hhmm: string) => {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${ampm}`;
};
export const timeRange = (a: string, b: string) => `${fmtTime(a)} – ${fmtTime(b)}`;

export const relTime = (iso: string) => {
  const d = parseISO(iso);
  if (!isValid(d)) return '';
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 45) return 'just now';
  if (diff < 3600) return `${Math.round(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.round(diff / 86400)}d ago`;
  return format(d, 'MMM d');
};

export const daysUntil = (ymd: string) => differenceInCalendarDays(parseYMD(ymd), new Date());

/** Currency (Philippine peso) — whole pesos: ₱4,950; `compact` gives ₱1.4M. */
export const money = (n: number, opts: { compact?: boolean } = {}) => {
  const sign = n < 0 ? '-₱' : '₱';
  if (opts.compact && Math.abs(n) >= 1000) {
    return sign + new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(Math.abs(n));
  }
  return sign + new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.abs(Math.round(n)));
};
export const num = (n: number) => new Intl.NumberFormat('en-US').format(n);
export const pct = (n: number, digits = 0) => `${(Number.isFinite(n) ? n : 0).toFixed(digits)}%`;
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export const initials = (name: string) =>
  name
    .replace(/^(Dr|Engr|Prof|Atty)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join('');

export const hashHue = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
};

export const timeToMin = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
};
export const overlaps = (a1: string, a2: string, b1: string, b2: string) =>
  timeToMin(a1) < timeToMin(b2) && timeToMin(b1) < timeToMin(a2);

export const readFileAsDataURL = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = reject;
    r.readAsDataURL(file);
  });

/** Downscale an uploaded image before it is sent to the server */
export const compressImage = async (file: File, maxW = 1000, quality = 0.78): Promise<string> => {
  const src = await readFileAsDataURL(file);
  if (!file.type.startsWith('image/')) return src;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / img.width);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(src);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
};

export const downloadText = (filename: string, text: string, mime = 'text/csv') => {
  // CSV gets a UTF-8 byte-order mark so spreadsheet apps show the peso sign (₱) correctly.
  const blob = new Blob([mime === 'text/csv' ? '\uFEFF' + text : text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const toCSV = (rows: Record<string, unknown>[]) => {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n');
};

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/* ---------------------------------------------------------------- slugs */
export const slugify = (s: string) =>
  s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’'"]/g, '').toLowerCase()
    .replace(/\(draft\)/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 72).replace(/-+$/, '') || 'event';

/** A slug not used by any other event (appends -2, -3… on collision). */
export function uniqueSlug(title: string, taken: Set<string>) {
  const base = slugify(title);
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  taken.add(slug);
  return slug;
}
