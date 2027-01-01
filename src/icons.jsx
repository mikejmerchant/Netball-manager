/* ============================================================
   THE GAME'S OWN PICTURES (dyslexia log, vignette 17)

   Icon        small line pictures for tabs and buttons. They take the
               colour of the text beside them.
   PlanIcon    a team plan drawn on a court, from the designer's icon sheet:
               one drawing for each way of attacking and of defending, laid
               over the same court, so all six plans come from five parts.
   GaRoleIcon  where the GA works, drawn at the goal circle.
   CRoleIcon   where the C supports the ball from, drawn at the same end.
   InstructionIcon  one match instruction, drawn at the goal circle. The
               player who is asked wears her own bib letters.

   The court pictures always sit on their own dark tile, in the sheet's
   colours, so a plan looks the same in every theme and tint. Attackers are
   plain dots; defenders carry a cross, so colour is not the only difference.
   A plan is how one team does both, so neither colour means "the opposition".
   They stand for a choice. The match court itself stays free of pictures
   (dyslexia log, vignette 4).

   Every picture is hidden from screen readers: the button or caption it sits
   in must say the same thing in words (or in an aria-label).
   ============================================================ */

/* ---------- Small line pictures (24 x 24) ---------- */
const GLYPHS = {
  // a folded newspaper
  news: <><path d="M4 5h13v14H6a2 2 0 0 1-2-2z" /><path d="M17 9h3v8a2 2 0 0 1-4 0" /><path d="M7 8.5h7M7 12h3M7 15h3M12.5 12h1.5v3h-1.5z" /></>,
  // three players
  squad: <><circle cx="12" cy="7" r="3" /><path d="M6.5 20v-3a5.5 5.5 0 0 1 11 0v3" /><path d="M5.5 11.5a2.3 2.3 0 1 1 1.3-4M2 18v-1.5a3.6 3.6 0 0 1 3-3.4M18.5 11.500a2.3 2.3 0 1 0-1.3-4M22 18v-1.500a3.6 3.6 0 0 0-3-3.4" /></>,
  // a coach's whistle
  training: <><circle cx="9" cy="14.5" r="5.5" /><path d="M9 9h12v4h-6.7" /><circle cx="9" cy="14.5" r="1.6" /><path d="M13 5.500V3M17 5.800l1.3-2M9 5.800l-1.3-2" /></>,
  // a netball over the post
  match: <><circle cx="9.5" cy="5.5" r="3.8" /><path d="M6.300 7.200c1.500-2 4-2.800 6.500-2.200" /><path d="M4 12.500h16M20 9.500V22M5 12.500l2 6h5l2-6M8 12.500l1.5 6M11 12.500l-1.5 6" /></>,
  // a trophy
  league: <><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 5.500H3.500V7A3.5 3.5 0 0 0 7 10.500M17 5.500h3.500V7a3.5 3.5 0 0 1-3.5 3.500M12 14v4M8 20.500h8M9.5 18h5" /></>,
  // a club badge with a ball on it
  club: <><path d="M12 3l8 2.500v6c0 5-3.5 8-8 9.5-4.5-1.5-8-4.5-8-9.500v-6z" /><circle cx="12" cy="11.5" r="3.3" /><path d="M9.2 10.200c2 0 3.8 1.2 4.5 3.4" /></>,
  // a bib
  lineup: <><path d="M7 3h2.500a2.5 2.5 0 0 0 5 0H17l3 4v14H4V7z" /><path d="M14.5 11.700a3.2 3.2 0 1 0 0 4.6" /></>,
  // a match in four quarters
  quarters: <><circle cx="12" cy="12" r="9" /><path d="M12 3v18M3 12h18" /><path d="M12 12V3a9 9 0 0 1 9 9z" fill="currentColor" stroke="none" /></>,
  // the court
  court: <><rect x="2.5" y="5.5" width="19" height="13" rx="1.5" /><path d="M8.8 5.500v13M15.2 5.500v13M2.5 8.500a3.5 3.5 0 0 1 0 7M21.5 8.500a3.5 3.5 0 0 0 0 7" /></>,
  // a clipboard with a tick
  review: <><rect x="5" y="4.5" width="14" height="17" rx="2" /><path d="M9 4.500V3h6v3H9z" /><path d="M8.5 13.500l2.5 2.5 4.5-5" /></>,
  replays: <><path d="M4 12a8 8 0 1 0 2.7-6" /><path d="M3.5 3.500V8H8" /><path d="M10.5 9v6l5-3z" fill="currentColor" /></>,
  // a league table with places
  table: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="M3.5 5l1.5-1v4M3.5 11.200c.4-1.4 2.6-1 2.2.4L3.5 14h2.500M3.6 16.500h2.200l-1.3 1.500c2 0 1.7 2.5-.9 2" /></>,
  // a medal
  cup: <><path d="M8 3l3 6M16 3l-3 6" /><circle cx="12" cy="15" r="6" /><path d="M13.7 12.500h-3v2.200c1.7-.6 3.2 0 3.2 1.500s-1.8 2-3.4 1.2" /></>,
  season: <><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M8 14.500h.01M12 14.500h.01M16 14.500h.01M8 17.500h.01M12 17.500h.01" strokeWidth="2.4" /></>,
  record: <><path d="M12 6c-2-1.7-5-2-9-2v14c4 0 7 .3 9 2 2-1.7 5-2 9-2V4c-4 0-7 .3-9 2z" /><path d="M12 6v14" /></>,
  finances: <><circle cx="12" cy="12" r="9" /><path d="M15 8.500a2.7 2.7 0 0 0-5 1.500c0 2 .8 3.5-1.2 6.500H15.500M8.5 12.500h5" /></>,
  // a netball dress
  kit: <><path d="M9 3v2.500a3 3 0 0 0 6 0V3l1.5 0 .5 8 3 9.500H4L7 11l.5-8z" /><path d="M7 11h10" /></>,
  notebook: <><rect x="5" y="3" width="15" height="18" rx="2" /><path d="M9 3v18M3 7.500h3.500M3 12h3.500M3 16.500h3.500M12.5 8h4M12.5 12h4" /></>,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.3 9.300a2.8 2.8 0 1 1 4 2.700c-.9.5-1.3 1-1.3 2" /><path d="M12 17h.01" strokeWidth="2.6" /></>,
  settings: <><path d="M4 7h9M18 7h2M4 17h2M11 17h9" /><circle cx="15.5" cy="7" r="2.5" /><circle cx="8.5" cy="17" r="2.5" /></>,
  // a star diagram
  stars: <><path d="M12 3l8.6 6.2-3.3 10.100H6.700L3.4 9.200z" /><path d="M12 7l4 4-1.5 5-4.5-1-3-4z" fill="currentColor" stroke="none" /></>,
  // up to the first team, down to the reserves
  squads: <><path d="M7 20V5M3.5 8.500L7 5l3.5 3.500M17 4v15M13.5 15.500L17 19l3.5-3.5" /></>,
  // one player getting better
  player: <><circle cx="9" cy="7" r="3.5" /><path d="M3 20v-2.500a6 6 0 0 1 10-4.5" /><path d="M18 20v-9M14.5 14.500L18 11l3.5 3.5" /></>,
  // passes between three players
  team: <><circle cx="5.5" cy="17.5" r="2.5" fill="currentColor" /><circle cx="18.5" cy="17.5" r="2.5" fill="currentColor" /><circle cx="12" cy="5.5" r="2.5" fill="currentColor" /><path d="M7 15l3.3-6.500M13.7 8.500L17 15M8.5 17.500h7" /></>,
  fitness: <><path d="M12 20.500C6 16.5 3 13 3 9a4.5 4.5 0 0 1 9-1.500A4.5 4.5 0 0 1 21 9c0 4-3 7.5-9 11.500z" /><path d="M3.5 12H8l1.5-2.5 3 5 1.5-2.500h3" /></>,
  play: <path d="M7 4.500v15l12-7.500z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="4" />,
  speed1: <path d="M9 5l7 7-7 7" strokeWidth="2.6" />,
  speed2: <path d="M5 5l7 7-7 7M12 5l7 7-7 7" strokeWidth="2.6" />,
  speed3: <path d="M4 5l7 7-7 7M11 5l7 7-7 7M20.5 5v14" strokeWidth="2.6" />,
  close: <path d="M5 5l14 14M19 5L5 19" strokeWidth="2.4" />,
  back: <path d="M20 12H5M11 5l-7 7 7 7" strokeWidth="2.4" />,
  save: <><path d="M12 3v12M7 10.500l5 5 5-5M4 20.500h16" /></>,
  quit: <><path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4" /></>,
  // where the effort goes: both ends, our shooting end, our defending end
  balanced: <><path d="M3 12h18M7 7.500L2.5 12 7 16.500M17 7.500l4.5 4.5-4.5 4.5" /></>,
  attack: <><path d="M2.5 12H13M9 7.500l4.5 4.500L9 16.5" /><path d="M21.5 5a7 7 0 0 0 0 14" /></>,
  defence: <><path d="M12 3l7.5 2.500v6c0 4.5-3 7.5-7.5 9.5-4.5-2-7.5-5-7.5-9.500v-6z" /><path d="M8.5 9l7 7M15.5 9l-7 7" /></>,
  commentary: <><path d="M4 10v4h3l8 4.500v-13L7 10z" /><path d="M18.5 9a4 4 0 0 1 0 6M7.5 14.500l1.5 5h2.500l-1-4" /></>,
  // read it to me, and stop
  speak: <><path d="M4 9.500v5h3.5l5 4.500V5l-5 4.500z" fill="currentColor" /><path d="M16 9a4.500 4.500 0 0 1 0 6M18.5 6a8.500 8.500 0 0 1 0 12" /></>,
  stop: <path d="M6 6h12v12H6z" fill="currentColor" />,
  stats: <path d="M5 20v-7M12 20V4M19 20v-11" strokeWidth="3.4" />,
  // how well she can do it: all of the time, some of it, not yet
  can: <circle cx="12" cy="12" r="8.5" fill="currentColor" />,
  half: <><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" stroke="none" /></>,
  cannot: <path d="M5 5l14 14M19 5L5 19" strokeWidth="3.4" />,
  down: <path d="M5 9l7 7 7-7" strokeWidth="2.4" />,
  up: <path d="M5 15l7-7 7 7" strokeWidth="2.4" />,
};

export function Icon({ name, size = '1.5em', style }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false"
         fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"
         style={{ display: 'inline-block', flex: '0 0 auto', verticalAlign: 'middle', ...style }}>
      {GLYPHS[name] || null}
    </svg>
  );
}

/* ---------- The court pictures ---------- */
const INK = { tile: '#2A231B', line: '#8F7859', attack: '#F7B04A', defend: '#FF6B63', zone: '#6B3733' };

const Attacker = ({ x, y, r = 7 }) => <circle cx={x} cy={y} r={r} fill={INK.attack} />;
const Defender = ({ x, y, r = 7 }) => {
  const c = r * 0.4;
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={INK.defend} />
      <path d={`M${x - c} ${y - c}L${x + c} ${y + c}M${x + c} ${y - c}L${x - c} ${y + c}`} stroke={INK.tile} strokeWidth="1.7" strokeLinecap="round" />
    </g>
  );
};
/* An arrowhead with its point at (x, y), turned `deg` from pointing right. */
const Head = ({ x, y, deg, size = 11 }) => (
  <path d={`M0 0L${-size} ${-size * 0.52}V${size * 0.52}Z`} transform={`translate(${x} ${y}) rotate(${deg})`} fill={INK.attack} />
);
const run = { fill: 'none', stroke: INK.attack, strokeWidth: 2.8, strokeLinecap: 'round' };
const pass = { ...run, strokeDasharray: '5 5' };
const Zone = ({ x, y, w, h }) => <rect x={x} y={y} width={w} height={h} rx="3.5" fill={INK.zone} />;

/* How each plan attacks, over how it defends. Zones go under everything;
   the defenders go on top. */
const ZONES = {
  patient: [[70, 4.5, 60, 32], [70, 83.5, 60, 32], [139.5, 4.5, 56, 32], [139.5, 42, 56, 36], [139.5, 83.5, 56, 32]],
  fast: [[70, 4.5, 60, 32], [70, 83.5, 60, 32], [139.5, 4.5, 56, 32], [139.5, 83.5, 56, 32]],
};
const DEFENDERS = {
  patient: {
    oneOnOne: [[125, 41], [117, 83], [185, 60]],
    zone: [[155, 20], [151, 60], [185, 60], [155, 100]],
    pressureFeed: [[155, 29], [146, 60], [155, 91]],
  },
  fast: {
    oneOnOne: [[115, 19], [103, 37], [110, 83], [121, 101]],
    zone: [[100, 20], [155, 20], [100, 100], [155, 100]],
    pressureFeed: [[155, 29], [146, 60], [155, 91]],
  },
};

function PatientAttack({ defence }) {
  return (
    <g>
      <Attacker x={14} y={60} />
      <Attacker x={100} y={100} />
      <Attacker x={defence === 'oneOnOne' ? 117 : defence === 'zone' ? 100 : 115} y={20} />
      {defence === 'oneOnOne' ? (
        <>
          {/* They take their time, looking at both leads. */}
          <circle cx="46" cy="60" r="10" fill={INK.tile} stroke={INK.attack} strokeWidth="2.6" />
          <path d="M46 54v6l4 3M43 46.500h6M46 47v3M54.5 50l2-2" fill="none" stroke={INK.attack} strokeWidth="2.4" strokeLinecap="round" />
          <path d="M26 56h6M25 60h7M26 64h6" fill="none" stroke={INK.attack} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M55 74C78 84 72 28 97 23" style={run} /><Head x={107} y={21} deg={-10} />
          <path d="M57 78C64 90 71 95 80 98" style={pass} /><Head x={91} y={100} deg={12} />
        </>
      ) : defence === 'zone' ? (
        <>
          <path d="M25 60C50 62 58 88 81 96" style={pass} /><Head x={91} y={99} deg={18} />
          <path d="M51 71C78 78 78 48 87 35" style={run} /><Head x={93} y={27} deg={-52} />
          <path d="M107 93C119 78 120 52 111 37" style={pass} /><Head x={107} y={28} deg={-114} />
        </>
      ) : (
        <>
          <path d="M25 60C50 62 58 88 81 96" style={pass} /><Head x={91} y={99} deg={18} />
          <path d="M107 93C122 76 126 56 121 40" style={pass} /><Head x={118} y={30} deg={-108} />
        </>
      )}
    </g>
  );
}

function FastAttack({ defence }) {
  const to = defence === 'pressureFeed' ? 133 : 158;
  return (
    <g>
      <path d="M36 43L20 62h9l-5 15 17-21h-9z" fill={INK.attack} stroke={INK.tile} strokeWidth="3" paintOrder="stroke" />
      <path d={`M49 59.500L${to - 14} 57v-6l14 9-14 9v-6L49 60.500z`} fill={INK.attack} />
    </g>
  );
}

/* What the two kinds of dot mean, for the line under the plans. */
export const PlanKey = ({ kind }) => (
  <svg viewBox="0 0 20 20" width="1.3em" height="1.3em" aria-hidden="true" focusable="false" style={{ verticalAlign: 'middle', marginRight: 5 }}>
    <circle cx="10" cy="10" r="10" fill={INK.tile} />
    {kind === 'attack' ? <Attacker x={10} y={10} /> : <Defender x={10} y={10} />}
  </svg>
);

export function PlanIcon({ attack, defence, style }) {
  const defenders = DEFENDERS[attack][defence];
  return (
    <svg viewBox="-6 -6 212 132" aria-hidden="true" focusable="false"
         style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6, background: INK.tile, ...style }}>
      {defence === 'zone' && ZONES[attack].map(([x, y, w, h], i) => <Zone key={i} x={x} y={y} w={w} h={h} />)}
      <g fill="none" stroke={INK.line} strokeWidth="2">
        <rect x="0" y="0" width="200" height="120" rx="4" />
        <path d="M65 0v120M135 0v120M0 24a36 36 0 0 1 0 72M200 24a36 36 0 0 0 0 72" />
        <circle cx="100" cy="60" r="6.5" />
      </g>
      {defence === 'oneOnOne' && (
        attack === 'patient'
          ? <path d="M117 20L125 41M100 100L117 83" stroke={INK.attack} strokeWidth="2.4" strokeDasharray="4 3" />
          : <path d="M115 19L103 37M110 83L121 101" stroke={INK.defend} strokeWidth="2.6" />
      )}
      {defence === 'pressureFeed' && <path d="M181 21A44 44 0 0 0 181 99" fill="none" stroke={INK.defend} strokeWidth="4" />}
      {attack === 'fast' ? <FastAttack defence={defence} /> : <PatientAttack defence={defence} />}
      {defenders.map(([x, y]) => <Defender key={`${x},${y}`} x={x} y={y} />)}
    </svg>
  );
}

const Ball = ({ x, y }) => <circle cx={x} cy={y} r="4.5" fill="#F3E7CF" stroke={INK.tile} strokeWidth="1.5" />;
/* A player in a lettered bib, for the GA pictures. */
const Bib = ({ x, y, text, strong, ink = INK.attack }) => (
  <g>
    <circle cx={x} cy={y} r="11" fill={strong ? ink : INK.tile} stroke={ink} strokeWidth="2" />
    <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="800" fontFamily="Verdana, Arial, sans-serif"
          fill={strong ? INK.tile : ink}>{text}</text>
  </g>
);
/* The GA is the filled bib; the GS is the outlined one. The post is the small
   ring on the goal line. */
const GA_DRAWINGS = {
  secondary: <><Bib x={94} y={42} text="GS" /><path d="M36 14C44 14 50 15 56 17" style={run} /><Head x={65} y={20} deg={18} size={9} /><Bib x={78} y={22} text="GA" strong /></>,
  dual: <><Bib x={90} y={27} text="GA" strong /><Bib x={90} y={57} text="GS" /><path d="M74 27C64 34 64 48 71 54" style={run} /><Head x={77} y={59} deg={42} size={9} /></>,
  scorer: <><Bib x={96} y={42} text="GA" strong /><Bib x={68} y={42} text="GS" /></>,
  playmaker: <><Bib x={50} y={42} text="GA" strong /><Bib x={96} y={42} text="GS" /><path d="M64 42h8" style={pass} /><Head x={83} y={42} deg={0} size={9} /></>,
  link: <><Bib x={14} y={62} text="GA" strong /><Bib x={96} y={42} text="GS" /><path d="M27 58C40 52 48 48 58 45" style={run} /><Head x={69} y={42} deg={-14} size={9} /></>,
  decoy: <><Bib x={44} y={16} text="GA" strong /><Bib x={96} y={42} text="GS" /><Defender x={67} y={20} r={7.5} /><path d="M31 15h-9" style={run} /><Head x={13} y={15} deg={180} size={9} /><circle cx="74" cy="50" r="8" fill="none" stroke={INK.attack} strokeWidth="1.6" strokeDasharray="3 3" /></>,
};
/* One end of the court, with the post on the right. */
const GoalEnd = ({ children, style }) => (
  <svg viewBox="-3 -3 126 90" aria-hidden="true" focusable="false"
       style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6, background: INK.tile, ...style }}>
    <g fill="none" stroke={INK.line} strokeWidth="2">
      <path d="M0 0h110v84H0M110 4a48 38 0 0 0 0 76" />
      <circle cx="114.5" cy="42" r="4" />
    </g>
    {children}
  </svg>
);
export const GaRoleIcon = ({ role, style }) => <GoalEnd style={style}>{GA_DRAWINGS[role]}</GoalEnd>;

/* The C is the filled bib; the plain dot with the ball is the team-mate who has
   it. In front of her, level with her, or behind her. */
const C_DRAWINGS = {
  attacking: <><Attacker x={12} y={60} /><Ball x={22} y={53} /><path d="M26 24H38" style={run} /><Head x={49} y={24} deg={0} size={9} /><Bib x={63} y={24} text="C" strong /></>,
  balanced: <><Attacker x={38} y={60} /><Ball x={48} y={53} /><Bib x={44} y={24} text="C" strong /></>,
  holding: <><Attacker x={62} y={28} /><Ball x={56} y={38} /><path d="M48 44L36 52" style={pass} /><Head x={29} y={57} deg={146} size={8} /><Bib x={13} y={66} text="C" strong /></>,
};
export const CRoleIcon = ({ role, style }) => <GoalEnd style={style}>{C_DRAWINGS[role]}</GoalEnd>;

/* The match instructions. She is the lettered bib: amber when the job is an
   attacking one, coral when it is a defending one. */
const INSTRUCTION_DRAWINGS = {
  // she stands between the attacker and the post
  stay_goalside: (pos) => <><Attacker x={24} y={42} /><path d="M36 42h11" style={run} /><Head x={59} y={42} deg={0} size={10} /><Bib x={76} y={42} text={pos} ink={INK.defend} strong /><path d="M90 42h17" fill="none" stroke={INK.defend} strokeWidth="2.6" strokeDasharray="4 4" /></>,
  // she shuts one side, so the attacker has to go the other way
  force_her_weak_side: (pos) => <><Attacker x={28} y={46} /><path d="M37 40L49 32" style={run} /><path d="M52 16L63 37" fill="none" stroke={INK.defend} strokeWidth="4" strokeLinecap="round" /><Bib x={76} y={20} text={pos} ink={INK.defend} strong /><path d="M34 56C44 68 60 70 76 68" style={run} /><Head x={89} y={65} deg={-10} size={11} /></>,
  // the near pass, not the far one
  take_the_safe_ball: (pos) => <><Bib x={16} y={60} text={pos} strong /><path d="M31 60h12" style={pass} /><Head x={55} y={60} deg={0} size={10} /><Attacker x={66} y={60} /><path d="M27 50L46 35" fill="none" stroke={INK.line} strokeWidth="2.4" strokeDasharray="3 5" strokeLinecap="round" /><Defender x={56} y={28} /><Attacker x={86} y={16} /></>,
  // off up the court while her marker is still turning
  go_at_once: (pos) => <><path d="M3 34h9M1 42h11M3 50h9" fill="none" stroke={INK.attack} strokeWidth="2.4" strokeLinecap="round" /><Bib x={28} y={42} text={pos} strong /><path d="M44 38.500h36v-8l22 11.500-22 11.500v-8H44z" fill={INK.attack} /><Defender x={28} y={69} /></>,
  // towards the player with the ball
  show_for_it: (pos) => <><Attacker x={14} y={42} r={8} /><Ball x={25} y={35} /><Defender x={98} y={42} /><Bib x={76} y={42} text={pos} strong /><path d="M61 42H50" style={run} /><Head x={36} y={42} deg={180} size={11} /></>,
  // round her defender to the post
  work_the_circle: (pos) => <><Bib x={58} y={34} text={pos} strong /><Defender x={83} y={38} r={8} /><path d="M61 49C68 70 92 70 101 58" style={run} /><Head x={107} y={49} deg={-55} size={11} /></>,
  none: (pos) => <Bib x={55} y={42} text={pos} />,
};
export const InstructionIcon = ({ instruction = 'none', pos, style }) => <GoalEnd style={style}>{INSTRUCTION_DRAWINGS[instruction](pos)}</GoalEnd>;

/* The squad sessions: what the players do in each one. */
const back = { ...run, stroke: INK.defend };
const BackHead = (p) => <path d={`M0 0L${-p.size} ${-p.size * 0.52}V${p.size * 0.52}Z`} transform={`translate(${p.x} ${p.y}) rotate(${p.deg})`} fill={INK.defend} />;
const Cone = ({ x, y }) => <path d={`M${x} ${y - 7}l6 12h-12z`} fill={INK.line} />;
const TRAINING_DRAWINGS = {
  // shots at the post, near and further out
  shooting_drill: <><Attacker x={78} y={42} r={9} /><Attacker x={30} y={62} r={7} /><path d="M80 29C86 14 102 14 109 27" style={pass} /><Head x={113} y={37} deg={66} size={9} /><Ball x={95} y={16} /><path d="M39 58L56 50" fill="none" stroke={INK.line} strokeWidth="2.4" strokeDasharray="3 5" /></>,
  // round the triangle, past the defender in the middle
  passing_drill: <><path d="M27 58L42 30M60 27L74 53M66 65H40" style={pass} /><Head x={47} y={22} deg={-62} size={9} /><Head x={79} y={61} deg={62} size={9} /><Head x={31} y={65} deg={180} size={9} /><Attacker x={20} y={66} /><Attacker x={53} y={16} /><Attacker x={82} y={68} /><Defender x={52} y={48} r={7} /></>,
  // in and out of the cones at speed
  footwork_drill: <><Cone x={32} y={42} /><Cone x={56} y={42} /><Cone x={80} y={42} /><path d="M18 58C30 70 40 58 44 42S62 14 68 42s18 28 28 14" style={run} /><Head x={101} y={46} deg={-62} size={11} /><Attacker x={13} y={50} /></>,
  // in front of her player, and first to the pass
  defensive_drill: <><Attacker x={12} y={42} /><path d="M23 42h17" style={pass} /><Ball x={49} y={42} /><Defender x={63} y={42} r={9} /><path d="M56 32L49 20M56 52L49 64" fill="none" stroke={INK.defend} strokeWidth="3.4" strokeLinecap="round" /><Attacker x={85} y={42} r={8} /></>,
  // between the attacker and the post, then up for the ball
  rebound_drill: <><Attacker x={56} y={56} r={8} /><path d="M68 40v32" fill="none" stroke={INK.defend} strokeWidth="4" strokeLinecap="round" /><Defender x={82} y={56} r={9} /><path d="M85 43L92 27" style={back} /><BackHead x={95} y={18} deg={-66} size={10} /><Ball x={100} y={9} /></>,
  // calm in the middle of it all
  composure_work: <><circle cx="50" cy="42" r="27" fill="none" stroke={INK.attack} strokeWidth="1.6" strokeDasharray="3 5" /><circle cx="50" cy="42" r="18" fill="none" stroke={INK.attack} strokeWidth="1.8" /><Attacker x={50} y={42} r={10} /><Ball x={50} y={42} /><Defender x={12} y={18} /><Defender x={12} y={66} /><Defender x={92} y={42} /></>,
  // spread out, away from each other
  spacing_work: <><path d="M44 35L30 24M58 35L72 24M44 49L30 60M58 49L72 60" style={run} /><Head x={24} y={19} deg={218} size={9} /><Head x={78} y={19} deg={-38} size={9} /><Head x={24} y={65} deg={142} size={9} /><Head x={78} y={65} deg={38} size={9} /><Attacker x={13} y={11} /><Attacker x={90} y={11} /><Attacker x={13} y={73} /><Attacker x={90} y={73} /></>,
  // holds the space by the post with a defender leaning on her
  circle_work: <><path d="M36 34h9M34 42h9M36 50h9" fill="none" stroke={INK.defend} strokeWidth="2.6" strokeLinecap="round" /><Defender x={57} y={42} r={8} /><path d="M69 26v32" fill="none" stroke={INK.attack} strokeWidth="4" strokeLinecap="round" /><Attacker x={83} y={42} r={10} /><path d="M83 57C82 70 98 72 105 61" style={run} /><Head x={109} y={52} deg={-62} size={10} /></>,
  // one is beaten, the next moves across
  cover_work: <><Defender x={34} y={24} /><Attacker x={14} y={42} /><path d="M25 42h26" style={run} /><Head x={63} y={42} deg={0} size={11} /><Defender x={82} y={14} r={8.5} /><path d="M82 27v5" style={back} /><BackHead x={82} y={44} deg={90} size={11} /><circle cx="82" cy="54" r="8" fill="none" stroke={INK.defend} strokeWidth="1.8" strokeDasharray="3 3" /></>,
  // the attackers cross; the defenders swap
  switching_work: <><path d="M23 21L54 58M23 63L54 26" style={run} /><Head x={61} y={66} deg={50} size={10} /><Head x={61} y={18} deg={-50} size={10} /><Attacker x={16} y={14} /><Attacker x={16} y={70} /><Defender x={80} y={16} r={8} /><Defender x={80} y={68} r={8} /><path d="M80 35v14" style={back} /><BackHead x={80} y={28} deg={-90} size={9} /><BackHead x={80} y={56} deg={90} size={9} /></>,
  // the ball changes hands: turn and go the other way
  transition_work: <><path d="M88 22H40" style={back} /><BackHead x={29} y={22} deg={180} size={12} /><path d="M20 24C4 34 6 56 22 60" fill="none" stroke={INK.line} strokeWidth="2.6" strokeDasharray="4 4" /><Ball x={11} y={42} /><path d="M26 56.500h46v-8l24 12.500-24 12.500v-8H26z" fill={INK.attack} /></>,
  // against the clock
  conditioning: <><circle cx="50" cy="46" r="26" fill={INK.tile} stroke={INK.attack} strokeWidth="4" /><path d="M50 46V20A26 26 0 0 1 72 60z" fill={INK.zone} /><path d="M50 20v-9M43 9h14M70 25l5-5" fill="none" stroke={INK.attack} strokeWidth="4" strokeLinecap="round" /><path d="M50 46L63 54M50 46V30" fill="none" stroke={INK.attack} strokeWidth="3.4" strokeLinecap="round" /></>,
};
export const TrainingIcon = ({ session, style }) => <GoalEnd style={style}>{TRAINING_DRAWINGS[session]}</GoalEnd>;
/* A visit is not on a court: the university's front door. */
export const VisitIcon = ({ style }) => (
  <svg viewBox="-3 -3 126 90" aria-hidden="true" focusable="false" style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 6, background: INK.tile, ...style }}>
    <path d="M14 34L60 10l46 24z" fill={INK.attack} />
    <path d="M22 40v26M41 40v26M79 40v26M98 40v26" stroke={INK.attack} strokeWidth="7" />
    <path d="M51 70V46h18v24z" fill={INK.line} />
    <path d="M10 73h100" stroke={INK.attack} strokeWidth="6" strokeLinecap="round" />
  </svg>
);
