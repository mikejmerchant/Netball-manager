/* The kit designer: a netball dress on a hanger, with colours, patterns,
   sleeves and ready-made kits to start from. Controlled: it edits the draft
   it is given and knows nothing about saving (see ClubEditor in app.jsx,
   which saves each wearable design as it is made). */
import { useEffect, useRef } from 'react';
import { DRESS_H, DRESS_W, KIT_PATTERNS, KIT_PRESETS, KIT_SLEEVES, KIT_STYLES, dressPixels } from './kitdesign.js';
import { KIT_SWATCHES, kitsClash } from './kits.js';
import { fg, bg, bd, fs, ft, ls, tt, lh, dyslexic } from './theme.js';
import { cols } from './device.js';

/* Colours and type go through the theme helpers, so the Kit Room follows the
   reading setting like every other screen; the dress itself and its swatches
   are the real kit colours and are never changed. */
const LINE = '#3E342A';
const GOLD = '#C08A3E';
const mono = "ui-monospace, 'Courier New', monospace";
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
const KIT_NAMES = ['Centre Pass', 'Goal Rush', 'Rebound', 'Court Jester', 'Full Stretch', 'Fast Break', 'Pivot Point', 'Top of the Circle', 'Interceptor', 'Final Whistle'];

/* The dress as crisp pixel art at `cell` screen pixels per dress pixel. */
export function DressArt({ design, cell = 4, label, fluid = false }) {
  const ref = useRef(null);
  const { primary, accent, secondary, pattern, sleeves, style, sparkle, shine } = design;
  useEffect(() => {
    const ctx = ref.current.getContext('2d');
    ctx.clearRect(0, 0, DRESS_W, DRESS_H);
    for (const p of dressPixels({ primary, accent, secondary, pattern, sleeves, style, sparkle, shine })) {
      ctx.fillStyle = p.colour;
      ctx.fillRect(p.x, p.y, 1, 1);
    }
  }, [primary, accent, secondary, pattern, sleeves, style, sparkle, shine]);
  return (
    <canvas ref={ref} width={DRESS_W} height={DRESS_H} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={fluid
        ? { width: '100%', maxWidth: DRESS_W * cell, height: 'auto', imageRendering: 'pixelated', display: 'block' }
        : { width: DRESS_W * cell, height: DRESS_H * cell, imageRendering: 'pixelated', display: 'block' }} />
  );
}

function PixelStar({ colour, size, style }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 8 8" style={{ position: 'absolute', shapeRendering: 'crispEdges', ...style }}>
      <path d="M3 0h2v3h3v2H5v3H3V5H0V3h3z" fill={colour} />
    </svg>
  );
}

function Swatches({ value, onPick, label, disabled }) {
  const same = (c) => value.toLowerCase() === c.toLowerCase();
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {KIT_SWATCHES.map((c) => (
        <button key={c} role="radio" aria-checked={same(c)} aria-label={`${label} ${c}`} title={c} disabled={disabled} onClick={() => onPick(c)}
          style={{
            width: 28, height: 28, padding: 0, borderRadius: 4, background: c, cursor: disabled ? 'not-allowed' : 'pointer',
            border: same(c) ? `3px solid ${bd('#fff6d6')}` : `2px solid ${bd('#120d08')}`, boxShadow: same(c) ? `0 0 0 3px ${bd(GOLD)}` : 'none',
          }} />
      ))}
      <input type="color" value={value} disabled={disabled} aria-label={`${label}: any colour`} title="Pick any colour you like"
        onChange={(e) => onPick(e.target.value.toUpperCase())}
        style={{ width: 36, height: 30, padding: 0, background: 'none', border: `1px solid ${bd(LINE)}`, borderRadius: 6, cursor: 'pointer' }} />
    </div>
  );
}

const tile = (on) => ({
  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '8px 4px', cursor: 'pointer',
  background: on ? bg('#3A2D1B') : bg('#1B160F'), border: `3px solid ${on ? bd(GOLD) : bd('#2E261C')}`, color: fg('#F0E7D8'), fontWeight: 800, fontSize: fs(12),
});
const choice = (on) => ({
  flex: 1, minHeight: 42, cursor: 'pointer', padding: '6px 8px', fontWeight: 800, fontSize: fs(13),
  background: on ? bg(GOLD) : bg('#1B160F'), color: on ? fg('#191510') : fg('#F0E7D8'), border: `3px solid ${on ? bd('#120d08') : bd(LINE)}`,
});
const labelStyle = () => ({ fontWeight: 800, fontSize: fs(13), marginBottom: 6, lineHeight: lh(1.3) });
const grid = (min) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: 8 });

/* Can the trim be told from the main colour? The same rule the save uses. */
const trimShows = (primary, secondary) => !kitsClash({ primary, secondary: primary }, { primary: secondary, secondary });

export default function KitDesigner({ d, set, locked, clubName, problem, S }) {
  const kitName = d.kitName || `${clubName || 'Club'} kit`;
  const patternLabel = KIT_PATTERNS.find((p) => p.id === d.pattern)?.label ?? '';
  const art = { primary: d.primary, accent: d.accent, secondary: d.secondary, pattern: d.pattern, sleeves: d.sleeves, style: d.style, sparkle: d.sparkle, shine: d.shine };
  const apply = (patch) => !locked && set(patch);
  const surprise = () => {
    const primary = pickOne(KIT_SWATCHES);
    let accent = pickOne(KIT_SWATCHES);
    while (accent === primary) accent = pickOne(KIT_SWATCHES);
    // Never a trim that vanishes into the main colour: that kit could not be worn.
    let secondary = pickOne(KIT_SWATCHES);
    while (!trimShows(primary, secondary)) secondary = pickOne(KIT_SWATCHES);
    apply({
      primary, accent, secondary, pattern: pickOne(KIT_PATTERNS).id, sleeves: pickOne(KIT_SLEEVES).id,
      style: pickOne(KIT_STYLES).id, sparkle: Math.random() < 0.35, kitName: pickOne(KIT_NAMES),
    });
  };
  const panel = (title, children) => (<div style={S.panel}><h2 style={S.h}>{title}</h2>{children}</div>);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: cols('repeat(auto-fit, minmax(300px, 1fr))'), gap: 14, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{
          position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 14,
          background: bg('#1c140c'), border: `3px solid ${bd(LINE)}`, boxShadow: '5px 5px 0 #0c0805',
        }}>
          <div style={{ font: ft(`700 12px ${mono}`), lineHeight: 1, letterSpacing: ls('3px'), color: fg('#E3C98A') }}>{dyslexic() ? '★ Kit room ★' : '★ KIT ROOM ★'}</div>
          <PixelStar colour="#F5C518" size={30} style={{ left: 22, top: 54 }} />
          <PixelStar colour="#E2483D" size={20} style={{ right: 30, top: 96 }} />
          <PixelStar colour="#8FC7E8" size={24} style={{ right: 40, bottom: 110 }} />
          <PixelStar colour="#fff6d6" size={16} style={{ left: 40, bottom: 130 }} />
          <div aria-hidden="true" style={{ marginTop: 20, width: '72%', height: 8, background: '#d8c9a8', border: '3px solid #120d08' }} />
          <div aria-hidden="true" style={{ width: 6, height: 14, background: '#d8c9a8', border: 'solid #120d08', borderWidth: '0 3px' }} />
          <div style={{ width: '100%', padding: '0 16px', boxSizing: 'border-box', display: 'flex', justifyContent: 'center' }}>
            <DressArt design={art} cell={12} fluid label={`${kitName}: ${patternLabel.toLowerCase()} netball dress`} />
          </div>
          <div style={{
            alignSelf: 'stretch', marginTop: 12, padding: '16px 12px', textAlign: 'center', background: bg('#38291a'), borderTop: `4px solid ${bd(GOLD)}`,
            font: ft(`800 17px ${mono}`), lineHeight: 1.2, letterSpacing: ls('1px'), textTransform: tt('uppercase'), color: fg('#FFFFFF'),
            textShadow: dyslexic() ? 'none' : '2px 2px 0 #120d08', overflowWrap: 'anywhere',
          }}>{kitName}</div>
        </div>
        <div>
          <label htmlFor="kit-name" style={{ ...labelStyle(), display: 'block' }}>Name your design</label>
          <input id="kit-name" value={d.kitName} maxLength={18} placeholder={`${clubName || 'Club'} kit`} disabled={locked}
            onChange={(e) => apply({ kitName: e.target.value })}
            style={{ width: '100%', boxSizing: 'border-box', minHeight: 42, padding: '0 12px', borderRadius: 6, fontWeight: 800, fontSize: fs(16), color: fg('#F0E7D8'), background: bg('#1E1811'), border: `2px solid ${bd(LINE)}` }} />
        </div>
        <button onClick={surprise} disabled={locked} title="A random dress: colours, pattern, sleeves and a name. Press again for another."
          style={{ width: '100%', minHeight: 48, cursor: locked ? 'not-allowed' : 'pointer', border: `3px solid ${bd('#120d08')}`, boxShadow: '4px 4px 0 #0c0805', background: bg('#E3C98A'), color: fg('#191510'), font: ft(`800 14px ${mono}`), lineHeight: 1, letterSpacing: ls('1.5px'), textTransform: tt('uppercase'), opacity: locked ? 0.5 : 1 }}>
          ⚄ Surprise me
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {panel('1 · Colours', (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[['primary', 'Main colour', 'most of the dress; fills your players’ circles'],
              ['accent', 'Pattern colour', 'stripes, stars and shapes'],
              ['secondary', 'Trim', 'neck, hem and cuffs; rings your players’ circles']].map(([part, lab, hint]) => (
              <div key={part}>
                <div style={labelStyle()}>{lab} <span style={{ color: fg('#7A6849'), fontWeight: 600 }}>· {hint}</span></div>
                <Swatches label={lab} value={d[part]} disabled={locked} onPick={(v) => apply({ [part]: v })} />
              </div>
            ))}
            {problem && (
              <div role="alert" style={{ fontSize: fs(12), fontWeight: 700, color: fg('#E5A99B'), lineHeight: lh(1.4) }}>{problem}</div>
            )}
          </div>
        ))}

        {panel('2 · Pattern', (
          <div role="radiogroup" aria-label="Pattern" style={grid(96)}>
            {KIT_PATTERNS.map((p) => (
              <button key={p.id} role="radio" aria-checked={d.pattern === p.id} disabled={locked} onClick={() => apply({ pattern: p.id })}
                title={`${p.label}, in your pattern colour`} style={tile(d.pattern === p.id)}>
                <DressArt design={{ ...art, pattern: p.id, sparkle: false, shine: false }} cell={3} />
                {p.label}
              </button>
            ))}
          </div>
        ))}

        <div style={{ display: 'grid', gridTemplateColumns: cols('repeat(auto-fit, minmax(240px, 1fr))'), gap: 12 }}>
          {panel('3 · Cut', (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div role="radiogroup" aria-label="Style" style={{ display: 'flex' }}>
                {KIT_STYLES.map((o) => (
                  <button key={o.id} role="radio" aria-checked={d.style === o.id} disabled={locked} onClick={() => apply({ style: o.id })} style={choice(d.style === o.id)}>{o.label}</button>
                ))}
              </div>
              <div role="radiogroup" aria-label="Sleeves" style={{ display: 'flex' }}>
                {KIT_SLEEVES.map((o) => (
                  <button key={o.id} role="radio" aria-checked={d.sleeves === o.id} disabled={locked} onClick={() => apply({ sleeves: o.id })}
                    title={o.id === 'sleeveless' ? 'No sleeves: thin straps' : `${o.label} sleeves`} style={choice(d.sleeves === o.id)}>{o.label}</button>
                ))}
              </div>
            </div>
          ))}
          {panel('4 · Extras', (
            <div style={{ display: 'flex' }}>
              <button aria-pressed={d.sparkle} disabled={locked} onClick={() => apply({ sparkle: !d.sparkle })} title="Sparkly rhinestones all over" style={choice(d.sparkle)}>✦ Sparkles</button>
              <button aria-pressed={d.shine} disabled={locked} onClick={() => apply({ shine: !d.shine })} title="Light and shadow on the fabric, so it looks shiny" style={choice(d.shine)}>Shine</button>
            </div>
          ))}
        </div>

        {panel('★ Ready-made kits', (
          <div style={grid(88)}>
            {KIT_PRESETS.map((p) => (
              <button key={p.name} disabled={locked} onClick={() => { const { name, ...kit } = p; apply({ ...kit, kitName: name }); }} title={`Wear ${p.name}. You can change anything afterwards.`} style={tile(false)}>
                <DressArt design={{ ...p, shine: true }} cell={2} />
                {p.name}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
