/* The "What next?" button: an option, off by default (options.js). When on,
   it is always at the bottom of the screen, in both modes (next-step.js decides what it says). From another page it takes you there.
   Once you are there it shows you what to press. */
import { Icon } from './icons.jsx';
import { bd, dyslexic, fg, fs, palette } from './theme.js';
import { isMobile } from './device.js';

const RING_MS = 3000;
/* Bring what is waiting into view and put a ring round it. In dyslexia mode it
   may be on a later step: then the Next button of the steps is shown. */
export function pointTo(target) {
  const el = (target && document.querySelector(`[data-next-target="${target}"]`)) || document.querySelector('[data-steps-next]');
  if (!el) { window.scrollTo(0, 0); return; }
  const tall = el.getBoundingClientRect().height > window.innerHeight * 0.7;
  el.scrollIntoView({ block: tall ? 'start' : 'center' });
  if (el.tabIndex >= 0) el.focus({ preventScroll: true });
  const { outline, outlineOffset } = el.style;
  el.style.outline = `4px solid ${bd('#C08A3E')}`;
  el.style.outlineOffset = '4px';
  setTimeout(() => { el.style.outline = outline; el.style.outlineOffset = outlineOffset; }, RING_MS);
}

export const NEXT_BAR_SPACE = 84;
export default function NextBar({ step, onGo, S }) {
  if (!step) return null;
  return (
    <div data-next-bar style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 30, pointerEvents: 'none', padding: isMobile() ? '0 8px 8px' : '0 14px 12px' }}>
      <div style={{ maxWidth: 1220, margin: '0 auto', display: 'flex', justifyContent: 'flex-end' }}>
        <button data-next-step={step.id} onClick={() => onGo(step)}
                style={{ ...S.btn(false), pointerEvents: 'auto', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left',
                         width: isMobile() ? '100%' : 'auto', padding: '9px 16px', fontSize: fs(13), color: fg('#F5E9D4'),
                         background: dyslexic() ? palette().raised : '#33291A', border: `2px solid ${bd('#C08A3E')}`, borderRadius: 9,
                         boxShadow: '0 3px 14px rgba(0,0,0,0.35)' }}>
          <Icon name={step.icon} size={28} />
          <span style={{ flex: 1 }}>
            <span style={{ display: 'block', fontSize: fs(11), fontWeight: 400 }}>What next?</span>
            {step.label}
          </span>
          <span aria-hidden="true" style={{ fontSize: fs(16) }}>→</span>
        </button>
      </div>
    </div>
  );
}
