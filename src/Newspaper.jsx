/* ============================================================
   IN THE PAPERS (screen)
   A cutting from press.js, drawn as the paper it came from: a broadsheet
   for the local Courier and the National Chronicle, a glossy weekly for
   Centre Pass, and a cover for COURTSIDE. The "photo" is the club's own
   netball dress. `small` draws a thumbnail for the cuttings strip.

   In dyslexia-friendly mode the paper keeps its look (it is a picture of a
   paper) but its words follow the reading setting: the chosen font, no
   italics, no capitals-only headlines, and a little more space.
   ============================================================ */
import { DressArt } from './KitDesigner.jsx';
import { OUTLETS } from './press.js';
import { dyslexic, fontStack } from './theme.js';
import './press.css';

export function Newspaper({ cutting: c, kit, small = false, spin = false }) {
  const outlet = OUTLETS[c.tier] || OUTLETS[1];
  const date = `Season ${c.seasonNo} · Week ${c.week}`;
  const dx = dyslexic();
  const cls = `paper paper-${outlet.style}${small ? ' small' : ''}${spin ? ' spin' : ''}${c.bad ? ' bad' : ''}${dx ? ' paper-dx' : ''}`;
  const style = dx ? { fontFamily: fontStack() } : undefined;
  const photo = (
    <div className="paper-photo" aria-hidden="true">
      {kit && <DressArt design={kit} cell={small ? 2 : 5} />}
    </div>
  );
  const label = `${c.outlet}: ${c.headline}. ${c.standfirst}`;
  if (outlet.style === 'cover') {
    return (
      <div className={cls} style={style} role="img" aria-label={label}>
        <div className="paper-masthead">{c.outlet}</div>
        <div className="paper-tagline">{outlet.tagline} · {date} · {outlet.price}</div>
        {photo}
        <div className="paper-headline">{c.headline}</div>
        {!small && <div className="paper-standfirst">{c.standfirst}</div>}
      </div>
    );
  }
  return (
    <div className={cls} style={style} role="img" aria-label={label}>
      <div className="paper-masthead">{c.outlet}</div>
      <div className="paper-dateline"><span>{date}</span><span>{outlet.tagline}</span><span>{outlet.price}</span></div>
      <div className="paper-headline">{c.headline}</div>
      <div className="paper-body">
        {photo}
        {!small && (
          <div className="paper-text">
            <p className="paper-standfirst">{c.standfirst}</p>
            <div className="paper-lines" aria-hidden="true">
              {Array.from({ length: 6 }, (_, i) => <span key={i} style={{ width: `${70 + ((i * 37) % 30)}%` }} />)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** The paper, spinning in over the screen. A tap anywhere closes it. */
export default function PaperPopup({ cutting, kit, onClose, closeLabel = 'Read all about it!', button }) {
  return (
    <div className="paper-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="In the papers">
      <div className="paper-stack" onClick={(e) => e.stopPropagation()}>
        <Newspaper cutting={cutting} kit={kit} spin />
        <button autoFocus onClick={onClose} style={button}>{closeLabel}</button>
      </div>
    </div>
  );
}

/** A row of thumbnails, newest first. Tap one to read it. */
export function PressStrip({ cuttings, kit, onOpen }) {
  return (
    <div className="press-strip">
      {cuttings.map((c) => (
        <button key={c.id} className="press-thumb" onClick={() => onOpen(c)} aria-label={`Read: ${c.outlet}, ${c.headline}`}>
          {/* The miniature is a picture of the paper: its print is too small
              to read, so it is hidden from screen readers (the button says
              what it is) and, in dyslexia-friendly mode, captioned in
              readable text underneath. */}
          <span aria-hidden="true" style={{ display: 'block' }}><Newspaper cutting={c} kit={kit} small /></span>
          {dyslexic() && (
            <span style={{ display: 'block', maxWidth: 200, marginTop: 6, fontSize: 16, lineHeight: 1.4, textAlign: 'center' }}>
              {c.outlet}: tap to read
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
