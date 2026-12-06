/* ============================================================
   DEVICE — which kind of screen the game is on: mobile, tablet or desktop.

   The game is laid out for a desktop window. On a tablet most of it fits as
   it is; on a phone the side-by-side panels have to stack into one column,
   wide tables have to scroll inside their panel, and the header and tabs
   have to get out of the way. Every screen asks this module which kind of
   device it is on, and picks its layout from that.

   How the kind is decided (detectDevice, below):
     - the width of the window in CSS pixels comes first. Under 600 is a
       phone, under 1024 a tablet, anything wider a desktop;
     - a touch screen with no mouse (pointer: coarse, no hover) is never a
       desktop: up to 1366 wide it is a tablet (an iPad Pro on its side),
       and a phone held sideways, whose short side is under 500, is still
       a phone;
     - the browser's own word for itself ("Mobi", "iPad", "Tablet") is used
       only to settle a touch screen the two checks above leave in doubt.
   The window can change (a phone turned on its side, a desktop window made
   narrow), so the kind is worked out again whenever it does.

   Like the reading settings in theme.js, the current kind is kept at module
   level so plain functions can read it, and NetballManager calls
   setDevice() at the top of every render. The kind is also written onto
   <html data-device="..."> so the stylesheet (responsive.css) can use it.
   ============================================================ */
import { useSyncExternalStore } from 'react';

export const DEVICES = ['mobile', 'tablet', 'desktop'];
export const PHONE_MAX = 600;     // narrower than this: mobile
export const TABLET_MAX = 1024;   // narrower than this: tablet
const TOUCH_TABLET_MAX = 1366;    // a touch-only screen up to this wide is still a tablet
const PHONE_SHORT_SIDE = 500;     // a touch-only screen whose short side is under this is a phone

/* Pure, so the tests can call it. All fields are optional. */
export function detectDevice({ width = 1280, height = 800, coarse = false, hover = true, ua = '' } = {}) {
  const touchOnly = coarse && !hover;
  const short = Math.min(width, height);
  if (width < PHONE_MAX) return 'mobile';
  if (touchOnly && short < PHONE_SHORT_SIDE) return 'mobile';
  if (touchOnly && /Mobi|iPhone|Android.+Mobile/i.test(ua) && !/iPad|Tablet/i.test(ua) && short < 600) return 'mobile';
  if (width < TABLET_MAX) return 'tablet';
  if (touchOnly && width <= TOUCH_TABLET_MAX) return 'tablet';
  if (coarse && /iPad|Tablet/i.test(ua) && width <= TOUCH_TABLET_MAX) return 'tablet';
  return 'desktop';
}

/* ---------- Reading the real window ---------- */
const hasWindow = typeof window !== 'undefined';
const mq = (q) => (hasWindow && window.matchMedia ? window.matchMedia(q) : null);

function measure() {
  if (!hasWindow) return 'desktop';
  const coarse = mq('(pointer: coarse)');
  const hover = mq('(hover: hover)');
  return detectDevice({
    width: window.innerWidth,
    height: window.innerHeight,
    coarse: !!(coarse && coarse.matches),
    hover: hover ? hover.matches : true,
    ua: (navigator && navigator.userAgent) || '',
  });
}

let current = measure();
const listeners = new Set();

function mark(kind) {
  if (hasWindow && document && document.documentElement) document.documentElement.dataset.device = kind;
}
mark(current);

function update() {
  const next = measure();
  if (next === current) return;
  current = next;
  mark(current);
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  if (listeners.size === 1 && hasWindow) {
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    for (const q of ['(pointer: coarse)', '(hover: hover)']) {
      const m = mq(q);
      if (m && m.addEventListener) m.addEventListener('change', update);
    }
  }
  return () => {
    listeners.delete(fn);
    if (listeners.size === 0 && hasWindow) {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      for (const q of ['(pointer: coarse)', '(hover: hover)']) {
        const m = mq(q);
        if (m && m.removeEventListener) m.removeEventListener('change', update);
      }
    }
  };
}

/* The hook NetballManager uses: re-renders the game when the kind changes. */
export function useDevice() {
  return useSyncExternalStore(subscribe, () => current, () => 'desktop');
}

/* ---------- The current kind, for any function to read ---------- */
let kind = current;
export function setDevice(k) { kind = DEVICES.includes(k) ? k : 'desktop'; }
export const device = () => kind;
export const isMobile = () => kind === 'mobile';
export const isTablet = () => kind === 'tablet';
export const isDesktop = () => kind === 'desktop';
export const isCompact = () => kind !== 'desktop';   // mobile or tablet

/* Columns for a layout grid. Desktop gets exactly what it is given, so the
   desktop game looks the same to the pixel. A phone gets one column unless
   told otherwise; a tablet gets the desktop columns unless told otherwise.
     cols('minmax(280px, 1fr) minmax(260px, 1fr)')
     cols(fourCols, { tablet: '1fr 1fr' })                                  */
export function cols(desktop, { tablet, mobile } = {}) {
  if (kind === 'mobile') return mobile ?? 'minmax(0, 1fr)';
  if (kind === 'tablet') return tablet ?? desktop;
  return desktop;
}

/* Pick a value by device: pick({ desktop: 14, mobile: 10 }). Tablet falls
   back to desktop, mobile to tablet and then desktop. */
export function pick({ desktop, tablet, mobile }) {
  if (kind === 'mobile') return mobile ?? tablet ?? desktop;
  if (kind === 'tablet') return tablet ?? desktop;
  return desktop;
}
