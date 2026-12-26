/* The Help page "The game and real netball": match evidence against what the
   engine plays, as two scatter plots and a table. The numbers are measured by
   tools/evidence-report.mjs, not worked out here. */
import { useState } from 'react';
import { EVIDENCE } from './evidence-data.js';
import { fg, bg, bd, ac, fs, ls, lh, tt, dyslexic } from './theme.js';
import { cols, isMobile } from './device.js';

const LEVEL = { international: 'international', elite_club: 'elite club', national_league: 'national league' };
const NAME = {
  team_goals: 'Goals, one team', total_match_goals: 'Goals, both teams', winning_margin: 'Winning margin',
  GS_goals: 'GS goals', GA_goals: 'GA goals', GS_attempts: 'GS shots', GA_attempts: 'GA shots',
  GS_accuracy: 'GS accuracy', GA_accuracy: 'GA accuracy',
  shooter_goals: 'Goals, any shooter', shooter_accuracy: 'Accuracy, any shooter',
  super_shot_attempts: 'Super Shots taken in a season', super_shot_conversions: 'Super Shots scored in a season', super_shot_accuracy: 'Super Shot accuracy',
};
const SOURCE = {
  derived_not_directly_observed: 'worked out, not counted', Croft_2021: 'Croft and others, 2021', NSW_Swifts_2023: 'Super Netball, 2023 season',
};

/* One item a statistic: a range given on its own line belongs with its median. */
const ITEMS = EVIDENCE.rows.filter((r) => r.value != null).map((r) => {
  const range = r.lower_bound != null ? r
    : EVIDENCE.rows.find((x) => x.value == null && x.metric === r.metric && x.population === r.population);
  return {
    key: `${r.metric}|${r.population}`, metric: r.metric, population: r.population,
    name: NAME[r.metric] + (LEVEL[r.population] ? `, ${LEVEL[r.population]}` : ''),
    real: r.value, realRange: range ? [range.lower_bound, range.upper_bound] : null,
    game: r.engine?.value ?? null, gameRange: r.engine?.lower != null ? [r.engine.lower, r.engine.upper] : null,
    unit: r.unit === 'percent' ? '%' : '', counted: r.evidence_type !== 'modelling_benchmark', source: SOURCE[r.source] || r.source,
  };
});

/* The plots. A label sits at [across, down, which side] of its point, in
   pixels; `sameAt` is where on the dashed line its name is written. A mark with
   no label shares its neighbour's. */
const PLOTS = [
  {
    title: 'Goals and shots in a match', min: 0, max: 80, step: 20, unit: '', sameAt: 48,
    labels: {
      'team_goals|traditional_60min': ['Team goals', 8, 18, 'start'], 'GS_goals|combined_competitions': ['GS goals', -8, -8, 'end'],
      'GS_attempts|combined_competitions': ['GS shots', 0, -10, 'middle'], 'GA_goals|combined_competitions': ['GA goals', 8, 19, 'start'],
      'GA_attempts|combined_competitions': ['GA shots', 10, 4, 'start'], 'winning_margin|SSN_2023': ['Margin', -8, -10, 'start'],
      'shooter_goals|elite_club': ['Any shooter', 12, 12, 'start'], 'shooter_goals|international': null, 'shooter_goals|national_league': null,
    },
  },
  {
    title: 'Shooting accuracy (%)', min: 75, max: 95, step: 5, unit: '%', sameAt: 81,
    labels: {
      'GS_accuracy|combined_competitions': ['GS', 6, 18, 'start'], 'GA_accuracy|combined_competitions': ['GA', 9, 4, 'start'],
      'shooter_accuracy|international': ['International', 0, -10, 'middle'], 'shooter_accuracy|elite_club': ['Elite club', -8, -6, 'end'],
      'shooter_accuracy|national_league': ['National league', 0, 20, 'middle'],
    },
  },
];

const say = (it) => `${it.name}: ${it.real}${it.unit} in real netball, ${it.game}${it.unit} in the game.`;

function Plot({ plot }) {
  const [on, setOn] = useState(null);
  const big = dyslexic();
  const W = big ? 470 : 370, H = big ? 420 : 330, L = big ? 62 : 44, B = big ? 58 : 42, T = 12, R = big ? 26 : 16;
  const at = (v) => (v - plot.min) / (plot.max - plot.min);
  const X = (v) => L + at(v) * (W - L - R), Y = (v) => H - B - at(v) * (H - B - T);
  const points = ITEMS.filter((it) => it.key in plot.labels && it.game != null);
  const ticks = [];
  for (let v = plot.min; v <= plot.max; v += plot.step) ticks.push(v);
  const small = fs(10.5), ink = fg('#C4B49A'), quiet = fg('#8A7758'), mark = ac('#D9A24E');
  const slope = -Math.atan2(H - B - T, W - L - R) * 180 / Math.PI;
  const chosen = points.find((it) => it.key === on);
  return (
    <figure style={{ margin: 0 }}>
      <figcaption style={{ fontSize: fs(12), fontWeight: 700, color: fg('#F0E7D8'), marginBottom: 4 }}>{plot.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${plot.title}: the game against real netball. The same numbers are in the table below.`}
           style={{ display: 'block', width: '100%', maxWidth: W, height: 'auto', fontFamily: 'inherit' }} onMouseLeave={() => setOn(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={X(v)} x2={X(v)} y1={T} y2={H - B} stroke={bd('#2C251C')} />
            <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={bd('#2C251C')} />
            <text x={X(v)} y={H - B + small + 4} textAnchor="middle" fontSize={small} fill={quiet}>{v}{plot.unit}</text>
            <text x={L - 6} y={Y(v) + small / 3} textAnchor="end" fontSize={small} fill={quiet}>{v}{plot.unit}</text>
          </g>
        ))}
        <text x={(L + W - R) / 2} y={H - 5} textAnchor="middle" fontSize={small} fill={ink}>Real netball →</text>
        <text transform={`translate(${small},${(H - B + T) / 2}) rotate(-90)`} textAnchor="middle" fontSize={small} fill={ink}>The game →</text>
        <line x1={X(plot.min)} y1={Y(plot.min)} x2={X(plot.max)} y2={Y(plot.max)} stroke={quiet} strokeWidth="1.5" strokeDasharray="6 4" />
        <text transform={`translate(${X(plot.sameAt)},${Y(plot.sameAt)}) rotate(${slope})`} dy={small + 5} textAnchor="middle" fontSize={small} fill={quiet}>the same in both</text>
        {points.map((it) => it.realRange && it.gameRange && (
          <g key={it.key} stroke={mark} strokeWidth="1.5" opacity="0.6">
            <line x1={X(it.realRange[0])} x2={X(it.realRange[1])} y1={Y(it.game)} y2={Y(it.game)} />
            <line x1={X(it.real)} x2={X(it.real)} y1={Y(it.gameRange[0])} y2={Y(it.gameRange[1])} />
          </g>
        ))}
        {points.map((it) => {
          const label = plot.labels[it.key], x = X(it.real), y = Y(it.game), up = on === it.key;
          return (
            <g key={it.key} tabIndex={0} role="img" aria-label={say(it)} style={{ cursor: 'pointer', outline: 'none' }}
               onMouseEnter={() => setOn(it.key)} onFocus={() => setOn(it.key)} onClick={() => setOn(it.key)}>
              <circle cx={x} cy={y} r="12" fill="transparent" />
              <circle cx={x} cy={y} r={up ? 7 : 5} fill={it.counted ? mark : bg('#221C15')} stroke={it.counted ? bg('#221C15') : mark} strokeWidth="2" />
              {label && <text x={x + label[1]} y={y + label[2]} textAnchor={label[3]} fontSize={small} fill={up ? fg('#F5E9D4') : ink}
                stroke={bg('#221C15')} strokeWidth="4" paintOrder="stroke">{label[0]}</text>}
            </g>
          );
        })}
      </svg>
      <div aria-live="polite" style={{ fontSize: fs(11), lineHeight: lh(1.5), minHeight: big ? 54 : 34, color: chosen ? fg('#F0E7D8') : quiet }}>
        {chosen ? say(chosen) : 'Point at a mark, or tap it, to see its numbers.'}
      </div>
    </figure>
  );
}

const span = (r, unit) => (r ? ` (${r[0]} to ${r[1]}${unit})` : '');

export default function EvidenceChart() {
  const cell = { padding: '5px 8px', borderBottom: `1px solid ${bd('#2C251C')}`, textAlign: 'left', verticalAlign: 'top' };
  const head = { ...cell, fontSize: fs(10), fontWeight: 700, color: fg('#8A7758'), letterSpacing: ls('0.8px'), textTransform: tt('uppercase') };
  const narrow = isMobile(); // no room for a fourth column: the source goes under the name
  const note = { fontSize: fs(11.5), lineHeight: lh(1.55), color: fg('#C4B49A'), margin: '0 0 7px', maxWidth: dyslexic() ? '65ch' : 680 };
  return (
    <div data-evidence style={{ marginTop: 6 }}>
      <div style={{ display: 'grid', gridTemplateColumns: cols('repeat(2, minmax(0, 1fr))'), gap: 18 }}>
        {PLOTS.map((p) => <Plot key={p.title} plot={p} />)}
      </div>
      <p style={{ ...note, marginTop: 4 }}>
        A filled mark was counted in real matches. A ring was worked out, not counted. A cross through a mark shows the spread from match to match,
        where the evidence gives one.
      </p>
      <div className="nm-scroll-x">
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11.5), color: fg('#D8CBB4'), margin: '10px 0 14px' }}>
          <thead><tr><th style={head}>Statistic</th><th style={head}>Real netball</th><th style={head}>The game</th>{!narrow && <th style={head}>Where the real figure is from</th>}</tr></thead>
          <tbody>
            {ITEMS.map((it) => (
              <tr key={it.key}>
                <td style={cell}>
                  {it.name}
                  {narrow && <div style={{ fontSize: fs(10.5), color: fg('#8A7758') }}>{it.source}</div>}
                </td>
                <td style={cell}>{it.real}{it.unit}{span(it.realRange, it.unit)}</td>
                <td style={cell}>{it.game == null ? 'Not in the game' : <>{it.game}{it.unit}{it.realRange ? span(it.gameRange, it.unit) : ''}</>}</td>
                {!narrow && <td style={cell}>{it.source}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={note}>GS and GA: each team in the game uses its GA in the way that suits its players. Even so, more of the shots go to the GS than in real netball.</p>
      <p style={note}>GA accuracy: the game’s GA takes most of her shots from close in, and nearly all of those go in. So she misses less often than a real GA.</p>
      <p style={note}>Winning margin: this depends on how evenly matched the teams are. Super Netball clubs are closely matched, and their figure counts two-point Super Shots.</p>
      <p style={note}>The game’s numbers come from {EVIDENCE.matches} matches. The two teams in each match are of the same standard, a professional one, and the computer runs both.</p>
    </div>
  );
}
