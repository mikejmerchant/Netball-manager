/* The pass-chain visualiser (chain.html). Draws the state machine that
   src/chain.js declares, in swimlanes by zone, walks one possession through
   it step by step, and colours the edges by how often a batch takes them.
   Selecting a state lights up the constants it reads and lists the inputs it
   considers. Nothing here decides anything: it only reads the engine. */

import {
  STATES, EDGES, K, K_INFO, BANDS, OPPOSITE, ATTACK_BIBS, LEGAL, INS_EFFECT, ZONES,
  constantsOf, insPull, resolveChain, playChainMatch,
} from './chain.js';
import { squad, PLAYS } from './chain-fixtures.js';
import { mulberry32, INSTRUCTIONS } from './content.js';
import { MOMENTS } from './emulate.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const SVGNS = 'http://www.w3.org/2000/svg';

const ui = {
  home: null, away: null,
  poss: null, step: 0, possCount: 0,
  heat: null, selected: null,
  plan: {
    home: { attackStyle: 'patient', defenceStyle: 'oneOnOne', emphasis: '', drill: 55 },
    away: { attackStyle: 'patient', defenceStyle: 'oneOnOne', emphasis: '', drill: 55 },
  },
  ins: { home: {}, away: {} },
};

/* ---- squads and context ------------------------------------------------- */

function readCfg() {
  return {
    seed: +$('seed').value || 1,
    homeStr: +$('homeStr').value || 11,
    awayStr: +$('awayStr').value || 11,
    fatigue: +$('fatigue').value || 0,
  };
}

function buildSquads() {
  const c = readCfg();
  ui.home = squad(c.seed * 101 + 1, c.homeStr, 'Home', c.fatigue);
  ui.away = squad(c.seed * 101 + 2, c.awayStr, 'Away', c.fatigue);
}

const planOf = (side) => {
  const p = ui.plan[side];
  return (p.attackStyle || p.defenceStyle) ? { attackStyle: p.attackStyle || null, defenceStyle: p.defenceStyle || null } : null;
};
const sharpOf = (v) => Object.fromEntries(PLAYS.map((k) => [k, v]));
const insOf = (side) => Object.fromEntries(Object.entries(ui.ins[side]).filter(([, v]) => v));

/* Single possessions and batches: blue (home) attacks, orange defends. If a
   match possession for the away side is being stepped through, the squads
   are swapped, and so is everything else. */
function homeCtx() {
  const [a, d] = ui.swapped ? ['away', 'home'] : ['home', 'away'];
  return {
    attack: ui.home.onCourt, defence: ui.away.onCourt, repertoire: PLAYS, familiarity: ui.plan[a].drill / 100,
    understanding: ui.home.understanding, sharpness: sharpOf(ui.plan[a].drill), defUnderstanding: ui.away.understanding,
    atkPlan: planOf(a), defPlan: planOf(d), defFamiliarity: ui.plan[d].drill / 100,
    atkEmphasis: ui.plan[a].emphasis || null, defEmphasis: ui.plan[d].emphasis || null,
    instructions: insOf(a), defInstructions: insOf(d),
    situation: { margin: 0, gap: 0, quarter: 2 },
  };
}

function startSpec() {
  const type = $('startType').value;
  if (type === 'centre') return { type };
  return { type, band: +$('startBand').value, carrier: $('startCarrier').value };
}

function fillStartControls() {
  const type = $('startType').value;
  const bandSel = $('startBand'), carSel = $('startCarrier');
  const keepBand = bandSel.value, keepCar = carSel.value;
  bandSel.innerHTML = BANDS.map((b, i) => `<option value="${i}">${i} · ${b}</option>`).join('');
  bandSel.value = keepBand || '1';
  if (type === 'rebound') bandSel.value = '0';
  const band = +bandSel.value;
  const legal = ATTACK_BIBS.filter((b) => LEGAL[b].includes(band));
  carSel.innerHTML = legal.map((b) => `<option>${b}</option>`).join('');
  carSel.value = legal.includes(keepCar) ? keepCar : legal[legal.length - 1];
  const off = type === 'centre';
  bandSel.disabled = off || type === 'rebound'; carSel.disabled = off;
}

/* ---- running ------------------------------------------------------------ */

function unswap() {
  if (ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = false; }
}

function newPossession() {
  ui.possCount++;
  const rng = mulberry32((readCfg().seed * 7919 + ui.possCount * 104729) >>> 0);
  const spec = startSpec();
  ui.poss = resolveChain(rng, homeCtx(), spec);
  ui.poss.startSpec = spec;
  ui.step = 0;
  renderAll();
}

function rerunSame() {
  if (!ui.poss || ui.poss.side) { unswap(); return newPossession(); }
  const rng = mulberry32((readCfg().seed * 7919 + ui.possCount * 104729) >>> 0);
  const at = ui.step;
  const spec = ui.poss.startSpec || startSpec();
  ui.poss = resolveChain(rng, homeCtx(), spec);
  ui.poss.startSpec = spec;
  ui.step = Math.min(at, ui.poss.chain.length - 1);
  renderAll();
}

function runBatch() {
  const n = Math.max(100, Math.min(50000, +$('batchN').value || 2000));
  const rng = mulberry32((readCfg().seed * 31337) >>> 0);
  const heat = emptyHeat();
  const ctx = homeCtx();
  const starts = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 2, carrier: 'WD' },
    { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];
  for (let i = 0; i < n; i++) addToHeat(heat, resolveChain(rng, ctx, i % 2 === 0 ? starts[0] : starts[1 + (i >> 1) % 4]));
  ui.heat = heat;
  ui.heatLabel = `${n} possessions, blue attacking, mixed starts`;
  renderAll();
  renderSummaryBatch();
}

function emptyHeat() { return { edges: {}, out: {}, nodes: {}, n: 0, outcomes: {}, passes: 0, seconds: 0, kinds: {} }; }

function addToHeat(heat, p) {
  heat.n++;
  heat.passes += p.passes; heat.seconds += p.seconds;
  heat.outcomes[p.outcome] = (heat.outcomes[p.outcome] || 0) + 1;
  if (p.turnoverKind) heat.kinds[p.turnoverKind] = (heat.kinds[p.turnoverKind] || 0) + 1;
  for (const t of p.chain) {
    heat.nodes[t.to] = (heat.nodes[t.to] || 0) + 1;
    if (t.from) {
      const k = `${t.from}>${t.to}`;
      heat.edges[k] = (heat.edges[k] || 0) + 1;
      heat.out[t.from] = (heat.out[t.from] || 0) + 1;
    }
  }
}

function playMatch() {
  const c = readCfg();
  const cfg = {
    home: { onCourt: ui.home.onCourt }, away: { onCourt: ui.away.onCourt },
    homeUnderstanding: ui.home.understanding, awayUnderstanding: ui.away.understanding,
    homeRepertoire: PLAYS, awayRepertoire: PLAYS,
    homeSharpness: sharpOf(ui.plan.home.drill), awaySharpness: sharpOf(ui.plan.away.drill),
    homeFamiliarity: ui.plan.home.drill / 100, awayFamiliarity: ui.plan.away.drill / 100,
    homePlan: planOf('home'), awayPlan: planOf('away'),
    homeEmphasis: ui.plan.home.emphasis || null, awayEmphasis: ui.plan.away.emphasis || null,
    homeInstructions: insOf('home'), awayInstructions: insOf('away'),
  };
  ui.possCount++;
  const m = playChainMatch(cfg, mulberry32((c.seed * 65537 + ui.possCount) >>> 0));
  const heat = emptyHeat();
  for (const p of m.possessions) addToHeat(heat, p);
  ui.heat = heat; ui.heatLabel = 'one match, both sides';
  ui.match = m;
  renderAll();
  renderSummaryMatch(m);
}

/* ---- the graph ---------------------------------------------------------- */

/* Columns, with wider gutters after the starts (where the loops back from
   CAUGHT climb) and before the shared pass core. */
const NODE_W = 108, NODE_H = 38, COL = 128, ROW = 64, PAD_X = 14, PAD_Y = 40;
const GUTTER_EXTRA = { 2: 44, 6: 40 };
const colX = (c) => {
  let x = PAD_X + c * COL;
  for (const [from, extra] of Object.entries(GUTTER_EXTRA)) if (c >= +from) x += extra;
  return x;
};
const rowY = (r) => PAD_Y + r * ROW;
/* The middle of the gap left of column c. */
const gapX = (c) => (colX(c - 1) + NODE_W + colX(c)) / 2;
const nodePos = (id) => ({ x: colX(STATES[id].col), y: rowY(STATES[id].row) });
const midY = (id) => nodePos(id).y + NODE_H / 2;
const leftX = (id) => nodePos(id).x;
const rightX = (id) => nodePos(id).x + NODE_W;
const maxRow = () => Math.max(...Object.values(STATES).map((s) => s.row));
const maxCol = () => Math.max(...Object.values(STATES).map((s) => s.col));

const poly = (pts) => `M${pts.map(([x, y]) => `${x},${y}`).join(' L')}`;

/* The loops back from CAUGHT to each zone run along a bus under the graph
   and climb the gutter left of column 2. Ordered so they never cross. */
const BUS = ['CAUGHT>CIRCLE', 'CAUGHT>A_SCAN', 'CAUGHT>C_SCAN', 'CAUGHT>D_SCAN'];
/* Edges into RELEASE from the choices come down the gutter left of col 4. */
const INTO_RELEASE = { 'D_CHOOSE>RELEASE': -12, 'C_CHOOSE>RELEASE': -4, 'A_CHOOSE>RELEASE': 4, 'CIRCLE>RELEASE': 12 };

function edgePath(a, b) {
  const k = `${a}>${b}`;
  const A = nodePos(a), B = nodePos(b);
  const bi = BUS.indexOf(k);
  if (bi >= 0) {
    const busY = rowY(maxRow()) + NODE_H + 16 + 10 * bi;
    const sx = A.x + NODE_W / 2 - 15 + 10 * bi;
    const lx = gapX(2) - 15 + 10 * bi;
    const ty = midY(b);
    return { d: poly([[sx, A.y + NODE_H], [sx, busY], [lx, busY], [lx, ty], [leftX(b) - 3, ty]]), lx: (lx + leftX(b)) / 2 + 4, ly: ty - 4 };
  }
  if (k in INTO_RELEASE) {
    const off = INTO_RELEASE[k];
    const x = gapX(4) + off * 0.6;
    const ty = midY(b) + off;
    return { d: poly([[rightX(a), midY(a)], [x, midY(a)], [x, ty], [leftX(b) - 3, ty]]), lx: x + 26, ly: ty - 3 };
  }
  if (k === 'READ>CIRCLE') {
    const x = gapX(2) + 18, ty = midY(b) - 8;
    return { d: poly([[rightX(a), midY(a) + 8], [x, midY(a) + 8], [x, ty], [leftX(b) - 3, ty]]), lx: x + 30, ly: ty - 3 };
  }
  if (k === 'CLEAR>FLIGHT') {
    const x = gapX(7) - 4, ty = midY(b) - 10;
    return { d: poly([[rightX(a), midY(a)], [x, midY(a)], [x, ty], [leftX(b) - 3, ty]]), lx: (rightX(a) + x) / 2, ly: midY(a) - 4 };
  }
  const ca = STATES[a].col, cb = STATES[b].col;
  if (cb > ca) {
    const ax = rightX(a), ay = midY(a), bx = leftX(b), by = midY(b);
    const mx = (ax + bx) / 2;
    return { d: `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx - 3},${by}`, lx: mx, ly: (ay + by) / 2 - 3 };
  }
  if (cb < ca) {
    /* Backward: left side of the source to the right side of the target,
       a little below the middle so a forward edge between the same two
       states stays apart. */
    const ax = leftX(a), ay = midY(a) + 7, bx = rightX(b), by = midY(b) + 7;
    const mx = (ax + bx) / 2;
    return { d: `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx + 3},${by}`, lx: mx, ly: (ay + by) / 2 + 10 };
  }
  /* Same column: straight down or up. */
  const x = A.x + NODE_W / 2 + (B.y < A.y ? -18 : 18), down = B.y > A.y;
  const y1 = A.y + (down ? NODE_H : 0), y2 = B.y + (down ? 0 : NODE_H);
  return { d: `M${x},${y1} L${x},${y2 + (down ? -3 : 3)}`, lx: x + 20, ly: (y1 + y2) / 2 + 3 };
}

/* Swimlanes: each zone's rows, behind the states that belong to it. */
const LANES = [
  { lane: 'D', rows: [0, 1], cols: [2, 5], fill: 'var(--laneD)' },
  { lane: 'C', rows: [2, 3], cols: [2, 5], fill: 'var(--laneC)' },
  { lane: 'A', rows: [4, 5], cols: [2, 5], fill: 'var(--laneA)' },
  { lane: 'CIRCLE', rows: [6, 7], cols: [2, 6], fill: 'var(--laneCircle)' },
];

function laneRects() {
  const half = (ROW - NODE_H) / 2;
  let s = '';
  for (const L of LANES) {
    const x = colX(L.cols[0]) - 12, x2 = colX(L.cols[1]) + NODE_W + 12;
    const y = rowY(L.rows[0]) - half + 1, y2 = rowY(L.rows[1]) + NODE_H + half - 1;
    s += `<rect x="${x}" y="${y}" width="${x2 - x}" height="${y2 - y}" rx="8" fill="${L.fill}"/>`;
    s += `<text class="lanelabel" x="${x2 - 8}" y="${y + 11}" text-anchor="end">${esc(ZONES[L.lane])}</text>`;
  }
  const px = colX(6) - 14, px2 = colX(maxCol()) + NODE_W + 12;
  const py = rowY(0) - half - 14, py2 = rowY(3) + NODE_H + half - 1;
  s += `<rect x="${px}" y="${py}" width="${px2 - px}" height="${py2 - py}" rx="8" fill="var(--lanePass)" stroke="#d6d3c8" stroke-dasharray="4 3"/>`;
  s += `<text class="lanelabel" x="${px + 8}" y="${py + 11}">Pass core (every zone; clears and feeds join it)</text>`;
  s += `<text class="lanelabel" x="${colX(0)}" y="${PAD_Y - 14}">Starts</text>`;
  return s;
}

/* The state whose constants and inputs are shown: the clicked one, else the
   state the stepper is on. */
function focusState() {
  if (ui.selected) return ui.selected;
  return ui.poss ? ui.poss.chain[ui.step].to : null;
}

function renderGraph() {
  const svg = $('graphSvg');
  const W = colX(maxCol()) + NODE_W + PAD_X + 4;
  const H = rowY(maxRow()) + NODE_H + 16 + 10 * BUS.length + 10;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.minWidth = `${Math.min(W, 1150)}px`;
  svg.innerHTML = `<defs>
    <marker id="arr" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#9a9483"/></marker>
    <marker id="arrA" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7c3aed"/></marker>
    <marker id="arrS" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#111"/></marker>
  </defs>${laneRects()}`;

  const trace = ui.poss ? ui.poss.chain.slice(0, ui.step + 1) : [];
  const visitedEdges = new Set(trace.filter((t) => t.from).map((t) => `${t.from}>${t.to}`));
  const visitedNodes = new Set(trace.map((t) => t.to));
  const cur = trace[trace.length - 1];
  const curEdge = cur && cur.from ? `${cur.from}>${cur.to}` : null;
  const heat = ui.heat;
  const maxEdge = heat ? Math.max(1, ...Object.values(heat.edges)) : 1;

  const gEdges = document.createElementNS(SVGNS, 'g');
  const gLabels = document.createElementNS(SVGNS, 'g');
  for (const [a, b] of EDGES) {
    const k = `${a}>${b}`;
    const { d, lx, ly } = edgePath(a, b);
    const p = document.createElementNS(SVGNS, 'path');
    p.setAttribute('d', d);
    const cls = ['edge'];
    if (visitedEdges.has(k)) cls.push('visited');
    if (k === curEdge) cls.push('current');
    const fromSel = ui.selected && (a === ui.selected || b === ui.selected);
    if (fromSel && !visitedEdges.has(k)) cls.push('fromSel');
    p.setAttribute('class', cls.join(' '));
    const count = heat ? heat.edges[k] || 0 : 0;
    const w = heat ? 1 + 7 * Math.sqrt(count / maxEdge) : 1.3;
    p.setAttribute('stroke-width', k === curEdge ? Math.max(w, 3.5) : fromSel ? Math.max(w, 2) : w);
    p.setAttribute('marker-end', visitedEdges.has(k) ? 'url(#arrA)' : fromSel ? 'url(#arrS)' : 'url(#arr)');
    const title = document.createElementNS(SVGNS, 'title');
    title.textContent = `${STATES[a].label} → ${STATES[b].label}${heat ? `: ${count} times, ${pct(count / Math.max(1, heat.out[a] || 0))} of leaving ${STATES[a].label}` : ''}`;
    p.appendChild(title);
    gEdges.appendChild(p);
    if (heat && heat.out[a] && count) {
      const t = document.createElementNS(SVGNS, 'text');
      t.setAttribute('x', lx); t.setAttribute('y', ly); t.setAttribute('class', 'elabel'); t.setAttribute('text-anchor', 'middle');
      t.textContent = pct(count / heat.out[a]);
      gLabels.appendChild(t);
    }
  }
  svg.appendChild(gEdges);

  for (const [id, s] of Object.entries(STATES)) {
    const { x, y } = nodePos(id);
    const g = document.createElementNS(SVGNS, 'g');
    const cls = ['node'];
    if (visitedNodes.has(id)) cls.push('visited');
    if (cur && cur.to === id) cls.push('current');
    if (ui.selected === id) cls.push('selected');
    g.setAttribute('class', cls.join(' '));
    g.setAttribute('transform', `translate(${x},${y})`);
    g.setAttribute('tabindex', '0');
    g.setAttribute('role', 'button');
    g.setAttribute('aria-label', `${s.label}: show what this state reads`);
    const fill = { start: 'var(--start)', step: 'var(--step)', turnover: 'var(--turnover)', goal: 'var(--goal)' }[s.kind];
    const nK = constantsOf(id).length;
    g.innerHTML = `<rect width="${NODE_W}" height="${NODE_H}" fill="${fill}"></rect>
      <text x="${NODE_W / 2}" y="${heat ? 16 : 23}" text-anchor="middle">${esc(s.label)}</text>
      ${heat ? `<text class="count" x="${NODE_W / 2}" y="30" text-anchor="middle">${(heat.nodes[id] || 0).toLocaleString()}</text>` : ''}
      ${nK ? `<text class="count" x="${NODE_W - 4}" y="10" text-anchor="end">${nK}k</text>` : ''}`;
    const title = document.createElementNS(SVGNS, 'title');
    title.textContent = `${s.what}${nK ? `\n\nReads ${nK} constants. Click to see them.` : ''}`;
    g.appendChild(title);
    const pick = () => { ui.selected = ui.selected === id ? null : id; renderGraph(); renderInspector(); markConsts(); };
    g.addEventListener('click', pick);
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    svg.appendChild(g);
  }
  svg.appendChild(gLabels);
  $('graphNote').textContent = heat ? `· heat from ${ui.heatLabel}` : '';
}

/* ---- the court ---------------------------------------------------------- */

const ROWS = { GS: 0, GA: 1, WA: 2, C: 3, WD: 4, GD: 5, GK: 6 };
const PASS_STATES = new Set(['RELEASE', 'CLEAR', 'FEED']);
const PASS_ENDS = new Set(['TIPPED', 'PRESSED', 'WAYWARD', 'LANE_INT', 'CONTESTED', 'DROPPED', 'FEED_LOST', 'CAUGHT', 'CIRCLE', 'PENALTY']);
function renderCourt() {
  const svg = $('courtSvg');
  const x0 = 10, w = 600, top = 20, h = 260;
  const third = w / 3;
  const bandX = [x0 + third * 0.22, x0 + third * 0.66, x0 + third * 1.5, x0 + third * 2.34, x0 + third * 2.78];
  let s = `<rect x="${x0}" y="${top}" width="${w}" height="${h}" fill="#e9f3e3" stroke="#6b8e5a"/>`;
  s += `<line x1="${x0 + third}" y1="${top}" x2="${x0 + third}" y2="${top + h}" stroke="#6b8e5a"/>`;
  s += `<line x1="${x0 + 2 * third}" y1="${top}" x2="${x0 + 2 * third}" y2="${top + h}" stroke="#6b8e5a"/>`;
  s += `<path d="M${x0},${top + h / 2 - 75} A75,75 0 0 1 ${x0},${top + h / 2 + 75}" fill="#dcebd3" stroke="#6b8e5a"/>`;
  s += `<path d="M${x0 + w},${top + h / 2 - 75} A75,75 0 0 0 ${x0 + w},${top + h / 2 + 75}" fill="#dcebd3" stroke="#6b8e5a"/>`;
  BANDS.forEach((b, i) => { s += `<text x="${bandX[i]}" y="${top - 6}" font-size="10" fill="#6b7280" text-anchor="middle">${i} ${b}</text>`; });

  const trace = ui.poss ? ui.poss.chain.slice(0, ui.step + 1) : [];
  let bands = null, carrier = null, ball = null;
  for (const t of trace) { if (t.bands) bands = t.bands; carrier = t.carrier; ball = t.ball; }
  if (!bands && ui.poss) {
    bands = {};
    for (const b of ATTACK_BIBS) bands[b] = LEGAL[b][0];
  }
  const yOf = (bib) => top + 22 + ROWS[bib] * 36;
  const posOf = (bib, band) => ({ x: bandX[band], y: yOf(bib) });

  if (bands) {
    /* Passes made so far: purple caught, red dashed lost. */
    trace.forEach((t, idx) => {
      if (!PASS_STATES.has(t.to)) return;
      const from = posOf(t.carrier, t.ball);
      const to = posOf(t.receiver, t.band);
      const after = trace.slice(idx + 1).find((u) => PASS_ENDS.has(u.to));
      const failed = after && !['CAUGHT', 'CIRCLE', 'PENALTY'].includes(after.to);
      const col = failed ? 'var(--bad)' : 'var(--accent)';
      s += `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="${col}" stroke-width="2.4" stroke-dasharray="${failed ? '5 3' : ''}" marker-end="url(#${failed ? 'carrB' : 'carr'})"/>`;
    });
    for (const bib of ATTACK_BIBS) {
      const band = bands[bib];
      const { x, y } = posOf(bib, band);
      const dName = ui.away.onCourt[OPPOSITE[bib]].player.name.split(' ')[0];
      const aName = ui.home.onCourt[bib].player.name.split(' ')[0];
      s += `<circle cx="${x + 15}" cy="${y + 5}" r="9" fill="var(--away)" opacity=".85"><title>${OPPOSITE[bib]} ${esc(dName)} marks ${bib}</title></circle>`;
      s += `<text x="${x + 15}" y="${y + 8.5}" font-size="8" fill="#fff" text-anchor="middle">${OPPOSITE[bib]}</text>`;
      const hasBall = bib === carrier;
      s += `<circle cx="${x}" cy="${y}" r="12" fill="var(--home)" stroke="${hasBall ? '#facc15' : '#fff'}" stroke-width="${hasBall ? 4 : 1.5}"><title>${bib} ${esc(aName)}</title></circle>`;
      s += `<text x="${x}" y="${y + 3.5}" font-size="9" fill="#fff" text-anchor="middle" font-weight="700">${bib}</text>`;
      s += `<text x="${x - 16}" y="${y + 3.5}" font-size="9" fill="#374151" text-anchor="end">${esc(aName)}</text>`;
    }
    if (ball != null && carrier) {
      const { x, y } = posOf(carrier, ball);
      s += `<circle cx="${x}" cy="${y - 15}" r="4.5" fill="#facc15" stroke="#92400e"/>`;
    }
  }
  svg.innerHTML = `<defs>
    <marker id="carr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#7c3aed"/></marker>
    <marker id="carrB" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#b91c1c"/></marker>
  </defs>${s}`;
}

/* ---- the inspector ------------------------------------------------------ */

const nameOf = (bib, side = 'home') => {
  const a = (side === 'home' ? ui.home : ui.away).onCourt[bib];
  return a ? a.player.name : bib;
};
const fmtK = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : +v.toPrecision(3));

function termsTable(terms) {
  const sum = terms.reduce((s, t) => s + t[1], 0);
  return `<table class="terms">${terms.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}</td></tr>`).join('')}
    <tr><td><b>logit</b></td><td><b>${sum.toFixed(2)}</b> → separation ${(1 / (1 + Math.exp(-sum))).toFixed(2)}</td></tr></table>`;
}

function stackBar(parts) {
  return `<div class="stack">${parts.filter((p) => p[1] > 0).map(([label, v, col]) => `<span title="${esc(label)}: ${pct(v)}" style="width:${100 * v}%;background:${col}"></span>`).join('')}</div>
    <div class="legend">${parts.map(([label, v, col]) => `<span><i style="background:${col}"></i>${esc(label)} ${pct(v)}</span>`).join('')}</div>`;
}

/* What a state considers: its inputs by kind, and the constants it reads. */
function consideredHtml(id) {
  const s = STATES[id];
  const r = s.reads || {};
  const rows = [['Skills', r.skills], ['Understanding', r.understanding], ['Team', r.team], ['Instructions', r.instructions], ['Other', r.other]]
    .filter(([, v]) => v && v.length);
  const ks = constantsOf(id);
  if (!rows.length && !ks.length) return '<p class="muted" style="font-size:12px">An end state: it reads nothing, it only records how the possession ended.</p>';
  let h = '<h3 style="font-size:12px;margin:10px 0 4px">Considered in this state</h3>';
  if (rows.length) h += `<div class="reads">${rows.map(([k, v]) => `<b>${k}</b><span class="chips">${v.map((x) => `<span>${esc(x)}</span>`).join('')}</span>`).join('')}</div>`;
  if (ks.length) {
    h += `<details open><summary>${ks.length} constants (highlighted in the Constants panel below)</summary>
      <table style="margin-top:4px">${ks.map((k) => `<tr><td style="font-family:ui-monospace,monospace;white-space:nowrap">${k}</td><td>${fmtK(K[k])}</td><td class="muted">${esc(K_INFO[k]?.tip || '')}</td></tr>`).join('')}</table></details>`;
  }
  return h;
}

function oddsStack(t) {
  const arrive = (1 - t.pTip) * (1 - t.pWild) * (1 - t.pLane);
  const contested = arrive * t.pContest;
  const dropped = arrive * (1 - t.pContest) * t.pDrop;
  const stepped = arrive * (1 - t.pContest) * (1 - t.pDrop) * (t.pFoot || 0);
  const parts = [
    [t.kind === 'clear' ? 'picked off by the press' : t.kind === 'feed' ? 'tipped by the feeder\'s marker' : 'tipped at release', t.pTip, '#991b1b'],
    ['wayward', (1 - t.pTip) * t.pWild, '#ea580c'],
    [t.kind === 'feed' ? 'picked off in the circle' : 'lane interception', (1 - t.pTip) * (1 - t.pWild) * t.pLane, '#dc2626'],
    ['won by marker', contested, '#f87171'],
    ['dropped', dropped, '#fca5a5'],
  ];
  if (t.kind === 'feed') parts.push(['stepped', stepped, '#fdba74']);
  parts.push(['caught', t.caught, '#16a34a']);
  return stackBar(parts);
}

function candidatesTable(t) {
  if (!t.candidates?.length) return '<p class="muted">No legal receiver.</p>';
  return `<table><tr><th>Bib</th><th>Player</th><th>Band</th><th>Separation</th></tr>${t.candidates.map((c) => `
    <tr><td>${c.bib}</td><td>${esc(nameOf(c.bib))}<br><span class="muted">marked by ${OPPOSITE[c.bib]} ${esc(nameOf(OPPOSITE[c.bib], 'away'))}</span></td><td>${c.band}</td>
    <td><div class="bar"><span style="width:${100 * c.sep}%"></span></div>${c.sep.toFixed(2)}
    <details><summary>why</summary>${termsTable(c.terms)}</details></td></tr>`).join('')}</table>`;
}

function chooseHtml(t) {
  return `<div class="kv" style="margin-top:6px"><b>Vision</b><span>${t.vision} → sees ${t.sees} option${t.sees === 1 ? '' : 's'}, ${t.brief?.startsWith('take_the_safe_ball') ? 'freest first (safe ball)' : 'forward ones first'}</span>
    <b>ballChoice tier</b><span>${t.tier} of 3</span>
    <b>Loss weight</b><span>×${t.lossWeight}${t.lossWeight > 1 ? ' (patient plan, defensive emphasis or safe-ball brief)' : ''}</span>
    <b>Lets go if</b><span>seen value − value of keeping it (${t.holdValue}) ≥ ${t.threshold}</span>
    <b>Value of the ball</b><span>×${t.vScale} for this side's shooters${t.stale < 1 ? `, ×${t.stale} stale (gone round the edge)` : ''}</span>
    ${t.brief ? `<b>Her brief</b><span>${esc(t.brief)}</span>` : ''}
    ${t.lapse ? `<b>Habit shows</b><span class="neg">${esc(t.lapse)}</span>` : ''}
    <b>Decision</b><span><b>${esc(t.decision)}</b></span></div>
    <table style="margin-top:6px"><tr><th></th><th>To</th><th>Band</th><th>Sep.</th><th>P(caught)<br>/ P(goal)</th><th>True value</th><th>As she sees it</th></tr>
    ${t.options.map((o) => `<tr class="${(t.chosen === o.bib && o.kind !== 'shoot') || (t.decision === 'shoot' && o.kind === 'shoot') ? 'chosen' : ''}">
      <td>${o.kind}${o.feedType ? ` <span class="muted">(${o.feedType})</span>` : ''}</td><td>${o.bib}</td><td>${o.band}</td><td>${o.sep ?? '—'}</td><td>${o.pArrive}</td><td>${o.ev}</td><td>${o.seen}</td></tr>`).join('')}</table>
    <p class="muted" style="font-size:12px">Value = P(caught) × value of the ball there − P(lost) × value to the other side of having it there (a feed is valued by the shot it should lead to). "As she sees it" weights the loss by her loss weight, adds the fast plan's forward bonus, her misjudgement (less with vision) and, for a drilled side, a pull towards the play's receiver.</p>`;
}

function renderStepDetail(t) {
  const s = STATES[t.to];
  let h = `<div class="kv"><b>State</b><span>${esc(s.label)}</span><b>Time</b><span>${t.t}s into the possession</span>
    <b>Ball</b><span>${t.carrier} ${esc(nameOf(t.carrier))}, ${BANDS[t.ball]}</span></div>`;
  h += `<div class="what">${esc(s.what)}</div>`;
  switch (t.to) {
    case 'START_CENTRE': case 'START_TURNOVER': case 'START_REBOUND':
      if (t.note) h += `<div class="kv"><b>Why</b><span>${esc(t.note)}</span></div>`;
      break;
    case 'READ': {
      const pl = t.plans || {};
      const briefs = Object.entries(t.briefs || {});
      h += `<div class="kv"><b>Moment</b><span>${esc(MOMENTS[t.moment]?.label || t.moment)} (wants ${esc(MOMENTS[t.moment]?.wants || 'nothing in particular')})</span>
        <b>Called</b><span>${t.tactic ? `${esc(t.tactic)} — ${t.suited ? '<span class="pos">suits the moment</span>' : '<span class="neg">wrong for the moment</span>'}, execution ${t.execution}` : 'no play'}</span>
        <b>Bad habit drawn</b><span>${t.lapse ? `${esc(t.lapse.key)} (${t.lapse.side === 'atk' ? 'attacker' : 'defender'} ${t.lapse.pos}); shows at the first moment it can` : 'none'}</span>
        <b>Attack plan</b><span>${pl.attack || 'none'}${pl.attack ? `, pulled off ×${pl.atkPull}` : ''}</span>
        <b>Defence plan</b><span>${pl.defence || 'none'}${pl.defence ? `, pulled off ×${pl.defPull}` : ''}</span>
        <b>Shooters</b><span>best shot worth ${t.bestShot} at average separation → ball values ×${t.vScale}</span>
        <b>Emphasis</b><span>attack side: ${t.emphasis?.attack || 'none'}; defending side: ${t.emphasis?.defence || 'none'}</span>
        ${t.transitionEdge ? `<b>Turnover edge</b><span>${t.transitionEdge > 0 ? '+' : ''}${t.transitionEdge} (logit, fades with each pass)</span>` : ''}</div>`;
      if (briefs.length) {
        h += `<table style="margin-top:6px"><tr><th>Brief</th><th>Graded</th><th>Pull</th></tr>${briefs.map(([k, v]) => {
          const [side, bib] = k.split(':');
          return `<tr><td><span style="color:var(--${side === 'atk' ? 'home' : 'away'})">${bib}</span> ${esc(INSTRUCTIONS[v.key]?.label || v.key)}</td><td><span class="pill ${v.grade}">${v.grade}</span></td><td class="${v.f >= 0 ? 'pos' : 'neg'}">${v.f}</td></tr>`;
        }).join('')}</table>`;
      } else h += '<p class="muted" style="font-size:12px">No player instructions set.</p>';
      break;
    }
    case 'D_SCAN': case 'C_SCAN': case 'A_SCAN':
      h += candidatesTable(t);
      h += `<p class="muted" style="font-size:12px">Not listed: anyone the ball cannot legally reach from here (a whole third away${t.t === 0 ? '; at a centre pass, anyone outside the centre third' : ''}).</p>`;
      break;
    case 'D_CHOOSE': case 'C_CHOOSE': case 'A_CHOOSE':
      h += chooseHtml(t);
      break;
    case 'CIRCLE':
      h += `<div class="kv"><b>Range</b><span>${t.range}</span></div>`;
      h += candidatesTable(t);
      h += chooseHtml(t);
      break;
    case 'D_HOLD': case 'C_HOLD': case 'A_HOLD': case 'CIRCLE_HOLD':
      h += `<div class="kv"><b>Held</b><span>${t.held}s of ${K.MAX_HELD}</span></div>`;
      break;
    case 'RELEASE': case 'CLEAR': case 'FEED':
      h += `<div class="kv"><b>${t.kind === 'feed' ? 'Feed' : t.kind === 'clear' ? 'Clear' : 'Pass'}</b><span>${t.carrier} → ${t.receiver} (${BANDS[t.band]})${t.feedType ? `, a <b>${t.feedType}</b> feed` : ''}${t.lob && !t.feedType ? ', a lob' : ''}</span>
        <b>Help in the lane</b><span>${t.helpers.length ? t.helpers.map(([b, p]) => `${b} ${pct(p)}`).join(', ') : 'nobody'}</span></div>${oddsStack(t)}`;
      break;
    case 'FEED_LOST':
      h += `<div class="kv"><b>How</b><span>${esc(t.how)}</span><b>Won by</b><span>${t.winner} ${esc(nameOf(t.winner, 'away'))}</span></div>`;
      break;
    case 'ARRIVE':
      h += `<div class="kv"><b>Separation</b><span>${t.sep}: contested ${pct((1 - t.sep) ** 2)} of the time, before skills</span></div>`;
      break;
    case 'CAUGHT':
      h += `<div class="kv"><b>Caught by</b><span>${t.by} ${esc(nameOf(t.by))}, ${BANDS[t.band]}</span><b>Play step</b><span>${t.playStep}</span></div>`;
      break;
    case 'PENALTY':
      h += `<div class="kv"><b>Offender</b><span>${t.offender}, out of play for the next pass</span></div>`;
      break;
    case 'SHOOT':
      h += `<div class="kv"><b>Shooter</b><span>${t.shooter} ${esc(nameOf(t.shooter))}, ${t.range} range</span><b>P(goal)</b><span>${t.pGoal}${t.rushed ? ' <span class="neg">(rushed it)</span>' : ''}</span>
        <b>Defender's pressure</b><span>−${t.press}</span></div>`;
      break;
    case 'MISS':
      h += `<div class="kv"><b>P(attack rebounds)</b><span>${t.pBack}</span></div>`;
      break;
    default:
      if (t.kind) h += `<div class="kv"><b>Turnover</b><span>${esc(t.kind)}</span><b>Won by</b><span>${t.winner} ${esc(nameOf(t.winner, 'away'))}</span></div>`;
  }
  return h + consideredHtml(t.to);
}

function renderInspector() {
  const el = $('inspector');
  if (ui.selected && (!ui.poss || ui.poss.chain[ui.step].to !== ui.selected)) {
    const s = STATES[ui.selected];
    let h = `<div class="kv"><b>State</b><span>${esc(s.label)} <span class="muted">(selected; click it again to go back to the step)</span></span></div><div class="what">${esc(s.what)}</div>`;
    const outs = EDGES.filter(([a]) => a === ui.selected);
    if (outs.length) {
      h += `<table><tr><th>Leads to</th><th>${ui.heat ? 'Share (batch)' : ''}</th></tr>${outs.map(([a, b]) => {
        const c = ui.heat ? ui.heat.edges[`${a}>${b}`] || 0 : null;
        return `<tr><td>${esc(STATES[b].label)}</td><td>${c != null ? `${pct(c / Math.max(1, ui.heat.out[a] || 0))} (${c})` : ''}</td></tr>`;
      }).join('')}</table>`;
    }
    el.innerHTML = h + consideredHtml(ui.selected);
    return;
  }
  if (!ui.poss) { el.innerHTML = '<p class="muted">Press <b>New possession</b>.</p>'; return; }
  const t = ui.poss.chain[ui.step];
  const p = ui.poss;
  el.innerHTML = `<p>Result: <span class="pill ${p.outcome}">${p.outcome}${p.turnoverKind ? ` · ${p.turnoverKind}` : ''}</span>
    <span class="muted">${p.passes} passes, ${p.seconds}s${p.tactic ? `, play ${esc(p.tactic)}` : ''}${p.side ? `, ${p.side} attacking (match)` : ''}</span></p>${renderStepDetail(t)}`;
}

function logNote(t) {
  if (t.to.endsWith('_CHOOSE') || t.to === 'CIRCLE') return t.decision;
  if (PASS_STATES.has(t.to)) return `${t.carrier} → ${t.receiver}${t.feedType ? ` (${t.feedType})` : ''}, P(caught) ${t.caught}`;
  if (t.to === 'READ') return `${t.moment}${t.tactic ? `, ${t.tactic}${t.suited ? '' : ' (wrong)'}` : ''}${t.lapse ? `, habit ${t.lapse.key}` : ''}`;
  if (t.to === 'SHOOT') return `${t.shooter}, ${t.range}, P(goal) ${t.pGoal}`;
  if (t.to === 'CAUGHT') return `${t.by} in ${BANDS[t.band]}`;
  if (t.to === 'FEED_LOST') return `${t.how}, to ${t.winner}`;
  if (t.kind) return `${t.kind}, to ${t.winner}`;
  return '';
}

function renderLog() {
  const el = $('log');
  if (!ui.poss) { el.innerHTML = ''; return; }
  el.innerHTML = `<table>${ui.poss.chain.map((t, i) => `<tr class="clickable ${i === ui.step ? 'active' : ''}" data-i="${i}"><td>${i}</td><td>${t.t}s</td><td>${esc(STATES[t.to].label)}</td><td class="muted">${esc(logNote(t))}</td></tr>`).join('')}</table>`;
  el.querySelectorAll('tr[data-i]').forEach((tr) => tr.addEventListener('click', () => { ui.step = +tr.dataset.i; ui.selected = null; renderAll(); }));
  const active = el.querySelector('tr.active');
  if (active) active.scrollIntoView({ block: 'nearest' });
  $('stepInfo').textContent = `step ${ui.step + 1} of ${ui.poss.chain.length}`;
}

/* ---- summaries ---------------------------------------------------------- */

function heatTable(h) {
  const o = (k) => h.outcomes[k] || 0;
  const kinds = Object.entries(h.kinds).sort((a, b) => b[1] - a[1]);
  const tk = kinds.reduce((s, [, v]) => s + v, 0) || 1;
  return `<div class="kv"><b>Possessions</b><span>${h.n}</span>
    <b>Goal</b><span>${pct(o('goal') / h.n)}</span><b>Missed, defence rebounds</b><span>${pct(o('miss') / h.n)}</span>
    <b>Turnover</b><span>${pct(o('turnover') / h.n)}</span>
    <b>Turnover kinds</b><span>${kinds.map(([k, v]) => `${k} ${pct(v / tk)}`).join(', ')}</span>
    <b>Passes / possession</b><span>${(h.passes / h.n).toFixed(2)}</span><b>Seconds / possession</b><span>${(h.seconds / h.n).toFixed(1)}</span></div>`;
}

function renderSummaryBatch() { $('summary').innerHTML = heatTable(ui.heat); }

function renderSummaryMatch(m) {
  const st = m.stats;
  const row = (k, f = (x) => x) => `<tr><td>${k}</td><td>${f(st.home[k])}</td><td>${f(st.away[k])}</td></tr>`;
  $('summary').innerHTML = `<p><b>Home ${m.score.home} – ${m.score.away} Away</b> <span class="muted">(chain engine, 112 possessions)</span></p>
    <table><tr><th></th><th>Home</th><th>Away</th></tr>${row('goals')}${row('shots')}${row('turnovers')}${row('intercepts')}${row('passes')}</table>
    <details style="margin-top:8px"><summary>Every possession (click one to step through it)</summary>
    <div style="max-height:260px;overflow:auto"><table>${m.possessions.map((p, i) => `<tr class="clickable" data-p="${i}"><td>Q${p.quarter}</td><td>${p.side}</td>
      <td>${p.chain[0].to.replace('START_', '').toLowerCase()}</td><td>${p.passes} passes</td><td><span class="pill ${p.outcome}">${p.outcome}${p.turnoverKind ? ` · ${p.turnoverKind}` : ''}</span></td></tr>`).join('')}</table></div></details>`;
  $('summary').querySelectorAll('tr[data-p]').forEach((tr) => tr.addEventListener('click', () => {
    const p = m.possessions[+tr.dataset.p];
    /* An away possession: swap the squads so the court and names read right. */
    if (p.side === 'away' && !ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = true; }
    else if (p.side === 'home') unswap();
    ui.poss = p; ui.step = 0; ui.selected = null;
    renderAll();
  }));
}

/* ---- team plans and player instructions --------------------------------- */

const ATTACK_STYLES = [['', 'No plan'], ['patient', 'Patient build-up'], ['fast', 'Fast break']];
const DEFENCE_STYLES = [['', 'No plan'], ['oneOnOne', 'One-on-one'], ['zone', 'Zone'], ['pressureFeed', 'Pressure the feed']];
const EMPHASES = [['', 'Balanced'], ['attack', 'Attack'], ['defence', 'Defence']];
const opts = (list, v) => list.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('');

function renderPlans() {
  for (const side of ['home', 'away']) {
    const p = ui.plan[side];
    const el = $(side === 'home' ? 'planHome' : 'planAway');
    el.innerHTML = `<label>Attacking plan<select data-f="attackStyle">${opts(ATTACK_STYLES, p.attackStyle)}</select></label>
      <label>Defensive plan<select data-f="defenceStyle">${opts(DEFENCE_STYLES, p.defenceStyle)}</select></label>
      <label>Emphasis<select data-f="emphasis">${opts(EMPHASES, p.emphasis)}</select></label>
      <label title="Familiarity with the plan and sharpness of the set plays, 0-100. Plans pull 30% at 30 or less, in full from 90.">Drilling %<input type="number" min="0" max="100" step="5" data-f="drill" value="${p.drill}"></label>`;
    el.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('change', () => {
      p[inp.dataset.f] = inp.dataset.f === 'drill' ? Math.max(0, Math.min(100, +inp.value || 0)) : inp.value;
      ui.heat = null; rerunSame();
    }));
  }
}

/* Each bib's brief, from the lineup screen's list, graded against the
   player who wears it now. */
function renderInstructions() {
  for (const side of ['home', 'away']) {
    /* While an away possession is shown the squads are swapped; grade
       against the squad that really is this side. */
    const team = (side === 'home') !== !!ui.swapped ? ui.home : ui.away;
    const el = $(side === 'home' ? 'insHome' : 'insAway');
    el.innerHTML = `<tr><th>Bib</th><th>Player</th><th>Instruction</th><th></th></tr>${ATTACK_BIBS.map((bib) => {
      const agent = team.onCourt[bib];
      const cur = ui.ins[side][bib] || '';
      const choices = Object.entries(INSTRUCTIONS).filter(([, d]) => (d.forPos || []).includes(bib));
      const graded = cur ? insPull(agent, cur) : null;
      return `<tr><td><b>${bib}</b></td><td>${esc(agent.player.name)}</td>
        <td><select data-bib="${bib}" aria-label="${side} ${bib} instruction"><option value="">None</option>${choices.map(([k, d]) =>
          `<option value="${k}"${k === cur ? ' selected' : ''}>${esc(d.label)} (rung ${d.tier}, ${d.needs})</option>`).join('')}</select>
          ${cur ? `<div class="muted" style="font-size:11px">${esc(INS_EFFECT[cur] || 'No effect in the chain yet.')}</div>` : ''}</td>
        <td>${graded ? `<span class="pill ${graded.grade}" title="pull ${graded.f.toFixed(2)}">${graded.grade}</span>` : ''}</td></tr>`;
    }).join('')}`;
    el.querySelectorAll('select[data-bib]').forEach((sel) => sel.addEventListener('change', () => {
      if (sel.value) ui.ins[side][sel.dataset.bib] = sel.value; else delete ui.ins[side][sel.dataset.bib];
      renderInstructions();
      ui.heat = null; rerunSame();
    }));
  }
}

/* ---- constants ---------------------------------------------------------- */

const K_GROUPS = {
  SEP_SLOPE: 'Separation', PLAY_SUITED: 'Tactics', RELEASE_BASE: 'An ordinary pass',
  CLEAR_PRESS: 'Defensive third: the clear', FEED_TIP: 'Attacking third: the feed', V_D_CIRCLE: 'The choice',
  SHOT_BASE: 'The shot', PATIENT_WAIT: 'Team plan', EMPH_SEP: 'Sideline emphasis', INS_W1: 'Player instructions',
};

function renderConsts() {
  const el = $('consts');
  let h = '', open = false;
  for (const [k, v] of Object.entries(K)) {
    if (typeof v !== 'number') continue;
    if (K_GROUPS[k]) { if (open) h += '</div>'; h += `<h3>${esc(K_GROUPS[k])}</h3><div class="cgrid">`; open = true; }
    if (!open) { h += '<div class="cgrid">'; open = true; }
    const inf = K_INFO[k] || { tip: '', states: [] };
    const where = inf.states.map((s) => STATES[s]?.label || s).join(', ');
    h += `<label class="const" data-k="${k}"><span class="nm" title="${esc(`${inf.tip}\nRead in: ${where}`)}">${k}</span>
      <input type="number" step="any" data-k="${k}" value="${v}" aria-label="${k}">
      <span class="tip" role="tooltip">${esc(inf.tip)}<span class="st">Read in: ${esc(where || '—')}</span></span></label>`;
  }
  if (open) h += '</div>';
  el.innerHTML = h;
  el.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
    const v = parseFloat(inp.value);
    if (Number.isFinite(v)) { K[inp.dataset.k] = v; ui.heat = null; rerunSame(); }
  }));
}

/* Light up the constants the focused state reads. */
function markConsts() {
  const id = focusState();
  const used = new Set(id ? constantsOf(id) : []);
  document.querySelectorAll('#consts .const').forEach((c) => c.classList.toggle('used', used.has(c.dataset.k)));
  $('constNote').innerHTML = id
    ? (used.size ? `Highlighted: the <b>${used.size}</b> constants read in <b>${esc(STATES[id].label)}</b>${ui.selected ? ' (selected)' : ' (this step)'}.`
      : `<b>${esc(STATES[id].label)}</b> reads no constants.`)
    : '';
}

function renderAll() {
  renderGraph(); renderCourt(); renderInspector(); renderLog(); markConsts();
}

/* ---- wiring ------------------------------------------------------------- */

function resetSquads() {
  ui.swapped = false;
  buildSquads(); ui.heat = null; ui.match = null;
  $('summary').innerHTML = '<span class="muted">Run a batch or a match to see totals here.</span>';
  renderInstructions();
  newPossession();
}

for (const id of ['seed', 'homeStr', 'awayStr', 'fatigue']) $(id).addEventListener('change', resetSquads);
$('startType').addEventListener('change', fillStartControls);
$('startBand').addEventListener('change', fillStartControls);
$('newPos').addEventListener('click', () => { unswap(); ui.selected = null; newPossession(); });
$('batch').addEventListener('click', () => { unswap(); runBatch(); });
$('match').addEventListener('click', () => { unswap(); playMatch(); });
$('clearHeat').addEventListener('click', () => { ui.heat = null; renderAll(); });
$('first').addEventListener('click', () => { ui.step = 0; ui.selected = null; renderAll(); });
$('last').addEventListener('click', () => { if (ui.poss) ui.step = ui.poss.chain.length - 1; ui.selected = null; renderAll(); });
$('prev').addEventListener('click', () => { ui.step = Math.max(0, ui.step - 1); ui.selected = null; renderAll(); });
$('next').addEventListener('click', () => { if (ui.poss) ui.step = Math.min(ui.poss.chain.length - 1, ui.step + 1); ui.selected = null; renderAll(); });
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT'].includes(e.target.tagName)) return;
  if (e.key === 'ArrowRight') $('next').click();
  if (e.key === 'ArrowLeft') $('prev').click();
});

fillStartControls();
renderConsts();
renderPlans();
buildSquads();
renderInstructions();
newPossession();
