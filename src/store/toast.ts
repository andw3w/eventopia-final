import { create } from 'zustand';
import { uid } from '@/lib/utils';

export type ToastTone = 'success' | 'error' | 'info' | 'warning';
export interface Toast { id: string; tone: ToastTone; title: string; message?: string; action?: { label: string; onClick: () => void }; /** How long it stays up (ms) — drives the countdown line. */ duration?: number }

interface ToastState { toasts: Toast[]; push: (t: Omit<Toast, 'id' | 'duration'>) => void; dismiss: (id: string) => void; pause: (id: string) => void; resume: (id: string) => void }

/** Reading time: errors and toasts with actions stay longer; hovering/focusing a toast pauses its timer. */
const lifetime = (t: Omit<Toast, 'id' | 'duration'>) => (t.tone === 'error' || t.action ? 7000 : t.tone === 'warning' ? 6000 : 4500) + Math.min(3000, (t.message?.length ?? 0) * 25);
const timers = new Map<string, { handle: number; remaining: number; started: number }>();

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push: (t) => {
    const id = uid('t');
    const remaining = lifetime(t);
    // Max 4 visible — the oldest is dismissed so the stack never covers the screen.
    set((s) => {
      const keep = s.toasts.slice(-3);
      s.toasts.filter((x) => !keep.includes(x)).forEach((x) => { const tm = timers.get(x.id); if (tm) clearTimeout(tm.handle); timers.delete(x.id); });
      return { toasts: [...keep, { ...t, id, duration: remaining }] };
    });
    timers.set(id, { handle: window.setTimeout(() => get().dismiss(id), remaining), remaining, started: Date.now() });
  },
  dismiss: (id) => {
    const tm = timers.get(id);
    if (tm) clearTimeout(tm.handle);
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) }));
  },
  pause: (id) => {
    const tm = timers.get(id);
    if (!tm || tm.handle === 0) return;
    clearTimeout(tm.handle);
    timers.set(id, { handle: 0, remaining: Math.max(1200, tm.remaining - (Date.now() - tm.started)), started: 0 });
  },
  resume: (id) => {
    const tm = timers.get(id);
    if (!tm || tm.handle !== 0) return;
    timers.set(id, { handle: window.setTimeout(() => get().dismiss(id), tm.remaining), remaining: tm.remaining, started: Date.now() });
  },
}));

export const toast = {
  success: (title: string, message?: string, action?: Toast['action']) => useToasts.getState().push({ tone: 'success', title, message, action }),
  error: (title: string, message?: string) => useToasts.getState().push({ tone: 'error', title, message }),
  info: (title: string, message?: string, action?: Toast['action']) => useToasts.getState().push({ tone: 'info', title, message, action }),
  warning: (title: string, message?: string) => useToasts.getState().push({ tone: 'warning', title, message }),
};
