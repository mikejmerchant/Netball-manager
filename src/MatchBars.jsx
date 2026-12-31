/* The match in pictures: bars for "where are we being beaten?" and stars for
   "who stood out?". Used during a match, at each quarter break and in the
   week in review, in both modes. The numbers come from match-bars.js. */
import { useState } from 'react';
import { ac, bd, dyslexic, fg, fs, lh, palette } from './theme.js';
import { isMobile } from './device.js';
import ReadAloud, { Spoken } from './ReadAloud.jsx';
import { readable } from './kits.js';
import { POSITIONS } from './court.js';
import { MEASURES, STAR_MEASURES, bestNumber, counted, sum, teamBy, topOf, whoDid } from './match-bars.js';

/* Dyslexia mode: blue and orange, the pair that stays apart for colour-blind
   readers, whatever the kits. Classic: the kits. Side and words always say
   whose bar it is as well. */
function sideColours(kits) {
  if (dyslexic()) return palette().light ? { home: '#1F6FB8', away: '#C65A11' } : { home: '#4F94DB', away: '#DB7234' };
  return { home: readable(kits.home), away: readable(kits.away) };
}

/* Quarter 1 is the faintest and quarter 4 the full colour. */
const STRENGTH = [0.58, 0.72, 0.86, 1];
const shade = (colour, i, n) => `color-mix(in srgb, ${colour} ${Math.round((n > 1 ? STRENGTH[Math.min(i, 3)] : 1) * 100)}%, ${dyslexic() ? palette().panel : '#1C1712'})`;

const said = (by) => (by.length > 1 ? by.map((v, i) => `quarter ${i + 1}: ${v}`).join(', ') : '');

/* One bar, a piece for each quarter with a gap between. `toLeft`: it grows
   leftwards from the middle, quarter 1 still nearest the middle. */
function Bar({ by, max, colour, toLeft = false, height = 16 }) {
  const parts = by.map((v, i) => ({ v, i })).filter((x) => x.v > 0);
  return (
    <span aria-hidden="true" title={said(by) || undefined}
          style={{ display: 'flex', flexDirection: toLeft ? 'row-reverse' : 'row', gap: 2, height, width: `${(100 * sum(by)) / max}%`, flexShrink: 0 }}>
      {parts.map(({ v, i }, k) => {
        const end = k === parts.length - 1;
        return <span key={i} data-quarter={i + 1} style={{ flex: `${v} 1 0`, minWidth: 1, background: shade(colour, i, by.length),
          borderRadius: !end ? 0 : toLeft ? '4px 0 0 4px' : '0 4px 4px 0' }} />;
      })}
    </span>
  );
}

function Key({ colours, quarters }) {
  const box = (background) => <span aria-hidden="true" style={{ display: 'inline-block', width: 14, height: 14, borderRadius: 3, background, marginRight: 6, verticalAlign: '-2px' }} />;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: fs(11), color: fg('#C4B49A'), margin: '4px 0 8px' }}>
      <span>{box(colours.home)}Us</span>
      <span>{box(colours.away)}Them</span>
      {quarters > 1 && (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          Quarter 1
          <span aria-hidden="true" style={{ display: 'inline-flex', gap: 2 }}>
            {Array.from({ length: quarters }, (_, i) => <span key={i} style={{ width: 14, height: 14, background: shade(colours.home, i, quarters) }} />)}
          </span>
          Quarter {quarters}
        </span>
      )}
    </div>
  );
}

/* Us to the left, them to the right, from one line down the middle. */
function Pair({ us, them, max, colours, unit = '', few }) {
  const a = sum(us), b = sum(them);
  const num = (win) => ({ width: dyslexic() ? 58 : 44, flexShrink: 0, fontSize: fs(13), fontWeight: win ? 800 : 400, color: fg('#E8DCC6') });
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
      <span style={{ ...num(few ? a <= b : a >= b), textAlign: 'left' }}>{a}{unit}</span>
      <span style={{ flex: 1, display: 'flex', justifyContent: 'flex-end', minWidth: 0 }}><Bar by={us} max={max} colour={colours.home} toLeft /></span>
      <span style={{ flex: 1, display: 'flex', minWidth: 0 }}><Bar by={them} max={max} colour={colours.away} /></span>
      <span style={{ ...num(few ? b <= a : b >= a), textAlign: 'right' }}>{b}{unit}</span>
    </span>
  );
}

function WhoDid({ bars, id, colours }) {
  const max = topOf(bars, id);
  const x = MEASURES.find((v) => v.id === id);
  const us = teamBy(bars, 'home', id), them = teamBy(bars, 'away', id);
  const part = MEASURES.find((v) => v.partOf === id);
  /* Only GS and GA may shoot, so a goal is labelled with the one she played. */
  const at = (p) => ((id === 'goals' || id === 'shots') && p.shotAs) || p.pos;
  return (
    <div data-who-did={id} style={{ padding: '6px 0 10px' }}>
      <div style={{ fontSize: fs(11), color: fg('#A8977A'), lineHeight: lh(1.5) }}>{x.tip}{part ? ` Into the circle: us ${sum(teamBy(bars, 'home', part.id))}, them ${sum(teamBy(bars, 'away', part.id))}.` : ''}</div>
      {us.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 14px', fontSize: fs(11), color: fg('#C4B49A'), margin: '4px 0 8px' }}>
          {us.map((v, i) => <span key={i} style={{ whiteSpace: 'nowrap' }}>Quarter {i + 1}: <b>{v}–{them[i]}</b></span>)}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 14 }}>
        {['home', 'away'].map((side) => {
          const list = whoDid(bars, side, id);
          return (
            <div key={side}>
              <div style={{ fontSize: fs(11), fontWeight: 700, color: fg('#E8DCC6'), marginBottom: 4 }}>{side === 'home' ? 'Us' : 'Them'}</div>
              {!list.length && <div style={{ fontSize: fs(11), color: fg('#8A7758') }}>{bars.old && side === 'away' ? 'Players not kept for this week' : 'Nobody'}</div>}
              {list.map((p) => (
                <div key={p.id} style={{ marginBottom: 7 }}>
                  <div style={{ fontSize: fs(11), color: fg('#C4B49A'), lineHeight: lh(1.35) }}>
                    {p.name} <span style={{ color: ac(POSITIONS[at(p)]?.colour), fontWeight: 700 }}>{at(p)}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, paddingRight: dyslexic() ? 40 : 30 }}>
                    <Bar by={p.by[id]} max={max} colour={colours[side]} height={13} />
                    <span style={{ fontSize: fs(11.5), fontWeight: 700, color: fg('#E8DCC6') }}>{sum(p.by[id])}</span>
                  </div>
                  {part && sum(p.by[part.id]) > 0 && <div style={{ fontSize: fs(11), color: fg('#A8977A'), lineHeight: lh(1.35) }}>{sum(p.by[part.id])} into the circle</div>}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* kits: { home, away }, the main colour of each kit. */
/* `brief`: the six that say most about a match, and a button for the rest. */
const BRIEF = ['goals', 'shots', 'intercepts', 'denied', 'rebounds', 'turnovers'];
export function MatchBars({ bars, kits, brief = false, S }) {
  const [open, setOpen] = useState(brief ? null : 'goals');
  const [every, setEvery] = useState(!brief);
  const colours = sideColours(kits);
  const row = (x) => {
    const us = teamBy(bars, 'home', x.id), them = teamBy(bars, 'away', x.id);
    if (!us || !them || x.partOf || !counted(bars, x)) return null;
    const on = open === x.id;
    return (
      <div key={x.id} style={{ borderBottom: `1px solid ${bd('#2C251C')}` }}>
        <button type="button" data-measure={x.id} aria-expanded={on} onClick={() => setOpen(on ? null : x.id)}
                aria-label={`${x.label}. Us ${sum(us)}, them ${sum(them)}. ${on ? 'Hide' : 'Show'} who`}
                style={{ display: 'block', width: '100%', padding: '6px 0 8px', background: 'transparent', border: 'none', cursor: 'pointer', font: 'inherit', color: 'inherit' }}>
          <span style={{ display: 'block', textAlign: 'center', fontSize: fs(11.5), color: fg('#C4B49A'), marginBottom: 2 }}>
            {x.label} <span aria-hidden="true">{on ? '▾' : '▸'}</span>
          </span>
          <Pair us={us} them={them} max={Math.max(1, sum(us), sum(them))} colours={colours} few={x.few} />
        </button>
        {on && <WhoDid bars={bars} id={x.id} colours={colours} />}
      </div>
    );
  };
  const head = (t) => <h3 style={{ fontSize: fs(12), fontWeight: 700, color: fg('#A8977A'), margin: '12px 0 2px' }}>{t}</h3>;
  const rate = (side, a, b) => { const r = bars.rates[side]; return r[b] ? Math.round((100 * r[a]) / r[b]) : 0; };
  return (
    <div data-match-bars>
      <p style={{ fontSize: fs(11), color: fg('#A8977A'), margin: '0 0 4px', lineHeight: lh(1.5) }}>
        Tap a row to see who.
      </p>
      <Key colours={colours} quarters={bars.quarters} />
      {head('More is better')}
      {MEASURES.filter((x) => !x.few && (every || BRIEF.includes(x.id))).map(row)}
      {every && [['Shots that went in', 'goals', 'shots'], ['Own centre passes that became goals', 'cpGoals', 'cp']].map(([label, a, b]) => (
        <div key={a} style={{ padding: '6px 0 8px', borderBottom: `1px solid ${bd('#2C251C')}` }}>
          <div style={{ textAlign: 'center', fontSize: fs(11.5), color: fg('#C4B49A'), marginBottom: 2 }}>{label}</div>
          <Pair us={[rate('home', a, b)]} them={[rate('away', a, b)]} max={100} unit="%" colours={colours} />
        </div>
      ))}
      {head('Fewer is better')}
      {MEASURES.filter((x) => x.few && (every || BRIEF.includes(x.id))).map(row)}
      {brief && (
        <button type="button" data-every-number aria-expanded={every} onClick={() => setEvery((e) => !e)}
                style={{ ...S.btn(false), marginTop: 10, padding: '9px 14px', fontSize: fs(12) }}>
          {every ? 'Show fewer numbers' : 'Show all the numbers'}
        </button>
      )}
    </div>
  );
}

/* A star of what she did in this match. The edge is the most by anyone, on
   either team. Every point is named. */
function MatchStar({ bars, player, colour }) {
  const points = STAR_MEASURES.filter((x) => counted(bars, x));
  const W = 244, H = 168, cx = 126, cy = 86, R = 50, n = points.length;
  const at = (i, r) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const vals = points.map((x) => sum(player.by[x.id]));
  const poly = (f) => points.map((_, i) => at(i, f(i)).map((v) => v.toFixed(1)).join(',')).join(' ');
  const rad = (i) => R * Math.max(0.05, vals[i] / topOf(bars, points[i].id));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" style={{ display: 'block', maxWidth: 230 }}
         aria-label={`${player.name}: ${points.map((x, i) => `${x.label} ${vals[i]}`).join(', ')}`}>
      {[1, 0.5].map((z) => <polygon key={z} points={poly(() => R * z)} fill="none" stroke={bd('#4A3F30')} />)}
      {points.map((x, i) => { const [a, b] = at(i, R); return <line key={x.id} x1={cx} y1={cy} x2={a} y2={b} stroke={bd('#4A3F30')} />; })}
      <polygon points={poly(rad)} fill={colour} fillOpacity="0.32" stroke={colour} strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((x, i) => {
        const [a, b] = at(i, R + 8);
        const anchor = Math.abs(a - cx) < 4 ? 'middle' : a > cx ? 'start' : 'end';
        /* Straight down goes under its point; with seven points the lowest
           two do, a little to each side. */
        const under = Math.abs(a - cx) < 4 && b > cy;
        const low = under || (n === 7 && b > cy + 30);
        const shift = under ? 0 : a > cx ? 14 : -20;
        return (
          <text key={x.id} aria-hidden="true" textAnchor={low ? 'middle' : anchor} style={{ fontSize: 15, letterSpacing: 0, wordSpacing: 0, fill: fg('#C4B49A'), color: fg('#C4B49A') }}>
            <tspan x={low ? a + shift : a} y={b + (low ? 12 : i === 0 ? 0 : 4)}>{x.star}</tspan>
          </text>
        );
      })}
    </svg>
  );
}

/* Everyone who played, one card each. With `onPick`, tapping a card gives her
   the award. `lines(id)` is what she did, in words; `badge(id)` a note. */
export function MatchStars({ bars, kits, order, lines, badge, picked, onPick, face, S }) {
  const colour = sideColours(kits).home;
  const byId = new Map(bars.players.home.map((p) => [p.id, p]));
  const list = order.map((id) => byId.get(id)).filter(Boolean);
  return (
    <>
    <ReadAloud id="stars" texts={list.map((p) => `${p.name}, ${p.pos}. ${lines(p.id)}`)} style={{ ...S.btn(false), marginBottom: 10 }} />
    <div data-match-stars data-next-target="award" style={{ display: 'grid', gridTemplateColumns: isMobile() ? 'minmax(0, 1fr)' : `repeat(auto-fill, minmax(${dyslexic() ? 390 : 330}px, 1fr))`, gap: 8 }}>
      {list.map((p, i) => {
        const on = picked === p.id;
        const best = bestNumber(bars, p);
        const Tag = onPick ? 'button' : 'div';
        return (
          <Tag key={p.id} data-star-card={p.id} {...(onPick ? { type: 'button', 'aria-pressed': on, onClick: () => onPick(p.id) } : {})}
               style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 8, alignItems: 'center', textAlign: 'left',
                        padding: '6px 10px 6px 4px', borderRadius: 7, font: 'inherit', color: 'inherit', cursor: onPick ? 'pointer' : 'default',
                        background: on ? (dyslexic() ? palette().raised : '#2E2519') : 'transparent',
                        border: on ? `3px solid ${ac('#C08A3E')}` : `1px solid ${bd('#3A3026')}` }}>
            <MatchStar bars={bars} player={p} colour={colour} />
            <span style={{ display: 'block', minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: fs(12.5), fontWeight: 700, color: fg('#E8DCC6'), lineHeight: lh(1.3) }}>
                {face && face(p.id)}{p.name}
              </span>
              <span style={{ display: 'block', fontSize: fs(11), color: fg('#A8977A') }}>
                <span style={{ color: ac(POSITIONS[p.pos]?.colour), fontWeight: 700 }}>{p.pos}</span> · {p.quarters} quarter{p.quarters === 1 ? '' : 's'}
              </span>
              {best && <span style={{ display: 'block', fontSize: fs(14), fontWeight: 800, color: fg('#E8DCC6'), margin: '4px 0', lineHeight: lh(1.25) }}>{best}</span>}
              {badge && badge(p.id)}
              {on && <span style={{ display: 'block', fontSize: fs(11), fontWeight: 700, color: ac('#E3C98A'), marginTop: 4 }}>✓ Your choice</span>}
            </span>
            {/* The words have the full width, so they are not a thin column. */}
            <span style={{ gridColumn: '1 / -1', paddingLeft: 8, fontSize: fs(11), color: fg('#C4B49A'), lineHeight: lh(1.45) }}><Spoken as="span" id="stars" index={i}>{lines(p.id)}</Spoken></span>
          </Tag>
        );
      })}
    </div>
    </>
  );
}
