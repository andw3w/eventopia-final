import type { PlatformSettings, RsvpBranding } from '@/types';

/** Built-in RSVP branding: no company logo, Eventopia wordmark in the top bar. */
export const DEFAULT_BRANDING: RsvpBranding = { logo: null, logoDark: null, companyName: '', size: 'md', placement: 'header', plate: false, cobrand: true };

export const brandingOf = (p?: PlatformSettings | null): RsvpBranding => ({ ...DEFAULT_BRANDING, ...(p?.rsvpBranding ?? {}) });

/** Logo height in px per size, for the top bar and the invitation card. */
export const LOGO_HEIGHT = {
  header: { sm: 24, md: 32, lg: 40 },
  invitation: { sm: 40, md: 56, lg: 76 },
} as const;
export const LOGO_MAX_WIDTH = { header: { sm: 150, md: 190, lg: 230 }, invitation: { sm: 200, md: 260, lg: 320 } } as const;

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] as const;
export const LOGO_MAX_FILE = 2 * 1024 * 1024; // what an admin may pick
export const LOGO_MAX_STORED = 700 * 1024; // the data URL that gets saved (after downscaling)
const DATA_URL = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

/** A stored logo must be an image data URL of a supported type and a sane size (server-side check too). */
export const isValidLogo = (v: unknown): v is string => typeof v === 'string' && v.length <= LOGO_MAX_STORED && DATA_URL.test(v);

/** Tidy a branding patch: unknown fields dropped, invalid logos removed, enums checked. */
export function cleanBranding(input: unknown): RsvpBranding {
  const b = (input && typeof input === 'object' ? input : {}) as Partial<RsvpBranding>;
  const logo = isValidLogo(b.logo) ? b.logo : null;
  return {
    logo,
    logoDark: logo && isValidLogo(b.logoDark) ? b.logoDark : null,
    companyName: typeof b.companyName === 'string' ? b.companyName.replace(/\s+/g, ' ').trim().slice(0, 80) : '',
    size: b.size === 'sm' || b.size === 'lg' ? b.size : 'md',
    placement: b.placement === 'invitation' || b.placement === 'both' ? b.placement : 'header',
    plate: !!b.plate,
    cobrand: b.cobrand !== false,
  };
}

export class LogoError extends Error {}

/**
 * Turn a picked file into a stored logo: SVGs are kept as-is (they scale perfectly), bitmaps are downscaled to at
 * most 800×400 and kept as PNG (transparency preserved) or JPEG (photos). Throws LogoError with a readable message.
 */
export async function prepareLogo(file: File): Promise<string> {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) throw new LogoError('Use a PNG, JPG, WebP or SVG file.');
  if (file.size > LOGO_MAX_FILE) throw new LogoError('That file is over 2 MB. Export a smaller version and try again.');
  const src = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result)); fr.onerror = () => reject(new LogoError('That file couldn’t be read.'));
    fr.readAsDataURL(file);
  });
  if (file.type === 'image/svg+xml') {
    if (!isValidLogo(src)) throw new LogoError('That SVG is too large (over 700 KB). Simplify it or use a PNG.');
    return src;
  }
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new LogoError('That image couldn’t be opened.')); i.src = src;
  });
  const scale = Math.min(1, 800 / img.naturalWidth, 400 / img.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new LogoError('Your browser couldn’t process the image.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png');
  if (!isValidLogo(out)) throw new LogoError('That logo is too detailed to store. Try a simpler or smaller file.');
  return out;
}
