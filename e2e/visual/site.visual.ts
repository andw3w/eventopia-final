import { test, expect, type Page } from '@playwright/test';
import { LAB_DETAIL, LAB_NOW, LAB_STORAGE } from '../lab/data';

/**
 * Visual regression: screenshots of the important pages compared pixel by pixel with the approved ones in
 * e2e/visual/__screenshots__/<project>/ (desktop 1440, tablet 834, phone 390; dark and light themes).
 *
 * Determinism: same Chromium, viewport, locale and time zone (playwright.lab.config.ts), fixed demo data
 * (e2e/lab/data.ts), a frozen clock, web fonts only, CSS animations / transitions fast-forwarded, and the few
 * elements that move forever (the hero's light canvas, the scrolling marquees) masked.
 *
 * A failing comparison writes expected / actual / diff images to the HTML report (e2e/.output/lab-report).
 * Never re-record screenshots just because an optimisation changed them: re-record (npm run test:visual:update)
 * only after a design change has been reviewed and approved.
 */

const themes = (project: string) => (project === 'visual-tablet' ? ['dark'] : ['dark', 'light']) as ('dark' | 'light')[];

async function open(page: Page, path: string, theme: 'dark' | 'light') {
  // The clock starts at a fixed moment but keeps running (animation libraries need time to pass).
  await page.clock.setSystemTime(LAB_NOW);
  // The theme switch lives in the landing header; the theme is app state (never stored), so for other pages it is
  // switched on the landing page and the page is then opened in-app (a router navigation keeps the state).
  const viaLanding = theme === 'light' && path !== '/';
  await page.goto(viaLanding ? '/' : path, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
  if (theme === 'light') {
    const toggle = page.locator('button[aria-label="Switch to light mode"]:visible, header button:has(svg.lucide-sun):visible').first();
    // Signed in on a phone, the switch sits in the header menu.
    const menu = page.getByRole('button', { name: 'Open menu' });
    if (!(await toggle.isVisible()) && (await menu.isVisible())) await menu.click();
    await toggle.click();
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  }
  if (viaLanding) {
    await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
    await expect(page).toHaveURL(new RegExp(`${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
  }
  // Workspace data now loads per route, so after an in-app navigation the shell can mount a moment later: wait for it,
  // otherwise the pointer is parked before the sidebar exists and the rail's hover state depends on timing.
  if (/^\/(organizer|admin)(\/|$)/.test(path) && (page.viewportSize()?.width ?? 0) >= 1024) await expect(page.getByRole('complementary', { name: 'Primary' })).toBeVisible();
  await expect(page.locator('h1').first()).toBeVisible();
  await page.mouse.move(0, 0);
}

/** Elements that never stop moving: masked so the rest of the screen can be compared exactly
 *  (the light canvas is hidden by e2e/visual/screenshot.css instead, since it fills the whole hero).
 *  The hero pass (JS-driven float / tilt / number rolls / periodic "scan") is hidden by screenshot.css too, and the
 *  "intelligently" sweep repaints the word; both are checked by "the animations still run" below instead. */
const moving = (page: Page) => [page.locator('.l-marquee-track'), page.locator('#hero-title .l-accent')];

async function scrollToY(page: Page, y: number) {
  await page.evaluate((y) => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, y); }, y);
  // Let scroll-triggered reveals fire and the smooth-scroll library catch up.
  await page.waitForTimeout(1800);
}

test.describe('landing page', () => {
  for (const theme of ['dark', 'light'] as const) {
    test(`sections · ${theme}`, async ({ page }, info) => {
      test.skip(!themes(info.project.name).includes(theme));
      await open(page, '/', theme);
      await expect(page).toHaveScreenshot(`landing-${theme}-01-hero.png`, { mask: moving(page), timeout: 20_000 });
      const sections = [['02-featured', '#featured'], ['03-categories', '#categories'], ['04-how', '#how'], ['05-organizers', '#organizers'], ['06-finale', '[aria-labelledby="finale-title"]']] as const;
      // Visit every section top to bottom first (as a visitor would), so each one has revealed when captured.
      for (const [, sel] of sections) await scrollToY(page, await page.locator(sel).evaluate((el) => el.getBoundingClientRect().top + scrollY));
      for (const [name, sel] of sections) {
        await scrollToY(page, await page.locator(sel).evaluate((el) => el.getBoundingClientRect().top + scrollY));
        await expect(page).toHaveScreenshot(`landing-${theme}-${name}.png`, { mask: moving(page), timeout: 20_000 });
      }
      await scrollToY(page, await page.evaluate(() => document.documentElement.scrollHeight));
      await expect(page).toHaveScreenshot(`landing-${theme}-07-footer.png`, { mask: moving(page), timeout: 20_000 });
    });
  }

  test('reduced motion · full page', async ({ page }, info) => {
    test.skip(info.project.name === 'visual-tablet');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '/', 'dark');
    await scrollToY(page, await page.evaluate(() => document.documentElement.scrollHeight));
    await scrollToY(page, 0);
    await expect(page).toHaveScreenshot('landing-dark-reduced-full.png', { fullPage: true, mask: moving(page), timeout: 30_000 });
  });

  test('hover states', async ({ page }, info) => {
    test.skip(info.project.name !== 'visual-desktop', 'hover exists on pointer devices');
    await open(page, '/', 'dark');
    const nav = page.getByRole('navigation', { name: 'Landing sections' });
    await nav.getByRole('link').first().hover();
    await expect(nav).toHaveScreenshot('hover-landing-nav.png');
    const cta = page.getByRole('link', { name: 'Browse events' }).first();
    await cta.hover();
    await expect(cta).toHaveScreenshot('hover-header-cta.png');
    const footer = page.locator('footer');
    await scrollToY(page, await page.evaluate(() => document.documentElement.scrollHeight));
    const link = footer.getByRole('link', { name: 'Browse events' });
    await link.hover();
    await expect(footer.getByRole('navigation', { name: 'Footer' })).toHaveScreenshot('hover-footer-link.png');
    await page.mouse.move(0, 0);
    await open(page, '/events', 'dark');
    const card = page.locator('a[href^="/events/"]').first();
    await card.hover();
    await expect(card).toHaveScreenshot('hover-event-card.png', { mask: moving(page) });
  });

  test('the animations still run', async ({ page }, info) => {
    test.skip(info.project.name !== 'visual-desktop', 'checked once');
    await open(page, '/', 'dark');
    // Screenshots freeze motion, so the motion itself is checked here: the hero light keeps changing,
    // the marquee keeps moving, the heading reveals are real animations, and the footer wordmark fills on scroll.
    const hero = page.locator('#hero');
    const a = await hero.screenshot({ animations: 'allow' });
    await page.waitForTimeout(700);
    const b = await hero.screenshot({ animations: 'allow' });
    expect(a.equals(b), 'the hero light / ambient motion changes over time').toBe(false);
    const track = page.locator('.l-marquee-track').first();
    // (scrollIntoViewIfNeeded waits for the element to stop moving — a marquee never does.)
    await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    const t1 = await track.evaluate((el) => getComputedStyle(el).transform);
    await page.waitForTimeout(600);
    const t2 = await track.evaluate((el) => getComputedStyle(el).transform);
    expect(t1, 'the marquee moves').not.toBe(t2);
    const cssAnimations = await page.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running').length);
    expect(cssAnimations, 'running CSS / Web Animations on the landing page').toBeGreaterThan(3);
    const fill = page.locator('.l-wordmark-fill');
    await fill.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await page.waitForTimeout(400);
    const c1 = await fill.evaluate((el) => getComputedStyle(el).clipPath);
    await scrollToY(page, await page.evaluate(() => document.documentElement.scrollHeight));
    const c2 = await fill.evaluate((el) => getComputedStyle(el).clipPath);
    expect(c1, 'the footer wordmark fills as the page scrolls').not.toBe(c2);
  });

  test('every animation and transition is still declared', async ({ page }, info) => {
    test.skip(info.project.name !== 'visual-desktop', 'the stylesheet is the same on every screen size');
    await open(page, '/', 'dark');
    // A text fingerprint of the motion in the stylesheet: every @keyframes and every rule with an animation or a
    // transition. If an optimisation drops or changes an effect, this snapshot shows exactly which one.
    const motion = await page.evaluate(() => {
      const keyframes = new Set<string>(); const rules = new Set<string>();
      const walk = (list: CSSRuleList) => {
        for (const r of Array.from(list)) {
          if (r instanceof CSSKeyframesRule) keyframes.add(r.name);
          else if (r instanceof CSSStyleRule) {
            const s = r.style; const parts: string[] = [];
            if (s.animationName && s.animationName !== 'none') parts.push(`animation: ${s.animationName} ${s.animationDuration} ${s.animationIterationCount}`);
            if (s.transitionProperty && s.transitionProperty !== 'none' && s.transitionProperty !== 'all') parts.push(`transition: ${s.transitionProperty} ${s.transitionDuration}`);
            if (parts.length) rules.add(`${r.selectorText.slice(0, 140)} → ${parts.join(' | ')}`);
          } else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules);
        }
      };
      for (const sh of Array.from(document.styleSheets)) { try { walk(sh.cssRules); } catch { /* cross-origin */ } }
      return { keyframes: [...keyframes].sort(), rules: [...rules].sort() };
    });
    expect(`${motion.keyframes.length} keyframes, ${motion.rules.length} animated rules\n\n${motion.keyframes.join('\n')}\n\n${motion.rules.join('\n')}\n`).toMatchSnapshot('motion-fingerprint.txt');
  });
});

const PAGES: { name: string; path: string; auth?: boolean }[] = [
  { name: 'events', path: '/events' },
  { name: 'event-detail', path: LAB_DETAIL },
  { name: 'login', path: '/login' },
  { name: 'signup', path: '/signup' },
  { name: 'guest-access', path: '/guest/access' },
  { name: 'status', path: '/status' },
  { name: 'privacy', path: '/privacy' },
  { name: 'not-found', path: '/this-page-does-not-exist' },
  { name: 'organizer-dashboard', path: '/organizer', auth: true },
  { name: 'organizer-new-event', path: '/organizer/events/new', auth: true },
];

for (const p of PAGES) {
  test.describe(p.name, () => {
    if (p.auth) test.use({ storageState: LAB_STORAGE });
    for (const theme of ['dark', 'light'] as const) {
      test(`${p.name} · ${theme}`, async ({ page }, info) => {
        test.skip(!themes(info.project.name).includes(theme));
        await open(page, p.path, theme);
        await scrollToY(page, await page.evaluate(() => document.documentElement.scrollHeight));
        await scrollToY(page, 0);
        await expect(page).toHaveScreenshot(`${p.name}-${theme}.png`, { fullPage: true, mask: moving(page), timeout: 30_000 });
      });
    }
  });
}
