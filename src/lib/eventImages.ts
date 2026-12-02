import type { CampusEvent, EventCategory } from '@/types';

/**
 * Event imagery. An organizer-uploaded poster always wins; otherwise every event shows the same neutral
 * placeholder artwork (public/images/placeholder.svg — a soft champagne light on slate with the logo
 * mark). No sample photography ships with the app.
 */
export type PhotoKey = 'placeholder';

export const PLACEHOLDER_IMAGE = '/images/placeholder.svg';

const CATEGORY_IMAGES: Record<EventCategory, string> = {
  'Conferences & Conventions': '/images/category-conference.svg',
  'Trade Shows & Exhibitions': '/images/category-trade-show.svg',
  'Workshops & Training': '/images/category-workshop.svg',
  'Product Launches': '/images/category-product-launch.svg',
  'Team-Building & Appreciation Events': '/images/category-team-appreciation.svg',
  'Board, Shareholder & Networking Events': '/images/category-board-networking.svg',
};

export const categoryImage = (category: EventCategory) => CATEGORY_IMAGES[category];

/* The helpers keep their original signatures so callers don't change; they all resolve to the placeholder. */
export const photoSrc = (_k: PhotoKey = 'placeholder', _small = false) => PLACEHOLDER_IMAGE;
export const photoXs = (_k: PhotoKey = 'placeholder') => PLACEHOLDER_IMAGE;
/** A vector placeholder is sharp at every size, so the "set" is a single entry. */
export const photoSet = (_k: PhotoKey = 'placeholder') => `${PLACEHOLDER_IMAGE} 1280w`;

export function eventPhoto(_e: Pick<CampusEvent, 'id' | 'category'>): PhotoKey {
  return 'placeholder';
}
