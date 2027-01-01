/* The pass-chain visualiser (chain.html). Draws the state machine that
   src/chain.js declares, in swimlanes by zone, walks one possession through
   it step by step, and colours the edges by how often a batch takes them.
   Selecting a state lights up the constants it reads and lists the inputs it
   considers. Nothing here decides anything: it only reads the engine. */

import {
  STATES, EDGES, K, K_INFO, BANDS, OPPOSITE, ATTACK_BIBS, LEGAL, INS_EFFECT, ZONES,
  constantsOf, insPull, resolveChain, playChainMatch,
  TEMPERAMENTS, moodOf, mirror, paperStrength, cohesionOf, PLAY_SCRIPTS,
} from './chain.js';
import { squad, PLAYS, HABITS, TEAM_TACTICS } from './chain-fixtures.js';
import { GRID } from './court-grid.js';
import { mulberry32, INSTRUCTIONS, GA_ROLE_CHOICES, C_ROLE_CHOICES } from './content.js';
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
    home: { attackStyle: 'patient', defenceStyle: 'oneOnOne', emphasis: '', fam: 55, sharp: 55, playbook: true },
    away: { attackStyle: 'patient', defenceStyle: 'oneOnOne', emphasis: '', fam: 55, sharp: 55, playbook: true },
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
  return (p.attackStyle || p.defenceStyle || p.gaRole || p.cRole)
    ? { attackStyle: p.attackStyle || null, defenceStyle: p.defenceStyle || null, gaRole: p.gaRole || null, cRole: p.cRole || null } : null;
};
const sharpOf = (v) => Object.fromEntries([...PLAYS, ...Object.values(HABITS), ...TEAM_TACTICS].map((k) => [k, v]));
const habitsOf = (side) => (ui.plan[side].playbook ? HABITS : null);
const teamOf = (side) => (ui.plan[side].playbook ? TEAM_TACTICS : null);
const insOf = (side) => Object.fromEntries(Object.entries(ui.ins[side]).filter(([, v]) => v));

/* Single possessions and batches: blue (home) attacks, orange defends. If a
   match possession for the away side is being stepped through, the squads
   are swapped, and so is everything else. */
function homeCtx() {
  const [a, d] = ui.swapped ? ['away', 'home'] : ['home', 'away'];
  return {
    attack: ui.home.onCourt, defence: ui.away.onCourt, repertoire: PLAYS, familiarity: ui.plan[a].fam / 100,
    understanding: ui.home.understanding, sharpness: sharpOf(ui.plan[a].sharp), defUnderstanding: ui.away.understanding,
    habits: habitsOf(a), team: teamOf(a),
    atkPlan: planOf(a), defPlan: planOf(d), defFamiliarity: ui.plan[d].fam / 100,
    atkEmphasis: ui.plan[a].emphasis || null, defEmphasis: ui.plan[d].emphasis || null,
    instructions: insOf(a), defInstructions: insOf(d),
    situation: situationNow(), explain: true,
  };
}

/* The match situation single possessions and batches are played in, from
   the attacking (blue) side: the quarter, the score and who is the underdog
   on paper. Temperament reads all three. */
const realTeams = () => (ui.swapped ? [ui.away, ui.home] : [ui.home, ui.away]);
const paperGap = () => { const [h, a] = realTeams(); return paperStrength(h.onCourt) - paperStrength(a.onCourt); };
const manualGap = () => ($('gap').value.trim() === '' ? null : +$('gap').value || 0);
function situationNow() {
  const g = manualGap();
  return { margin: Math.round(+$('margin').value || 0), gap: g ?? paperGap(), quarter: +$('quarter').value || 2 };
}
function noteGap() {
  const [H, A] = realTeams();
  const h = paperStrength(H.onCourt), a = paperStrength(A.onCourt);
  $('gapNote').innerHTML = `on paper: blue ${h.toFixed(2)} v orange ${a.toFixed(2)} → gap <b>${(h - a) >= 0 ? '+' : ''}${(h - a).toFixed(2)}</b>${manualGap() != null ? ' (overridden)' : ''}`;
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
  ui.poss = resolveChain(rng, { ...homeCtx(), court: true }, spec);
  ui.poss.startSpec = spec;
  ui.step = 0;
  renderAll();
}

function rerunSame() {
  if (!ui.poss || ui.poss.side) { unswap(); return newPossession(); }
  const rng = mulberry32((readCfg().seed * 7919 + ui.possCount * 104729) >>> 0);
  const at = ui.step;
  const spec = ui.poss.startSpec || startSpec();
  ui.poss = resolveChain(rng, { ...homeCtx(), court: true }, spec);
  ui.poss.startSpec = spec;
  ui.step = Math.min(at, ui.poss.chain.length - 1);
  renderAll();
}

function runBatch() {
  const n = Math.max(100, Math.min(50000, +$('batchN').value || 2000));
  const rng = mulberry32((readCfg().seed * 31337) >>> 0);
  const heat = emptyHeat();
  const ctx = { ...homeCtx(), explain: false };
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

function matchCfg() {
  return {
    home: { onCourt: ui.home.onCourt }, away: { onCourt: ui.away.onCourt },
    homeUnderstanding: ui.home.understanding, awayUnderstanding: ui.away.understanding,
    homeRepertoire: PLAYS, awayRepertoire: PLAYS,
    homeSharpness: sharpOf(ui.plan.home.sharp), awaySharpness: sharpOf(ui.plan.away.sharp),
    homeFamiliarity: ui.plan.home.fam / 100, awayFamiliarity: ui.plan.away.fam / 100,
    homeHabits: habitsOf('home'), awayHabits: habitsOf('away'), homeTeamTactics: teamOf('home'), awayTeamTactics: teamOf('away'),
    homePlan: planOf('home'), awayPlan: planOf('away'),
    homeEmphasis: ui.plan.home.emphasis || null, awayEmphasis: ui.plan.away.emphasis || null,
    homeInstructions: insOf('home'), awayInstructions: insOf('away'),
    homeGap: manualGap() ?? undefined, explain: true, venue: $('venue').value || null,
  };
}

function playMatch() {
  const c = readCfg();
  const cfg = matchCfg();
  ui.possCount++;
  const m = playChainMatch(cfg, mulberry32((c.seed * 65537 + ui.possCount) >>> 0));
  const heat = emptyHeat();
  for (const p of m.possessions) addToHeat(heat, p);
  ui.heat = heat; ui.heatLabel = 'one match, both sides';
  ui.match = m; ui.matchPoss = null;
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
/* The court board (court-grid.js): 12 rows by 5 channels, the cell each
   player is in at this step (a marker drawn just goal-side of her player),
   the court's lines on the cells' edges, and each player's path so far. */
function renderGrid(frames) {
  const svg = $('courtSvg');
  const x0 = 10, w = 600, top = 20, h = 260;
  const X = (m) => x0 + (m / GRID.L) * w, Y = (m) => top + (m / GRID.W) * h;
  const cw = w / GRID.ROWS, ch = h / GRID.CHANNELS;
  let s = `<rect x="${x0}" y="${top}" width="${w}" height="${h}" fill="#e9f3e3" stroke="#6b8e5a"/>`;
  /* The circles, as their cells: rows 0-1 and 10-11, channels 1-3. */
  for (const r0 of [0, GRID.ROWS - 2]) s += `<rect x="${x0 + r0 * cw}" y="${top + ch}" width="${2 * cw}" height="${3 * ch}" fill="#dcebd3"/>`;
  for (let r = 1; r < GRID.ROWS; r++) {
    const third = r === 4 || r === 8;
    s += `<line x1="${x0 + r * cw}" y1="${top}" x2="${x0 + r * cw}" y2="${top + h}" stroke="#6b8e5a" stroke-dasharray="${third ? '' : '2 4'}" opacity="${third ? 1 : 0.45}"/>`;
  }
  for (let c = 1; c < GRID.CHANNELS; c++) s += `<line x1="${x0}" y1="${top + c * ch}" x2="${x0 + w}" y2="${top + c * ch}" stroke="#6b8e5a" stroke-dasharray="2 4" opacity="0.45"/>`;
  ['defending third', 'centre third', 'attacking third'].forEach((t, i) => { s += `<text x="${x0 + (i + 0.5) * (w / 3)}" y="${top - 6}" font-size="10" fill="#6b7280" text-anchor="middle">${t}</text>`; });
  const now = frames[frames.length - 1];
  /* Paths so far. */
  for (const [side, col] of [['atk', 'var(--home)'], ['def', 'var(--away)']]) {
    for (const bib of Object.keys(now[side])) {
      const pts = frames.map((f) => f[side][bib]).filter(Boolean).map(([x, y]) => `${X(x).toFixed(1)},${Y(y).toFixed(1)}`).join(' ');
      s += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1.2" opacity="0.35"/>`;
    }
  }
  const carrier = ui.poss.chain[ui.step].carrier;
  for (const bib of Object.keys(now.def)) {
    const [x, y] = now.def[bib];
    s += `<circle cx="${X(x)}" cy="${Y(y)}" r="9" fill="var(--away)" opacity=".9"><title>Orange ${bib}, cell ${(now.cells?.def?.[bib] || []).join(', ')}</title></circle>`;
    s += `<text x="${X(x)}" y="${Y(y) + 3}" font-size="8" fill="#fff" text-anchor="middle">${bib}</text>`;
  }
  for (const bib of Object.keys(now.atk)) {
    const [x, y] = now.atk[bib];
    const hasBall = bib === carrier;
    s += `<circle cx="${X(x)}" cy="${Y(y)}" r="11" fill="var(--home)" stroke="${hasBall ? '#facc15' : '#fff'}" stroke-width="${hasBall ? 4 : 1.5}"><title>Blue ${bib}, cell ${(now.cells?.atk?.[bib] || []).join(', ')}</title></circle>`;
    s += `<text x="${X(x)}" y="${Y(y) + 3.5}" font-size="9" fill="#fff" text-anchor="middle" font-weight="700">${bib}</text>`;
  }
  s += `<circle cx="${X(now.ball[0])}" cy="${Y(now.ball[1]) - 14}" r="4.5" fill="#facc15" stroke="#92400e"/>`;
  s += `<text x="${x0 + w}" y="${top + h + 14}" font-size="10" fill="#6b7280" text-anchor="end">court board: ${now.t}s of the chain's clock</text>`;
  svg.innerHTML = s;
}

function renderCourt() {
  const frames = ui.poss ? ui.poss.chain.slice(0, ui.step + 1).map((t) => t.court).filter(Boolean) : [];
  if (frames.length) return renderGrid(frames);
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
  const ex = t.candidates[0].sep0 != null, exD = t.candidates[0].sepD0 != null;
  return `<div style="overflow-x:auto"><table><tr><th>Bib</th><th>Player</th><th>Band</th><th>Separation</th>${ex ? '<th title="Her temperament factor / her marker\'s, and her separation had neither been moved">Temperament</th>' : ''}${exD ? '<th title="Her separation with no drilling on either side (no play, habits, team tactics or cohesion). ◆: the set play\'s next receiver.">Drilling</th>' : ''}</tr>${t.candidates.map((c) => `
    <tr><td>${c.bib}</td><td>${esc(nameOf(c.bib))}<br><span class="muted">marked by ${OPPOSITE[c.bib]} ${esc(nameOf(OPPOSITE[c.bib], 'away'))}</span></td><td>${c.band}</td>
    <td><div class="bar"><span style="width:${100 * c.sep}%"></span></div>${c.sep.toFixed(2)}
    <details><summary>why</summary>${termsTable(c.terms)}</details></td>
    ${ex ? `<td>${moodPill(c.mood)} v ${moodPill(c.markerMood, 'def')}<br><span class="muted">without: ${c.sep0.toFixed(2)}</span> ${delta(c.sep - c.sep0)}</td>` : ''}
    ${exD ? `<td>${c.onScript ? '<span class="drillc" title="the play\'s next receiver">◆ play</span><br>' : ''}<span class="muted">without: ${c.sepD0.toFixed(2)}</span> ${delta(c.sep - c.sepD0)}</td>` : ''}</tr>`).join('')}</table</div>`;
}

function chooseHtml(t) {
  return `<div class="kv" style="margin-top:6px"><b>Vision</b><span>${t.vision} → sees ${t.sees} option${t.sees === 1 ? '' : 's'}, ${t.brief?.startsWith('take_the_safe_ball') ? 'freest first (safe ball)' : 'forward ones first'}</span>
    <b>ballChoice tier</b><span>${t.tier} of 3</span>
    <b>Loss weight</b><span>×${t.lossWeight}${t.lossWeight > 1 ? ' (patient plan or safe-ball brief)' : ''}</span>
    <b>Lets go if</b><span>seen value − value of keeping it (${t.holdValue}) ≥ ${t.threshold}</span>
    <b>Value of the ball</b><span>×${t.vScale} for this side's shooters${t.stale < 1 ? `, ×${t.stale} stale (gone round the edge)` : ''}</span>
    ${t.brief ? `<b>Her brief</b><span>${esc(t.brief)}</span>` : ''}
    ${t.lapse ? `<b>Habit shows</b><span class="neg">${esc(t.lapse)}</span>` : ''}
    <b>Decision</b><span><b>${esc(t.decision)}</b></span></div>
    ${chooseTemper(t)}${drillChoose(t)}
    <div style="overflow-x:auto"><table style="margin-top:6px"><tr><th></th><th>To</th><th>Band</th><th>Sep.</th><th>P(caught)<br>/ P(goal)</th><th>True value</th><th>As she sees it</th>${t.noTemper ? '<th title="The same option valued with nobody\'s temperament: true value, and P(caught)/P(goal)">Without temperament</th>' : ''}${t.noDrill ? '<th title="The same option with no drilling on either side: true value, and P(caught)/P(goal)">Without drilling</th>' : ''}</tr>
    ${t.options.map((o) => {
      const n = t.noTemper?.options[o.kind === 'shoot' ? 'shoot' : o.bib];
      const nd = t.noDrill?.options[o.kind === 'shoot' ? 'shoot' : o.bib];
      return `<tr class="${(t.chosen === o.bib && o.kind !== 'shoot') || (t.decision === 'shoot' && o.kind === 'shoot') ? 'chosen' : ''}">
      <td>${o.kind}${o.feedType ? ` <span class="muted">(${o.feedType})</span>` : ''}</td><td>${o.bib}</td><td>${o.band}</td><td>${o.sep ?? '—'}</td><td>${o.pArrive}</td><td>${o.ev}</td><td>${o.seen}</td>
      ${t.noTemper ? `<td>${n ? `${n.ev} ${delta(o.ev - n.ev, 3)}<br><span class="muted">P ${n.pArrive}</span>` : '<span class="muted">not seen</span>'}</td>` : ''}
      ${t.noDrill ? `<td>${nd ? `${nd.ev} ${delta(o.ev - nd.ev, 3)}<br><span class="muted">P ${nd.pArrive}</span>` : '<span class="muted">not seen</span>'}</td>` : ''}</tr>`;
    }).join('')}</table></div>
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
        ${t.situation ? `<b>Situation</b><span>Q${t.situation.quarter}, attackers ${scoreText(t.situation.margin)}, paper gap ${signed(t.situation.gap)} → ${movedCount(t)} of ${Object.keys(t.moods.atk).length + Object.keys(t.moods.def).length} players moved by temperament (see Personality on court)</span>` : ''}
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
        <b>Help in the lane</b><span>${t.helpers.length ? t.helpers.map(([b, p]) => `${b} ${pct(p)}`).join(', ') : 'nobody'}</span></div>${oddsStack(t)}${passTemper(t)}${drillPass(t)}`;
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
        <b>Defender's pressure</b><span>−${t.press}</span></div>${shootTemper(t)}${drillShoot(t)}`;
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
  el.innerHTML = `<table>${ui.poss.chain.map((t, i) => `<tr class="clickable ${i === ui.step ? 'active' : ''}" data-i="${i}"><td>${i}</td><td>${t.t}s</td><td>${esc(STATES[t.to].label)}</td><td>${tempMark(t)}${drillMark(t)}</td><td class="muted">${esc(logNote(t))}</td></tr>`).join('')}</table>`;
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
  $('summary').querySelectorAll('tr[data-p]').forEach((tr) => tr.addEventListener('click', () => openMatchPossession(+tr.dataset.p)));
}

function openMatchPossession(i) {
  const p = ui.match.possessions[i];
  /* An away possession: swap the squads so the court and names read right. */
  if (p.side === 'away' && !ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = true; }
  else if (p.side === 'home') unswap();
  ui.poss = p; ui.step = 0; ui.selected = null; ui.matchPoss = i;
  renderAll();
}

/* ---- team plans and player instructions --------------------------------- */

const ATTACK_STYLES = [['', 'No plan'], ['patient', 'Patient build-up'], ['fast', 'Fast break']];
const DEFENCE_STYLES = [['', 'No plan'], ['oneOnOne', 'One-on-one'], ['zone', 'Zone'], ['pressureFeed', 'Protect the circle edge']];
const GA_ROLES = Object.entries(GA_ROLE_CHOICES).map(([k, r]) => [k === 'secondary' ? '' : k, r.label]);
const C_ROLES = Object.entries(C_ROLE_CHOICES).map(([k, r]) => [k === 'balanced' ? '' : k, r.label]).sort((a, b) => !!a[0] - !!b[0]);
const EMPHASES = [['', 'Balanced'], ['attack', 'Attack'], ['defence', 'Defence']];
const opts = (list, v) => list.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('');

function renderPlans() {
  for (const side of ['home', 'away']) {
    const p = ui.plan[side];
    const el = $(side === 'home' ? 'planHome' : 'planAway');
    el.innerHTML = `<label>Attacking plan<select data-f="attackStyle">${opts(ATTACK_STYLES, p.attackStyle)}</select></label>
      <label>Defensive plan<select data-f="defenceStyle">${opts(DEFENCE_STYLES, p.defenceStyle)}</select></label>
      <label>GA<select data-f="gaRole">${opts(GA_ROLES, p.gaRole || '')}</select></label>
      <label>C<select data-f="cRole">${opts(C_ROLES, p.cRole || '')}</select></label>
      <label>Emphasis<select data-f="emphasis">${opts(EMPHASES, p.emphasis)}</select></label>
      <label title="Plan familiarity, 0-100: how well they know their plan and each other's runs. It decides how often they call the right play, how far the plan pulls (30% at 30 or less, in full from 90) and their cohesion on every pass, in attack and defence (0 at 55).">Familiarity %<input type="number" min="0" max="100" step="5" data-f="fam" value="${p.fam}"></label>
      <label title="Sharpness of the set plays, habits and team tactics, 0-100: how well they run them once called.">Sharpness %<input type="number" min="0" max="100" step="5" data-f="sharp" value="${p.sharp}"></label>
      <label title="Habits on four bibs (GS the hold, GA roll off, WA front cut, C give and go) and both team tactics (channelling, circle rotation), on top of the five set plays." style="flex-direction:row;align-items:center;gap:4px"><input type="checkbox" data-f="playbook"${p.playbook ? ' checked' : ''}>habits + team tactics</label>`;
    el.querySelectorAll('[data-f]').forEach((inp) => inp.addEventListener('change', () => {
      const f = inp.dataset.f;
      p[f] = f === 'fam' || f === 'sharp' ? Math.max(0, Math.min(100, +inp.value || 0)) : f === 'playbook' ? inp.checked : inp.value;
      ui.drillImpact = null;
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

/* ---- personality on court ----------------------------------------------- */

/* Temperament moves a girl's every skill by one factor for the match
   situation (chain.js `moodOf`, the live engine's `temperamentOnCourt`).
   This section shows the rules and their coefficients, who they move in
   this possession and across a match, what each step would have been
   without them, and what they do to decisions and outcomes in a batch. */

const TRAIT_COL = { steady: '#9ca3af', battler: '#b45309', frontrunner: '#2563eb', nervy: '#dc2626', bigGame: '#7c3aed', leader: '#059669' };
const TRAITS = Object.keys(TEMPERAMENTS);
const moved = (f) => f != null && Math.abs(f - 1) > 0.0005;
const signed = (x, d = 2) => `${x >= 0 ? '+' : ''}${(+x).toFixed(d)}`;
const scoreText = (m) => (m > 0 ? `ahead by ${m}` : m < 0 ? `behind by ${-m}` : 'level');
const delta = (d, places = 2) => (Math.abs(d) < 0.5 * 10 ** -places ? '' : `<span class="${d > 0 ? 'pos' : 'neg'}" style="font-size:11px">(${signed(d, places)})</span>`);
const sideCol = (side) => ((side === 'atk') !== !!ui.swapped ? 'home' : 'away');

function moodColour(f) {
  const d = f - 1;
  if (Math.abs(d) < 0.0005) return '#f1f0ea';
  const a = 0.18 + 0.82 * Math.min(1, Math.abs(d) / 0.15);
  return d > 0 ? `rgba(22,163,74,${a.toFixed(2)})` : `rgba(220,38,38,${a.toFixed(2)})`;
}
/* A factor as a small coloured pill: green lifts her, red drops her. */
function moodPill(f, side = 'atk') {
  if (f == null) return '';
  const strong = Math.abs(f - 1) > 0.07;
  return `<span class="mood" style="background:${moodColour(f)};${strong ? 'color:#fff' : ''}" title="${side === 'def' ? 'defender' : 'attacker'}: temperament ×${f}">×${(+f).toFixed(3)}</span>`;
}
function traitTag(trait) {
  return `<span class="trait"><i style="background:${TRAIT_COL[trait] || '#999'}"></i>${esc(TEMPERAMENTS[trait]?.label || trait)}</span>`;
}

const readOf = (p) => p?.chain.find((t) => t.to === 'READ');
const movedCount = (t) => [...Object.values(t.moods.atk), ...Object.values(t.moods.def)].filter((m) => moved(m.f)).length;
const decisionKey = (d) => (!d ? '' : d === 'hold' || d === 'shoot' ? d : `to ${d.split(' ').pop()}`);
const CHOOSE_STATES = new Set(['D_CHOOSE', 'C_CHOOSE', 'A_CHOOSE', 'CIRCLE']);

/* The factors that took part in step t, and whether temperament changed a
   decision there. */
function stepMoods(t) {
  if (t.candidates?.[0]?.mood != null && /_SCAN$/.test(t.to)) return t.candidates.flatMap((c) => [c.mood, c.markerMood]);
  if (CHOOSE_STATES.has(t.to)) return [t.mood];
  if (t.moods && PASS_STATES.has(t.to)) return Object.values(t.moods);
  if (t.to === 'SHOOT') return [t.mood, t.keeperMood];
  return [];
}
function tempMark(t) {
  const fs = stepMoods(t).filter(moved);
  const changed = t.noTemper && decisionKey(t.decision) !== decisionKey(t.noTemper.decision);
  if (!fs.length && !changed) return '';
  const up = fs.filter((f) => f > 1).length, down = fs.length - up;
  return `<span class="tmark" title="${fs.length} temperament factor${fs.length === 1 ? '' : 's'} in play here${changed ? '; without them she would have chosen differently' : ''}">${up ? '<span class="pos">▲</span>' : ''}${down ? '<span class="neg">▼</span>' : ''}${changed ? '<b class="warn">≠</b>' : ''}</span>`;
}

function chooseTemper(t) {
  if (t.mood == null) return '';
  const n = t.noTemper;
  const trait = readOf(ui.poss)?.moods.atk[t.carrier]?.trait;
  let h = `<div class="temper"><b>Personality in this step</b> ${trait ? traitTag(trait) : ''} ${moodPill(t.mood)}`;
  if (!n) return `${h}<span class="muted"> (open a single possession to see the comparison)</span></div>`;
  const changed = decisionKey(t.decision) !== decisionKey(n.decision);
  h += `<table class="cmp"><tr><th></th><th>With temperament</th><th>Without</th></tr>
    <tr><td>Vision</td><td>${t.vision}</td><td>${n.vision} ${delta(t.vision - n.vision)}</td></tr>
    <tr><td>Options she sees</td><td>${t.sees}</td><td>${n.sees}</td></tr>
    <tr><td>Value of keeping it</td><td>${t.holdValue}</td><td>${n.holdValue} ${delta(t.holdValue - n.holdValue, 3)}</td></tr>
    <tr><td>Decision</td><td><b>${esc(t.decision)}</b></td><td><b>${esc(n.decision)}</b></td></tr></table>
    ${changed ? '<div class="warn" style="font-size:12px"><b>≠ Temperament changed what she did here.</b></div>' : '<div class="muted" style="font-size:12px">Same decision either way; temperament changed only the odds.</div>'}
    <div class="muted" style="font-size:11.5px">"Without" re-runs her choice on the same moment and the same misjudgements, with every girl's temperament at ×1 (her vision, the receivers' and markers' separation, every pass and shot's odds).</div></div>`;
  return h;
}

function passTemper(t) {
  if (!t.moods) return '';
  const m = t.moods;
  return `<div class="temper"><b>Personality in this step</b>
    <div class="kv"><b>Passer ${t.carrier}</b><span>${moodPill(m.passer)} <span class="muted">her marker ${OPPOSITE[t.carrier]}</span> ${moodPill(m.passerMarker, 'def')}</span>
    <b>Receiver ${t.receiver}</b><span>${moodPill(m.receiver)} <span class="muted">her marker ${OPPOSITE[t.receiver]}</span> ${moodPill(m.receiverMarker, 'def')}</span>
    ${t.caught0 != null ? `<b>P(caught)</b><span>${t.caught} with, ${t.caught0} without ${delta(t.caught - t.caught0, 3)}</span>` : ''}</div></div>`;
}

function shootTemper(t) {
  if (t.mood == null) return '';
  return `<div class="temper"><b>Personality in this step</b>
    <div class="kv"><b>Shooter ${t.shooter}</b><span>${moodPill(t.mood)} (accuracy)</span><b>Her defender ${OPPOSITE[t.shooter]}</b><span>${moodPill(t.keeperMood, 'def')} (pressure)</span>
    ${t.pGoal0 != null ? `<b>P(goal)</b><span>${t.pGoal} with, ${t.pGoal0} without ${delta(t.pGoal - t.pGoal0, 3)}</span>` : ''}</div></div>`;
}

/* Who this step involves, to tick them in the players table. */
function involved(t) {
  const atk = new Set(), def = new Set();
  if (!t) return { atk, def };
  if (/_SCAN$/.test(t.to)) for (const c of t.candidates || []) { atk.add(c.bib); def.add(OPPOSITE[c.bib]); }
  else if (CHOOSE_STATES.has(t.to)) atk.add(t.carrier);
  else if (PASS_STATES.has(t.to)) { atk.add(t.carrier); atk.add(t.receiver); def.add(OPPOSITE[t.carrier]); def.add(OPPOSITE[t.receiver]); }
  else if (t.to === 'SHOOT') { atk.add(t.shooter); def.add(OPPOSITE[t.shooter]); }
  return { atk, def };
}

/* The factor each trait gives against the score, at this quarter and gap,
   from one girl's side: the coefficients as curves. */
function curvesSvg(sit) {
  const W = 440, H = 170, L = 34, R = 92, T = 10, B = 26, lo = 0.82, hi = 1.2, M = 15;
  const x = (m) => L + ((m + M) / (2 * M)) * (W - L - R);
  const y = (f) => T + (1 - (f - lo) / (hi - lo)) * (H - T - B);
  let s = '';
  for (const f of [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15]) {
    s += `<line x1="${L}" x2="${W - R}" y1="${y(f)}" y2="${y(f)}" stroke="${f === 1 ? '#9a9483' : '#eee'}"/>`;
    s += `<text x="${L - 4}" y="${y(f) + 3}" font-size="9" text-anchor="end" fill="#6b7280">×${f.toFixed(2)}</text>`;
  }
  for (const m of [-15, -10, -5, 0, 5, 10, 15]) s += `<text x="${x(m)}" y="${H - B + 12}" font-size="9" text-anchor="middle" fill="#6b7280">${m > 0 ? '+' : ''}${m}</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 2}" font-size="9.5" text-anchor="middle" fill="#6b7280">score margin from her side</text>`;
  /* Blue's margin, and orange's (the mirror). */
  s += `<line x1="${x(sit.margin)}" x2="${x(sit.margin)}" y1="${T}" y2="${H - B}" stroke="var(--home)" stroke-dasharray="3 2"/>`;
  if (sit.margin) s += `<line x1="${x(-sit.margin)}" x2="${x(-sit.margin)}" y1="${T}" y2="${H - B}" stroke="var(--away)" stroke-dasharray="3 2"/>`;
  TRAITS.forEach((tr, i) => {
    const pl = { hidden: { temperament: tr } };
    const pts = [];
    for (let m = -M; m <= M; m++) {
      const f = moodOf(pl, { margin: m, gap: sit.gap, quarter: sit.quarter });
      if (pts.length) pts.push([x(m - 0.5), pts[pts.length - 1][1]], [x(m - 0.5), y(f)]);
      pts.push([x(m), y(f)]);
    }
    const off = (i - 2.5) * 0.6;
    s += `<path d="M${pts.map(([a, b]) => `${a.toFixed(1)},${(b + off).toFixed(1)}`).join(' L')}" fill="none" stroke="${TRAIT_COL[tr]}" stroke-width="2"><title>${TEMPERAMENTS[tr].label}: ${esc(TEMPERAMENTS[tr].rule)}</title></path>`;
    s += `<text x="${W - R + 6}" y="${T + 10 + i * 14}" font-size="10" fill="${TRAIT_COL[tr]}">${TEMPERAMENTS[tr].label}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="curves" role="img" aria-label="Temperament factor against score margin for each trait">${s}</svg>`;
}

function rulesHtml() {
  const sit = situationNow();
  const sq = (team) => Object.entries(team.onCourt);
  const [blue, orange] = ui.swapped ? [ui.away, ui.home] : [ui.home, ui.away];
  const who = (team, tr) => sq(team).filter(([, a]) => (a.player.hidden?.temperament || 'steady') === tr).map(([b]) => b).join(' ');
  const row = (tr) => {
    const pl = { hidden: { temperament: tr } };
    const fb = moodOf(pl, sit), fo = moodOf(pl, mirror(sit));
    return `<tr><td>${traitTag(tr)}</td><td>${esc(TEMPERAMENTS[tr].rule)}<br><span class="muted">${esc(TEMPERAMENTS[tr].fade)}</span></td>
      <td><span style="color:var(--home)">${who(blue, tr) || '—'}</span><br>${moodPill(fb)}</td>
      <td><span style="color:var(--away)">${who(orange, tr) || '—'}</span><br>${moodPill(fo, 'def')}</td></tr>`;
  };
  return `<div class="tgrid"><div><table class="rules"><tr><th>Trait</th><th>Rule (live engine coefficients)</th><th>Blue now</th><th>Orange now</th></tr>${TRAITS.map(row).join('')}</table>
    <p class="muted" style="font-size:11.5px;margin:4px 0 0">"Now" is the situation set above: Q${sit.quarter}, blue ${scoreText(sit.margin)}, paper gap ${signed(sit.gap)} (orange reads it the other way round). TEMPER = ${K.TEMPER}: a factor moves ${K.TEMPER === 1 ? 'exactly as in the live engine' : `${K.TEMPER}× as far from 1 as in the live engine`}. It scales every skill she uses (her separation, the marker's, vision, the throw, the catch, the contest, interceptions) and the shooter's accuracy.</p></div>
    <div>${curvesSvg(sit)}<p class="muted" style="font-size:11.5px;margin:0">Factor against the score at Q${sit.quarter}${sit.quarter >= 3 ? ' (late: nervy and leader react to a tight game)' : ' (early: nervy and leader react only from Q3)'}. Dashed: blue's margin${sit.margin ? ', orange\'s' : ''}. Big-game ignores the score: it reads the paper gap (blue ${signed(sit.gap)}).</p></div></div>`;
}

/* Every player in this possession, her trait, factor and why. */
function playersHtml() {
  const r = readOf(ui.poss);
  if (!r?.moods) return '<p class="muted">No temperament in this possession (no match situation).</p>';
  const cur = involved(ui.poss.chain[ui.step]);
  const nm = (bib, side) => nameOf(bib, side === 'atk' ? 'home' : 'away');
  const rows = ['atk', 'def'].flatMap((side) => Object.entries(r.moods[side]).map(([bib, m]) => {
    const inStep = cur[side].has(bib);
    return `<tr class="${moved(m.f) ? (m.f > 1 ? 'trig-up' : 'trig-down') : ''}${inStep ? ' instep' : ''}"><td><span style="color:var(--${sideCol(side)})">${side === 'atk' ? 'Attack' : 'Defence'}</span></td><td><b>${bib}</b></td><td>${esc(nm(bib, side))}</td>
      <td>${traitTag(m.trait)}</td><td>${moodPill(m.f, side)}</td><td>${esc(m.why)}</td><td>${inStep ? '●' : ''}</td></tr>`;
  }));
  const sit = r.situation;
  return `<h3 class="sub">This possession <span class="muted">Q${sit.quarter}, attack ${scoreText(sit.margin)}, paper gap ${signed(sit.gap)}: ${movedCount(r)} of 14 moved</span></h3>
    <table class="players"><tr><th>Side</th><th>Bib</th><th>Player</th><th>Trait</th><th>Factor</th><th>Why</th><th title="Takes part in the step on show">Step</th></tr>${rows.join('')}</table>`;
}

/* Across a match: one strip per player who is not steady, a cell per
   possession coloured by her factor, with the score margin above. */
function matchTimelineHtml() {
  const m = ui.match;
  if (!m) return '<p class="muted" style="font-size:12px">Play a match to see when each trait triggers as the score moves.</p>';
  const P = m.possessions;
  const players = [];
  for (const team of ['home', 'away']) {
    const reads = P.map(readOf);
    const first = reads.find((r) => r?.moods);
    if (!first) continue;
    const side0 = P[reads.indexOf(first)].side === team ? 'atk' : 'def';
    for (const [bib, mm] of Object.entries(first.moods[side0])) {
      if (mm.trait === 'steady') continue;
      players.push({ team, bib, trait: mm.trait, fs: P.map((p, i) => reads[i]?.moods[p.side === team ? 'atk' : 'def'][bib]) });
    }
  }
  const W = 820, L = 150, cw = (W - L - 8) / P.length, MH = 54, RH = 15, top = 6;
  const H = top + MH + 8 + players.length * RH + 16;
  const hm = P.map((p) => { const r = readOf(p); return r?.situation ? (p.side === 'home' ? r.situation.margin : -r.situation.margin) : 0; });
  const mx = Math.max(6, ...hm.map(Math.abs));
  const my = (v) => top + MH / 2 - (v / mx) * (MH / 2 - 3);
  let s = `<text x="${L - 6}" y="${top + 12}" font-size="10" text-anchor="end" fill="#6b7280">blue margin</text>`;
  s += `<line x1="${L}" x2="${W - 8}" y1="${my(0)}" y2="${my(0)}" stroke="#ccc"/>`;
  for (const v of [-6, 6]) s += `<rect x="${L}" y="${Math.min(my(v), my(-v))}" width="${W - 8 - L}" height="${Math.abs(my(v) - my(-v))}" fill="#fff7d6" opacity=".55"><title>Within 6: "tight" (nervy, leader in Q3 and Q4)</title></rect>`;
  s += `<path d="M${hm.map((v, i) => `${(L + (i + 0.5) * cw).toFixed(1)},${my(v).toFixed(1)}`).join(' L')}" fill="none" stroke="var(--home)" stroke-width="1.6"/>`;
  s += `<text x="${L - 6}" y="${my(mx) + 6}" font-size="9" text-anchor="end" fill="#6b7280">+${mx}</text><text x="${L - 6}" y="${my(-mx)}" font-size="9" text-anchor="end" fill="#6b7280">−${mx}</text>`;
  const y0 = top + MH + 8;
  players.forEach((pl, r) => {
    const y = y0 + r * RH;
    s += `<text x="${L - 6}" y="${y + 10}" font-size="10" text-anchor="end" fill="var(--${pl.team === 'home' ? 'home' : 'away'})">${pl.bib} ${esc(((pl.team === 'home') !== !!ui.swapped ? ui.home : ui.away).onCourt[pl.bib].player.name.split(' ')[0])} · ${TEMPERAMENTS[pl.trait].label}</text>`;
    pl.fs.forEach((mm, i) => {
      if (!mm) return;
      s += `<rect x="${(L + i * cw).toFixed(1)}" y="${y}" width="${(cw + 0.3).toFixed(1)}" height="${RH - 2}" fill="${moodColour(mm.f)}"><title>Q${P[i].quarter}, possession ${i + 1} (${P[i].side}): ×${mm.f}, ${mm.why}</title></rect>`;
    });
  });
  let q = 0;
  P.forEach((p, i) => {
    if (p.quarter !== q) {
      q = p.quarter;
      const xq = L + i * cw;
      s += `<line x1="${xq}" x2="${xq}" y1="${top}" y2="${H - 14}" stroke="#57534e" stroke-dasharray="2 2"/><text x="${xq + 3}" y="${H - 3}" font-size="10" fill="#57534e">Q${q}</text>`;
    }
  });
  if (ui.matchPoss != null) s += `<rect x="${L + ui.matchPoss * cw}" y="${top}" width="${cw}" height="${H - top - 14}" fill="none" stroke="#111" stroke-width="1.5"/>`;
  for (let i = 0; i < P.length; i++) s += `<rect class="tcol" data-i="${i}" x="${(L + i * cw).toFixed(1)}" y="${top}" width="${cw.toFixed(1)}" height="${H - top - 14}" fill="transparent"/>`;

  /* How often each trait lifted or dropped a player, by quarter. */
  const counts = {};
  for (const pl of players) {
    const c = counts[pl.trait] ||= { up: 0, down: 0, n: 0, q: [0, 0, 0, 0], players: 0 };
    c.players++;
    pl.fs.forEach((mm, i) => { if (!mm) return; c.n++; if (moved(mm.f) && mm.f > 1) c.up++; else if (moved(mm.f) && mm.f < 1) c.down++; if (moved(mm.f) && Math.abs(mm.f - 1) > 0.02) c.q[P[i].quarter - 1]++; });
  }
  const ct = Object.entries(counts).map(([tr, c]) => `<tr><td>${traitTag(tr)} <span class="muted">×${c.players}</span></td><td class="pos">${pct(c.up / c.n)}</td><td class="neg">${pct(c.down / c.n)}</td>${c.q.map((v) => `<td>${v}</td>`).join('')}</tr>`).join('');
  return `<h3 class="sub">This match <span class="muted">${m.score.home}–${m.score.away}; a column per possession (click one to step through it)</span></h3>
    <div style="overflow-x:auto"><svg id="tline" viewBox="0 0 ${W} ${H}" style="width:100%;min-width:640px">${s}</svg></div>
    <div class="legend"><span><i style="background:${moodColour(1.12)}"></i>lifted</span><span><i style="background:${moodColour(1)}"></i>×1</span><span><i style="background:${moodColour(0.88)}"></i>dropped</span><span>darker = further from 1. Steady players are left out.</span></div>
    ${ct ? `<table class="counts"><tr><th>Trait</th><th>Possessions lifted</th><th>Dropped</th><th colspan="4">Strong (beyond ±0.02) by quarter: Q1 · Q2 · Q3 · Q4</th></tr>${ct}</table>` : '<p class="muted">Every player on court is steady.</p>'}`;
}

/* ---- what temperament does: the same batch with it on and off ---------- */

function emptyStats() { return { n: 0, goals: 0, turnovers: 0, shots: 0, passes: 0, caught: 0, byTrait: {}, shotsBy: {} }; }
function addStats(st, p) {
  st.n++;
  if (p.outcome === 'goal') st.goals++;
  if (p.outcome === 'turnover') st.turnovers++;
  const r = readOf(p);
  const trait = (bib) => r?.moods?.atk[bib]?.trait || 'steady';
  p.chain.forEach((t, i) => {
    if (CHOOSE_STATES.has(t.to)) {
      const T = st.byTrait[trait(t.carrier)] ||= { choices: 0, hold: 0, pass: 0, feed: 0, shoot: 0, passes: 0, caught: 0 };
      T.choices++;
      const k = t.decision === 'hold' || t.decision === 'shoot' ? t.decision : t.decision.startsWith('feed') ? 'feed' : 'pass';
      T[k]++;
    }
    if (PASS_STATES.has(t.to)) {
      st.passes++; st.caught += t.caught;
      const T = st.byTrait[trait(t.carrier)];
      if (T) { T.passes++; T.caught += t.caught; }
    }
    if (t.to === 'SHOOT') {
      st.shots++;
      const S = st.shotsBy[trait(t.shooter)] ||= { shots: 0, goals: 0 };
      S.shots++; if (p.chain[i + 1]?.to === 'GOAL') S.goals++;
    }
  });
}

function withTemper(v, fn) {
  const keep = K.TEMPER;
  K.TEMPER = v;
  try { return fn(); } finally { K.TEMPER = keep; }
}

function runImpactBatch() {
  const n = Math.max(4000, Math.min(50000, +$('batchN').value || 4000));
  const ctx = { ...homeCtx(), explain: false };
  const starts = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 2, carrier: 'WD' },
    { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];
  const run = () => {
    const rng = mulberry32((readCfg().seed * 31337) >>> 0);
    const st = emptyStats();
    for (let i = 0; i < n; i++) addStats(st, resolveChain(rng, ctx, i % 2 === 0 ? starts[0] : starts[1 + (i >> 1) % 4]));
    return st;
  };
  const on = withTemper(K.TEMPER || 1, run), off = withTemper(0, run);
  const sit = ctx.situation;
  const moods = readOf(resolveChain(mulberry32(1), { ...ctx, explain: false }, { type: 'centre' }))?.moods;
  ui.impact = { kind: 'batch', on, off, label: `${n.toLocaleString()} possessions, blue attacking, Q${sit.quarter}, blue ${scoreText(sit.margin)}, gap ${signed(sit.gap)}`, moods };
  renderTemper();
}

function runImpactMatches() {
  const M = 40, c = readCfg();
  const cfg = { ...matchCfg(), explain: false };
  const run = () => {
    const tot = { home: 0, away: 0, margin: 0, st: emptyStats(), shotsH: 0, goalsH: 0, shotsA: 0, goalsA: 0, toH: 0, toA: 0 };
    for (let i = 0; i < M; i++) {
      const m = playChainMatch(cfg, mulberry32((c.seed * 92821 + i * 7) >>> 0));
      tot.home += m.score.home; tot.away += m.score.away; tot.margin += m.score.home - m.score.away;
      tot.shotsH += m.stats.home.shots; tot.goalsH += m.stats.home.goals; tot.shotsA += m.stats.away.shots; tot.goalsA += m.stats.away.goals;
      tot.toH += m.stats.home.turnovers; tot.toA += m.stats.away.turnovers;
      for (const p of m.possessions) addStats(tot.st, p);
    }
    return tot;
  };
  const on = withTemper(K.TEMPER || 1, run), off = withTemper(0, run);
  ui.impact = { kind: 'match', on, off, M, label: `${M} matches between these squads` };
  renderTemper();
}

function cmpCell(a, b, f = pct, d = 1, scale = 100) {
  const dd = (a - b) * scale;
  return `<td>${f(a)}<span class="muted"> v ${f(b)}</span> ${Math.abs(dd) >= 0.5 * 10 ** -d ? `<span class="${dd > 0 ? 'pos' : 'neg'}">${signed(dd, d)}</span>` : ''}</td>`;
}

function impactHtml() {
  const I = ui.impact;
  if (!I) return '<p class="muted" style="font-size:12px">Run the comparison to see what temperament does to decisions and outcomes: the same squads, situation and random seed, with every factor as above, then with every factor at ×1 (TEMPER = 0).</p>';
  const st = (x) => (I.kind === 'match' ? x.st : x);
  const on = st(I.on), off = st(I.off);
  const r = (x, n) => (n ? x / n : 0);
  let h = `<p style="font-size:12px;margin:6px 0"><b>${esc(I.label)}.</b> Each cell: <b>with</b> <span class="muted">v without</span> temperament, then the difference in points.</p>`;
  if (I.kind === 'match') {
    const a = I.on, b = I.off, M = I.M;
    const n2 = (x) => x.toFixed(1);
    h += `<table class="cmpt"><tr><th>Per match</th><th>With v without</th></tr>
      <tr><td>Blue goals</td>${cmpCell(a.home / M, b.home / M, n2, 1, 1)}</tr><tr><td>Orange goals</td>${cmpCell(a.away / M, b.away / M, n2, 1, 1)}</tr>
      <tr><td>Blue margin</td>${cmpCell(a.margin / M, b.margin / M, n2, 1, 1)}</tr>
      <tr><td>Blue shooting %</td>${cmpCell(r(a.goalsH, a.shotsH), r(b.goalsH, b.shotsH))}</tr><tr><td>Orange shooting %</td>${cmpCell(r(a.goalsA, a.shotsA), r(b.goalsA, b.shotsA))}</tr>
      <tr><td>Blue turnovers</td>${cmpCell(a.toH / M, b.toH / M, n2, 1, 1)}</tr><tr><td>Orange turnovers</td>${cmpCell(a.toA / M, b.toA / M, n2, 1, 1)}</tr></table>`;
  }
  h += `<h3 class="sub">Outcomes</h3><table class="cmpt"><tr><th></th><th>With v without</th></tr>
    <tr><td>Goal, per possession</td>${cmpCell(r(on.goals, on.n), r(off.goals, off.n))}</tr>
    <tr><td>Turnover, per possession</td>${cmpCell(r(on.turnovers, on.n), r(off.turnovers, off.n))}</tr>
    <tr><td>Shooting %</td>${cmpCell(r(on.goals, on.shots), r(off.goals, off.shots))}</tr>
    <tr><td>Passes per possession</td>${cmpCell(r(on.passes, on.n), r(off.passes, off.n), (x) => x.toFixed(2), 2, 1)}</tr>
    <tr><td>Mean P(caught) of the pass made</td>${cmpCell(r(on.caught, on.passes), r(off.caught, off.passes))}</tr></table>`;
  const traits = TRAITS.filter((t) => on.byTrait[t] || off.byTrait[t]);
  const fNow = (tr) => {
    const fs = I.moods ? Object.values(I.moods.atk).filter((m) => m.trait === tr).map((m) => m.f) : [];
    return fs.length ? ` ${moodPill(fs[0])}` : '';
  };
  h += `<h3 class="sub">Decision ratios, by the temperament of the girl on the ball</h3>
    <table class="cmpt"><tr><th>Carrier</th><th>Choices</th><th>Hold</th><th>Pass / clear</th><th>Feed</th><th>Shoot</th><th>P(caught) of her pass</th></tr>
    ${traits.map((tr) => {
      const a = on.byTrait[tr] || { choices: 0 }, b = off.byTrait[tr] || { choices: 0 };
      const sh = (T, k) => r(T[k] || 0, T.choices);
      return `<tr><td>${traitTag(tr)}${fNow(tr)}</td><td>${a.choices}</td>${cmpCell(sh(a, 'hold'), sh(b, 'hold'))}${cmpCell(sh(a, 'pass'), sh(b, 'pass'))}${cmpCell(sh(a, 'feed'), sh(b, 'feed'))}${cmpCell(sh(a, 'shoot'), sh(b, 'shoot'))}${cmpCell(r(a.caught || 0, a.passes), r(b.caught || 0, b.passes))}</tr>`;
    }).join('')}</table>`;
  const shooters = TRAITS.filter((t) => on.shotsBy[t]);
  if (shooters.length) {
    h += `<h3 class="sub">Shooting %, by the shooter's temperament</h3><table class="cmpt"><tr><th>Shooter</th><th>Shots</th><th>Shooting %</th></tr>
      ${shooters.map((tr) => { const a = on.shotsBy[tr], b = off.shotsBy[tr] || { shots: 0, goals: 0 }; return `<tr><td>${traitTag(tr)}</td><td>${a.shots}</td>${cmpCell(r(a.goals, a.shots), r(b.goals, b.shots))}</tr>`; }).join('')}</table>`;
  }
  h += '<p class="muted" style="font-size:11.5px">The two runs start from the same seed but part ways at the first draw temperament changes, so small differences are noise: at 4,000 possessions a share is good to about ±1.5 points. A steady carrier still changes when the girls around her are moved.</p>';
  return h;
}

function renderTemper() {
  if (!$('temperRules')) return;
  $('temperRules').innerHTML = rulesHtml();
  $('temperNow').innerHTML = ui.poss ? playersHtml() : '';
  $('temperMatch').innerHTML = matchTimelineHtml();
  $('temperImpact').innerHTML = impactHtml();
  const tl = $('tline');
  if (tl) tl.querySelectorAll('.tcol').forEach((r) => r.addEventListener('click', () => openMatchPossession(+r.dataset.i)));
}

/* ---- drilling on court -------------------------------------------------- */

/* Drilling, as the chain has it: plan familiarity (cohesion on every pass,
   in attack and defence, and calling the right play) and sharpness (how well
   a called play, habit or team tactic is run). This section shows the
   coefficients, the play being run in this possession, what each step would
   have been without any drilling, and what drilling is worth over a batch
   or a run of matches. */

const pullOfFam = (f) => 0.3 + 0.7 * Math.min(1, Math.max(0, (f - 0.3) / 0.6));
const readOf2 = (f, ballChoice) => Math.min(0.95, Math.max(0, 0.18 + 0.62 * f + 0.20 * ballChoice));
const signedN = (x, d = 2) => `${x >= 0 ? '+' : ''}${(+x).toFixed(d)}`;
const dDelta = (d, places = 3) => (Math.abs(d) < 0.5 * 10 ** -places ? '' : `<span class="${d > 0 ? 'pos' : 'neg'}" style="font-size:11px">(${signedN(d, places)})</span>`);
const cohPill = (c) => `<span class="mood" style="background:${moodColour(1 + 0.15 * c)};${Math.abs(c) > 0.45 ? 'color:#fff' : ''}" title="cohesion ${signedN(c)}">${signedN(c)}</span>`;

function drillSideRows(side) {
  const p = ui.plan[side];
  const [blue, orange] = realTeams();
  const team = side === 'home' ? blue : orange;
  const f = p.fam / 100, c = cohesionOf(f), s = p.sharp / 100;
  const bc = team.understanding.ballChoice ?? 0.4;
  const gr = [team.understanding.spacing ?? 0.4, team.understanding.circleWork ?? 0.4, team.understanding.leadTiming ?? 0.4];
  const ex = gr.map((g) => Math.min(1, 0.35 + 0.45 * s + 0.20 * g));
  return { f, c, s, read: readOf2(f, bc), pull: pullOfFam(f), exLo: Math.min(...ex), exHi: Math.max(...ex), playbook: p.playbook };
}

function drillRulesHtml() {
  const H = drillSideRows('home'), A = drillSideRows('away');
  const row = (label, fh, fa, note) => `<tr><td>${label}</td><td>${fh}</td><td>${fa}</td><td class="muted">${note}</td></tr>`;
  const eff = (k, c, f) => f(c, K[k]);
  return `<table class="rules"><tr><th></th><th style="color:var(--home)">Blue</th><th style="color:var(--away)">Orange</th><th>How it is used</th></tr>
    ${row('<b>Plan familiarity</b>', `${Math.round(H.f * 100)}`, `${Math.round(A.f * 100)}`, 'Set on the team plans card. Carries most of drilling.')}
    ${row('Cohesion', cohPill(H.c), cohPill(A.c), '(familiarity − 55) ÷ 45: 0 for an average side, +0.78 at 90, −1 at 10.')}
    ${row('Calls the right play', pct(H.read), pct(A.read), '0.18 + 0.62 × familiarity + 0.20 × ball-choice understanding, when the moment wants a play it knows.')}
    ${row('Plan pull', pct(H.pull), pct(A.pull), 'How far a team plan takes effect: 30% at 30 or less, in full from 90.')}
    ${row('<b>Play sharpness</b>', `${Math.round(H.s * 100)}`, `${Math.round(A.s * 100)}`, 'Set plays, habits and team tactics alike.')}
    ${row('Execution of a play', `${H.exLo.toFixed(2)}–${H.exHi.toFixed(2)}`, `${A.exLo.toFixed(2)}–${A.exHi.toFixed(2)}`, '0.35 + 0.45 × sharpness + 0.20 × grasp of the play\'s concept.')}
    ${row('Habits + team tactics', H.playbook ? 'yes' : 'no', A.playbook ? 'yes' : 'no', 'Always on, never mis-called; worth more the sharper they are.')}
    </table>
    <div class="tgrid" style="margin-top:8px"><div>
    <h3 class="sub">Cohesion, on every pass <span class="muted">(familiarity)</span></h3>
    <table class="rules"><tr><th>Effect</th><th>Coefficient</th><th style="color:var(--home)">Blue</th><th style="color:var(--away)">Orange</th></tr>
      <tr><td>Attack: every receiver's separation (knows the runs)</td><td>COH_SEP ${K.COH_SEP} × cohesion, logit</td><td>${signedN(eff('COH_SEP', H.c, (c, k) => k * c), 3)}</td><td>${signedN(eff('COH_SEP', A.c, (c, k) => k * c), 3)}</td></tr>
      <tr><td>Attack: wayward, dropped, stepped, offside, contact</td><td>× (1 − COH_ERR ${K.COH_ERR} × cohesion)</td><td>×${(1 - K.COH_ERR * H.c).toFixed(3)}</td><td>×${(1 - K.COH_ERR * A.c).toFixed(3)}</td></tr>
      <tr><td>Attack: misjudging an option</td><td>× (1 − COH_READ ${K.COH_READ} × cohesion)</td><td>×${(1 - K.COH_READ * H.c).toFixed(3)}</td><td>×${(1 - K.COH_READ * A.c).toFixed(3)}</td></tr>
      <tr><td>Defence: every marker's denial (switches, talk)</td><td>DCOH_SEP ${K.DCOH_SEP} × cohesion, logit</td><td>${signedN(-K.DCOH_SEP * H.c, 3)}</td><td>${signedN(-K.DCOH_SEP * A.c, 3)}</td></tr>
      <tr><td>Defence: help defenders reading the lanes</td><td>× (1 + DCOH_LANE ${K.DCOH_LANE} × cohesion)</td><td>×${(1 + K.DCOH_LANE * H.c).toFixed(3)}</td><td>×${(1 + K.DCOH_LANE * A.c).toFixed(3)}</td></tr>
      <tr><td>Defence: recognising a set play</td><td>× (1 − DCOH_PLAY ${K.DCOH_PLAY} × cohesion⁺)</td><td>×${(1 - K.DCOH_PLAY * Math.max(0, H.c)).toFixed(3)}</td><td>×${(1 - K.DCOH_PLAY * Math.max(0, A.c)).toFixed(3)}</td></tr>
    </table><p class="muted" style="font-size:11.5px;margin:4px 0 0">The defence columns are what that side does when defending: blue's cohesion acts on orange's possessions.</p></div>
    <div><h3 class="sub">Set plays, through the possession <span class="muted">(familiarity picks, sharpness runs)</span></h3>
    <table class="rules"><tr><th>Effect</th><th>Coefficient</th></tr>
      <tr><td>The play's next receiver is freed</td><td>PLAY_SUITED ${K.PLAY_SUITED} × execution × PLAY_FADE ${K.PLAY_FADE}<sup>step</sup></td></tr>
      <tr><td>Its scripted pass is harder to read</td><td>tip and lanes × (1 − PLAY_LANE ${K.PLAY_LANE} × execution)</td></tr>
      <tr><td>A play run to its end improves the shot</td><td>P(goal) + PLAY_SHOT ${K.PLAY_SHOT} × execution</td></tr>
      <tr><td>The drilled carrier looks for the script</td><td>PLAY_PULL ${K.PLAY_PULL} × familiarity on her perceived value</td></tr>
      <tr><td>The wrong play, run faithfully</td><td>everyone else −PLAY_UNSUITED ${K.PLAY_UNSUITED} × (0.4 + 0.6 × execution)</td></tr>
    </table>
    <p class="muted" style="font-size:11.5px;margin:4px 0 0">Scripts: ${Object.entries(PLAY_SCRIPTS).map(([k, v]) => `${esc(k.replace(/_/g, ' '))} ${v.map((x) => x.bib).join('→')}`).join('; ')}.</p></div></div>`;
}

/* The play in this possession and how far it got. */
function drillPossHtml() {
  const r = ui.poss?.chain.find((t) => t.to === 'READ');
  if (!r?.drill) return '';
  const d = r.drill;
  const reached = Math.max(0, ...ui.poss.chain.filter((t) => t.to === 'CAUGHT').map((t) => t.playStep || 0));
  const upTo = Math.max(0, ...ui.poss.chain.slice(0, ui.step + 1).filter((t) => t.to === 'CAUGHT').map((t) => t.playStep || 0));
  const chips = d.script.map((b, i) => `<span class="schip ${i < upTo ? 'done' : i === upTo && r.suited ? 'next' : ''}">${b}</span>`).join('<span class="muted">→</span>');
  return `<h3 class="sub">This possession <span class="muted">attack familiarity ${Math.round(d.familiarity * 100)} (cohesion ${signedN(d.coh)}), defence ${Math.round(d.defFamiliarity * 100)} (cohesion ${signedN(d.dcoh)})</span></h3>
    <div class="kv"><b>Play called</b><span>${r.tactic ? `${esc(r.tactic.replace(/_/g, ' '))} — ${r.suited ? '<span class="pos">suits the moment</span>' : '<span class="neg">wrong for the moment</span>'}, execution ${r.execution}${d.sharp != null ? ` (sharpness ${Math.round(d.sharp * 100)})` : ''}` : 'none'}</span>
    ${r.tactic ? `<b>Script</b><span>${chips} ${r.suited ? `<span class="muted">reached step ${reached} of ${d.script.length}${reached >= d.script.length ? ': run to its end, so the shot gets PLAY_SHOT' : ''}</span>` : ''}</span>` : ''}
    <b>Habits</b><span>${d.habits ? Object.entries(d.habits).map(([b, h]) => `${b} ${esc(h.replace(/_/g, ' '))}`).join(', ') : 'none'}</span>
    <b>Team tactics</b><span>${d.team?.length ? d.team.map((x) => esc(x.replace(/_/g, ' '))).join(', ') : 'none'}</span></div>`;
}

/* ---- per step ---- */

function drillChoose(t) {
  const n = t.noDrill;
  let h = `<div class="temper drill"><b>Drilling in this step</b> cohesion ${cohPill(t.coh ?? 0)}${t.script ? ` · play step ${t.script.step + 1} of ${t.script.of}${t.script.next ? `, looking for <b>${t.script.next}</b>` : ', run to its end'}` : ''}`;
  if (!n) return `${h}</div>`;
  const changed = decisionKey(t.decision) !== decisionKey(n.decision);
  h += `<div class="kv"><b>Decision</b><span><b>${esc(t.decision)}</b> with drilling, <b>${esc(n.decision)}</b> without</span>
    <b>Value of keeping it</b><span>${t.holdValue} with, ${n.holdValue} without ${dDelta(t.holdValue - n.holdValue)}</span></div>
    ${changed ? '<div class="drillc" style="font-size:12px"><b>◆ Drilling changed what she did here.</b></div>' : '<div class="muted" style="font-size:12px">Same decision without drilling; it changed only the odds.</div>'}
    <div class="muted" style="font-size:11.5px">"Without": no play, habits or team tactics, and no cohesion on either side; the same girls, moment and misjudgements.</div></div>`;
  return h;
}

function drillPass(t) {
  if (t.coh == null) return '';
  return `<div class="temper drill"><b>Drilling in this step</b>
    <div class="kv"><b>Cohesion</b><span>attack ${cohPill(t.coh)} · defence ${cohPill(t.dcoh)}</span>
    <b>On the script</b><span>${t.onScript ? `<span class="drillc">◆ yes: the play's pass, its tip and lanes read × ${(1 - K.PLAY_LANE * (ui.poss.chain.find((x) => x.to === 'READ')?.execution || 0)).toFixed(2)}</span>` : 'no'}</span>
    ${t.caughtD0 != null ? `<b>P(caught)</b><span>${t.caught} with, ${t.caughtD0} without ${dDelta(t.caught - t.caughtD0)}</span>` : ''}</div></div>`;
}

function drillShoot(t) {
  const play = Math.max(0, (t.playBonus || 0) - (t.venue ? K.VENUE_EDGE : 0));
  return `<div class="temper drill"><b>Drilling in this step</b>
    <div class="kv"><b>Play run to its end</b><span>${play ? `<span class="drillc">◆ yes: P(goal) +${play.toFixed(3)}</span>` : 'no'}</span>
    ${t.pGoalD0 != null ? `<b>P(goal)</b><span>${t.pGoal} with, ${t.pGoalD0} without ${dDelta(t.pGoal - t.pGoalD0)}</span>` : ''}</div></div>`;
}

function drillMark(t) {
  const changed = t.noDrill && decisionKey(t.decision) !== decisionKey(t.noDrill.decision);
  const script = t.onScript || (t.to === 'SHOOT' && (t.playBonus || 0) - (t.venue ? K.VENUE_EDGE : 0) > 1e-6);
  if (!changed && !script) return '';
  return `<span class="tmark drillc" title="${script ? 'the set play at work here' : ''}${script && changed ? '; ' : ''}${changed ? 'without drilling she would have chosen differently' : ''}">${script ? '◆' : ''}${changed ? '<b>≠</b>' : ''}</span>`;
}

/* ---- what drilling is worth ---- */

function emptyDrill() { return { n: 0, goals: 0, turnovers: 0, shots: 0, passes: 0, kinds: {}, called: 0, suited: 0, done: 0, scripted: 0 }; }
function addDrill(st, p) {
  st.n++; st.passes += p.passes;
  if (p.outcome === 'goal') st.goals++;
  if (p.outcome === 'turnover') { st.turnovers++; st.kinds[p.turnoverKind] = (st.kinds[p.turnoverKind] || 0) + 1; }
  const r = p.chain.find((t) => t.to === 'READ');
  if (r?.tactic) st.called++;
  if (r?.suited) {
    st.suited++;
    const reached = Math.max(0, ...p.chain.filter((t) => t.to === 'CAUGHT').map((t) => t.playStep || 0));
    if (reached >= (r.drill?.script.length || 99)) st.done++;
  }
  for (const t of p.chain) { if (t.to === 'SHOOT') st.shots++; if (t.onScript) st.scripted++; }
}

/* Blue as set against blue at another drilling level (orange unchanged). */
function withBlue(level, fn) {
  const keep = { ...ui.plan.home };
  if (level) Object.assign(ui.plan.home, level);
  try { return fn(); } finally { Object.assign(ui.plan.home, keep); }
}
const RAW = { fam: 10, sharp: 10 };

function runDrillBatch() {
  const n = Math.max(4000, Math.min(50000, +$('batchN').value || 4000));
  const starts = [{ type: 'centre' }, { type: 'turnover', band: 1, carrier: 'GD' }, { type: 'turnover', band: 2, carrier: 'WD' },
    { type: 'turnover', band: 3, carrier: 'WA' }, { type: 'rebound', band: 0, carrier: 'GK' }];
  const run = () => {
    const ctx = { ...homeCtx(), explain: false };
    const rng = mulberry32((readCfg().seed * 31337) >>> 0);
    const st = emptyDrill();
    for (let i = 0; i < n; i++) addDrill(st, resolveChain(rng, ctx, i % 2 === 0 ? starts[0] : starts[1 + (i >> 1) % 4]));
    return st;
  };
  const on = withBlue(null, run), off = withBlue(RAW, run);
  ui.drillImpact = { kind: 'batch', on, off, label: `${n.toLocaleString()} possessions, blue attacking: blue as set (familiarity ${ui.plan.home.fam}, sharpness ${ui.plan.home.sharp}) v blue raw (10, 10); orange defends as set` };
  renderDrill();
}

function runDrillMatches() {
  const M = 40, c = readCfg();
  const run = () => {
    const cfg = { ...matchCfg(), explain: false };
    const tot = { home: 0, away: 0, st: emptyDrill(), stA: emptyDrill() };
    for (let i = 0; i < M; i++) {
      const m = playChainMatch(cfg, mulberry32((c.seed * 92821 + i * 7) >>> 0));
      tot.home += m.score.home; tot.away += m.score.away;
      for (const p of m.possessions) addDrill(p.side === 'home' ? tot.st : tot.stA, p);
    }
    return tot;
  };
  const on = withBlue(null, run), off = withBlue(RAW, run);
  ui.drillImpact = { kind: 'match', on, off, M, label: `${M} matches: blue as set (familiarity ${ui.plan.home.fam}, sharpness ${ui.plan.home.sharp}) v blue raw (10, 10), orange as set` };
  renderDrill();
}

function drillImpactHtml() {
  const I = ui.drillImpact;
  if (!I) return '<p class="muted" style="font-size:12px">Compare blue as set on the team plans card against the same blue raw (familiarity 10, sharpness 10): same squads, situation and seed.</p>';
  const r = (x, n) => (n ? x / n : 0);
  const on = I.kind === 'match' ? I.on.st : I.on, off = I.kind === 'match' ? I.off.st : I.off;
  let h = `<p style="font-size:12px;margin:6px 0"><b>${esc(I.label)}.</b> Each cell: <b>as set</b> <span class="muted">v raw</span>, then the difference in points.</p>`;
  if (I.kind === 'match') {
    const n2 = (x) => x.toFixed(1);
    h += `<table class="cmpt"><tr><th>Per match</th><th>As set v raw</th></tr>
      <tr><td>Blue goals</td>${cmpCell(I.on.home / I.M, I.off.home / I.M, n2, 1, 1)}</tr><tr><td>Orange goals</td>${cmpCell(I.on.away / I.M, I.off.away / I.M, n2, 1, 1)}</tr>
      <tr><td><b>Blue margin</b></td>${cmpCell((I.on.home - I.on.away) / I.M, (I.off.home - I.off.away) / I.M, n2, 1, 1)}</tr></table>
      <p class="muted" style="font-size:11.5px">Orange's possessions change too: blue's familiarity is blue's defensive cohesion.</p>`;
  }
  const kinds = [...new Set([...Object.keys(on.kinds), ...Object.keys(off.kinds)])].sort();
  h += `<h3 class="sub">Blue in possession</h3><table class="cmpt"><tr><th></th><th>As set v raw</th></tr>
    <tr><td>Goal, per possession</td>${cmpCell(r(on.goals, on.n), r(off.goals, off.n))}</tr>
    <tr><td>Turnover, per possession</td>${cmpCell(r(on.turnovers, on.n), r(off.turnovers, off.n))}</tr>
    ${kinds.map((k) => `<tr><td class="muted">&nbsp;&nbsp;${esc(k.replace('_', ' '))}</td>${cmpCell(r(on.kinds[k] || 0, on.n), r(off.kinds[k] || 0, off.n))}</tr>`).join('')}
    <tr><td>Shooting %</td>${cmpCell(r(on.goals, on.shots), r(off.goals, off.shots))}</tr>
    <tr><td>Passes per possession</td>${cmpCell(r(on.passes, on.n), r(off.passes, off.n), (x) => x.toFixed(2), 2, 1)}</tr>
    <tr><td>Calls a play</td>${cmpCell(r(on.called, on.n), r(off.called, off.n))}</tr>
    <tr><td>Calls the right play</td>${cmpCell(r(on.suited, on.n), r(off.suited, off.n))}</tr>
    <tr><td>Runs it to its end</td>${cmpCell(r(on.done, on.n), r(off.done, off.n))}</tr>
    <tr><td>Scripted passes per possession</td>${cmpCell(r(on.scripted, on.n), r(off.scripted, off.n), (x) => x.toFixed(2), 2, 1)}</tr></table>`;
  return h;
}

function renderDrill() {
  if (!$('drillRules')) return;
  $('drillRules').innerHTML = drillRulesHtml();
  $('drillPoss').innerHTML = ui.poss ? drillPossHtml() : '';
  $('drillImpact').innerHTML = drillImpactHtml();
}

/* ---- constants ---------------------------------------------------------- */

const K_GROUPS = {
  SEP_SLOPE: 'Separation', PLAY_SUITED: 'Set plays (drilling: sharpness)', COH_SEP: 'Cohesion (drilling: familiarity)', RELEASE_BASE: 'An ordinary pass',
  CLEAR_PRESS: 'Defensive third: the clear', FEED_TIP: 'Attacking third: the feed', V_D_CIRCLE: 'The choice',
  SHOT_BASE: 'The shot', TEMPER: 'Temperament', PATIENT_WAIT: 'Team plan', INTENT_SHORT: 'Team intent (sideline priority)', INS_W1: 'Player instructions',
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
  renderGraph(); renderCourt(); renderInspector(); renderLog(); markConsts(); renderTemper(); renderDrill();
}

/* ---- wiring ------------------------------------------------------------- */

function resetSquads() {
  ui.swapped = false;
  buildSquads(); ui.heat = null; ui.match = null; ui.impact = null;
  noteGap();
  $('summary').innerHTML = '<span class="muted">Run a batch or a match to see totals here.</span>';
  renderInstructions();
  newPossession();
}

for (const id of ['seed', 'homeStr', 'awayStr', 'fatigue']) $(id).addEventListener('change', resetSquads);
for (const id of ['quarter', 'margin', 'gap']) $(id).addEventListener('change', () => { unswap(); noteGap(); ui.heat = null; ui.impact = null; rerunSame(); });
/* The comparisons play blue as home; an away possession on show keeps its
   swapped squads afterwards. */
const asHome = (fn) => () => { const was = ui.swapped; unswap(); try { fn(); } finally { if (was) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = true; } renderTemper(); } };
$('cmpBatch').addEventListener('click', asHome(runImpactBatch));
$('cmpMatch').addEventListener('click', asHome(runImpactMatches));
$('drillBatch').addEventListener('click', asHome(() => { runDrillBatch(); renderDrill(); }));
$('drillMatch').addEventListener('click', asHome(() => { runDrillMatches(); renderDrill(); }));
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
noteGap();
renderInstructions();
newPossession();
