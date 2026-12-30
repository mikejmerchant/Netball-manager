/* ============================================================
   IN THE PAPERS (screen)
   A cutting from press.js, drawn as the paper it came from: a broadsheet
   for the local Courier and the National Chronicle, a glossy weekly for
   Centre Pass, and a cover for COURTSIDE. The photo suits the story
   (photoOf, press.js): a scene with the club in its own kit, and the other
   side in theirs (`opponentKit`) where the scene has them, or an award
   picture. Until it is painted, or if it cannot be, the club's dress is
   drawn instead. `small` draws a thumbnail for the cuttings strip.

   In dyslexia-friendly mode the paper keeps its look (it is a picture of a
   paper) but its words follow the reading setting: the chosen font, no
   italics, no capitals-only headlines, and a little more space.
   ============================================================ */
import { useState } from 'react';
import { DressArt } from './KitDesigner.jsx';
import KitScene from './KitScene.jsx';
import AwardPicture from './AwardPicture.jsx';
import { OUTLETS, photoOf } from './press.js';
import ReadAloud from './ReadAloud.jsx';
import { dyslexic, fontStack } from './theme.js';
import './press.css';

/* A photo is cropped to the paper's 4:3 frame, wherever the scene came
   from (the trophy and dressing-room scenes are taller). */
const FRAME = { width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', objectPosition: '50% 62%' };

function Photo({ cutting, kit, opponentKit, small }) {
  const photo = photoOf(cutting);
  const [shown, setShown] = useState(false);
  const width = small ? 200 : 480;
  return (
    <div className="paper-photo has-scene" aria-hidden="true">
      {!shown && kit && <DressArt design={kit} cell={small ? 2 : 5} />}
      {photo.scene && kit && (
        <KitScene scene={photo.scene} kit={kit} opponent={opponentKit} maxWidth={width} alt=""
                  style={{ ...FRAME, maxWidth: 'none' }} onReady={() => setShown(true)} />
      )}
      {photo.award && (
        <AwardPicture name={photo.award} alt="" maxWidth={width}
                      style={{ ...FRAME, maxWidth: 'none' }} onLoad={() => setShown(true)} />
      )}
    </div>
  );
}

export function Newspaper({ cutting: c, kit, opponentKit = null, small = false, spin = false }) {
  const outlet = OUTLETS[c.tier] || OUTLETS[1];
  const date = `Season ${c.seasonNo} · Week ${c.week}`;
  const dx = dyslexic();
  const cls = `paper paper-${outlet.style}${small ? ' small' : ''}${spin ? ' spin' : ''}${c.bad ? ' bad' : ''}${dx ? ' paper-dx' : ''}`;
  const style = dx ? { fontFamily: fontStack() } : undefined;
  const photo = <Photo cutting={c} kit={kit} opponentKit={opponentKit} small={small} />;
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
export default function PaperPopup({ cutting, kit, opponentKit = null, onClose, closeLabel = 'Read all about it!', button }) {
  return (
    <div className="paper-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="In the papers">
      <div className="paper-stack" onClick={(e) => e.stopPropagation()}>
        <Newspaper cutting={cutting} kit={kit} opponentKit={opponentKit} spin />
        <ReadAloud id={`paper:${cutting.id}`} texts={[`${cutting.outlet}.`, `${cutting.headline}.`, cutting.standfirst]} style={button} />
        <button autoFocus onClick={onClose} style={button}>{closeLabel}</button>
      </div>
    </div>
  );
}

/** A row of thumbnails, newest first. Tap one to read it. `kitsOf(cutting)`
    gives both sides' kits for its photo ({ ours, theirs }); without it, the
    club's `kit` and the other side as painted. */
export function PressStrip({ cuttings, kit, kitsOf = null, onOpen }) {
  return (
    <div className="press-strip">
      {cuttings.map((c) => (
        <button key={c.id} className="press-thumb" onClick={() => onOpen(c)} aria-label={`Read: ${c.outlet}, ${c.headline}`}>
          {/* The miniature is a picture of the paper: its print is too small
              to read, so it is hidden from screen readers (the button says
              what it is) and, in dyslexia-friendly mode, captioned in
              readable text underneath. */}
          <span aria-hidden="true" style={{ display: 'block' }}>{(() => {
            const k = kitsOf ? kitsOf(c) : { ours: kit, theirs: null };
            return <Newspaper cutting={c} kit={k.ours} opponentKit={k.theirs} small />;
          })()}</span>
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
