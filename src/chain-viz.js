/* The pass-chain visualiser (chain.html). Draws the state machine that
   src/chain.js declares, walks one possession through it step by step, and
   colours the edges by how often a batch of possessions takes them. Nothing
   here decides anything: it only reads the engine's trace. */

import {
  STATES, EDGES, K, BANDS, OPPOSITE, ATTACK_BIBS, LEGAL, resolveChain, playChainMatch,
} from './chain.js';
import { squad, PLAYS } from './chain-fixtures.js';
import { mulberry32 } from './content.js';
import { MOMENTS } from './emulate.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pct = (x) => `${(100 * x).toFixed(1)}%`;
const SVGNS = 'http://www.w3.org/2000/svg';

const ui = {
  home: null, away: null,
  poss: null, step: 0, possCount: 0,
  heat: null, selected: null,
};

/* ---- squads and context ------------------------------------------------- */

function readCfg() {
  return {
    seed: +$('seed').value || 1,
    homeStr: +$('homeStr').value || 11,
    awayStr: +$('awayStr').value || 11,
    fatigue: +$('fatigue').value || 0,
    drill: +$('drill').value,
  };
}

function buildSquads() {
  const c = readCfg();
  ui.home = squad(c.seed * 101 + 1, c.homeStr, 'Home', c.fatigue);
  ui.away = squad(c.seed * 101 + 2, c.awayStr, 'Away', c.fatigue);
}

function homeCtx() {
  const c = readCfg();
  const sharp = Object.fromEntries(PLAYS.map((k) => [k, c.drill]));
  return {
    attack: ui.home.onCourt, defence: ui.away.onCourt, repertoire: PLAYS, familiarity: c.drill / 100,
    understanding: ui.home.understanding, sharpness: sharp, defUnderstanding: ui.away.understanding,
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
  bandSel.value = keepBand || (type === 'rebound' ? '0' : '1');
  if (type === 'rebound') bandSel.value = '0';
  const band = +bandSel.value;
  const legal = ATTACK_BIBS.filter((b) => LEGAL[b].includes(band));
  carSel.innerHTML = legal.map((b) => `<option>${b}</option>`).join('');
  carSel.value = legal.includes(keepCar) ? keepCar : legal[legal.length - 1];
  const off = type === 'centre';
  bandSel.disabled = off; carSel.disabled = off;
}

/* ---- running ------------------------------------------------------------ */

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
  if (!ui.poss) return newPossession();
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
  ui.heatLabel = `${n} possessions, home attacking, mixed starts`;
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
  const sharp = (v) => Object.fromEntries(PLAYS.map((k) => [k, v]));
  const cfg = {
    home: { onCourt: ui.home.onCourt }, away: { onCourt: ui.away.onCourt },
    homeUnderstanding: ui.home.understanding, awayUnderstanding: ui.away.understanding,
    homeRepertoire: PLAYS, awayRepertoire: PLAYS,
    homeSharpness: sharp(c.drill), awaySharpness: sharp(55),
    homeFamiliarity: c.drill / 100, awayFamiliarity: 0.55,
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

const NODE_W = 118, NODE_H = 40, COL = 140, ROW = 78, PAD_X = 16, PAD_Y = 44;
const nodePos = (id) => {
  const s = STATES[id];
  return { x: PAD_X + s.layer * COL, y: PAD_Y + s.row * ROW };
};

/* Forward edges are curves left to right. Edges that go back (the loops of
   the chain) run along a bus: above the graph for HOLD, below it for the
   rest, each in its own lane, so they never cross a state. */
const TOP_BUS = ['HOLD>SCAN'];
const BOTTOM_BUS = ['CAUGHT>SCAN', 'PENALTY>SCAN', 'PUTBACK>SHOOT'];
function edgePath(a, b) {
  const A = nodePos(a), B = nodePos(b);
  const k = `${a}>${b}`;
  if (TOP_BUS.includes(k)) {
    const y = PAD_Y - 18 - 10 * TOP_BUS.indexOf(k);
    const sx = A.x + NODE_W / 2, tx = B.x + NODE_W / 2 + 14;
    return { d: `M${sx},${A.y} V${y} H${tx} V${B.y - 4}`, lx: (sx + tx) / 2, ly: y - 3 };
  }
  if (BOTTOM_BUS.includes(k)) {
    const maxR = Math.max(...Object.values(STATES).map((s) => s.row));
    const y = PAD_Y + (maxR + 1) * ROW - 10 + 14 * BOTTOM_BUS.indexOf(k);
    const sx = A.x + NODE_W / 2 + (a === 'CAUGHT' ? -14 : 0), tx = B.x + NODE_W / 2 + 14 * (BOTTOM_BUS.indexOf(k) - 1);
    return { d: `M${sx},${A.y + NODE_H} V${y} H${tx} V${B.y + NODE_H + 4}`, lx: (sx + tx) / 2, ly: y - 3 };
  }
  const ax = A.x + NODE_W, ay = A.y + NODE_H / 2, bx = B.x, by = B.y + NODE_H / 2;
  if (STATES[b].layer > STATES[a].layer) {
    const mx = (ax + bx) / 2;
    return { d: `M${ax},${ay} C${mx},${ay} ${mx},${by} ${bx - 4},${by}`, lx: mx, ly: (ay + by) / 2 - 3 };
  }
  /* Same column: straight down or up. */
  const x = A.x + NODE_W / 2 - 22, down = B.y > A.y;
  const y1 = A.y + (down ? NODE_H : 0), y2 = B.y + (down ? 0 : NODE_H);
  return { d: `M${x},${y1} L${x},${y2 + (down ? -4 : 4)}`, lx: x + 22, ly: (y1 + y2) / 2 + 3 };
}

function renderGraph() {
  const svg = $('graphSvg');
  const maxL = Math.max(...Object.values(STATES).map((s) => s.layer));
  const maxR = Math.max(...Object.values(STATES).map((s) => s.row));
  const W = PAD_X * 2 + maxL * COL + NODE_W, H = PAD_Y + (maxR + 1) * ROW + 40;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `<defs>
    <marker id="arr" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#9a9483"/></marker>
    <marker id="arrA" markerUnits="userSpaceOnUse" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7c3aed"/></marker>
  </defs>`;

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
    p.setAttribute('class', cls.join(' '));
    const count = heat ? heat.edges[k] || 0 : 0;
    const w = heat ? 1 + 7 * Math.sqrt(count / maxEdge) : 1.4;
    p.setAttribute('stroke-width', k === curEdge ? Math.max(w, 3.5) : w);
    p.setAttribute('marker-end', visitedEdges.has(k) ? 'url(#arrA)' : 'url(#arr)');
    const title = document.createElementNS(SVGNS, 'title');
    title.textContent = `${STATES[a].label} → ${STATES[b].label}${heat ? `: ${count} times, ${pct(count / Math.max(1, heat.out[a] || 0))} of leaving ${STATES[a].label}` : ''}`;
    p.appendChild(title);
    gEdges.appendChild(p);
    if (heat && heat.out[a]) {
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
    const fill = { start: 'var(--start)', step: 'var(--step)', turnover: 'var(--turnover)', goal: 'var(--goal)' }[s.kind];
    g.innerHTML = `<rect width="${NODE_W}" height="${NODE_H}" fill="${fill}"></rect>
      <text x="${NODE_W / 2}" y="${heat ? 17 : 24}" text-anchor="middle">${esc(s.label)}</text>
      ${heat ? `<text class="count" x="${NODE_W / 2}" y="31" text-anchor="middle">${(heat.nodes[id] || 0).toLocaleString()}</text>` : ''}`;
    const title = document.createElementNS(SVGNS, 'title');
    title.textContent = s.what;
    g.appendChild(title);
    g.addEventListener('click', () => { ui.selected = ui.selected === id ? null : id; renderGraph(); renderInspector(); });
    svg.appendChild(g);
  }
  svg.appendChild(gLabels);
  $('graphNote').textContent = heat ? `· heat from ${ui.heatLabel}` : '';
}

/* ---- the court ---------------------------------------------------------- */

const ROWS = { GS: 0, GA: 1, WA: 2, C: 3, WD: 4, GD: 5, GK: 6 };
function renderCourt() {
  const svg = $('courtSvg');
  const W = 620, H = 300, x0 = 10, w = 600, top = 20, h = 260;
  /* Thirds are equal; the circles sit inside the end thirds. */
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
    /* Passes made so far. */
    for (const t of trace) {
      if (t.to !== 'RELEASE') continue;
      const from = posOf(t.carrier, t.ball);
      const to = posOf(t.receiver, t.band);
      const idx = trace.indexOf(t);
      const after = trace.slice(idx + 1).find((u) => ['TIPPED', 'WAYWARD', 'LANE_INT', 'CONTESTED', 'DROPPED', 'CAUGHT'].includes(u.to));
      const failed = after && after.to !== 'CAUGHT';
      s += `<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="${failed ? 'var(--bad)' : 'var(--accent)'}" stroke-width="2.4" stroke-dasharray="${failed ? '5 3' : ''}" marker-end="url(#carr)"/>`;
    }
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
  svg.innerHTML = `<defs><marker id="carr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#7c3aed"/></marker></defs>${s}`;
  void W; void H;
}

/* ---- the inspector ------------------------------------------------------ */

const nameOf = (bib, side = 'home') => {
  const a = (side === 'home' ? ui.home : ui.away).onCourt[bib];
  return a ? a.player.name : bib;
};

function termsTable(terms) {
  const sum = terms.reduce((s, t) => s + t[1], 0);
  return `<table class="terms">${terms.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="${v >= 0 ? 'pos' : 'neg'}">${v >= 0 ? '+' : ''}${v.toFixed(2)}</td></tr>`).join('')}
    <tr><td><b>logit</b></td><td><b>${sum.toFixed(2)}</b> → separation ${(1 / (1 + Math.exp(-sum))).toFixed(2)}</td></tr></table>`;
}

function stackBar(parts) {
  return `<div class="stack">${parts.filter((p) => p[1] > 0).map(([label, v, col]) => `<span title="${esc(label)}: ${pct(v)}" style="width:${100 * v}%;background:${col}"></span>`).join('')}</div>
    <div class="legend">${parts.map(([label, v, col]) => `<span><i style="background:${col}"></i>${esc(label)} ${pct(v)}</span>`).join('')}</div>`;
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
    case 'READ':
      h += `<div class="kv"><b>Moment</b><span>${esc(MOMENTS[t.moment]?.label || t.moment)} (wants ${esc(MOMENTS[t.moment]?.wants || 'nothing in particular')})</span>
        <b>Called</b><span>${t.tactic ? `${esc(t.tactic)} — ${t.suited ? '<span class="pos">suits the moment</span>' : '<span class="neg">wrong for the moment</span>'}, execution ${t.execution}` : 'no play'}</span>
        <b>Bad habit drawn</b><span>${t.lapse ? `${esc(t.lapse.key)} (${t.lapse.side === 'atk' ? 'attacker' : 'defender'} ${t.lapse.pos}); shows at the first moment it can` : 'none'}</span></div>`;
      break;
    case 'SCAN':
      h += `<table><tr><th>Bib</th><th>Player</th><th>Band</th><th>Separation</th></tr>${t.candidates.map((c) => `
        <tr><td>${c.bib}</td><td>${esc(nameOf(c.bib))}<br><span class="muted">marked by ${OPPOSITE[c.bib]} ${esc(nameOf(OPPOSITE[c.bib], 'away'))}</span></td><td>${c.band}</td>
        <td><div class="bar"><span style="width:${100 * c.sep}%"></span></div>${c.sep.toFixed(2)}
        <details><summary>why</summary>${termsTable(c.terms)}</details></td></tr>`).join('')}</table>
        <p class="muted">Not listed: anyone the ball cannot legally reach from here (a whole third away${t.t === 0 ? '; at a centre pass, anyone outside the centre third' : ''}).</p>`;
      break;
    case 'CHOOSE':
      h += `<div class="kv"><b>Vision</b><span>${t.vision} → sees ${t.sees} option${t.sees === 1 ? '' : 's'}, forward ones first</span>
        <b>ballChoice tier</b><span>${t.tier} of 3</span>
        <b>Lets go if</b><span>seen value − value of holding here (${K.VALUE[t.ball].toFixed(2)}) ≥ ${t.threshold}</span>
        <b>Decision</b><span><b>${esc(t.decision)}</b></span></div>
        <table style="margin-top:6px"><tr><th></th><th>To</th><th>Band</th><th>Sep.</th><th>P(arrives)<br>/ P(goal)</th><th>True value</th><th>As she sees it</th></tr>
        ${t.options.map((o) => `<tr class="${(t.chosen === o.bib && o.kind === 'pass') || (t.decision === 'shoot' && o.kind === 'shoot') ? 'chosen' : ''}">
          <td>${o.kind}</td><td>${o.bib}</td><td>${o.band}</td><td>${o.sep ?? '—'}</td><td>${o.pArrive}</td><td>${o.ev}</td><td>${o.seen}</td></tr>`).join('')}</table>
        <p class="muted">Value = P(arrives) × value of the ball there − P(lost) × value to the other side of having it there. "As she sees it" adds her misjudgement (less with vision) and, for a drilled side, a pull towards the play's receiver.</p>`;
      break;
    case 'HOLD':
      h += `<div class="kv"><b>Held</b><span>${t.held}s of 3</span></div>`;
      break;
    case 'RELEASE': {
      const lane = t.pLane * (1 - t.pTip) * (1 - t.pWild);
      const arrive = (1 - t.pTip) * (1 - t.pWild) * (1 - t.pLane);
      const parts = [
        ['tipped at release', t.pTip, '#991b1b'],
        ['wayward', (1 - t.pTip) * t.pWild, '#ea580c'],
        ['lane interception', lane, '#dc2626'],
        ['won by marker', arrive * t.pContest, '#f87171'],
        ['dropped', arrive * (1 - t.pContest) * t.pDrop, '#fca5a5'],
        ['caught', t.caught, '#16a34a'],
      ];
      h += `<div class="kv"><b>Pass</b><span>${t.carrier} → ${t.receiver} (${BANDS[t.band]})${t.lob ? ', a lob over the front' : ''}</span>
        <b>Help in the lane</b><span>${t.helpers.length ? t.helpers.map(([b, p]) => `${b} ${pct(p)}`).join(', ') : 'nobody'}</span></div>${stackBar(parts)}`;
      break;
    }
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
      h += `<div class="kv"><b>Shooter</b><span>${t.shooter} ${esc(nameOf(t.shooter))}</span><b>P(goal)</b><span>${t.pGoal}${t.rushed ? ' <span class="neg">(rushed it)</span>' : ''}</span>
        <b>Defender's pressure</b><span>−${t.press}</span></div>`;
      break;
    case 'MISS':
      h += `<div class="kv"><b>P(attack rebounds)</b><span>${t.pBack}</span></div>`;
      break;
    default:
      if (t.kind) h += `<div class="kv"><b>Turnover</b><span>${esc(t.kind)}</span><b>Won by</b><span>${t.winner} ${esc(nameOf(t.winner, 'away'))}</span></div>`;
  }
  return h;
}

function renderInspector() {
  const el = $('inspector');
  if (ui.selected && (!ui.poss || ui.poss.chain[ui.step].to !== ui.selected)) {
    const s = STATES[ui.selected];
    let h = `<div class="kv"><b>State</b><span>${esc(s.label)} <span class="muted">(selected)</span></span></div><div class="what">${esc(s.what)}</div>`;
    const outs = EDGES.filter(([a]) => a === ui.selected);
    if (outs.length) {
      h += `<table><tr><th>Leads to</th><th>${ui.heat ? 'Share (batch)' : ''}</th></tr>${outs.map(([a, b]) => {
        const c = ui.heat ? ui.heat.edges[`${a}>${b}`] || 0 : null;
        return `<tr><td>${esc(STATES[b].label)}</td><td>${c != null ? `${pct(c / Math.max(1, ui.heat.out[a] || 0))} (${c})` : ''}</td></tr>`;
      }).join('')}</table>`;
    }
    el.innerHTML = h;
    return;
  }
  if (!ui.poss) { el.innerHTML = '<p class="muted">Press <b>New possession</b>.</p>'; return; }
  const t = ui.poss.chain[ui.step];
  const p = ui.poss;
  el.innerHTML = `<p>Result: <span class="pill ${p.outcome}">${p.outcome}${p.turnoverKind ? ` · ${p.turnoverKind}` : ''}</span>
    <span class="muted">${p.passes} passes, ${p.seconds}s${p.tactic ? `, play ${esc(p.tactic)}` : ''}</span></p>${renderStepDetail(t)}`;
}

function renderLog() {
  const el = $('log');
  if (!ui.poss) { el.innerHTML = ''; return; }
  el.innerHTML = `<table>${ui.poss.chain.map((t, i) => {
    let note = '';
    if (t.to === 'CHOOSE') note = t.decision;
    else if (t.to === 'RELEASE') note = `${t.carrier} → ${t.receiver}, P(caught) ${t.caught}`;
    else if (t.to === 'READ') note = `${t.moment}${t.tactic ? `, ${t.tactic}${t.suited ? '' : ' (wrong)'}` : ''}${t.lapse ? `, habit ${t.lapse.key}` : ''}`;
    else if (t.to === 'SHOOT') note = `${t.shooter}, P(goal) ${t.pGoal}`;
    else if (t.to === 'CAUGHT') note = `${t.by} in ${BANDS[t.band]}`;
    else if (t.kind) note = `${t.kind}, to ${t.winner}`;
    return `<tr class="clickable ${i === ui.step ? 'active' : ''}" data-i="${i}"><td>${i}</td><td>${t.t}s</td><td>${esc(STATES[t.to].label)}</td><td class="muted">${esc(note)}</td></tr>`;
  }).join('')}</table>`;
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
    if (p.side === 'away') { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = !ui.swapped; }
    else if (ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = false; }
    ui.poss = p; ui.step = 0; ui.selected = null;
    renderAll();
  }));
}

/* ---- constants ---------------------------------------------------------- */

function renderConsts() {
  const el = $('consts');
  el.innerHTML = Object.entries(K).filter(([, v]) => typeof v === 'number').map(([k, v]) =>
    `<label>${k}<input type="number" step="any" data-k="${k}" value="${v}"></label>`).join('');
  el.querySelectorAll('input').forEach((inp) => inp.addEventListener('change', () => {
    const v = parseFloat(inp.value);
    if (Number.isFinite(v)) { K[inp.dataset.k] = v; ui.heat = null; rerunSame(); }
  }));
}

function renderAll() {
  renderGraph(); renderCourt(); renderInspector(); renderLog();
}

/* ---- wiring ------------------------------------------------------------- */

function resetSquads() {
  if (ui.swapped) ui.swapped = false;
  buildSquads(); ui.heat = null; ui.match = null;
  $('summary').innerHTML = '<span class="muted">Run a batch or a match to see totals here.</span>';
  newPossession();
}

for (const id of ['seed', 'homeStr', 'awayStr', 'fatigue', 'drill']) $(id).addEventListener('change', resetSquads);
$('startType').addEventListener('change', fillStartControls);
$('startBand').addEventListener('change', fillStartControls);
$('newPos').addEventListener('click', () => {
  if (ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = false; }
  ui.selected = null; newPossession();
});
$('batch').addEventListener('click', () => {
  if (ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = false; }
  runBatch();
});
$('match').addEventListener('click', () => {
  if (ui.swapped) { [ui.home, ui.away] = [ui.away, ui.home]; ui.swapped = false; }
  playMatch();
});
$('clearHeat').addEventListener('click', () => { ui.heat = null; renderAll(); });
$('first').addEventListener('click', () => { ui.step = 0; ui.selected = null; renderAll(); });
$('last').addEventListener('click', () => { if (ui.poss) ui.step = ui.poss.chain.length - 1; ui.selected = null; renderAll(); });
$('prev').addEventListener('click', () => { ui.step = Math.max(0, ui.step - 1); ui.selected = null; renderAll(); });
$('next').addEventListener('click', () => { if (ui.poss) ui.step = Math.min(ui.poss.chain.length - 1, ui.step + 1); ui.selected = null; renderAll(); });
document.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowRight') $('next').click();
  if (e.key === 'ArrowLeft') $('prev').click();
});

fillStartControls();
renderConsts();
buildSquads();
newPossession();
