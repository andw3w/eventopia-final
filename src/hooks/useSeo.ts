import { useEffect } from 'react';

/**
 * Per-route document metadata (title, description, canonical, robots, Open Graph).
 *
 * Privacy rule: anything behind sign-in, an RSVP token or the guest portal passes `index: false`, which
 * emits `noindex, nofollow` and drops the canonical/OG tags so private URLs are never advertised.
 * Public pages (landing, discovery, event details) pass `index: true` with a description.
 */
export interface SeoOptions {
  /** Page title; " · Eventopia" is appended unless `rawTitle` is set. */
  title: string;
  description?: string;
  /** Whether search engines may index this page. Default false: private unless declared public. */
  index?: boolean;
  /** Path for the canonical URL (defaults to the current pathname, without query/hash). */
  path?: string;
  /** Social preview image (absolute or root-relative). */
  image?: string;
  /** Open Graph type. */
  type?: 'website' | 'article' | 'event';
  rawTitle?: boolean;
}

export const SITE_NAME = 'Eventopia';
export const DEFAULT_DESCRIPTION = 'Eventopia — discover curated events, apply to attend, and receive a private RSVP invitation once the organizer approves you.';

function setMeta(attr: 'name' | 'property', key: string, content: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (content === null) { el?.remove(); return; }
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

function setCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (href === null) { el?.remove(); return; }
  if (!el) { el = document.createElement('link'); el.rel = 'canonical'; document.head.appendChild(el); }
  el.href = href;
}

/** Imperative form (used by the hook and by components that compute their title late). */
export function applySeo({ title, description, index = false, path, image, type = 'website', rawTitle }: SeoOptions) {
  const full = rawTitle ? title : `${title} · ${SITE_NAME}`;
  document.title = full;
  setMeta('name', 'description', description ?? DEFAULT_DESCRIPTION);
  setMeta('name', 'robots', index ? 'index, follow' : 'noindex, nofollow');
  if (index) {
    const url = new URL(path ?? window.location.pathname, window.location.origin).href;
    setCanonical(url);
    setMeta('property', 'og:title', full);
    setMeta('property', 'og:description', description ?? DEFAULT_DESCRIPTION);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:site_name', SITE_NAME);
    setMeta('property', 'og:image', image ? new URL(image, window.location.origin).href : null);
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');
  } else {
    // Private views: never expose a canonical or social card for a URL that may carry a token.
    setCanonical(null);
    for (const k of ['og:title', 'og:description', 'og:type', 'og:url', 'og:site_name', 'og:image']) setMeta('property', k, null);
    setMeta('name', 'twitter:card', null);
  }
}

/* A page's own metadata (priority 1) must beat the shell's nav-label fallback (priority 0) regardless of
   effect order (children's effects run before parents', lazy pages mount late). */
let applied: { path: string; priority: number } = { path: '', priority: -1 };

export function useSeo(opts: SeoOptions | null, priority: 0 | 1 = 1) {
  const key = opts ? JSON.stringify(opts) : '';
  useEffect(() => {
    if (!opts) return;
    const path = window.location.pathname;
    if (priority < applied.priority && applied.path === path) return;
    applied = { path, priority };
    applySeo(opts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, priority]);
}

/** Plain text of a ReactNode (for titles like <>Curated <em>for you</em></>). */
export function nodeText(n: unknown): string {
  if (n == null || typeof n === 'boolean') return '';
  if (typeof n === 'string' || typeof n === 'number') return String(n);
  if (Array.isArray(n)) return n.map(nodeText).join('');
  if (typeof n === 'object' && 'props' in (n as object)) return nodeText((n as { props: { children?: unknown } }).props.children);
  return '';
}
