import { Landmark, Store, GraduationCap, Rocket, Handshake, Building2, type LucideIcon } from 'lucide-react';
import type { EventCategory } from '@/types';

export interface CategoryMeta {
  icon: LucideIcon;
  /** Compact label for badges, legends and meta lines. */
  short: string;
  /** One-line description (landing categories, filters). */
  line: string;
  /** Generated poster palette — Forest / Ivory / Sage / Champagne tones. All text pairs are AA. */
  bg: string; fg: string; accent: string; dot: string;
}

export const CATEGORY_META: Record<EventCategory, CategoryMeta> = {
  'Conferences & Conventions': { icon: Landmark, short: 'Conference', line: 'Keynotes, panels, and industry-wide conversations', bg: '#1F2526', fg: '#F2EDEB', accent: '#CFB68F', dot: '#1F2526' },
  'Trade Shows & Exhibitions': { icon: Store, short: 'Trade Show', line: 'Showcase products, meet partners, and spark new business', bg: '#CFB68F', fg: '#151717', accent: '#1F2526', dot: '#B49574' },
  'Workshops & Training': { icon: GraduationCap, short: 'Workshop', line: 'Hands-on sessions that build practical skills', bg: '#EFEAE6', fg: '#1F2526', accent: '#9B816B', dot: '#9B816B' },
  'Product Launches': { icon: Rocket, short: 'Product Launch', line: 'Introduce new products and build customer excitement', bg: '#151717', fg: '#F2EDEB', accent: '#CFB68F', dot: '#CFB68F' },
  'Team-Building & Appreciation Events': { icon: Handshake, short: 'Team-Building', line: 'Bring teams together and recognize great work', bg: '#E8D4B9', fg: '#151717', accent: '#1F2526', dot: '#E2C9A5' },
  'Board, Shareholder & Networking Events': { icon: Building2, short: 'Board & Networking', line: 'Governance, strategy, and professional connections', bg: '#5F5B5C', fg: '#F2EDEB', accent: '#E8D4B9', dot: '#5F5B5C' },
};

const FALLBACK = CATEGORY_META['Conferences & Conventions'];
/** Meta for any stored category — records saved with a retired category fall back gracefully. */
export const catMeta = (c: string): CategoryMeta => CATEGORY_META[c as EventCategory] ?? FALLBACK;
/** Compact label ("Trade Show") for tight spaces; unknown values are shown as stored. */
export const catShort = (c: string): string => CATEGORY_META[c as EventCategory]?.short ?? c;
