import { create } from 'zustand';

export type Theme = 'light' | 'dark' | 'system';
export type Prefs = { inApp: boolean; reminders: boolean; digest: boolean; autoApprove: boolean; showCapacity: boolean };
export const DEFAULT_PREFS: Prefs = { inApp: true, reminders: true, digest: false, autoApprove: false, showCapacity: true };
interface UIState {
  theme: Theme;
  textScale: 'md' | 'lg' | 'xl';
  highContrast: boolean;
  reduceMotion: boolean;
  density: 'comfortable' | 'compact';
  /** Desktop sidebar kept open (pushes the page). */
  sidebarPinned: boolean;
  /** Per user: when the sidebar Alerts badge was last acknowledged (ISO). Only newer unread alerts count. */
  alertsSeen: Record<string, string>;
  /** AI Event Concierge chat panel. */
  conciergeOpen: boolean;
  /** Notification & default preferences (Settings). */
  prefs: Prefs;
  set: (p: Partial<Omit<UIState, 'set'>>) => void;
}

/**
 * Display preferences for the current visit (memory only — nothing is written to browser storage, so a
 * full reload returns to the defaults: dark theme, standard text size, motion on).
 */
export const useUI = create<UIState>()((set) => ({
  theme: 'dark',
  textScale: 'md',
  highContrast: false,
  reduceMotion: false,
  density: 'comfortable',
  sidebarPinned: false,
  alertsSeen: {},
  conciergeOpen: false,
  prefs: DEFAULT_PREFS,
  set: (p) => set(p),
}));
