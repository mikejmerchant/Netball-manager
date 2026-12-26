/* NETBALL MANAGER — THE APP.
   Changing anything the player sees? The Help tab must change with it:
   update src/help.js and re-run `npm run help:shots`.
   See docs/HELP_MAINTENANCE.md. */
import React, { useState, useEffect, useRef, useCallback, useMemo, createContext, useContext } from 'react';
import {
  ABSENCE_CATEGORY_LABEL,
  ABSENCE_REASONS,
  ATTACK_STYLES,
  AWARDS,
  AWAY_POST,
  CIRCLE_R,
  CLUB_BLURB,
  CLUB_COLOURS,
  START_LEVELS,
  startingClubNames,
  startingStrengths,
  COURT_L,
  COURT_W,
  DEFAULT_TACTICS,
  DEFENCE_STYLES,
  GA_ROLE_CHOICES,
  gaRoleOf,
  HOME_POST,
  INSTRUCTIONS,
  INSTRUCTION_KEYS,
  LAPSES,
  MORALE_REASONS,
  MORALE_START,
  OPPOSITE,
  POSITIONS,
  preferredPos,
  POSITION_INFO,
  POS_KEY_ATTRS,
  POS_ORDER,
  fatigueOf,
  isAllRounder,
  FATIGUE_CLIFF,
  SAVE_PREFIX,
  SKILL_GROUPS,
  SKILL_INFO,
  THIRD,
  TICK,
  TRAINING,
  TRAINING_KEYS,
  ownFocusFor, reserveSessionFor,
  UNDERSTANDING,
  UNDERSTANDING_KEYS,
  acknowledgeSeasonEnd,
  advanceSeason,
  applyLineup,
  levelForTier,
  buildRecap,
  centrePass,
  changeTactics,
  circleMoment,
  clamp,
  clubById,
  coachNotes,
  completeWeeklyLifecycle,
  createMatch,
  deleteSave,
  exportSave,
  importSave,
  dist,
  divisionName,
  emptyLineup,
  familiarityOf,
  planHabit,
  tacticsKey,
  currentSession,
  sessionBuilds,
  clubPlaybook,
  rememberedPlan,
  whenRemembered,
  handOf,
  HAND_LABEL,
  instructionOutcome,
  instructionLadder,
  briefsForPosition,
  isAvailable,
  leagueTable,
  registrationWindow, standDown, promote, canPromote, tasterSession, inviteFromTaster, squadProblem,
  developmentOf, FIRST_TEAM_MIN, FIRST_TEAM_MAX, DEV_PLACES,
  registeredOf, playUpOptions, callUp, autoCallUps, cancelCallUp,
  devPlacesOf, askForHelper, helperAskBlock,
  lineupProblems,
  lineupValid,
  listSaves,
  log,
  makeLeague,
  makeSave,
  makeSeededRng,
  managedMatchSummary,
  playerClub,
  playerFixture,
  prepareWeeklyLifecycle,
  processDepartures,
  readSave,
  coachOfTheMonth,
  MONTH_LENGTH,
  reviveLeague,
  scoutReport,
  seasonAwards,
  snapshot,
  tacticsLabel,
  tick,
  captainOf, setCaptain, mentorOf, menteeOf, setMentor, personalityWeek,
  positionTalk, positionTalkStatus, reviewPositionTalks, heightBand, heightWord,
  trustWeek, trustSnapshot, managedSquadWeek, trustOnCourt, seasonTrustLines,
  ARRIVAL_LABEL, startFatigue,
  writeSave,
  TACTICS,
  TACTIC_KEYS,
  MAX_SET_PLAYS,
  tacticProgress,
  learnedTactics,
  validatePlaybookSelection,
  rehearseTactic,
  setMatchEngine,
  positionRating,
  CUP_NAME, FAST5_POS, cupWeek, cupThisSeason, cupPickOf, cupCandidates, setCupSlot, setCupPowerPlay,
  clearCupPick, cupLineupFor,
  START_FUND, PRO_DIVISIONS, CONTRACT_SEASONS, DEBT_SEASONS_TO_DROP, money, isPro, proOffer, goPro,
  wageBill, contractOf, forecast, signingTargets, canSign, offerContract, releasePlayer,
} from './engine.js';
import { loadOptions, storeOptions, ENGINE_CHOICES } from './options.js';
import { recordMatch, seasonHonours, seasonTopScorer, leaders } from './records.js';
import KitDesigner from './KitDesigner.jsx';
import PaperPopup, { PressStrip } from './Newspaper.jsx';
import KitScene from './KitScene.jsx';
import AwardPicture from './AwardPicture.jsx';
import EvidenceChart from './EvidenceChart.jsx';
import { weeklyPress, HAUL_GOALS } from './press.js';
import { cleanDesign } from './kitdesign.js';
import { kitOf, matchKits, readable, textOn, baseClubName, kitsClash } from './kits.js';
import { HELP_ENTRIES, HELP_SECTIONS } from './help.js';
import { checkIn, replyToCheckIn, REPLIES, roleReaction, wordWithHer } from './checkin.js';
import {
  allEntries, pinnedLine, setPageText, setClubText, addNote, togglePin, removeNote,
  notebookOf, logEntry, NOTEBOOK_TEXT_MAX, NOTE_LINE_MAX,
} from './notebook.js';
import { quarterObservations } from './observations.js';
import { placeInQuarter, lineupFromPlan } from './matchplan.js';
import { assignFaces, faceOf } from './faces.js';
import { fg, bg, bd, ac, wd, fs, ft, ff, ls, tt, fst, lh, up, prose, ensureGlobalStyles, setReading, loadReading, storeReading, pageType, ensureFont, dyslexic, showFaces, showSkillIcons, palette, TINTS, FONTS } from './theme.js';
import { useDevice, setDevice, cols, pick, isMobile, isCompact } from './device.js';

/* ============================================================
   RENDERING
   ============================================================ */

const SCALE = 18; // px per metre
/* The widest a court view is drawn. The match screen's court column is 310px
   and its panel padding takes 28 of that, so this is the size the manager is
   used to seeing a court at; the replay screen matches it. */
const COURT_VIEW_MAX = 282;

/* What each side wears on the court. A match carries its kits, clash already
   resolved (see kits.js); anything drawn without one falls back to the old
   red and blue. `home` is the manager's side. */
const FALLBACK_KITS = {
  home: { primary: '#E2483D', secondary: '#1A1410' },
  away: { primary: '#2F6FA8', secondary: '#1A1410' },
};
const kitSide = (kits, isHome) => (kits && kits[isHome ? 'home' : 'away']) || FALLBACK_KITS[isHome ? 'home' : 'away'];
/* A side's colour for marks and text on the dark panels. */
const sideColour = (m, side) => readable(kitSide(m && m.kits, side === 'home').primary);

/* One player: a circle in the kit's main colour, ringed in its trim, with the
   bib in whichever of black or white reads on it. */
function KitDot({ cx, cy, kit, pos, r = 9.5 }) {
  return (
    <>
      <circle cx={cx} cy={cy} r={r + 1.6} fill="#1A1410" opacity="0.55" />
      <circle cx={cx} cy={cy} r={r} fill={kit.primary} stroke={kit.secondary} strokeWidth="2.6" />
      <text x={cx} y={cy + 3.3} textAnchor="middle"
            style={{ font: '700 8.5px ui-sans-serif, system-ui', fill: textOn(kit.primary), letterSpacing: '0.2px' }}>
        {pos}
      </text>
    </>
  );
}
const PAD = 16;

export function CourtSVG({ match, showGhosts, highlight, circleFocus }) {
  const W = COURT_W * SCALE + PAD * 2;
  const H = COURT_L * SCALE + PAD * 2;
  const tx = (x) => PAD + x * SCALE;
  // Flip y so the home team attacks the post at the TOP of the screen
  const ty = (y) => PAD + (COURT_L - y) * SCALE;

  const all = match ? [...match.home, ...match.away] : [];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <defs>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#C9A876" />
          <stop offset="50%" stopColor="#BE9A63" />
          <stop offset="100%" stopColor="#B08D57" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width={W} height={H} fill="#8A6A3E" rx="4" />
      <rect x={PAD} y={PAD} width={COURT_W * SCALE} height={COURT_L * SCALE} fill="url(#floor)" />

      {/* Timber grain */}
      {Array.from({ length: 22 }).map((_, i) => (
        <line key={i} x1={PAD + (i * COURT_W * SCALE) / 22} y1={PAD}
              x2={PAD + (i * COURT_W * SCALE) / 22} y2={PAD + COURT_L * SCALE}
              stroke="#00000010" strokeWidth="1" />
      ))}

      {/* Third lines */}
      <line x1={tx(0)} y1={ty(THIRD)} x2={tx(COURT_W)} y2={ty(THIRD)} stroke="#FFFFFF" strokeWidth="2.5" opacity="0.92" />
      <line x1={tx(0)} y1={ty(THIRD * 2)} x2={tx(COURT_W)} y2={ty(THIRD * 2)} stroke="#FFFFFF" strokeWidth="2.5" opacity="0.92" />

      {/* Centre circle */}
      <circle cx={tx(COURT_W / 2)} cy={ty(COURT_L / 2)} r={0.45 * SCALE} fill="none" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.92" />

      {/* Shooting circles (semicircles into court) */}
      <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(COURT_L)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 0 ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(COURT_L)}`}
            fill="none" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.92" />
      <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(0)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 1 ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(0)}`}
            fill="none" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.92" />

      {/* Boundary */}
      <rect x={PAD} y={PAD} width={COURT_W * SCALE} height={COURT_L * SCALE} fill="none" stroke="#FFFFFF" strokeWidth="3" opacity="0.95" />

      {/* Goalposts */}
      <circle cx={tx(HOME_POST.x)} cy={ty(HOME_POST.y)} r={0.38 * SCALE} fill="none" stroke="#F5F0E6" strokeWidth="3" />
      <circle cx={tx(AWAY_POST.x)} cy={ty(AWAY_POST.y)} r={0.38 * SCALE} fill="none" stroke="#F5F0E6" strokeWidth="3" />

      {/* Turnover heat marks */}
      {showGhosts && match && match.stats.turnoverPoints.map((p, i) => (
        <circle key={i} cx={tx(p.x)} cy={ty(p.y)} r="4"
                fill={sideColour(match, p.side)} opacity="0.28" />
      ))}

      {/* Pass line while ball is in flight — drawn from the thrower's CURRENT
          position, so it never appears to originate from empty court */}
      {match && match.flight && (
        <line x1={tx(match.flight.thrower.x)} y1={ty(match.flight.thrower.y)}
              x2={tx(match.ball.x)} y2={ty(match.ball.y)}
              stroke="#FFF8E7" strokeWidth="2" strokeDasharray="4 3" opacity="0.75" />
      )}

      {/* Active circle highlight during a shooting moment */}
      {circleFocus && (() => {
        const post = circleFocus.isHome ? HOME_POST : AWAY_POST;
        const col = sideColour(match, circleFocus.isHome ? 'home' : 'away');
        const up = post.y > COURT_L / 2;
        return (
          <g>
            <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(post.y)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 ${up ? 0 : 1} ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(post.y)} Z`}
                  fill={col} opacity="0.10" />
            <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(post.y)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 ${up ? 0 : 1} ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(post.y)}`}
                  fill="none" stroke={col} strokeWidth="3" opacity="0.75" />
          </g>
        );
      })()}

      {/* Shot in flight */}
      {match && match.shotFlight && (() => {
        const sf = match.shotFlight;
        const p = clamp(sf.t / sf.dur, 0, 1);
        const col = sf.scored ? '#F5D76E' : '#D9A88A';
        return (
          <g>
            <line x1={tx(sf.from.x)} y1={ty(sf.from.y)} x2={tx(match.ball.x)} y2={ty(match.ball.y)}
                  stroke={col} strokeWidth="2" strokeDasharray="3 4" opacity={0.5 * (1 - p * 0.5)} />
            {/* Arc height suggested by a growing halo as the ball rises then falls */}
            <circle cx={tx(match.ball.x)} cy={ty(match.ball.y)}
                    r={5 + Math.sin(p * Math.PI) * 4} fill="none" stroke={col}
                    strokeWidth="1.5" opacity="0.55" />
            <circle cx={tx(match.ball.x)} cy={ty(match.ball.y)} r={4.5}
                    fill="#F5D76E" stroke="#3A2E1A" strokeWidth="1.2" />
          </g>
        );
      })()}

      {/* Players */}
      {all.map((a) => {
        const isHome = a.isHome;
        const kit = kitSide(match.kits, isHome);
        const carrying = match.ballCarrier === a;
        const hl = highlight === a.player.id;
        const sf = match.shotFlight;
        const isShooter = sf && sf.shooter === a;
        const isContester = sf && sf.defender === a;
        return (
          <g key={a.player.id}>
            {carrying && (
              <circle cx={tx(a.x)} cy={ty(a.y)} r={13} fill="none" stroke="#FFE9A8" strokeWidth="2.5" opacity="0.9" />
            )}
            {isShooter && (
              <circle cx={tx(a.x)} cy={ty(a.y)} r={14} fill="none" stroke="#F5D76E" strokeWidth="2" opacity="0.85" />
            )}
            {isContester && (
              <>
                <circle cx={tx(a.x)} cy={ty(a.y)} r={14} fill="none" stroke="#7FD3F0" strokeWidth="2" opacity="0.85" />
                {/* Arms-up marker for the defensive block */}
                <path d={`M ${tx(a.x) - 6} ${ty(a.y) - 12} L ${tx(a.x)} ${ty(a.y) - 18} L ${tx(a.x) + 6} ${ty(a.y) - 12}`}
                      fill="none" stroke="#7FD3F0" strokeWidth="2" opacity="0.9" strokeLinecap="round" />
              </>
            )}
            {hl && (
              <circle cx={tx(a.x)} cy={ty(a.y)} r={16} fill="none" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.7" strokeDasharray="3 3" />
            )}
            <KitDot cx={tx(a.x)} cy={ty(a.y)} kit={kit} pos={a.pos} />
          </g>
        );
      })}

      {/* Ball */}
      {match && !match.celebration && (
        <circle cx={tx(match.ball.x)} cy={ty(match.ball.y)} r={4.5} fill="#F5D76E" stroke="#3A2E1A" strokeWidth="1.2" />
      )}

      {/* Goal celebration */}
      {match && match.celebration && (() => {
        const c = match.celebration;
        const p = clamp(c.t / c.dur, 0, 1);
        const cx = tx(c.at.x), cy = ty(c.at.y);
        const ring = 12 + p * 90;
        const teamCol = sideColour(match, c.isHome ? 'home' : 'away');
        const bannerY = c.isHome ? PAD + 46 : PAD + COURT_L * SCALE - 78;
        return (
          <g>
            {/* Court-wide flash, fading */}
            <rect x={PAD} y={PAD} width={COURT_W * SCALE} height={COURT_L * SCALE}
                  fill={teamCol} opacity={Math.max(0, 0.26 * (1 - p * 1.8))} />
            {/* Expanding rings from the post */}
            <circle cx={cx} cy={cy} r={ring} fill="none" stroke={teamCol}
                    strokeWidth={4 * (1 - p)} opacity={Math.max(0, 1 - p)} />
            <circle cx={cx} cy={cy} r={ring * 0.6} fill="none" stroke="#FFE9A8"
                    strokeWidth={3 * (1 - p)} opacity={Math.max(0, 0.9 - p)} />
            {/* Ball dropping through the ring */}
            <circle cx={cx} cy={cy + Math.min(26, p * 60)} r={5} fill="#F5D76E"
                    stroke="#3A2E1A" strokeWidth="1.2" opacity={Math.max(0, 1 - p * 1.3)} />
            {/* Banner */}
            <g opacity={p < 0.82 ? 1 : Math.max(0, (1 - p) / 0.18)}>
              <rect x={PAD + 8} y={bannerY} width={COURT_W * SCALE - 16} height={54}
                    rx="5" fill="#14100C" opacity="0.88" stroke={teamCol} strokeWidth="2" />
              <text x={PAD + COURT_W * SCALE / 2} y={bannerY + 25} textAnchor="middle"
                    style={{ font: '800 21px ui-sans-serif', fill: teamCol, letterSpacing: '3px' }}>
                {up("GOAL")}
              </text>
              <text x={PAD + COURT_W * SCALE / 2} y={bannerY + 43} textAnchor="middle"
                    style={{ font: '600 11px ui-sans-serif', fill: '#E8DCC6' }}>
                {c.scorer} ({c.pos}) · {c.score.home}–{c.score.away}
              </text>
            </g>
          </g>
        );
      })()}
    </svg>
  );
}

/* ---------- Replay court ----------
   Draws a stored snapshot frame rather than live match state, and can
   overlay the marking lines that explain what went wrong.              */
function ReplayCourt({ frame, showMarking, focusIsHome, kits }) {
  const W = COURT_W * SCALE + PAD * 2;
  const H = COURT_L * SCALE + PAD * 2;
  const tx = (x) => PAD + x * SCALE;
  const ty = (y) => PAD + (COURT_L - y) * SCALE;

  if (!frame) return null;
  const players = frame.players;

  // Marking lines: each defender to the attacker she is responsible for
  const marks = [];
  if (showMarking) {
    for (const d of players) {
      const target = players.find((p) => p.isHome !== d.isHome && p.pos === OPPOSITE[d.pos]);
      if (!target) continue;
      if (d.isHome === focusIsHome) continue; // only show the defending side
      marks.push({ d, target, gap: dist(d, target) });
    }
  }

  const focusPost = focusIsHome ? HOME_POST : AWAY_POST;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }}>
      <rect x="0" y="0" width={W} height={H} fill="#8A6A3E" rx="4" />
      <rect x={PAD} y={PAD} width={COURT_W * SCALE} height={COURT_L * SCALE} fill="#BE9A63" />

      <line x1={tx(0)} y1={ty(THIRD)} x2={tx(COURT_W)} y2={ty(THIRD)} stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
      <line x1={tx(0)} y1={ty(THIRD * 2)} x2={tx(COURT_W)} y2={ty(THIRD * 2)} stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
      <circle cx={tx(COURT_W / 2)} cy={ty(COURT_L / 2)} r={0.45 * SCALE} fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
      <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(COURT_L)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 0 ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(COURT_L)}`}
            fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
      <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(0)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 1 ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(0)}`}
            fill="none" stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
      <rect x={PAD} y={PAD} width={COURT_W * SCALE} height={COURT_L * SCALE} fill="none" stroke="#FFFFFF" strokeWidth="2.5" opacity="0.9" />
      <circle cx={tx(HOME_POST.x)} cy={ty(HOME_POST.y)} r={0.38 * SCALE} fill="none" stroke="#F5F0E6" strokeWidth="2.5" />
      <circle cx={tx(AWAY_POST.x)} cy={ty(AWAY_POST.y)} r={0.38 * SCALE} fill="none" stroke="#F5F0E6" strokeWidth="2.5" />

      {/* Highlight the circle under discussion */}
      <path d={`M ${tx(COURT_W / 2 - CIRCLE_R)} ${ty(focusPost.y)} A ${CIRCLE_R * SCALE} ${CIRCLE_R * SCALE} 0 0 ${focusPost.y > COURT_L / 2 ? 0 : 1} ${tx(COURT_W / 2 + CIRCLE_R)} ${ty(focusPost.y)} Z`}
            fill={readable(kitSide(kits, focusIsHome).primary)} opacity="0.09" />

      {/* Marking lines — long ones drawn in alarm colour */}
      {marks.map((mk, i) => (
        <g key={i}>
          <line x1={tx(mk.d.x)} y1={ty(mk.d.y)} x2={tx(mk.target.x)} y2={ty(mk.target.y)}
                stroke={mk.gap > 3.4 ? '#E5654F' : '#7FA98A'} strokeWidth="1.5"
                strokeDasharray="3 3" opacity={mk.gap > 3.4 ? 0.9 : 0.4} />
          {mk.gap > 3.4 && (
            <text x={(tx(mk.d.x) + tx(mk.target.x)) / 2} y={(ty(mk.d.y) + ty(mk.target.y)) / 2 - 3}
                  textAnchor="middle" style={{ font: '700 9px ui-sans-serif', fill: '#E5654F' }}>
              {mk.gap.toFixed(1)}m
            </text>
          )}
        </g>
      ))}

      {/* Players */}
      {players.map((p) => (
        <g key={p.id}>
          {frame.carrier === p.id && (
            <circle cx={tx(p.x)} cy={ty(p.y)} r={13} fill="none" stroke="#FFE9A8" strokeWidth="2.5" opacity="0.9" />
          )}
          <KitDot cx={tx(p.x)} cy={ty(p.y)} kit={kitSide(kits, p.isHome)} pos={p.pos} />
        </g>
      ))}

      {/* Ball */}
      <circle cx={tx(frame.ball.x)} cy={ty(frame.ball.y)} r={4.5} fill="#F5D76E" stroke="#3A2E1A" strokeWidth="1.2" />
    </svg>
  );
}


/* Live court owns its animation updates. The parent match screen can refresh
   scorecards and logs at a much lower rate without making player movement
   stutter or reconciling the whole application tree on every frame. */
/* ---------- The training animation ----------
   The idealised version of a tactic, drawn by the same court component as a
   match replay because they are the same frames. The manager watches how it
   should look, then watches her own side approximate it in the replay tab; the
   gap between the two is the lesson, which is why this deliberately has no
   separate rendering path of its own. */
function TacticStudy({ rehearsal, frame, setFrame, playing, setPlaying, onClose, kits }) {
  if (!rehearsal) return null;
  const i = Math.min(frame, rehearsal.frames.length - 1);
  const caption = rehearsal.captions[i];
  const panel = {
    background: bg('#1C1712'), border: `1px solid ${bd('#3A3125')}`, borderRadius: 6, padding: 12,
  };
  return (
    <div style={{ ...panel, marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: fs(13), color: fg('#E8DCC6'), letterSpacing: ls('0.5px') }}>
          {rehearsal.name}
        </h2>
        <span style={{ fontSize: fs(9), color: fg('#7A6849'), textTransform: tt('uppercase'), letterSpacing: ls('1px') }}>
          how it should look
        </span>
        <span style={{ flex: 1 }} />
        <button onClick={onClose} style={{
          background: 'transparent', border: `1px solid ${bd('#3E342A')}`, color: fg('#8A7758'),
          borderRadius: 4, fontSize: fs(10), padding: '3px 9px', cursor: 'pointer',
        }}>{up("CLOSE")}</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(200px, 300px) minmax(240px, 1fr)'), gap: 12 }}>
        <div>
          <ReplayCourt frame={rehearsal.frames[i]} showMarking focusIsHome kits={kits} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 8 }}>
            <button onClick={() => { setFrame(0); setPlaying(true); }}
                    style={{
                      background: playing ? bg('#3A2E1C') : 'transparent', border: `1px solid ${bd('#4A3F30')}`,
                      color: fg('#C4B49A'), borderRadius: 4, fontSize: fs(10), padding: '4px 10px', cursor: 'pointer',
                    }}>{up("REPLAY")}</button>
            <input type="range" min="0" max={rehearsal.frames.length - 1} value={i}
                   onChange={(e) => { setPlaying(false); setFrame(Number(e.target.value)); }}
                   style={{ flex: 1, accentColor: ac('#C08A3E') }} />
          </div>
          {caption && (
            <div style={{
              marginTop: 8, padding: '8px 10px', borderRadius: 5, minHeight: 46,
              background: bg('#1E2530'), border: `1px solid ${bd('#3A5068')}`,
              fontSize: fs(11), color: fg('#A8C0D8'), lineHeight: lh(1.45),
            }}>
              {caption}
            </div>
          )}
        </div>

        <div>
          <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 4 }}>
            When to use it
          </div>
          <p style={{ fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.5), margin: '0 0 10px' }}>
            {rehearsal.when}
          </p>
          <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 4 }}>
            How it works
          </div>
          {rehearsal.explain.map((line, k) => (
            <div key={k} style={{ display: 'flex', gap: 7, marginBottom: 7 }}>
              <span style={{ color: fg('#C08A3E'), fontSize: fs(11) }}>→</span>
              <span style={{ fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.5) }}>{line}</span>
            </div>
          ))}
          <div style={{ fontSize: fs(10), color: fg('#6B5B42'), marginTop: 8, lineHeight: lh(1.5) }}>
            {rehearsal.involves.join(', ')} · called by {rehearsal.coordinator} · builds on{' '}
            {UNDERSTANDING[rehearsal.teaches].label.toLowerCase()}
          </div>
          <div style={{ fontSize: fs(10), color: fg('#5C4E39'), marginTop: 6, lineHeight: lh(1.5) }}>
            This is how it looks when it goes perfectly, against a defence that does not cheat. Your team will not look like this. How close they get is what you are coaching.
          </div>
        </div>
      </div>
    </div>
  );
}

function LiveCourt({ frameRef, subscribe, fallbackMatch, showGhosts, highlight, circleFocus }) {
  const [frame, setFrame] = useState(() => frameRef.current);
  useEffect(() => subscribe(setFrame), [subscribe]);
  if (frame) return <ReplayCourt frame={frame} showMarking={false} focusIsHome={circleFocus?.isHome ?? true} kits={fallbackMatch?.kits} />;
  return <CourtSVG match={fallbackMatch} showGhosts={showGhosts} highlight={highlight} circleFocus={circleFocus} />;
}

/* ---------- Tooltip ----------
   Works on hover for a mouse and on tap for a tablet. Positions itself
   away from the edge so it does not run off a narrow screen.          */
/* Where the tooltip card goes, as pure geometry so it can be checked without a
   browser. Given the anchor's rect and the viewport, return a box that is
   always fully on screen: preferred against the anchor's left edge, slid back
   in if that would hang off either side, and flipped above the anchor only when
   there is more room up there. Exported for tests/render.mjs. */
export function placeTooltip(rect, vw, vh, width, gap = 8) {
  const w = Math.min(width, vw - gap * 2);
  const left = Math.max(gap, Math.min(rect.left, vw - w - gap));
  const below = vh - rect.bottom;
  const above = rect.top;
  const up = below < 160 && above > below;
  return {
    w,
    left,
    top: up ? null : rect.bottom + 6,
    bottom: up ? vh - rect.top + 6 : null,
    maxH: Math.max(110, (up ? above : below) - 16),
  };
}

/* How long a card opened by tapping a sortable heading stays up by itself. */
const TAP_TIP_MS = 4000;

function Info({ children, title, body, note, width: classicWidth = 260, block = false, passThrough = false }) {
  // Dyslexia mode: a wider card at reading size, so the text wraps less.
  const width = dyslexic() ? Math.max(classicWidth, 400) : classicWidth;
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState(null);
  const ref = useRef(null);

  /* The card is positioned as `fixed` against measured viewport coordinates
     rather than absolutely inside its anchor. Two reasons. Most of these sit
     inside a panel with `overflowY: auto`, and an absolutely positioned child
     of a scroll container is clipped by it, so a tooltip near a panel edge was
     being cut in half. And a plain left/right flip is not enough on a phone: at
     260px wide on a 360px screen nearly every anchor triggers the flip, which
     only moves the clipping to the other edge. The card is clamped into the
     viewport instead of being chosen between two sides. */
  const place = useCallback(() => {
    if (!ref.current || typeof window === 'undefined') return;
    setBox(placeTooltip(
      ref.current.getBoundingClientRect(),
      window.innerWidth, window.innerHeight, width,
    ));
  }, [width]);

  const show = useCallback(() => { place(); setOpen(true); }, [place]);
  /* How the card was opened: by a mouse pointing at it, or by a tap. A tapped
     card has no "mouse leaves" to close it, so it closes on the next tap
     anywhere else, on scrolling, or by itself after a while. Without this, on
     a phone a tapped heading's card stayed open for good, covering the
     headings beside it. */
  const byTouch = useRef(false);

  // Scrolling or resizing while it is open would strand the card, since it no
  // longer travels with its anchor. A card opened by a tap just closes.
  useEffect(() => {
    if (!open) return undefined;
    const reposition = () => { if (byTouch.current) setOpen(false); else place(); };
    const outside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    document.addEventListener('pointerdown', outside, true);
    /* A tap on a sortable heading is mostly about sorting: let that card go
       on its own. Dyslexia mode keeps its Close button and its time to read. */
    const timer = byTouch.current && passThrough && !dyslexic()
      ? setTimeout(() => setOpen(false), TAP_TIP_MS) : null;
    return () => {
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
      document.removeEventListener('pointerdown', outside, true);
      if (timer) clearTimeout(timer);
    };
  }, [open, place, passThrough]);

  return (
    <span
      ref={ref}
      /* Hover only for a real mouse. A touch screen fakes mouseenter on a
         tap, which opened the card with nothing to close it again. */
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') { byTouch.current = false; show(); } }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setOpen(false); }}
      onPointerDown={(e) => { byTouch.current = e.pointerType !== 'mouse'; }}
      /* passThrough: the tap still reaches whatever the label sits in (a
         sortable heading, a layout button) and shows the card too. A second
         tap on the same label hides it again. */
      onClick={(e) => {
        if (!passThrough) e.stopPropagation();
        if (byTouch.current || !passThrough) { open ? setOpen(false) : show(); return; }
        show();
      }}
      className={dyslexic() ? 'dx-info' : undefined}
      style={{ position: 'relative', display: block ? 'block' : dyslexic() ? 'inline-flex' : 'inline-block', alignItems: 'center', cursor: 'help' }}
    >
      {children}
      {dyslexic() && <span aria-hidden="true" className="dx-mark" style={{ marginLeft: 4, fontSize: '0.85em', color: ac('#C08A3E'), fontWeight: 700 }}>ⓘ</span>}
      {open && box && (
        <span
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: box.left,
            ...(box.top !== null ? { top: box.top } : { bottom: box.bottom }),
            width: box.w,
            maxHeight: box.maxH,
            overflowY: 'auto',
            zIndex: 60,
            background: bg('#0E0B08'),
            border: `1px solid ${bd('#6B5325')}`,
            borderRadius: 6,
            padding: '10px 12px',
            boxShadow: '0 6px 22px rgba(0,0,0,0.6)',
            textAlign: 'left',
            whiteSpace: 'normal',
            // Not inherited from whatever it sits in (a table heading is in capitals).
            textTransform: tt('none'),
            letterSpacing: ls('normal'),
            fontWeight: 400,
            pointerEvents: 'auto',
          }}
        >
          <span style={{
            display: 'block', font: ft('700 11px ui-sans-serif'), letterSpacing: ls('0.6px'),
            color: fg('#E3C98A'), textTransform: tt('uppercase'), marginBottom: 5,
          }}>
            {title}
          </span>
          <span style={{ display: 'block', fontSize: fs(11.5), lineHeight: lh(1.5), color: fg('#D6C8AE'), fontWeight: 400 }}>
            {prose(body)}
          </span>
          {note && (
            <span style={{
              display: 'block', fontSize: fs(11), lineHeight: lh(1.5), color: fg('#9FBF9F'),
              marginTop: 6, paddingTop: 6, borderTop: `1px solid ${bd('#2E2519')}`, fontWeight: 400,
            }}>
              {prose(note)}
            </span>
          )}
          {dyslexic() && (
            <button onClick={(e) => { e.stopPropagation(); setOpen(false); }}
                    style={{ display: 'block', marginTop: 10, padding: '6px 12px', borderRadius: 5, cursor: 'pointer',
                             font: 'inherit', fontWeight: 700, background: bg('#2A2319'), color: fg('#C4B49A'),
                             border: `1px solid ${bd('#4A3F30')}` }}>
              Close
            </button>
          )}
        </span>
      )}
    </span>
  );
}

/* ---------- UI helpers ---------- */

const COMMENTARY_COLOUR = {
  goal: '#7FD3A0', miss: '#8FC7E8', turnover: '#E5A99B', rebound: '#8FC7E8',
  whistle: '#D9C48A', hooter: '#E3C98A', ritual: '#A8977A', run: '#E8C87A', potm: '#F0D78C',
  arrival: '#E3C98A',
};

const pct = (a, b) => (b > 0 ? `${Math.round((100 * a) / b)}%` : '—');

/* THE NUMBERS NETBALL PEOPLE FOLLOW, live. Shooting by shooter, centre pass
   to goal, goals from turnovers, gains (intercepts and rebounds won),
   turnovers and penalties conceded. */
function MatchStats({ m, S }) {
  const H = m.stats.home || {};
  const A = m.stats.away || {};
  const n = (v) => v || 0;
  const rows = [
    ['Goals / attempts', `${n(H.goals)}/${n(H.shots)}`, `${n(A.goals)}/${n(A.shots)}`,
      'Shots that went in, out of all shots taken.'],
    ['Shooting', pct(H.goals, H.shots), pct(A.goals, A.shots), null],
    ['Centre pass to goal', `${pct(H.cpGoals, H.cp)}`, `${pct(A.cpGoals, A.cp)}`,
      'Of the attacks that started from your own centre pass, how many ended in a goal.'],
    ['Goals from turnovers', `${n(H.gainGoals)}`, `${n(A.gainGoals)}`,
      'Goals scored after winning the ball back, not from a centre pass.'],
    ['Gains', `${n(H.intercepts) + n(H.rebounds)}`, `${n(A.intercepts) + n(A.rebounds)}`,
      'Times the defence won the ball: interceptions plus rebounds at their own end.'],
    ['Intercepts', `${n(H.intercepts)}`, `${n(A.intercepts)}`, null],
    ['Rebounds', `${n(H.rebounds)}`, `${n(A.rebounds)}`, null],
    ['Turnovers', `${n(H.turnovers)}`, `${n(A.turnovers)}`, 'Times the ball was lost without a shot.'],
    ['Penalties', `${n(H.penalties)}`, `${n(A.penalties)}`,
      'Penalties given against the team: holding the ball too long, stepping, contact and offside.'],
  ];

  /* Everyone who has taken a shot, by side, best first. */
  const shooters = (side) => {
    const team = side === 'home' ? m.homeTeam : m.awayTeam;
    const byId = new Map(team.players.map((p) => [p.id, p]));
    return Object.values((m.participation && m.participation[side]) || {})
      .filter((e) => e.stats && e.stats.shots > 0)
      .map((e) => {
        /* Only GS and GA may shoot, so label her by whichever of those she
           played most, even if the AI rotated her through other bibs. */
        const pos = Object.keys(e.positions).filter((p) => p === 'GS' || p === 'GA')
          .sort((a, b) => e.positions[b] - e.positions[a])[0] || 'GS';
        return { id: e.playerId, name: byId.get(e.playerId)?.name || '—', pos, g: e.stats.goals, s: e.stats.shots };
      })
      .sort((a, b) => b.g - a.g || b.s - a.s);
  };

  return (
    <div style={S.panel}>
      <h2 style={S.h}>Match stats</h2>
      <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
        <thead>
          <tr style={{ fontSize: fs(9), letterSpacing: ls('0.8px'), textTransform: tt('uppercase') }}>
            <th style={{ textAlign: 'left', color: fg('#7A6849'), fontWeight: 400 }} />
            <th style={{ textAlign: 'right', color: ac(sideColour(m, 'home')), fontWeight: 700, width: wd(64) }}>Us</th>
            <th style={{ textAlign: 'right', color: ac(sideColour(m, 'away')), fontWeight: 700, width: wd(64) }}>Them</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, h, a, tip]) => (
            <tr key={label} style={{ borderBottom: `1px solid ${bd('#2A241C')}` }}>
              <td style={{ padding: '3px 0', color: fg('#8A7758') }} title={tip || undefined}>{label}</td>
              <td style={{ textAlign: 'right', color: fg('#E8DCC6') }}>{h}</td>
              <td style={{ textAlign: 'right', color: fg('#E8DCC6') }}>{a}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 9 }}>
        {['home', 'away'].map((side) => (
          <div key={side}>
            <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), textTransform: tt('uppercase'), color: ac(sideColour(m, side)), marginBottom: 3 }}>
              {side === 'home' ? 'Our shooters' : 'Their shooters'}
            </div>
            {shooters(side).length === 0 ? (
              <div style={{ fontSize: fs(10), color: fg('#6B5B42'), fontStyle: fst('italic') }}>No shots yet</div>
            ) : shooters(side).map((x) => (
              <div key={x.name} style={{ fontSize: fs(10.5), color: fg('#C4B49A'), display: 'flex', gap: 5 }}>
                <span style={{ color: fg('#7A6849'), width: wd(18) }}>{x.pos}</span>
                <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><Face p={x} />{x.name}</span>
                <span style={{ color: fg('#E8DCC6') }}>{x.g}/{x.s}</span>
                <span style={{ color: fg('#7A6849'), width: wd(30), textAlign: 'right' }}>{pct(x.g, x.s)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
function fmtClock(s) {
  const mm = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

function attrColour(v) {
  if (v >= 15) return ac('#4E9B6A');
  if (v >= 11) return ac('#B99A3E');
  if (v >= 7) return ac('#C67C3E');
  return ac('#B44A3E');
}

/* ENERGY, shown as a plain reading rather than a verdict. The manager decides
   whether a WD on 38% energy matters more than the drop in quality to her
   replacement — that judgement is the game, so no "REST HER" label.

   THE MODEL KEEPS FATIGUE; ONLY THE DISPLAY INVERTS. The engine works in
   fatigue throughout — 0 fresh, 1 spent — and `fatigueOf` returns that. The
   inversion lives here and nowhere else, so there is exactly one place where
   the polarity can be wrong. The pip therefore still takes `fatigue` as its
   prop: a call site cannot pass the wrong direction by accident, because it
   passes what the engine gave it.

   This also puts the pip the same way round as the squad table's Cond column,
   which already reads higher-is-better. */
function energyColour(energy) {
  if (energy <= 1 - FATIGUE_CLIFF) return ac('#B44A3E');  // past the cliff: falling apart
  if (energy <= 0.55) return ac('#C67C3E');
  if (energy <= 0.78) return ac('#B99A3E');
  return ac('#4E9B6A');
}

/* Energy for the line-up screen, before or during a match. Before the first
   whistle there is no match yet, so the reading is what she will start on:
   the fatigue carried in from the week (`startFatigue`, the same figure the
   match itself is seeded with). Once the match is running, the live value. */
function lineupFatigue(m, avail, id) {
  if (m) return fatigueOf(m, id, true);
  const av = avail && avail[id];
  return av ? startFatigue(av.condition) : 0;
}

export function EnergyPip({ fatigue, showPct = true }) {
  const pct = Math.round((1 - fatigue) * 100);
  const col = energyColour(1 - fatigue);
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span style={{
        width: 26, height: 4, borderRadius: 2, background: bg('#2A2219'),
        overflow: 'hidden', display: 'inline-block',
      }}>
        <span style={{
          display: 'block', width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', background: ac(col),
        }} />
      </span>
      {showPct && (
        <span style={{ fontSize: fs(9), color: ac(col), fontWeight: 700, width: wd(24), textAlign: 'right' }}>
          {pct}%
        </span>
      )}
    </span>
  );
}

/* DYSLEXIA MODE: a picture for every skill, so a reader can find Shooting
   by its target without reading every heading. Each one is different from
   the others, and they appear everywhere the skill is named in this mode. */
const SKILL_EMOJI = {
  shooting: '🎯', leading: '🙋', holding: '💪', driving: '🚀', accuracy: '👌', vision: '👀',
  feed: '🍽️', marking: '🧲', intercepting: '✂️', rebounding: '🦘', speed: '⚡', stamina: '🔋',
};
const skillIcon = (k) => (showSkillIcons() ? SKILL_EMOJI[k] || null : null);

/* Which training sessions build a skill, most first, so every skill says
   how to train it (no session's name has to be guessed: "speed" lives in
   Speed, footwork and leading, and a little in Conditioning). */
const MAIN_WEIGHT = 0.6;
function trainedIn(k) {
  const rows = TRAINING_KEYS.filter((t) => TRAINING[t].skills && TRAINING[t].skills[k])
    .map((t) => ({ label: TRAINING[t].label, w: TRAINING[t].skills[k] }))
    .sort((a, b) => b.w - a.w);
  if (!rows.length) return '';
  return `Trained in: ${rows.map((r) => (r.w >= MAIN_WEIGHT ? r.label : `${r.label} (a little)`)).join(', ')}.`;
}
/* A session's skills, most first, as words: "Speed, Driving, Leading (a little)". */
function sessionSkills(id) {
  const sk = TRAINING[id] && TRAINING[id].skills;
  if (!sk) return [];
  return Object.entries(sk).sort((a, b) => b[1] - a[1]).map(([k, w]) => ({ k, label: SKILL_INFO[k] ? SKILL_INFO[k].label : k, main: w >= MAIN_WEIGHT }));
}
const sessionOption = (id) => {
  const sk = sessionSkills(id);
  return sk.length ? `${TRAINING[id].label} (${sk.map((x) => x.label.toLowerCase()).join(', ')})` : TRAINING[id].label;
};

/* DYSLEXIA MODE: "Hope R", not "Hope Rayner": less to read in every list.
   If two girls in `among` would both come out as "Hope R", both keep their
   full names so they can still be told apart. */
/* DYSLEXIA MODE: her face (faces.js), before her name. The manager's club
   comes from `you` or, on screens that are not passed it, from ClubCtx.
   Girls from other clubs have no face, so this draws nothing for them. */
const ClubCtx = createContext(null);
function Face({ you, p }) {
  const ctx = useContext(ClubCtx);
  const f = showFaces() ? faceOf(you || ctx, p) : '';
  return f ? <span aria-hidden="true" style={{ fontSize: '1.3em', marginRight: 6, lineHeight: 1 }}>{f}</span> : null;
}

/* DYSLEXIA MODE: a line of text (match commentary) with each of the
   manager's girls' faces put before her name wherever it appears. */
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function WithFaces({ text }) {
  const club = useContext(ClubCtx);
  if (!showFaces() || !club || !club.faces || typeof text !== 'string') return text;
  const members = [...club.team.players, ...(club.development || [])].filter((p) => club.faces[p.id]);
  if (!members.length) return text;
  const byName = new Map(members.map((p) => [p.name, club.faces[p.id]]));
  const re = new RegExp(`(${[...byName.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|')})`, 'g');
  return text.split(re).map((bit, i) => (byName.has(bit)
    ? <React.Fragment key={i}><span aria-hidden="true" style={{ fontSize: '1.2em', marginRight: 4 }}>{byName.get(bit)}</span>{bit}</React.Fragment>
    : bit));
}

function shortName(name, among) {
  if (!dyslexic() || !name) return name;
  const cut = (n) => {
    const parts = n.trim().split(/\s+/);
    return parts.length < 2 ? n : `${parts.slice(0, -1).join(' ')} ${parts[parts.length - 1][0]}`;
  };
  const s = cut(name);
  if (among && among.some((o) => o && o !== name && cut(o) === s)) return name;
  return s;
}

/* DYSLEXIA MODE: a number in a table cell drawn as a heat-map bar. The
   whole cell is tinted in the colour of its score and a solid bar fills it
   from the left, so neighbouring cells sit edge to edge and a column reads
   at a glance. Six steps from burnt orange (low) through gold to deep blue
   (high): far enough apart to tell neighbours apart, and orange against
   blue stays clear for colour-blind readers. The number is always shown.
   `max` is 20 for skills and 100 for mood and condition. */
const HEAT = [
  [6, '#B35806'], [8, '#E08214'], [10, '#F2B630'], [12, '#7FB8DA'], [14, '#3A84C2'], [Infinity, '#1B4F8F'],
];
const heatColour = (v, max = 20) => { const x = (v * 20) / max; return HEAT.find(([top]) => x <= top)[1]; };
/* The cell holding a MeterCell gives it the whole space: no padding. */
const METER_TD = { padding: 0, height: 1 };
function MeterCell({ value, max = 20 }) {
  const v = Math.round(value || 0);
  const col = heatColour(v, max);
  return (
    <span style={{ display: 'flex', alignItems: 'stretch', minWidth: 74, height: '100%', minHeight: 34, background: `${col}38` }}>
      <span style={{ flex: '0 0 auto', minWidth: wd(26), padding: '0 5px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
                     color: fg('#E8DCC6'), fontWeight: 700 }}>{v}</span>
      <span aria-hidden="true" style={{ flex: 1, display: 'flex' }}>
        <span style={{ width: `${Math.max(0, Math.min(1, v / max)) * 100}%`, background: col }} />
      </span>
    </span>
  );
}

function Bar({ value }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <div style={{ flex: 1, height: dyslexic() ? 14 : 5, background: dyslexic() ? `${heatColour(value)}38` : bg('#2A241E'), borderRadius: 2, overflow: 'hidden' }}>
        <div style={{ width: `${(value / 20) * 100}%`, height: '100%', background: dyslexic() ? heatColour(value) : ac(attrColour(value)) }} />
      </div>
      <span style={{ width: wd(16), textAlign: 'right', fontSize: fs(11), color: dyslexic() ? fg('#E8DCC6') : ac(attrColour(value)), fontWeight: 700 }}>{value}</span>
    </div>
  );
}

/* ============================================================
   APP
   ============================================================ */


/* ---------- Help: a dictionary of the game ----------
   How to play, never how the game works underneath, and never what a good
   manager would do. Content and screenshots: help.js and public/help/.

   The screenshots are generated from this app by
   tools/help-screenshots/capture.mjs, which finds each panel by its heading
   text. If you rename a heading or change a screen, re-run
   `npm run help:shots` and update src/help.js. See docs/HELP_MAINTENANCE.md. */
function HelpTab({ S }) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('topics');   // 'topics' | 'az'
  const [openId, setOpenId] = useState('basics');
  const byId = useMemo(() => new Map(HELP_ENTRIES.map((e) => [e.id, e])), []);
  const q = query.trim().toLowerCase();
  const matches = HELP_ENTRIES.filter((e) => !q
    || e.term.toLowerCase().includes(q)
    || e.text.some((t) => t.toLowerCase().includes(q)));
  const entry = byId.get(openId) || HELP_ENTRIES[0];

  const groups = mode === 'az'
    ? [...matches].sort((a, b) => a.term.localeCompare(b.term)).reduce((acc, e) => {
        const L = e.term[0].toUpperCase();
        (acc[L] = acc[L] || []).push(e);
        return acc;
      }, {})
    : HELP_SECTIONS.reduce((acc, sec) => {
        const list = matches.filter((e) => e.section === sec);
        if (list.length) acc[sec] = list;
        return acc;
      }, {});

  const itemStyle = (on) => ({
    display: 'block', width: '100%', textAlign: 'left', padding: '5px 8px', marginBottom: 2,
    fontSize: fs(11.5), borderRadius: 4, cursor: 'pointer',
    background: on ? bg('#33291A') : 'transparent', color: on ? fg('#F5E9D4') : fg('#C4B49A'),
    border: `1px solid ${on ? bd('#C08A3E') : 'transparent'}`,
  });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(220px, 280px) minmax(280px, 1fr)'), gap: 12 }}>
      <div style={{ ...S.panel, maxHeight: 760, overflowY: 'auto' }}>
        <h2 style={S.h}>Help</h2>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…"
               aria-label="Search the help"
               style={{
                 width: '100%', boxSizing: 'border-box', marginBottom: 8, padding: '6px 8px', fontSize: fs(12),
                 background: bg('#1E1811'), color: fg('#F0E7D8'), border: `1px solid ${bd('#3A3125')}`, borderRadius: 4,
               }} />
        <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
          <button onClick={() => setMode('topics')} style={{ ...S.btn(mode === 'topics'), padding: '4px 9px', fontSize: fs(10) }}>{up("BY TOPIC")}</button>
          <button onClick={() => setMode('az')} style={{ ...S.btn(mode === 'az'), padding: '4px 9px', fontSize: fs(10) }}>A–Z</button>
        </div>
        {matches.length === 0 && (
          <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic') }}>Nothing matches “{query}”.</div>
        )}
        {Object.entries(groups).map(([head, list]) => (
          <div key={head} style={{ marginBottom: 8 }}>
            <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#C08A3E'), textTransform: tt('uppercase'), margin: '4px 0 3px' }}>
              {head}
            </div>
            {list.map((e) => (
              <button key={e.id} onClick={() => setOpenId(e.id)} style={itemStyle(e.id === entry.id)}>{e.term}</button>
            ))}
          </div>
        ))}
      </div>

      <div style={S.panel}>
        <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#8A7758'), textTransform: tt('uppercase'), marginBottom: 4 }}>
          {entry.section}
        </div>
        <h2 style={{ ...S.h, fontSize: fs(16), color: fg('#F5E9D4'), letterSpacing: ls('0.5px'), textTransform: tt('none'), marginBottom: 12 }}>
          {entry.term}
        </h2>
        {entry.text.map((t, i) => (
          <p key={i} style={{ fontSize: fs(12.5), color: fg('#D8CBB4'), lineHeight: lh(1.6), margin: '0 0 9px', maxWidth: dyslexic() ? '65ch' : 680 }}>{prose(t)}</p>
        ))}
        {entry.card === 'evidence' && <EvidenceChart />}
        {entry.image && (
          <figure style={{ margin: '14px 0 6px' }}>
            <img src={`/help/${entry.image}.webp`} alt={entry.caption || entry.term} loading="lazy"
                 style={{ display: 'block', maxWidth: '100%', maxHeight: 520, borderRadius: 6, border: `1px solid ${bd('#3A3125')}` }} />
            {entry.caption && (
              <figcaption style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginTop: 5 }}>{prose(entry.caption)}</figcaption>
            )}
          </figure>
        )}
        {entry.see && entry.see.length > 0 && (
          <div style={{ marginTop: 14, paddingTop: 10, borderTop: `1px solid ${bd('#2C251C')}` }}>
            <span style={{ fontSize: fs(10), color: fg('#7A6849'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginRight: 8 }}>See also</span>
            {entry.see.map((id) => byId.get(id) && (
              <button key={id} onClick={() => setOpenId(id)}
                      style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10.5), margin: '0 5px 5px 0' }}>
                {byId.get(id).term}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Squads: first team, development group, taster session ----------
   Moves are made only in a registration window: pre-season (week 1) and
   halfway through. The coach sees who is in which group, how each girl seems,
   and what she noticed at the taster session. Nothing here reveals a girl's
   potential or her outlook: those show only in how she reacts, in the news. */
const SQUAD_LAYOUT_KEY = 'netball-manager:squadLayout';
const SQUAD_LAYOUTS = [
  { id: 'overview', label: 'Overview', note: 'Everything at once', dx: false,
    tip: 'The Squads panel, the squad table and one player’s details, all on one screen.' },
  { id: 'squads', label: 'Squads', note: 'First team, reserves and open trials',
    tip: 'The first team, the reserves and this week’s open trials, across the whole screen. Each first-team player shows her height, position and main skills.' },
  { id: 'players', label: 'Players', note: 'The full squad table',
    tip: 'The squad table across the whole screen, so every column fits. Tap a player to open her in the Player layout.' },
  { id: 'player', label: 'Player', note: 'One player in detail',
    tip: 'One player’s details, shown large. Everyone at the club is listed beside them, including the reserves. Tap a name to see her.' },
  { id: 'stars', label: 'Stars', note: 'Every player as a star, to compare at a glance',
    tip: 'Every player as a star diagram: the further a point reaches, the better she is at it. Choose a skill area to compare, and the best come first.' },
  { id: 'club', label: 'Whole club', note: 'Every characteristic, first team and reserves',
    tip: 'One wide table of every player at the club, first team and reserves: all twelve skills, understanding, habits, mood, condition and this season’s numbers. On a small screen it scrolls sideways.' },
];

/* The tabs' names and icons in dyslexia mode. */
const TAB_NAME = {
  news: 'News', squad: 'Squad', training: 'Training', lineup: 'Line-up', match: 'Match', recap: 'Week review', notebook: 'Notebook',
  league: 'League', season: 'Season', record: 'Record', replays: 'Replays', club: 'Club', help: 'Help',
  cup: 'Fast5 Cup', finances: 'Finances',
};
/* A match decided by this many goals or fewer (a draw included) counts as
   close: the Week review shows the team worn out rather than celebrating or
   beaten. */
const CLOSE_MATCH = 3;

const TAB_ICON = {
  news: '🗞️', squad: '👥', training: '🏃', lineup: '📋', match: '🏐', recap: '📰', notebook: '📓',
  league: '🏆', season: '📅', record: '📖', replays: '🔁', club: '🏠', help: '❓',
  cup: '🏅', finances: '💷',
};

/* ============================================================
   DYSLEXIA-MODE BUILDING BLOCKS

   Steps: a busy screen shown one section at a time. A numbered row of the
   steps, the current section, and Back / Next. Steps are read in order: a
   step's button opens once the steps before it have been shown, and "Show
   all on one page" (every section in order, for the long view) once all of
   them have. The caller gives Steps a `key`
   that changes when the content does (a new week, another player), so it
   starts again at step 1.

   GroupedTable: a wide table shown one group of columns at a time, with the
   columns named in full words rather than two-letter abbreviations.

   Both are used only in dyslexia-friendly mode; the classic screens keep
   their single pages.
   ============================================================ */
function Steps({ steps, S, finish = null, ordered = true }) {
  const live = steps.filter(Boolean);
  const [at, setAt] = useState(0);
  /* ordered: the steps are read in turn. A step can be reached once every
     step before it has been shown, and the long view and the finishing
     button (`finish`) come only after the last. A reader in a hurry
     otherwise skipped straight past whole sections (dyslexia log, V9).
     Reference pages, such as a player's details, pass ordered={false}. */
  const [seen, setSeen] = useState(0);
  const [all, setAll] = useState(false);
  const top = useRef(null);
  const cur = Math.min(at, live.length - 1);
  const open = (k) => !ordered || k <= seen;
  const allSeen = !ordered || seen >= live.length - 1;
  const go = (k) => {
    if (!open(k) && k !== cur + 1) return;
    setAt(k);
    setSeen((n) => Math.max(n, k));
    setAll(false);
    const el = top.current;
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' });
  };
  if (!live.length) return null;
  const linkBtn = {
    background: 'transparent', border: 'none', cursor: 'pointer', padding: '6px 4px',
    color: ac('#C9A34E'), textDecoration: 'none', fontWeight: 700, fontSize: fs(11),
  };
  return (
    <div ref={top} style={{ maxWidth: 860 }}>
      <nav aria-label="Steps" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 12 }}>
        {live.map((s, k) => (
          <button key={s.id} onClick={() => go(k)} aria-current={!all && k === cur ? 'step' : undefined}
                  disabled={!open(k)} title={open(k) ? undefined : 'Read the steps before this one first'}
                  style={{ ...S.btn(!all && k === cur), padding: '7px 11px', fontSize: fs(11),
                           ...(open(k) ? {} : { opacity: 0.45, cursor: 'not-allowed' }) }}>
            <span aria-hidden="true" style={{ fontWeight: 800, marginRight: 6 }}>{(ordered ? k <= seen && k !== cur : k < cur) && !all ? '✓' : k + 1}</span>
            {s.title}
          </button>
        ))}
        {allSeen && (
          <button onClick={() => setAll((a) => !a)} style={linkBtn}>
            {all ? 'One step at a time' : 'Show all on one page'}
          </button>
        )}
      </nav>
      {all ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {live.map((s) => <section key={s.id} aria-label={s.title}>{s.body}</section>)}
          {finish}
        </div>
      ) : (
        <>
          <section aria-label={live[cur].title}>{live[cur].body}</section>
          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            {cur > 0 && (
              <button onClick={() => go(cur - 1)} style={{ ...S.btn(false), padding: '10px 14px', fontSize: fs(12) }}>
                ← Back
              </button>
            )}
            <span style={{ flex: 1 }} />
            {cur < live.length - 1 ? (
              <button onClick={() => go(cur + 1)} style={{ ...S.btn(true), padding: '10px 16px', fontSize: fs(12) }}>
                Next: {live[cur + 1].title} →
              </button>
            ) : finish}
          </div>
        </>
      )}
    </div>
  );
}

/* groups: [{ id, label, set?, title?, intro?, cols: [{ key, label, tip, note, extra?, cell(row), style(row) }] }]
   set:    optional heading the group's button sits under, so the buttons can
           be offered in rows (By position / Other views).
   first:  on a group, the one shown to begin with (else the first).
   intro:  optional line shown above the table while the group is chosen.
   extra:  a column shown after a divider, as "also worth a look".
   first:  { label, cell(row) } — the column every group shows (the name).
   sort:   optional { key, toggle(key) } to make headings sort the rows. */
function GroupedTable({ groups, rows, rowKey, first, onRowClick, rowStyle, sort, S }) {
  const [gid, setGid] = useState((groups.find((g) => g.first) || groups[0]).id);
  const group = groups.find((g) => g.id === gid) || groups[0];
  const th = (active) => ({
    padding: '8px 8px', fontSize: fs(10), fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap',
    color: active ? fg('#E3C98A') : fg('#8A7758'), cursor: sort ? 'pointer' : 'default',
    borderBottom: `2px solid ${active ? bd('#C08A3E') : bd('#2C251C')}`,
  });
  const td = { padding: '8px 8px', textAlign: 'right' };
  return (
    <div>
      {[...new Set(groups.map((g) => g.set || ''))].map((set) => (
        <div key={set} role="group" aria-label={set || 'Columns'} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8, alignItems: 'center' }}>
          <span style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginRight: 2, minWidth: set ? wd(92) : undefined }}>{set ? `${set}:` : 'Show:'}</span>
          {groups.filter((g) => (g.set || '') === set).map((g) => (
            <button key={g.id} onClick={() => setGid(g.id)} aria-pressed={g.id === group.id} title={g.title}
                    style={{ ...S.btn(g.id === group.id), padding: '6px 11px', fontSize: fs(11) }}>
              {g.label}
            </button>
          ))}
        </div>
      ))}
      {group.intro && (
        <p style={{ fontSize: fs(11), color: fg('#B39B78'), margin: '4px 0 8px', lineHeight: lh(1.5) }}>
          {group.title && <strong style={{ color: fg('#E8DCC6') }}>{group.title}. </strong>}{group.intro}
        </p>
      )}
      <div style={{ overflowX: 'auto' }}>
        <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
          <thead>
            <tr>
              <th style={{ ...th(sort && sort.key === 'name'), textAlign: 'left' }}
                  onClick={sort ? () => sort.toggle('name') : undefined}>{first.label}</th>
              {group.cols.map((c) => (
                <th key={c.key} style={{ ...th(sort && sort.key === c.key), ...(c.extra || c.key === 'height' ? { borderLeft: `1px solid ${bd('#2C251C')}` } : {}) }}
                    onClick={sort && c.sortable !== false ? () => sort.toggle(c.key) : undefined}>
                  {c.icon && <span aria-hidden="true" style={{ display: 'block', fontSize: '1.6em', lineHeight: 1.2, marginBottom: 2 }}>{c.icon}</span>}
                  {c.tip ? (
                    <Info title={c.label} body={c.tip} note={c.note} passThrough width={300}>
                      <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{c.label}</span>
                    </Info>
                  ) : c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined}
                  style={{ borderTop: `1px solid ${bd('#2C251C')}`, cursor: onRowClick ? 'pointer' : 'default', ...(rowStyle ? rowStyle(r) : {}) }}>
                <td style={{ ...td, textAlign: 'left', color: fg('#E8DCC6') }}>{first.cell(r)}</td>
                {group.cols.map((c) => (
                  <td key={c.key} style={{ ...td, ...(c.extra || c.key === 'height' ? { borderLeft: `1px solid ${bd('#2C251C')}` } : {}), ...(c.style ? c.style(r) : {}) }}>{c.cell(r)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table></div>
      </div>
    </div>
  );
}

/* The average of the skills a position uses most (POS_KEY_ATTRS), the same
   figure the squad lists show after her position. */
function posKeyAvg(p, pos) {
  const keys = POS_KEY_ATTRS[pos] || [];
  return keys.length ? Math.round(keys.reduce((a, k) => a + (p.attr[k] || 0), 0) / keys.length) : 0;
}

/* The squad table for dyslexia mode, with the headings in full words. Tap a
   heading to sort; tap a row to see that player.

   Two ways to slice it. BY POSITION: what a coach looking for a WA or a GD
   needs side by side. The skill types cut across the positions (a WA wants
   leading and feeding from Attacking, vision from Passing, and the legs from
   Physical; a GD wants marking and intercepting without the shooting), so
   picking one from the type groups meant flicking between four views. Each
   position view shows the skills that position uses most, then what else
   the area of court asks: speed and stamina in the centre third, where the
   running is, height in the circles. "Suits" is the average of the skills
   it uses most, so the table can be sorted by how well each girl fits.
   OTHER VIEWS: her details, and every skill grouped by type as before. */
const POS_TABLE_EXTRA = {
  GS: ['leading', 'height'],
  GA: ['speed', 'stamina'],
  WA: ['speed', 'stamina'],
  C:  ['feed', 'speed'],
  WD: ['vision', 'stamina'],
  GD: ['speed', 'stamina', 'height'],
  GK: ['holding', 'height'],
};
const POS_TABLE_NOTE = {
  GS: 'Shoots, and stays strong under the post.',
  GA: 'Shoots, and feeds from the edge of the circle. She runs further than the GS.',
  WA: 'Gets free in the centre third and feeds the circle. Lots of running.',
  C:  'Plays everywhere except the circles, so she runs the most of anybody. Stamina matters most here.',
  WD: 'Marks the WA all over the centre third. Speed and stamina matter.',
  GD: 'Marks the GA, in the circle and out of it: defending, rebounding, and running.',
  GK: 'Guards the post: marking, rebounding and height.',
};
function SquadTable({ rows, you, selected, onPick, sort, S }) {
  const morale = (p) => { const mor = you.morale && you.morale[p.id]; return mor ? Math.round(mor.value) : MORALE_START; };
  const skill = (k) => {
    const info = SKILL_INFO[k];
    return {
      key: k, label: info.label, icon: skillIcon(k), tip: `${info.short}. ${info.text}`, note: `${info.matters} Matters most for: ${info.key.join(', ')}. ${trainedIn(k)}`,
      cell: (p) => <MeterCell value={p.attr[k]} />, style: () => METER_TD,
    };
  };
  const heightCol = { key: 'height', label: 'Height', tip: HEIGHT_TIP,
    cell: (p) => heightWord(p), style: () => ({ color: fg('#8A7758'), whiteSpace: 'nowrap' }) };
  const groups = [
    ...POS_ORDER.map((pos) => ({
      id: `pos:${pos}`, set: 'By position', label: pos, title: `${pos} · ${POSITIONS[pos].name}`,
      intro: POS_TABLE_NOTE[pos],
      cols: [
        { key: 'pos', label: 'Plays', tip: 'The position she usually plays.',
          cell: (p) => prefLabel(p), style: (p) => ({ color: ac(prefColour(p)), fontWeight: 700 }) },
        { key: `fit:${pos}`, label: 'Suits', tip: `The average of the skills a ${pos} uses most: ${POS_KEY_ATTRS[pos].join(', ')}. Sort by it to find your best ${pos}.`,
          cell: (p) => <MeterCell value={posKeyAvg(p, pos)} />, style: () => METER_TD },
        ...POS_KEY_ATTRS[pos].map(skill),
        ...POS_TABLE_EXTRA[pos].filter((k) => !POS_KEY_ATTRS[pos].includes(k))
          .map((k) => (k === 'height' ? heightCol : { ...skill(k), extra: true })),
      ],
    })),
    { id: 'about', set: 'Other views', label: 'About her', first: true, cols: [
      { key: 'pos', label: 'Position', tip: 'The position she usually plays. It is only a starting point. She may turn out to suit somewhere else.',
        cell: (p) => prefLabel(p), style: (p) => ({ color: ac(prefColour(p)), fontWeight: 700 }) },
      { key: 'age', label: 'Age', cell: (p) => p.age ?? 12, style: () => ({ color: fg('#8A7758') }) },
      heightCol,
      { key: 'hand', label: 'Hand', tip: 'Which hand she favours: L for left, R for right.',
        cell: (p) => handOf(p), style: (p) => ({ color: handOf(p) === 'L' ? ac('#C9A34E') : fg('#8A7758'), fontWeight: handOf(p) === 'L' ? 700 : 400 }) },
      { key: 'morale', label: 'Mood', tip: 'How happy she is at the club, out of 100.',
        cell: (p) => <MeterCell value={morale(p)} max={100} />, style: () => METER_TD },
      { key: 'condition', label: 'Condition', tip: 'How fresh she is, out of 100. Below about 45 she needs a rest.',
        cell: (p) => <MeterCell value={you.avail[p.id].condition} max={100} />, style: () => METER_TD },
    ] },
    { id: 'scoring', set: 'Other views', label: 'Scoring', cols: ['shooting', 'rebounding'].map(skill) },
    { id: 'attacking', set: 'Other views', label: 'Attacking', cols: ['holding', 'leading', 'driving', 'feed'].map(skill) },
    { id: 'passing', set: 'Other views', label: 'Passing', cols: ['vision', 'decisions', 'accuracy'].map(skill) },
    { id: 'defending', set: 'Other views', label: 'Defending', cols: ['marking', 'intercepting', 'rebounding'].map(skill) },
    { id: 'physical', set: 'Other views', label: 'Physical', cols: ['speed', 'stamina'].map(skill) },
  ];
  return (
    <GroupedTable S={S} groups={groups} rows={rows} rowKey={(p) => p.id} sort={sort} onRowClick={onPick}
                  rowStyle={(p) => ({
                    background: selected?.id === p.id ? bg('#2E2519') : 'transparent',
                    /* No fading in dyslexia-friendly mode: the reason under her name says she is out. */
                    opacity: 1,
                  })}
                  first={{ label: 'Player', cell: (p) => {
                    const av = you.avail[p.id];
                    return (
                      <>
                        <Face you={you} p={p} />{shortName(p.name, rows.map((r) => r.name))}
                        {!isAvailable(av) && (
                          <span title={absenceWhy(av)} style={{ display: 'block', fontSize: fs(10), color: ac(ABSENCE_REASONS[av.reason]?.colour) }}>
                            {absenceShort(av)}
                          </span>
                        )}
                      </>
                    );
                  } }} />
  );
}

/* ============================================================
   STAR DIAGRAMS (dyslexia log, vignette 7)
   A player's skills as a spoke chart, so her strengths are a shape rather
   than a row of numbers. Five spokes by default, one per skill area (the
   average of its skills), because five points make a shape the eye can
   take in at once; twelve, one per skill, on request. Behind each star, a
   dashed outline of the squad average, so "better than most" is where her
   shape pokes out past the line.
   The scale does not start at 0: almost every skill sits between 7 and 15,
   and on a 0 to 20 scale every girl was the same round blob. Twelve skills
   run from 4 to 18; five areas, being averages, bunch up even more, so they
   run from 6 to 15. The numbers are always one tap away on her page.
   ============================================================ */
const AREA_EMOJI = { Scoring: '🎯', Attacking: '🏃‍♀️', Passing: '🤝', Defending: '🛡️', Physical: '👟' };
const AREA_SHORT = { Scoring: 'Sco', Attacking: 'Att', Passing: 'Pas', Defending: 'Def', Physical: 'Phy' };
/* [low, high, rings] for twelve spokes and for five. */
const STAR_SCALE = { skills: [4, 18, [8, 12, 16]], areas: [6, 15, [8, 11, 14]] };

/* The spokes for a mode: [{ key, label, icon, short, value(p) }]. */
function starSpokes(mode) {
  if (mode === 'skills') {
    return SKILL_GROUPS.flatMap((g) => g.keys).map((k) => ({
      key: k, label: SKILL_INFO[k].label, icon: SKILL_EMOJI[k], short: BOARD_ABBR[k], value: (p) => p.attr[k] || 0,
    }));
  }
  return SKILL_GROUPS.map((g) => ({
    key: g.label, label: g.label, icon: AREA_EMOJI[g.label], short: AREA_SHORT[g.label],
    value: (p) => g.keys.reduce((a, k) => a + (p.attr[k] || 0), 0) / g.keys.length,
  }));
}

function StarDiagram({ p, spokes, average, size = 170, focus = null, colour }) {
  const n = spokes.length;
  const pad = 22;
  const c = size / 2;
  const R = c - pad;
  const icons = showSkillIcons();
  const ang = (i) => (-Math.PI / 2) + (i * 2 * Math.PI) / n;
  const [lo, hi, rings] = STAR_SCALE[n > 6 ? 'skills' : 'areas'];
  const rad = (v) => R * Math.max(0.06, Math.min(1, (v - lo) / (hi - lo)));
  const pt = (i, r) => [c + r * Math.cos(ang(i)), c + r * Math.sin(ang(i))];
  const shape = (vals) => vals.map((v, i) => pt(i, rad(v)).map((x) => x.toFixed(1)).join(',')).join(' ');
  const vals = spokes.map((s) => s.value(p));
  const col = colour || '#3A84C2';
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" style={{ maxWidth: size, display: 'block', margin: '0 auto' }}
         role="img" aria-label={`Skills of ${p.name}: ${spokes.map((s, i) => `${s.label} ${Math.round(vals[i])}`).join(', ')}`}>
      {rings.map((v) => (
        <polygon key={v} points={shape(spokes.map(() => v))} fill="none" stroke={bd('#3A3125')} strokeWidth="1" opacity="0.6" />
      ))}
      {spokes.map((s, i) => {
        const [x, y] = pt(i, R);
        return <line key={s.key} x1={c} y1={c} x2={x} y2={y} stroke={bd('#3A3125')} strokeWidth={focus === s.key ? 2.5 : 1} opacity={focus && focus !== s.key ? 0.35 : 0.8} />;
      })}
      {average && <polygon points={shape(average)} fill="none" stroke={fg('#8A7758')} strokeWidth="1.5" strokeDasharray="4 3" />}
      <polygon points={shape(vals)} fill={col} fillOpacity={focus ? 0.18 : 0.3} stroke={col} strokeWidth="2" strokeLinejoin="round" />
      {vals.map((v, i) => {
        const [x, y] = pt(i, rad(v));
        const on = focus === spokes[i].key;
        return <circle key={i} cx={x} cy={y} r={on ? 6 : 3.5} fill={heatColour(v)} stroke={fg('#E8DCC6')} strokeWidth={on ? 1.5 : 0.8} opacity={focus && !on ? 0.5 : 1} />;
      })}
      {spokes.map((s, i) => {
        const [x, y] = pt(i, R + 12);
        const dim = focus && focus !== s.key;
        return (
          <text key={s.key} x={x} y={y} textAnchor="middle" dominantBaseline="central" aria-hidden="true"
                style={{ fontSize: icons ? (n > 6 ? 11 : 14) : 9, fill: fg('#8A7758'), fontWeight: 700, opacity: dim ? 0.35 : 1 }}>
            {icons ? s.icon : s.short}
          </text>
        );
      })}
    </svg>
  );
}

/* THE SQUAD AS STARS: one card per girl, to scan the squad's strengths.
   Choose a skill area under Compare and every star lights up that spoke,
   the cards line up best first, and each card shows the score large. */
function StarOverview({ you, onOpen, S }) {
  const [mode, setMode] = useState('areas');     // 'areas' | 'skills'
  const [focus, setFocus] = useState(null);
  const spokes = starSpokes(mode);
  const first = you.team.players;
  const dev = you.development || [];
  const all = [...first, ...dev];
  const names = all.map((q) => q.name);
  const average = first.length ? spokes.map((s) => first.reduce((a, q) => a + s.value(q), 0) / first.length) : null;
  const fspoke = focus && spokes.find((s) => s.key === focus);
  const order = (list) => (fspoke
    ? [...list].sort((a, b) => fspoke.value(b) - fspoke.value(a) || a.name.localeCompare(b.name))
    : [...list].sort((a, b) => POS_ORDER.indexOf(preferredPos(a)) - POS_ORDER.indexOf(preferredPos(b)) || a.name.localeCompare(b.name)));
  const icons = showSkillIcons();
  const chip = (on) => ({ ...S.btn(on), padding: '6px 10px', fontSize: fs(11) });
  const card = (p) => {
    const v = fspoke ? fspoke.value(p) : null;
    return (
      <button key={p.id} onClick={() => onOpen(p)} title={`Open ${p.name}’s page`}
              style={{ background: dyslexic() ? (palette().raised || bg('#1C1712')) : '#1C1712', border: `1px solid ${bd('#3A3125')}`, borderRadius: 8, padding: '8px 8px 6px',
                       cursor: 'pointer', textAlign: 'left', font: 'inherit', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: fs(12), color: fg('#E8DCC6'), fontWeight: 700, minWidth: 0 }}>
          <Face you={you} p={p} />
          <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{shortName(p.name, names)}</span>
          <span style={{ fontSize: fs(11), color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
        </div>
        <StarDiagram p={p} spokes={spokes} average={average} focus={focus} colour={ac(prefColour(p))} />
        {fspoke && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: fs(16), fontWeight: 800, color: fg('#E8DCC6') }}>
            {icons && <span aria-hidden="true">{fspoke.icon}</span>}
            <span style={{ display: 'inline-block', minWidth: 34, textAlign: 'center', padding: '1px 6px', borderRadius: 5, background: `${heatColour(v)}38`, borderBottom: `4px solid ${heatColour(v)}` }}>{Math.round(v)}</span>
          </div>
        )}
      </button>
    );
  };
  const grid = (list) => (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile() ? 150 : 175}px, 1fr))`, gap: 8 }}>
      {order(list).map(card)}
    </div>
  );
  return (
    <div style={S.panel}>
      <h2 style={S.h}>Squad stars · {first.length} players</h2>
      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5), maxWidth: '65ch' }}>
        Each star is one player. The further a point reaches, the better she is at it. The dashed line is the squad average. Tap a player to see her in detail.
      </p>
      <div role="group" aria-label="Spokes" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontSize: fs(10.5), color: fg('#8A7758'), minWidth: wd(70) }}>Show:</span>
        <button onClick={() => { setMode('areas'); setFocus(null); }} aria-pressed={mode === 'areas'} style={chip(mode === 'areas')}>5 skill areas</button>
        <button onClick={() => { setMode('skills'); setFocus(null); }} aria-pressed={mode === 'skills'} style={chip(mode === 'skills')}>All 12 skills</button>
      </div>
      <div role="group" aria-label="Compare" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <span style={{ fontSize: fs(10.5), color: fg('#8A7758'), minWidth: wd(70) }}>Compare:</span>
        <button onClick={() => setFocus(null)} aria-pressed={!focus} style={chip(!focus)}>Everything</button>
        {spokes.map((s) => (
          <button key={s.key} onClick={() => setFocus(focus === s.key ? null : s.key)} aria-pressed={focus === s.key} style={chip(focus === s.key)}>
            {icons && <span aria-hidden="true" style={{ marginRight: 5 }}>{s.icon}</span>}{s.label}
          </button>
        ))}
      </div>
      {fspoke && (
        <p style={{ fontSize: fs(11), color: fg('#B39B78'), margin: '0 0 8px' }}>Best at {fspoke.label} first.</p>
      )}
      {grid(first)}
      {dev.length > 0 && (
        <>
          <h3 style={{ ...S.h, fontSize: fs(12), margin: '16px 0 8px' }}>Reserves · {dev.length}</h3>
          {grid(dev)}
        </>
      )}
    </div>
  );
}

/* ============================================================
   THE MATCH PLAN (dyslexia log, vignette 8)
   Who plays where in every quarter, on one sheet: a row for each position,
   a column for each quarter. The first quarter is the team sheet itself.
   The others are a plan: at each quarter break the team sheet is filled in
   from it (anyone no longer available is left out), and she can still
   change it before pressing Start quarter. A last row counts each girl's
   quarters, so nobody is left on the bench all match by accident.
   ============================================================ */
function MatchPlanSheet({ you, plan, currentQ, onSet, onCopy, playPart, S }) {
  const squad = you.team.players;
  const names = squad.map((q) => q.name);
  const byId = new Map(squad.map((p) => [p.id, p]));
  const ok = (id) => you.avail[id] && isAvailable(you.avail[id]);
  const label = (p) => `${showFaces() ? `${faceOf(you, p)} ` : ''}${shortName(p.name, names)}`;
  const editable = (q) => currentQ !== null && q >= currentQ;
  const quarters = [1, 2, 3, 4];
  const count = (id) => quarters.filter((q) => POS_ORDER.some((pos) => plan[q] && plan[q][pos] === id)).length;
  const th = { padding: '8px 6px', fontSize: fs(11), color: fg('#8A7758'), textAlign: 'left', fontWeight: 700, whiteSpace: 'nowrap' };
  const td = { padding: '4px 4px', borderTop: `1px solid ${bd('#2C251C')}` };
  const select = {
    width: '100%', minWidth: isMobile() ? 118 : 140, padding: '7px 6px', borderRadius: 5, font: 'inherit', fontSize: fs(12),
    background: palette().raised || bg('#1C1712'), color: fg('#E8DCC6'), border: `1px solid ${bd('#4A3F30')}`,
  };
  return (
    <div style={S.panel}>
      <h2 style={S.h}>Match plan</h2>
      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5), maxWidth: '65ch' }}>
        Plan who plays where in every quarter. Quarter 1 is your team sheet. At each quarter break, the team sheet is filled in from this plan. You can still change it before the quarter starts.
      </p>
      <div className="nm-scroll-x">
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead>
            <tr>
              <th style={th}>Position</th>
              {quarters.map((q) => (
                <th key={q} style={{ ...th, ...(q === currentQ ? { color: fg('#E3C98A') } : {}) }}>
                  Quarter {q}{q === currentQ ? ' · next' : currentQ !== null && q < currentQ ? ' · played' : ''}
                  {q > 1 && editable(q) && (
                    <button onClick={() => onCopy(q)} title={`Copy quarter ${q - 1} into quarter ${q}`}
                            style={{ ...S.btn(false), display: 'block', marginTop: 4, padding: '3px 8px', fontSize: fs(10), fontWeight: 400 }}>
                      Same as Q{q - 1}
                    </button>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {POS_ORDER.map((pos) => (
              <tr key={pos}>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  <span style={{ display: 'inline-grid', placeItems: 'center', width: 34, height: 26, borderRadius: 4, background: bg(POSITIONS[pos].colour), color: fg('#191510'), fontWeight: 800, fontSize: fs(11) }}>{pos}</span>
                  {!isMobile() && <span style={{ marginLeft: 8, fontSize: fs(11), color: fg('#8A7758') }}>{POSITIONS[pos].name}</span>}
                </td>
                {quarters.map((q) => {
                  const id = plan[q] && plan[q][pos];
                  const p = id && byId.get(id);
                  const out = p && !ok(id);
                  return (
                    <td key={q} style={{ ...td, ...(q === currentQ ? { background: `${palette().raised || bg('#1C1712')}` } : {}) }}>
                      {editable(q) ? (
                        <select value={id || ''} onChange={(e) => onSet(q, pos, e.target.value)} aria-label={`Quarter ${q}, ${pos}`}
                                style={{ ...select, ...(out ? { borderColor: ac('#B44A3E') } : !id ? { borderStyle: 'dashed' } : {}) }}>
                          <option value="">— choose —</option>
                          {squad.filter((x) => ok(x.id) || x.id === id).map((x) => (
                            <option key={x.id} value={x.id}>{label(x)} · {prefLabel(x)}{ok(x.id) ? '' : ' (out)'}</option>
                          ))}
                        </select>
                      ) : (
                        <span style={{ fontSize: fs(12), color: fg('#C4B49A'), padding: '7px 6px', display: 'block' }}>{p ? label(p) : '—'}</span>
                      )}
                      {out && <span style={{ display: 'block', fontSize: fs(10), color: ac('#B44A3E') }}>{absenceLabel(you.avail[id])}</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3 style={{ ...S.h, fontSize: fs(12), margin: '16px 0 6px' }}>Quarters each</h3>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile() ? 150 : 190}px, 1fr))`, gap: '4px 14px' }}>
        {squad.map((p) => {
          const n = count(p.id);
          return (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: fs(12), opacity: ok(p.id) ? 1 : 0.6 }}>
              <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: n ? fg('#E8DCC6') : ac('#B44A3E') }}>
                <Face you={you} p={p} />{shortName(p.name, names)}
              </span>
              <span aria-label={`${n} of 4 quarters`} style={{ display: 'inline-flex', gap: 3 }}>
                {quarters.map((q) => (
                  <span key={q} aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: q <= n ? heatColour(6 + n * 3) : 'transparent', border: `1px solid ${bd('#4A3F30')}` }} />
                ))}
              </span>
              <span style={{ minWidth: 14, textAlign: 'right', fontWeight: 700 }}>{ok(p.id) ? n : 'out'}</span>
            </div>
          );
        })}
      </div>
      {playPart}
    </div>
  );
}

/* THE WHOLE CLUB, every characteristic. The first team and the development
   group in one table: who she is, all twelve skills, her understanding of the
   game (tier 0 to 3 in each area), her habits, mood, condition and what she
   has played. Far wider than a phone, so it scrolls sideways with the names
   held at the left. Tap a heading to sort (within each group); tap a player
   to open her page. */
const CLUB_UND_ABBR = {
  spacing: 'Spc', leadTiming: 'Lead', circleWork: 'Circ', denyFront: 'Frnt', helpCover: 'Shape',
  ballChoice: 'Pass', transition: 'Turn', reboundBox: 'Box', switching: 'Swch',
};
function ClubTable({ you, onOpen, S }) {
  const [sort, setSort] = useState({ key: 'pos', dir: 1 });
  const [show, setShow] = useState('all');   // 'all' | 'first' | 'dev'
  const first = you.team.players;
  const dev = you.development || [];
  const stats = you.seasonStats || {};
  const cond = (p) => (you.avail[p.id] ? you.avail[p.id].condition : 100);
  const mood = (p) => (you.morale && you.morale[p.id] ? you.morale[p.id].value : MORALE_START);
  const playedOf = (p) => (stats[p.id] && stats[p.id].matches) || 0;
  const valueOf = (p, key) => {
    if (key === 'name') return p.name;
    if (key === 'pos') return POS_ORDER.indexOf(preferredPos(p));
    if (key === 'age') return p.age ?? 12;
    if (key === 'height') return heightBand(p).z;
    if (key === 'hand') return handOf(p) === 'L' ? 0 : 1;
    if (key === 'suits') return posKeyAvg(p, preferredPos(p));
    if (SKILL_INFO[key]) return p.attr[key] || 0;
    if (UNDERSTANDING[key]) return (p.understanding && p.understanding[key]) || 0;
    if (key === 'lapses') return (p.lapses || []).length;
    if (key === 'morale') return mood(p);
    if (key === 'condition') return cond(p);
    if (key === 'played') return playedOf(p);
    if (key === 'goals') return (stats[p.id] && stats[p.id].goals) || 0;
    if (key === 'intercepts') return (stats[p.id] && stats[p.id].intercepts) || 0;
    return 0;
  };
  const sorted = (list) => [...list].sort((a, b) => {
    const va = valueOf(a, sort.key), vb = valueOf(b, sort.key);
    const d = typeof va === 'string' ? va.localeCompare(vb) : va - vb;
    return (d || a.name.localeCompare(b.name)) * (d ? sort.dir : 1);
  });
  const toggle = (key) => setSort((s) => ({ key, dir: s.key === key ? -s.dir : (key === 'name' || key === 'pos' ? 1 : -1) }));
  const groups = [
    show !== 'dev' && { id: 'first', label: `First team · ${first.length}`, rows: sorted(first) },
    show !== 'first' && { id: 'dev', label: `Reserves · ${dev.length}`, rows: sorted(dev) },
  ].filter(Boolean);
  const skills = SKILL_GROUPS.flatMap((g) => g.keys);
  const groupStart = new Set(SKILL_GROUPS.map((g) => g.keys[0]));
  const nameW = isMobile() ? 118 : 170;
  const stick = (extra = {}) => ({ position: 'sticky', left: 0, zIndex: 1, background: bg('#221C15'), ...extra });
  const head = (key, label, title, body, extra = {}) => (
    <th key={key} onClick={() => toggle(key)}
        style={{ ...S.th(sort.key === key), padding: '6px 5px', whiteSpace: 'nowrap', ...extra }}>
      {body ? (
        <Info passThrough title={title} body={body} width={260}>
          <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{label}</span>
        </Info>
      ) : label}
    </th>
  );
  const sep = { borderLeft: `1px solid ${bd('#3A3125')}` };
  const td = { padding: '6px 5px', textAlign: 'right', whiteSpace: 'nowrap' };
  const nCols = 7 + skills.length + UNDERSTANDING_KEYS.length + 6;
  const allNames = [...first, ...dev].map((p) => p.name);
  return (
    <div style={S.panel}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
        <h2 style={{ ...S.h, margin: 0, flex: 1 }}>Whole club · {first.length + dev.length} players</h2>
        <div role="group" aria-label="Show" style={{ display: 'flex', gap: 6 }}>
          {[['all', 'Everyone'], ['first', 'First team'], ['dev', 'Reserves']].map(([id, l]) => (
            <button key={id} onClick={() => setShow(id)} aria-pressed={show === id}
                    style={{ ...S.btn(show === id), padding: '5px 10px', fontSize: fs(10.5) }}>{up(l.toUpperCase())}</button>
          ))}
        </div>
      </div>
      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 8px', lineHeight: lh(1.5) }}>
        Every characteristic of every player at the club. {isCompact() ? 'Swipe the table sideways to see the rest. ' : ''}
        Tap a heading to sort; tap a player to open her page. Understanding goes from 0 to 3.
      </p>
      <div className="nm-scroll-x" style={{ maxHeight: isMobile() ? 'none' : '70vh', overflowY: isMobile() ? 'visible' : 'auto' }}>
        <table style={{ borderCollapse: 'separate', borderSpacing: 0, fontSize: fs(11), minWidth: '100%' }}>
          <thead>
            <tr style={{ fontSize: fs(9), color: fg('#7A6849'), textTransform: tt('uppercase'), letterSpacing: ls('0.8px') }}>
              <th style={stick({ minWidth: nameW })} />
              <th colSpan={6} style={{ textAlign: 'left', padding: '4px 5px', fontWeight: 600 }}>About her</th>
              {SKILL_GROUPS.map((g) => (
                <th key={g.label} colSpan={g.keys.length} style={{ textAlign: 'left', padding: '4px 5px', fontWeight: 600, ...sep }}>{g.label}</th>
              ))}
              <th colSpan={UNDERSTANDING_KEYS.length + 1} style={{ textAlign: 'left', padding: '4px 5px', fontWeight: 600, color: fg('#7FA98A'), ...sep }}>Understanding and habits</th>
              <th colSpan={5} style={{ textAlign: 'left', padding: '4px 5px', fontWeight: 600, ...sep }}>This season</th>
            </tr>
            <tr>
              {head('name', 'Player', null, null, stick({ textAlign: 'left', minWidth: nameW }))}
              {head('pos', 'Pos', 'Position', 'The position she usually plays.')}
              {head('suits', 'Suits', 'Suits her position', 'The average of the skills her usual position uses most.')}
              {head('age', 'Age', 'Age', 'How old she is.')}
              {head('height', 'Ht', 'Height', HEIGHT_TIP)}
              {head('hand', 'H', 'Hand', 'L for left-handed, R for right-handed.')}
              <th style={{ width: 0, padding: 0 }} />
              {skills.map((k) => head(k, dyslexic() ? <>{skillIcon(k) && <span aria-hidden="true" style={{ display: 'block', fontSize: '1.5em', lineHeight: 1.2 }}>{skillIcon(k)}</span>}{SKILL_INFO[k].label}</> : BOARD_ABBR[k], `${SKILL_INFO[k].label} — ${SKILL_INFO[k].short}`, SKILL_INFO[k].text,
                groupStart.has(k) ? sep : {}))}
              {UNDERSTANDING_KEYS.map((k, i) => head(k, CLUB_UND_ABBR[k] || UNDERSTANDING[k].label.slice(0, 4), UNDERSTANDING[k].label,
                `${UNDERSTANDING[k].why || ''} Tier 0: ${UNDERSTANDING[k].tiers[0]} Tier 3: ${UNDERSTANDING[k].tiers[3]}`, i === 0 ? sep : {}))}
              {head('lapses', 'Habits', 'Lapses', 'How many bad habits she still has. Training can get rid of them.')}
              {head('morale', 'Mood', 'Mood', 'How happy she is at the club, out of 100.', sep)}
              {head('condition', 'Cond', 'Condition', 'How fresh she is, out of 100. Below about 45 she needs a rest.')}
              {head('played', 'P', 'Played', 'League matches this season, including any she was called up from the reserves for.')}
              {head('goals', 'G', 'Goals', 'League goals this season.')}
              {head('intercepts', 'Int', 'Intercepts', 'League intercepts this season.')}
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.id}>
              <tr>
                <td colSpan={nCols} style={{ padding: '10px 5px 4px', fontSize: fs(10), color: fg('#B39B78'), letterSpacing: ls('1px'),
                                            textTransform: tt('uppercase'), borderBottom: `1px solid ${bd('#3A3125')}` }}>
                  <span style={{ position: 'sticky', left: 5 }}>{g.label}</span>
                </td>
              </tr>
              {g.rows.length === 0 && (
                <tr><td colSpan={nCols} style={{ padding: '6px 5px', color: fg('#7A6849'), fontStyle: fst('italic') }}><span style={{ position: 'sticky', left: 5 }}>Nobody here yet.</span></td></tr>
              )}
              {g.rows.map((p) => {
                const av = you.avail[p.id];
                const out = av && !isAvailable(av);
                const pos = preferredPos(p);
                const v = Math.round(mood(p));
                const c = cond(p);
                const fit = posKeyAvg(p, pos);
                const und = p.understanding || {};
                return (
                  <tr key={p.id} onClick={() => onOpen(p)} style={{ cursor: 'pointer', opacity: out && !dyslexic() ? 0.6 : 1 }}>
                    <td style={stick({ padding: '6px 5px', color: fg('#E8DCC6'), borderTop: `1px solid ${bd('#2C251C')}`,
                                       maxWidth: nameW, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' })}>
                      <Face you={you} p={p} /><span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{shortName(p.name, allNames)}</span>
                      {you.captainId === p.id && <span style={{ color: fg('#E3C98A'), fontSize: fs(9), marginLeft: 4 }}>(C)</span>}
                      {p.playingUp && <span style={{ color: fg('#E3C98A'), fontSize: fs(9), marginLeft: 4 }}>up</span>}
                      {out && (
                        <span title={absenceWhy(av)} style={{ display: 'block', fontSize: fs(9), color: ac(ABSENCE_REASONS[av.reason]?.colour), ...(dyslexic() ? { whiteSpace: 'normal' } : {}) }}>
                          {absenceShort(av)}
                        </span>
                      )}
                    </td>
                    {[
                      [prefLabel(p), { color: ac(prefColour(p)), fontWeight: 700 }],
                      [fit, { color: ac(attrColour(fit)), fontWeight: 800 }],
                      [p.age ?? 12, { color: fg('#8A7758') }],
                      [heightWord(p), { color: fg('#8A7758') }],
                      [handOf(p), { color: handOf(p) === 'L' ? fg('#C9A34E') : fg('#6B5B42'), fontWeight: handOf(p) === 'L' ? 700 : 400 }],
                    ].map(([val, st], i) => (
                      <td key={i} style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, ...st }}>{val}</td>
                    ))}
                    <td style={{ borderTop: `1px solid ${bd('#2C251C')}`, padding: 0 }} />
                    {skills.map((k) => (
                      <td key={k} style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, color: ac(attrColour(p.attr[k])),
                                           fontWeight: (POS_KEY_ATTRS[pos] || []).includes(k) ? 800 : 600, ...(groupStart.has(k) ? sep : {}), ...(dyslexic() ? METER_TD : {}) }}>
                        {dyslexic() ? <MeterCell value={p.attr[k]} /> : p.attr[k]}
                      </td>
                    ))}
                    {UNDERSTANDING_KEYS.map((k, i) => {
                      const t = und[k] ?? 0;
                      return (
                        <td key={k} style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, ...(i === 0 ? sep : {}),
                                             color: ac(t >= 3 ? '#4E9B6A' : t >= 2 ? '#8FA84E' : t >= 1 ? '#B99A3E' : '#6B5B42'), fontWeight: 700 }}>
                          {t}
                        </td>
                      );
                    })}
                    <td style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, color: (p.lapses || []).length ? fg('#E5A99B') : fg('#4A3F30') }}>
                      {(p.lapses || []).length}
                    </td>
                    <td style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, ...sep,
                                 color: ac(v < 25 ? '#E5645A' : v < 40 ? '#E09A5A' : v < 60 ? '#C9A34E' : '#7FA98A'), fontWeight: v < 40 ? 700 : 400 }}>{v}</td>
                    <td style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, color: ac(c > 70 ? '#7FA98A' : c > 45 ? '#C9A34E' : '#D08A7A') }}>{Math.round(c)}</td>
                    {['played', 'goals', 'intercepts'].map((k) => {
                      const n = valueOf(p, k);
                      return <td key={k} style={{ ...td, borderTop: `1px solid ${bd('#2C251C')}`, color: n ? fg('#C4B49A') : fg('#4A3F30') }}>{n}</td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          ))}
        </table>
      </div>
    </div>
  );
}

/* "Everyone who played" in the week review, for dyslexia mode: the ten
   columns in three groups, named in full. */
function PlayedTable({ view, S }) {
  const quiet = fg('#5C4E3A');
  const num = (k, colour) => ({
    cell: (c) => c.stats[k] || 0,
    style: (c) => ({ color: c.stats[k] ? colour : quiet }),
  });
  const groups = [
    { id: 'scoring', label: 'Scoring', cols: [
      { key: 'q', label: 'Quarters', cell: (c) => c.quarters, style: () => ({ color: fg('#8A7758') }) },
      { key: 'goals', label: 'Goals', ...num('goals', ac('#C9E08A')) },
      { key: 'assists', label: 'Assists', ...num('assists', ac('#8FC7E8')) },
    ] },
    { id: 'defending', label: 'Defending', cols: [
      { key: 'int', label: 'Intercepts', ...num('intercepts', ac('#E8C87A')) },
      { key: 'reb', label: 'Rebounds', cell: (c) => c.stats.rebounds || 0, style: () => ({ color: fg('#8A7758') }) },
      { key: 'won', label: 'Won', tip: 'Times she won the ball because the player she was marking threw it away, or held it too long.', ...num('forced', ac('#E8C87A')) },
      { key: 'mkd', label: 'Marked', tip: MARKED_TIP, cell: (c) => markedCell(c.pos, c.stats), style: () => ({ color: ac('#A8C0D8') }) },
    ] },
    { id: 'mistakes', label: 'Mistakes', cols: [
      { key: 'to', label: 'Turnovers', ...num('turnovers', fg('#C4B49A')) },
      { key: 'pen', label: 'Penalties', ...num('penalties', ac('#E3C98A')) },
    ] },
  ];
  return (
    <GroupedTable S={S} groups={groups} rows={view.performances} rowKey={(c) => c.player.id}
                  first={{ label: 'Player', cell: (c) => (
                    <span style={{ whiteSpace: 'nowrap' }}>
                      {c.player.name}{' '}
                      <span style={{ color: ac(POSITIONS[c.pos].colour), fontWeight: 700 }}>{c.pos}</span>
                    </span>
                  ) }} />
  );
}

/* The button that cycles the layouts, with the four names beside it so the
   coach can see where she is and jump straight to one. */
function LayoutBar({ layout, onCycle, onPick, S, layouts = SQUAD_LAYOUTS }) {
  const cur = layouts.find((l) => l.id === layout) || layouts[0];
  /* Dyslexia mode: no cycling button, just one button per view, each saying
     what it shows. "Everything at once" layouts are left out (dx: false) or
     shown as steps under another name (dxLabel). */
  if (dyslexic()) {
    const views = layouts.filter((l) => l.dx !== false);
    return (
      <div role="group" aria-label="View" style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{ fontSize: fs(11), color: fg('#8A7758'), marginRight: 2 }}>View:</span>
        {views.map((l) => (
          <button key={l.id} onClick={() => onPick(l.id)} aria-pressed={l.id === cur.id}
                  style={{ ...S.btn(l.id === cur.id), padding: '7px 12px', fontSize: fs(11) }}>
            {l.dxLabel || l.label}
          </button>
        ))}
        <span style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginLeft: 4 }}>{cur.dxNote || cur.note}</span>
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
      <Info passThrough title={`Layout: ${cur.label}`}
            body={`${cur.tip} Press to move on to the ${(layouts[(layouts.indexOf(cur) + 1) % layouts.length]).label} layout.`}
            note="Your choice is remembered on this device.">
        <button onClick={onCycle} aria-label="Change layout"
                style={{ ...S.btn(true), padding: '6px 11px', fontSize: fs(11) }}>
          {up("LAYOUT:")} {up(cur.label.toUpperCase())} ▸
        </button>
      </Info>
      {layouts.map((l) => (
        <Info key={l.id} passThrough title={l.label} body={l.tip}>
          <button onClick={() => onPick(l.id)}
                  style={{
                    background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 4px', fontSize: fs(11),
                    color: l.id === layout ? fg('#E3C98A') : fg('#6B5B42'),
                    borderBottom: `1px solid ${l.id === layout ? bd('#C08A3E') : 'transparent'}`,
                  }}>
            {l.label}
          </button>
        </Info>
      ))}
      <span style={{ fontSize: fs(10.5), color: fg('#6B5B42'), marginLeft: 4 }}>{cur.note}</span>
    </div>
  );
}

const LINEUP_LAYOUT_KEY = 'netball-manager:lineupLayout';
const LINEUP_LAYOUTS = [
  { id: 'overview', label: 'Overview', note: 'Everything at once',
    dxLabel: 'Step by step', dxNote: 'Pick the team, then the plan, one step at a time',
    tip: 'The team sheet, team plan, playbook, scouting and match instructions, all on one screen.' },
  { id: 'sheet', label: 'Team sheet', note: 'The team sheet beside every player’s statistics', dx: false,
    tip: 'The team sheet, next to a table of every player’s skills, mood, condition and numbers this season. Tap a position, then a player in the table, to put her there.' },
  { id: 'plan', label: 'Plan', note: 'Team plan, playbook, scouting and instructions',
    tip: 'The team plan, playbook, scouting report, match instructions and the players not picked, across the whole screen.' },
  { id: 'match', label: 'Match plan', note: 'Who plays where in each quarter, on one sheet',
    tip: 'Every quarter on one sheet: a row for each position and a column for each quarter. Quarter 1 is the team sheet; the others fill in the team sheet at each quarter break.' },
];

// Every skill, grouped as in a player's details: scoring, attacking,
// passing, defending, physical.
const BOARD_SKILLS = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'decisions', 'feed',
                      'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];
const BOARD_ABBR = { leading: 'Ld', holding: 'Ho', driving: 'Dr', accuracy: 'Ac', vision: 'Vi', decisions: 'De', feed: 'Fd',
                     marking: 'Mk', intercepting: 'In', rebounding: 'Rb', speed: 'Sp', stamina: 'St', shooting: 'Sh' };
const BOARD_GROUP_START = new Set(['shooting', 'leading', 'accuracy', 'marking', 'speed']);
const BOARD_SEASON = [
  ['matches', 'P', 'Played', 'League matches she has played in this season.'],
  ['goals', 'G', 'Goals', 'Goals she has scored this season.'],
  ['assists', 'A', 'Assists', 'Passes she made that led straight to a goal this season.'],
  ['intercepts', 'Int', 'Intercepts', 'Passes from the other side that she has caught or knocked away this season.'],
  ['rebounds', 'Reb', 'Rebounds', 'Missed shots she has caught this season, at either end.'],
];
const BOARD_TIPS = {
  name: ['Player', 'Everyone in the first team, and anyone called up from the reserves this week. Faded players cannot play.'],
  pos: ['Position', 'The position she usually plays.'],
  on: ['On the sheet', 'Where she is on this week’s team sheet. A dash means she is not on it.'],
  height: ['Height', HEIGHT_TIP],
  hand: ['Hand', 'L for left-handed, R for right-handed.'],
  morale: ['Mood', 'How she feels about being at the club, out of 100.'],
  condition: ['Condition', 'How fresh she is this week, out of 100.'],
  energy: ['Energy', 'How much she has left. 100% is fresh. Before the match, this is what she will start on: a player who played a lot this week starts a little tired.'],
  qtrs: ['Quarters', 'How many of this match’s quarters she has played so far.'],
};

/* Height is shown as a word judged against girls of her own age (heightBand
   in career.js): centimetres mean little without knowing what is normal at
   eleven, or at sixteen. The game still uses the real number. */
const HEIGHT_TIP = 'How tall she is compared with other players: very short, short, medium, tall or very tall. Height helps most with shooting over a defender, defending a shot, and catching rebounds.';

/* THE LINEUP STATISTICS BOARD. Everything about every player who could be
   picked, in one sortable table: skills, height, hand, mood, condition,
   energy during a match, and this season's numbers. Tap a position on the
   team sheet, then a row here, to put her there. The columns the chosen
   position leans on most are lit, the same ones the picker shows. */
function LineupBoard({ squad, you, lineup, pickingFor, onAssign, m, played, trainingDone, S }) {
  /* Energy before the match comes out of the week's training, so there is
     nothing to show until training has been run. */
  const showEnergy = !!m || trainingDone;
  const [sort, setSort] = useState({ key: null, dir: -1 });
  const stats = you.seasonStats || {};
  const keyCols = pickingFor ? POS_KEY_ATTRS[pickingFor] : [];
  const valueOf = (p, key) => {
    if (BOARD_SKILLS.includes(key)) return p.attr[key];
    if (key === 'height') return heightBand(p).z;
    if (key === 'morale') return you.morale && you.morale[p.id] ? you.morale[p.id].value : MORALE_START;
    if (key === 'condition') return you.avail[p.id].condition;
    if (key === 'energy') return -lineupFatigue(m, you.avail, p.id);
    if (key === 'name') return p.name;
    return (stats[p.id] && stats[p.id][key]) || 0;
  };
  const rows = [...squad];
  if (sort.key) {
    rows.sort((a, b) => {
      const va = valueOf(a, sort.key), vb = valueOf(b, sort.key);
      return (typeof va === 'string' ? va.localeCompare(vb) : va - vb) * sort.dir;
    });
  }
  /* Every heading carries a card: hover it, or tap it (a tap sorts as well). */
  const lit = (key) => (keyCols.includes(key) ? `Highlighted because it is one of the skills a ${pickingFor} uses most.` : undefined);
  const tip = (title, body, key, children) => (
    <Info passThrough title={title} body={body} note={lit(key)} width={240}>
      <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{children}</span>
    </Info>
  );
  const head = (key, label, info, sortable = true) => (
    <th key={key}
        onClick={sortable ? () => setSort((s) => ({ key, dir: s.key === key ? -s.dir : (key === 'name' ? 1 : -1) })) : undefined}
        style={{ ...S.th(sort.key === key), padding: '4px 3px', ...(key === 'name' ? { textAlign: 'left' } : {}),
                 ...(sortable ? {} : { cursor: 'default' }), ...(keyCols.includes(key) ? { color: fg('#E3C98A'), borderBottom: `2px solid ${bd('#C08A3E')}` } : {}) }}>
      {info ? tip(info.title, info.body, key, label) : label}
    </th>
  );
  const fixed = (key, label) => head(key, label, { title: BOARD_TIPS[key][0], body: BOARD_TIPS[key][1] });
  const td = { padding: '5px 3px', textAlign: 'right' };
  return (
    <div style={{ ...S.panel, overflowX: 'auto' }}>
      <h2 style={S.h}>
        <Info title="Player statistics" width={250}
              body="Every first-team player in one table. The skills go in this order: scoring, attacking, passing, defending, physical. The last five columns are this season’s numbers."
              note="Point at or tap a heading to see what it means. Tapping a heading also sorts the table by it.">
          <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Player statistics</span>
        </Info>
      </h2>
      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 8px', lineHeight: lh(1.5) }}>
        {pickingFor
          ? `Choosing ${pickingFor}, ${POSITIONS[pickingFor].name}. Tap a player to put her there. Lit columns: ${keyCols.join(', ')}.`
          : 'Tap a position on the team sheet, then tap a player here to put her there. Tap a heading to sort by it. Point at a heading to see what it means.'}
        {' '}The skills go in this order: scoring, attacking, passing, defending, physical. The last five columns are this season’s numbers.
      </p>
      <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11.5) }}>
        <thead>
          <tr>
            {fixed('name', 'Player')}
            {head('pos', 'Pos', { title: BOARD_TIPS.pos[0], body: BOARD_TIPS.pos[1] }, false)}
            {head('on', 'On', { title: BOARD_TIPS.on[0], body: BOARD_TIPS.on[1] }, false)}
            {fixed('height', 'Ht')}
            {head('hand', 'H', { title: BOARD_TIPS.hand[0], body: BOARD_TIPS.hand[1] }, false)}
            {BOARD_SKILLS.map((k) => head(k, BOARD_ABBR[k], { title: `${SKILL_INFO[k].label} — ${SKILL_INFO[k].short}`, body: SKILL_INFO[k].text }))}
            {fixed('morale', 'Mood')}
            {fixed('condition', 'Cond')}
            {showEnergy && fixed('energy', 'Energy')}
            {m && head('qtrs', 'Qtrs', { title: BOARD_TIPS.qtrs[0], body: BOARD_TIPS.qtrs[1] }, false)}
            {BOARD_SEASON.map(([k, l, t, b]) => head(k, l, { title: t, body: b }))}
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const av = you.avail[p.id];
            const out = !isAvailable(av);
            const onAt = POS_ORDER.find((pos) => lineup[pos] === p.id);
            const st = stats[p.id] || {};
            const mor = you.morale && you.morale[p.id] ? Math.round(you.morale[p.id].value) : MORALE_START;
            const canPick = pickingFor && !out;
            return (
              <tr key={p.id} onClick={() => canPick && onAssign(pickingFor, p.id)}
                  style={{
                    borderTop: `1px solid ${bd('#2C251C')}`, cursor: canPick ? 'pointer' : 'default',
                    opacity: out && !dyslexic() ? 0.45 : 1,
                    background: pickingFor && lineup[pickingFor] === p.id ? bg('#33291A') : 'transparent',
                  }}>
                <td style={{ padding: '5px 4px', color: fg('#E8DCC6'), whiteSpace: 'nowrap' }}>
                  <Face you={you} p={p} />{p.name}
                  {p.playingUp && <span style={{ color: fg('#E3C98A'), fontSize: fs(9), marginLeft: 5 }}>called up</span>}
                  {out && (
                    <span title={absenceWhy(av)} style={{ fontSize: fs(9), color: ac(ABSENCE_REASONS[av.reason]?.colour), marginLeft: 5, ...(dyslexic() ? { display: 'block', marginLeft: 0, whiteSpace: 'normal' } : {}) }}>
                      {absenceShort(av)}
                    </span>
                  )}
                </td>
                <td style={{ ...td, color: ac(prefColour(p)), fontWeight: 700 }}>{prefLabel(p)}</td>
                <td style={{ ...td, color: ac(onAt ? POSITIONS[onAt].colour : fg('#4A3F30')), fontWeight: 700 }}>{onAt || '—'}</td>
                <td style={{ ...td, color: fg('#8A7758'), whiteSpace: 'nowrap' }}>{heightWord(p)}</td>
                <td style={{ ...td, color: handOf(p) === 'L' ? fg('#C9A34E') : fg('#6B5B42'), fontWeight: handOf(p) === 'L' ? 700 : 400 }}>{handOf(p)}</td>
                {BOARD_SKILLS.map((k) => (
                  <td key={k} style={{ ...td, color: ac(attrColour(p.attr[k])), fontWeight: keyCols.includes(k) ? 800 : 600,
                                       borderLeft: BOARD_GROUP_START.has(k) ? `1px solid ${bd('#2C251C')}` : 'none',
                                       background: keyCols.includes(k) ? 'rgba(192,138,62,0.08)' : 'transparent' }}>
                    {p.attr[k]}
                  </td>
                ))}
                <td style={{ ...td, color: ac(mor < 25 ? fg('#E5645A') : mor < 40 ? fg('#E09A5A') : mor < 60 ? fg('#C9A34E') : fg('#7FA98A')) }}>{mor}</td>
                <td style={{ ...td, color: ac(av.condition > 70 ? fg('#7FA98A') : av.condition > 45 ? fg('#C9A34E') : fg('#D08A7A')) }}>{Math.round(av.condition)}</td>
                {showEnergy && <td style={td}>{out ? '' : <EnergyPip fatigue={lineupFatigue(m, you.avail, p.id)} />}</td>}
                {m && <td style={{ ...td, color: fg('#6B5B42') }}>{(played[p.id] || 0)}/4</td>}
                {BOARD_SEASON.map(([k]) => (
                  <td key={k} style={{ ...td, color: st[k] ? fg('#C4B49A') : fg('#4A3F30') }}>{st[k] || 0}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table></div>
    </div>
  );
}

/* THE RECAP ARCHIVE. Each week's recap, kept with the saved game so the
   coach can look back once the week has rolled over. Self-contained: names
   rather than player objects (players leave), and the live match's Player of
   the Match and kit colour copied in, because the match itself is not kept.
   It is also the per-match history the Individual focus page reads. */
const RECAP_KEEP = 30;   // a little over two seasons

function archiveRecap(recap, mm, league, playersPlayerId) {
  const team = (st = {}) => ({
    goals: st.goals || 0, shots: st.shots || 0, cp: st.cp || 0, cpGoals: st.cpGoals || 0,
    intercepts: st.intercepts || 0, rebounds: st.rebounds || 0, turnovers: st.turnovers || 0,
    penalties: st.penalties || 0, passes: st.passes || 0, passesComplete: st.passesComplete || 0,
  });
  const part = (mm && mm.participation && mm.participation.home) || {};
  const pick = (st = {}) => ({
    goals: st.goals || 0, shots: st.shots || 0, assists: st.assists || 0, intercepts: st.intercepts || 0,
    rebounds: st.rebounds || 0, turnovers: st.turnovers || 0, penalties: st.penalties || 0, passes: st.passes || 0,
    feeds: st.feeds || 0, forced: st.forced || 0, shotsFaced: st.shotsFaced || 0,
    goalsAgainst: st.goalsAgainst || 0, feedsAgainst: st.feedsAgainst || 0,
  });
  const pp = playersPlayerId ? recap.performances.find((c) => c.player.id === playersPlayerId) : null;
  return {
    seasonNo: league.seasonNo, week: league.week,
    opponent: recap.opponent, atHome: recap.atHome,
    ourScore: recap.ourScore, theirScore: recap.theirScore, margin: recap.margin, won: recap.won, drew: recap.drew,
    stats: recap.stats,
    teams: mm ? { us: team(mm.stats.home), them: team(mm.stats.away) } : null,
    quarterScores: (mm && mm.quarterScores) || [],
    // How both sides set up, as the manager saw it on the day.
    oppPlan: mm && mm.awayTactics ? { attackStyle: mm.awayTactics.attackStyle, defenceStyle: mm.awayTactics.defenceStyle, gaRole: mm.awayTactics.gaRole } : null,
    ourPlan: mm && mm.tactics ? { attackStyle: mm.tactics.attackStyle, defenceStyle: mm.tactics.defenceStyle } : null,
    // The other team's awards. (Weeks from before carry `pom`, the old overall
    // Player of the Match, which is no longer shown.)
    theirAwards: recap.theirAwards ? Object.fromEntries(['ppom', 'cpom'].filter((k) => recap.theirAwards[k])
      .map((k) => { const a = recap.theirAwards[k]; return [k, { name: a.name, pos: a.pos, line: a.line || null }]; })) : null,
    oppChoice: recap.oppChoice ? { player: { id: recap.oppChoice.player.id, name: recap.oppChoice.player.name },
                                   pos: recap.oppChoice.pos, stats: pick(recap.oppChoice.stats) } : null,
    quotes: recap.quotes.map((q) => ({ quote: q.quote })),
    moraleLine: recap.moraleLine, parentLine: recap.parentLine, trustLine: recap.trustLine || null,
    performances: recap.performances.map((c) => ({
      player: { id: c.player.id, name: c.player.name }, pos: c.pos, quarters: c.quarters,
      positions: { ...((part[c.player.id] && part[c.player.id].positions) || { [c.pos]: c.quarters }) },
      stats: pick(c.stats), score: c.score,
    })),
    playersPlayer: pp ? { id: pp.player.id, name: pp.player.name, pos: pp.pos } : null,
  };
}

/* One player's matches from the archive, most recent first. */
function playerMatches(league, id) {
  return (league.recapHistory || [])
    .map((r) => {
      const e = r.performances.find((c) => c.player.id === id);
      return e ? { r, e } : null;
    })
    .filter(Boolean)
    .reverse();
}

/* What she did well lately: totals over her last few matches and her best
   single match. Facts only. */
const FORM_MATCHES = 4;
function recentForm(league, player) {
  const all = playerMatches(league, player.id);
  const thisSeason = all.filter(({ r }) => r.seasonNo === league.seasonNo);
  const spreadFrom = thisSeason.length ? thisSeason : all;
  const where = {};
  for (const { e } of spreadFrom) {
    for (const [pos, q] of Object.entries(e.positions || {})) where[pos] = (where[pos] || 0) + q;
  }
  const mostPlayed = Object.entries(where).sort((a, b) => b[1] - a[1]);
  const recent = all.slice(0, FORM_MATCHES);
  const tot = recent.reduce((a, { e }) => {
    for (const k of Object.keys(a)) a[k] += e.stats[k] || 0;
    return a;
  }, { goals: 0, shots: 0, assists: 0, intercepts: 0, rebounds: 0, turnovers: 0, penalties: 0, quarters: 0,
       feeds: 0, passes: 0, forced: 0, shotsFaced: 0, goalsAgainst: 0, feedsAgainst: 0 });
  tot.quarters = recent.reduce((a, { e }) => a + e.quarters, 0);
  const weight = (st) => (st.goals || 0) * 0.5 + (st.assists || 0) + (st.intercepts || 0) + (st.rebounds || 0) * 0.5;
  // Her best match: judged for the position she played, where the archive
  // has that (older entries fall back to raw numbers).
  const judge = ({ e }) => (typeof e.score === 'number' ? e.score : weight(e.stats) / 10);
  const best = recent.length ? [...recent].sort((a, b) => judge(b) - judge(a))[0] : null;
  const recentWhere = {};
  for (const { e } of recent) for (const [pos, q] of Object.entries(e.positions || {})) recentWhere[pos] = (recentWhere[pos] || 0) + q;
  const formPos = Object.keys(recentWhere).sort((a, b) => recentWhere[b] - recentWhere[a])[0] || player.pos;
  const theirs = all.filter(({ r }) => r.playersPlayer && r.playersPlayer.id === player.id).length;
  const ppom = all.filter(({ r }) => r.oppChoice && r.oppChoice.player && r.oppChoice.player.id === player.id).length;
  return { matches: all.length, seasonMatches: thisSeason.length, mostPlayed, recent, tot, best, theirs, ppom,
           spreadSeason: thisSeason.length > 0, formPos };
}

/* The numbers that say whether she played well, for the position she played.
   Shooters by goals, feeders by feeds, centres by passing, defenders by what
   they won and how quiet they kept the girl they marked. */
/* What she did, for the position she played, in plain English: short
   phrases that each start with a verb ("scored 6 of 16 shots", "set up 7
   goals"), for joining into a sentence with andList. Used for the Coach's
   Player of the Match and a player's recent matches. */
function positionBits(pos, st = {}, quarters = 0) {
  const n = (v) => v || 0;
  const times = (v) => (v === 1 ? 'once' : v === 2 ? 'twice' : `${v} times`);
  const pl = (v, one, many) => `${v} ${v === 1 ? one : many}`;
  const won = n(st.forced) ? `won the ball back ${times(st.forced)}` : null;
  const marked = { GK: 'Goal Shooter', GD: 'Goal Attack', WD: 'Wing Attack' }[pos];
  switch (pos) {
    case 'GS': case 'GA':
      return [st.shots ? `scored ${n(st.goals)} of ${pl(st.shots, 'shot', 'shots')}` : 'took no shots',
        n(st.assists) ? `set up ${pl(st.assists, 'goal', 'goals')}` : null,
        pos === 'GA' && n(st.feeds) ? `passed into the circle ${times(st.feeds)}` : null].filter(Boolean);
    case 'WA':
      return [n(st.feeds) ? `passed into the circle ${times(st.feeds)}` : 'never passed into the circle',
        n(st.assists) ? `set up ${pl(st.assists, 'goal', 'goals')}` : null,
        n(st.passes) ? `made ${pl(st.passes, 'pass', 'passes')}` : null].filter(Boolean);
    case 'C':
      return [`made ${pl(n(st.passes), 'pass', 'passes')}`, won,
        n(st.turnovers) ? `lost the ball ${times(st.turnovers)}` : (quarters >= 2 ? 'never lost the ball' : null)].filter(Boolean);
    case 'WD':
      return [n(st.intercepts) ? `intercepted ${pl(st.intercepts, 'pass', 'passes')}` : null, won,
        n(st.feedsAgainst) ? `the ${marked} she marked passed into the circle ${times(st.feedsAgainst)}`
          : `the ${marked} she marked never passed into the circle`].filter(Boolean);
    case 'GD': case 'GK':
      return [n(st.intercepts) ? `intercepted ${pl(st.intercepts, 'pass', 'passes')}` : null,
        n(st.rebounds) ? `caught ${pl(st.rebounds, 'rebound', 'rebounds')}` : null, won,
        st.shotsFaced ? `the ${marked} she marked scored ${n(st.goalsAgainst)} of ${pl(st.shotsFaced, 'shot', 'shots')}` : null].filter(Boolean);
    default:
      return [];
  }
}

/* "a, b and c". */
function andList(bits) {
  if (bits.length <= 1) return bits.join('');
  return `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}`;
}
const capFirst = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/* How quiet she kept the girl she marked, in a few characters, for tables. */
function markedCell(pos, st = {}) {
  if ((pos === 'GD' || pos === 'GK') && st.shotsFaced) return `${st.goalsAgainst || 0}/${st.shotsFaced}`;
  if (pos === 'WD') return `${st.feedsAgainst || 0}f`;
  return '';
}
const MARKED_TIP = 'How the player she marked got on. For a GK or GD: the goals and shots of the shooter she marked. For a WD: how many times her Wing Attack passed into the circle.';

const FOCUS_SKILLS = ['shooting', 'leading', 'holding', 'driving', 'accuracy', 'vision', 'decisions',
                      'feed', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'];
const FOCUS_ABBR = { leading: 'Ld', holding: 'Ho', driving: 'Dr', accuracy: 'Ac', vision: 'Vi', decisions: 'De', feed: 'Fd',
                     marking: 'Mk', intercepting: 'In', rebounding: 'Rb', speed: 'Sp', stamina: 'St', shooting: 'Sh' };

/* THE INDIVIDUAL FOCUS PAGE: a sub-tab of Training. One row per first-team
   player with what the coach needs to choose her extra work: the position she
   usually plays, where she has actually been playing, every skill, and how
   her recent matches went. */
/* THE FAST5 CUP. Before it: the side for the day, picked from anyone at the
   club, with the assistant filling any bib left empty, and the power play
   quarter. After it: the day's results and what each of her players did. */
/* ---- FINANCES: the board's offer, the budget, contracts and signings ---- */
const MONEY_LABEL = {
  board: 'From the board', sponsor: 'Sponsor', gate: 'Gate money', prize: 'Prize money',
  wages: 'Wages', running: 'Running costs',
};

function MoneyRows({ rows, S, sign }) {
  return (
    <div>
      {Object.entries(rows).filter(([, v]) => v).map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: fs(11.5), color: fg('#C4B49A'), padding: '3px 0',
                              borderBottom: `1px solid ${bd('#2C251C')}` }}>
          <span>{MONEY_LABEL[k] || k}</span><span>{sign}{money(v)}</span>
        </div>
      ))}
    </div>
  );
}

/* The year's accounts, in the season review. */
function SeasonAccounts({ f, S }) {
  const note = { fontSize: fs(11), color: fg('#8A7758'), margin: '6px 0 0', lineHeight: lh(1.5) };
  return (
    <div style={{ ...S.panel, border: `1px solid ${f.dropped ? bd('#7A3B2E') : bd('#3E5A3A')}` }}>
      <h2 style={S.h}>The accounts</h2>
      <div style={{ display: 'grid', gridTemplateColumns: cols('1fr 1fr', { tablet: '1fr' }), gap: 12 }}>
        <div><div style={{ fontSize: fs(10), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 3 }}>In</div><MoneyRows rows={f.income} S={S} sign="" /></div>
        <div><div style={{ fontSize: fs(10), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 3 }}>Out</div><MoneyRows rows={f.costs} S={S} sign="" /></div>
      </div>
      <p style={{ fontSize: fs(13), color: fg('#E8DCC6'), margin: '10px 0 0' }}>
        The season {f.net >= 0 ? 'made' : 'lost'} {money(Math.abs(f.net))}. In the bank: <strong style={{ color: f.balance < 0 ? fg('#E08A6E') : fg('#A8D49A') }}>{money(f.balance)}</strong>.
      </p>
      {f.dropped ? (
        <p style={note}>Two seasons in debt. The board has taken the club back to semi-professional: the wages stop.
          {f.left.length ? ` ${f.left.map((x) => x.name).join(', ')} ${f.left.length === 1 ? 'has' : 'have'} left for clubs that can pay.` : ' Everyone has stayed.'}</p>
      ) : f.debtSeasons > 0 ? (
        <p style={note}>The club is in debt. Another season like this and the board will take it back to semi-professional.</p>
      ) : null}
      {f.renewed.length > 0 && (
        <p style={note}>Contracts renewed for two seasons: {f.renewed.map((r) => `${r.name} (${money(r.from)} → ${money(r.to)})`).join(', ')}.</p>
      )}
    </div>
  );
}

function FinanceTab({ league, you, S, onChange, onOpen }) {
  const [reply, setReply] = useState(null);
  const [seasons, setSeasons] = useState(2);
  const [showAll, setShowAll] = useState(false);
  const note = { fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5) };
  const offer = proOffer(league);
  const f = league.finance;
  useEffect(() => {
    if (offer.open && !(f && f.seenOffer === league.seasonNo)) {
      league.finance = { ...(f || { pro: false }), seenOffer: league.seasonNo };
      onChange();
    }
  });
  const act = (res) => { setReply(res.ok ? (res.news && res.news[0] && res.news[0].text) : res.error); onChange(); };
  const replyLine = reply && <p style={{ fontSize: fs(12), color: fg('#E3C98A'), margin: '0 0 10px' }}>{reply}</p>;
  const fc = forecast(league);
  const forecastPanel = (title) => (
    <div style={{ ...S.panel, marginTop: 12 }}>
      <h2 style={S.h}>{title}</h2>
      <p style={note}>At today&rsquo;s wages, with the usual crowds and a mid-table finish.</p>
      <div style={{ display: 'grid', gridTemplateColumns: cols('1fr 1fr', { tablet: '1fr' }), gap: 12 }}>
        <MoneyRows rows={{ sponsor: fc.sponsor, gate: fc.gate, prize: fc.prize }} S={S} sign="" />
        <MoneyRows rows={{ wages: fc.wages, running: fc.running }} S={S} sign="" />
      </div>
      <p style={{ fontSize: fs(12.5), color: fc.net < 0 ? fg('#E08A6E') : fg('#A8D49A'), margin: '8px 0 0' }}>
        {fc.net < 0 ? `A loss of ${money(-fc.net)}` : `A profit of ${money(fc.net)}`} over the season.
      </p>
    </div>
  );

  if (!isPro(league)) {
    return (
      <div style={{ maxWidth: 760 }}>
        <div style={S.panel}>
          <h2 style={S.h}>A semi-professional club</h2>
          {replyLine}
          <p style={note}>
            Nobody at {you.name} is paid. The players train after work, the club runs on subs and volunteers, and there is no budget to
            worry about. A professional club pays its first team, signs players from other clubs, and has to balance the books.
          </p>
          {offer.open ? (
            <>
              <p style={{ fontSize: fs(12.5), color: fg('#E8DCC6'), lineHeight: lh(1.5), margin: '0 0 10px' }}>
                The board is ready to make the club professional. It will put in {money(START_FUND)} to start, and the first team will all
                sign two-season contracts at their asking wages. Players can then be signed from other clubs in the registration windows.
                Two seasons in a row in debt and the club goes back to semi-professional.
              </p>
              <button style={S.btn(true)} onClick={() => act(goPro(league))}>Go professional</button>
            </>
          ) : (
            <p style={{ ...note, color: fg('#C4B49A') }}>{offer.why}</p>
          )}
        </div>
        {offer.open && forecastPanel('What a professional season would look like')}
        {(f && f.history && f.history.length > 0) && (
          <div style={{ ...S.panel, marginTop: 12 }}>
            <h2 style={S.h}>Past accounts</h2>
            {f.history.slice(-5).reverse().map((h) => (
              <div key={h.seasonNo} style={{ fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.6) }}>
                Season {h.seasonNo}, {h.division}: {h.net >= 0 ? 'made' : 'lost'} {money(Math.abs(h.net))}{h.dropped ? ' · went back to semi-professional' : ''}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  const season = f.season && f.season.seasonNo === league.seasonNo ? f.season : { income: {}, costs: {} };
  const squad = registeredOf(you);
  const signBlock = canSign(league);
  const win = registrationWindow(league);
  const targets = signingTargets(league);
  const shown = showAll ? targets : targets.slice(0, 12);
  const recordOf = (t) => {
    const st = t.club.seasonStats && t.club.seasonStats[t.player.id];
    if (!st || !st.matches) return t.reserve ? 'in their reserves' : 'not played yet';
    return `${st.matches} match${st.matches === 1 ? '' : 'es'}${st.goals ? `, ${st.goals} goals` : ''}${st.intercepts ? `, ${st.intercepts} int.` : ''}`;
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(280px, 1fr) minmax(300px, 1.2fr)'), gap: 12 }}>
      <div>
        <div style={S.panel}>
          <h2 style={S.h}>The budget · season {league.seasonNo}</h2>
          {replyLine}
          <p style={{ fontSize: fs(22), fontWeight: 700, color: f.balance < 0 ? fg('#E08A6E') : fg('#F5E9D4'), margin: '0 0 2px' }}>{money(f.balance)}</p>
          <p style={note}>In the bank.{f.debtSeasons ? ` The club ended last season in debt: ${DEBT_SEASONS_TO_DROP - f.debtSeasons} more season${DEBT_SEASONS_TO_DROP - f.debtSeasons === 1 ? '' : 's'} like it and the board takes it back to semi-professional.` : ''}</p>
          <div style={{ display: 'grid', gridTemplateColumns: cols('1fr 1fr', { tablet: '1fr' }), gap: 12 }}>
            <div><div style={{ fontSize: fs(10), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 3 }}>In so far</div><MoneyRows rows={season.income} S={S} sign="" /></div>
            <div><div style={{ fontSize: fs(10), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 3 }}>Out so far</div><MoneyRows rows={season.costs} S={S} sign="" /></div>
          </div>
          {f.lastCrowd ? <p style={{ ...note, margin: '8px 0 0' }}>Last home crowd: {f.lastCrowd.toLocaleString('en-GB')}, at {money((PRO_DIVISIONS[league.division] || PRO_DIVISIONS.D2).ticket)} a ticket.</p> : null}
        </div>
        {forecastPanel('The season ahead')}
        <div style={{ ...S.panel, marginTop: 12 }}>
          <h2 style={S.h}>Contracts · {money(wageBill(league))} a season</h2>
          <p style={note}>Every first-team player is paid. A player brought up from the reserves signs for two seasons at her asking wage; one stood down stops being paid. When a contract ends it renews for two seasons at what she is worth then.</p>
          {squad.map((p) => {
            const k = contractOf(league, p.id);
            return (
              <div key={p.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 1.4fr) 80px 90px auto', gap: 8, alignItems: 'center', fontSize: fs(11.5),
                                       padding: '5px 0', borderBottom: `1px solid ${bd('#2C251C')}`, color: fg('#C4B49A') }}>
                <button onClick={() => onOpen && onOpen(p.id)} style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', color: fg('#E8DCC6'), cursor: 'pointer', font: 'inherit' }}>
                  {p.pos} · {p.name}
                </button>
                <span>{k ? money(k.wage) : '—'}</span>
                <span style={{ color: fg('#8A7758') }}>{k ? (k.until <= league.seasonNo ? 'ends this season' : `to season ${k.until}`) : ''}</span>
                {win.open ? <button style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10.5) }} onClick={() => act(releasePlayer(league, p.id))}>Let go</button> : <span />}
              </div>
            );
          })}
        </div>
      </div>
      <div>
        <div style={S.panel}>
          <h2 style={S.h}>Signings</h2>
          <p style={note}>
            Offer a contract to a player at another club in the division, at her asking wage. There is no fee and no haggling: she says yes or no,
            and gives one answer each window. A player who is unhappy, or not getting a game, is more likely to come; the best player at a club above you, less.
          </p>
          {signBlock && <p style={{ ...note, color: fg('#E3C98A') }}>{signBlock}</p>}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', margin: '0 0 8px', fontSize: fs(11), color: fg('#8A7758') }}>
            Contract length:
            {CONTRACT_SEASONS.map((n) => (
              <button key={n} style={{ ...S.btn(seasons === n), padding: '3px 8px', fontSize: fs(10.5) }} onClick={() => setSeasons(n)}>{n} season{n === 1 ? '' : 's'}</button>
            ))}
          </div>
          {shown.map((t) => {
            const asked = f.offers && f.offers[t.player.id] === `${league.seasonNo}:${league.week}`;
            return (
              <div key={t.player.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 1.5fr) minmax(110px, 1fr) 70px auto', gap: 8, alignItems: 'center',
                                              fontSize: fs(11.5), padding: '5px 0', borderBottom: `1px solid ${bd('#2C251C')}`, color: fg('#C4B49A') }}>
                <span style={{ color: fg('#E8DCC6') }}>{t.player.pos} · {t.player.name} <span style={{ color: fg('#7A6849') }}>{t.player.age}</span></span>
                <span style={{ color: fg('#8A7758') }}>{t.club.name} · {recordOf(t)}</span>
                <span>{money(t.asking)}</span>
                <button disabled={!!signBlock || asked} style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10.5), opacity: signBlock || asked ? 0.45 : 1 }}
                        onClick={() => act(offerContract(league, t.player.id, seasons))}>{asked ? 'Said no' : 'Offer'}</button>
              </div>
            );
          })}
          {targets.length > 12 && (
            <button style={{ ...S.btn(false), marginTop: 8 }} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${targets.length}`}</button>
          )}
        </div>
      </div>
    </div>
  );
}

function CupTab({ league, you, S, onChange, onOpen }) {
  const played = cupThisSeason(league);
  const week = cupWeek(league);
  const history = (league.cupHistory || []).filter((h) => !played || h.seasonNo !== played.seasonNo).slice(-6).reverse();
  const note = { fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5) };
  const nameOf = (id) => {
    const p = [...you.team.players, ...(you.development || [])].find((x) => x.id === id);
    return p ? p.name : null;
  };
  const rules = (
    <p style={note}>
      A one-day knockout for the eight clubs in your division: quarter-finals, semi-finals and the final, all on the Sunday after
      week {week}, the week before the mid-season window. Five a side (GS, GA, C, GD, GK), four six-minute quarters and rolling subs:
      each bib has a starter and can have a sub, who plays the second and fourth quarters. Long shots are worth 2 or 3, and in your
      power play quarter your goals count double. Pick anyone at the club, from the first team or the reserves: it is a first-team
      match for a reserve, and a chance to see what she can do before the window.
    </p>
  );
  const past = history.length > 0 && (
    <div style={{ ...S.panel, marginTop: 12 }}>
      <h2 style={S.h}>Past winners</h2>
      {history.map((h) => (
        <div key={h.seasonNo} style={{ fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.6) }}>
          Season {h.seasonNo}: <strong style={{ color: fg('#E8DCC6') }}>{h.winnerName}</strong>
          {h.yourResult ? <span style={{ color: fg('#8A7758') }}> · you: {h.yourResult.toLowerCase()}</span> : null}
        </div>
      ))}
    </div>
  );

  if (played) {
    const mine = Object.entries(played.players).filter(([, s]) => s.clubId === you.id)
      .sort((a, b) => (b[1].quarters - a[1].quarters) || (b[1].points - a[1].points));
    return (
      <div>
        <div style={S.panel}>
          <h2 style={S.h}>{CUP_NAME} · season {played.seasonNo}</h2>
          <p style={{ fontSize: fs(13), color: fg('#E8DCC6'), margin: '0 0 6px' }}>
            {played.winnerId === you.id ? 'Winners!' : played.yourResult || 'You did not play.'}
            <span style={{ color: fg('#8A7758'), fontSize: fs(11.5) }}> · cup winners: {played.winnerName}</span>
          </p>
          {played.best && (
            <p style={note}>Player of the tournament: <strong style={{ color: fg('#E3C98A') }}>{played.best.name}</strong> ({played.best.clubName}),
              {' '}{played.best.points} point{played.best.points === 1 ? '' : 's'}, {played.best.gains} ball{played.best.gains === 1 ? '' : 's'} won back.</p>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: cols('repeat(3, minmax(0, 1fr))', { tablet: '1fr' }), gap: 10 }}>
            {played.rounds.map((rd) => (
              <div key={rd.name}>
                <div style={{ fontSize: fs(9.5), letterSpacing: ls('1.2px'), textTransform: tt('uppercase'), color: fg('#7A6849'), marginBottom: 5 }}>{rd.name === 'Final' ? 'Final' : `${rd.name}s`}</div>
                {rd.matches.map((mt, i) => {
                  const mineHere = mt.home === you.id || mt.away === you.id;
                  const side = (id, nm, sc) => (
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8,
                                  color: mt.winner === id ? fg('#E8DCC6') : fg('#8A7758'), fontWeight: id === you.id ? 800 : 400 }}>
                      <span>{nm}</span><span>{sc}</span>
                    </div>
                  );
                  return (
                    <div key={i} style={{ fontSize: fs(11.5), padding: '6px 8px', marginBottom: 6, borderRadius: 4,
                                          background: bg('#1E1811'), border: `1px solid ${mineHere ? bd('#6B5325') : bd('#2C251C')}` }}>
                      {side(mt.home, mt.homeName, mt.score.home)}
                      {side(mt.away, mt.awayName, mt.score.away)}
                      <div style={{ fontSize: fs(10), color: fg('#6B5B42'), marginTop: 2 }}>
                        By quarter {mt.quarters.map((q) => q.join('–')).join(', ')}{mt.goldenGoal ? ', then golden goal' : ''}
                        {' '}· power plays Q{mt.powerPlay.home} and Q{mt.powerPlay.away}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div style={{ ...S.panel, marginTop: 12 }}>
          <h2 style={S.h}>Your players on the day</h2>
          {mine.length === 0 && <p style={note}>Nobody played.</p>}
          {mine.map(([id, st]) => (
            <div key={id} style={{ display: 'grid', gridTemplateColumns: 'minmax(150px, 1.4fr) 60px 1fr', gap: 10, fontSize: fs(11.5), padding: '5px 0',
                                   borderBottom: `1px solid ${bd('#2C251C')}`, color: fg('#C4B49A') }}>
              <span>
                {onOpen && nameOf(id) ? (
                  <button onClick={() => onOpen([...you.team.players, ...(you.development || [])].find((x) => x.id === id))}
                          style={{ background: 'transparent', border: 'none', padding: 0, font: 'inherit', color: fg('#E8DCC6'), cursor: 'pointer', borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{st.name}</button>
                ) : st.name}
                {st.reserve && <span style={{ fontSize: fs(9.5), color: fg('#9FBF9F'), marginLeft: 6 }}>reserves</span>}
              </span>
              <strong style={{ color: ac(POSITIONS[st.pos] ? POSITIONS[st.pos].colour : '#C4B49A') }}>{st.pos}</strong>
              <span>
                {st.quarters} quarter{st.quarters === 1 ? '' : 's'}
                {st.points ? `, ${st.points} point${st.points === 1 ? '' : 's'}${st.longGoals ? ` (${st.longGoals} from long range)` : ''}` : ''}
                {st.gains ? `, ${st.gains} ball${st.gains === 1 ? '' : 's'} won back` : ''}
              </span>
            </div>
          ))}
          <p style={{ ...note, marginTop: 8, marginBottom: 0 }}>Everyone who played gained match experience in her bib. The next {CUP_NAME} is after week {week} next season.</p>
        </div>
        {past}
      </div>
    );
  }

  const pick = cupPickOf(league);
  const line = cupLineupFor(league);
  const cands = cupCandidates(you);
  const toGo = week - league.week;
  const reservesIn = FAST5_POS.flatMap((pos) => [line.slots[pos].starter, line.slots[pos].sub])
    .filter((id) => id && cands.some((c) => c.player.id === id && c.group === 'reserves')).length;
  const set = (pos, role, id) => { setCupSlot(league, pos, role, id || null); onChange(); };
  const select = (pos, role) => {
    const chosen = pick.slots[pos][role];
    const auto = line.chosenBy[`${pos}:${role}`] === 'assistant' ? nameOf(line.slots[pos][role]) : null;
    const option = (c) => (
      <option key={c.player.id} value={c.player.id} disabled={!c.available}>
        {c.player.name} · {positionRating(c.player, pos).toFixed(1)}{c.available ? '' : ' (unavailable)'}
      </option>
    );
    return (
      <select value={chosen || ''} aria-label={`${pos} ${role}`} onChange={(e) => set(pos, role, e.target.value)}
              style={{ width: '100%', fontSize: fs(11), background: bg('#2A2319'), color: chosen ? fg('#E8DCC6') : fg('#8A7758'),
                       border: `1px solid ${chosen ? bd('#6B5325') : bd('#3E342A')}`, borderRadius: 4, padding: '4px 5px' }}>
        <option value="">{auto ? `Assistant’s pick: ${auto}` : role === 'sub' ? '— no sub —' : '— nobody —'}</option>
        <optgroup label="First team">{cands.filter((c) => c.group === 'first').map(option)}</optgroup>
        <optgroup label="Reserves">{cands.filter((c) => c.group === 'reserves').map(option)}</optgroup>
      </select>
    );
  };
  return (
    <div>
      <div style={S.panel}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={{ ...S.h, flex: 1 }}>
            {CUP_NAME} · {toGo > 0 ? `after week ${week}, in ${toGo} week${toGo === 1 ? '' : 's'}` : toGo === 0 ? 'this Sunday, after this week’s match' : `after week ${week}`}
          </h2>
          <button onClick={() => { clearCupPick(league); onChange(); }} style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10) }}>{up('CLEAR')}</button>
        </div>
        {rules}
        {!isCompact() && (
          <div style={{ display: 'grid', gridTemplateColumns: '50px 1fr 1fr', gap: '0 12px', fontSize: fs(9), letterSpacing: ls('1px'),
                        textTransform: tt('uppercase'), color: fg('#7A6849'), padding: '0 0 5px', borderBottom: `1px solid ${bd('#2C251C')}` }}>
            <span>Bib</span><span>Starter · quarters 1 and 3, and 2 and 4 with no sub</span><span>Sub · quarters 2 and 4</span>
          </div>
        )}
        {FAST5_POS.map((pos) => (
          <div key={pos} style={{ display: 'grid', gridTemplateColumns: cols('50px 1fr 1fr', { tablet: '50px 1fr' }), gap: '6px 12px', alignItems: 'center',
                                  padding: '7px 0', borderBottom: `1px solid ${bd('#2C251C')}` }}>
            <strong style={{ color: ac(POSITIONS[pos].colour), fontSize: fs(13) }}>{pos}</strong>
            {select(pos, 'starter')}
            {isCompact() && <span />}
            {select(pos, 'sub')}
          </div>
        ))}
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 10, fontSize: fs(11.5), color: fg('#C4B49A') }}>
          <label>
            Power play:{' '}
            <select value={pick.powerPlay} onChange={(e) => { setCupPowerPlay(league, e.target.value); onChange(); }}
                    style={{ fontSize: fs(11), background: bg('#2A2319'), color: fg('#E8DCC6'), border: `1px solid ${bd('#3E342A')}`, borderRadius: 4, padding: '3px 5px' }}>
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>Quarter {q}</option>)}
            </select>
          </label>
          <span style={{ color: fg('#8A7758') }}>
            {reservesIn ? `${reservesIn} reserve${reservesIn === 1 ? '' : 's'} in the side.` : 'No reserves in the side.'}
            {' '}Any bib you leave, the assistant fills: first-team starters and reserve subs.
          </span>
        </div>
      </div>
      {past}
    </div>
  );
}

function IndividualFocusPage({ league, you, squad, reserves = [], individual, setIndividual, trainingDone, squadSession, onOpen, S }) {
  const everyone = [...squad, ...reserves];
  const setCount = everyone.filter((p) => individual[p.id]).length;
  const reserveSession = reserveSessionFor(league.week);
  const tip = (label, title, body, w = 240) => (
    <Info title={title} body={body} width={w}>
      <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{label}</span>
    </Info>
  );
  return (
    <div style={S.panel}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <h2 style={{ ...S.h, flex: 1 }}>Individual focus · {setCount} of {everyone.length} chosen by you</h2>
        {!trainingDone && setCount > 0 && (
          <button onClick={() => setIndividual({})} style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10) }}>{up("CLEAR ALL")}</button>
        )}
      </div>
      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5) }}>
        Every player does some extra work of her own, on top of the squad session, and so does every reserve, on top of the reserves’ session. Choose it for her, or leave her choice: she picks a skill her usual position needs. What you choose carries on from week to week until you change it.
        {trainingDone ? ' This week’s training is done; changes now apply from next week.' : ''}
      </p>
      {!isCompact() && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(170px, 1.1fr) minmax(250px, 1.3fr) minmax(220px, 1.6fr) minmax(160px, 0.9fr)',
                    gap: '0 14px', fontSize: fs(9), letterSpacing: ls('1px'), textTransform: tt('uppercase'), color: fg('#7A6849'),
                    padding: '0 0 5px', borderBottom: `1px solid ${bd('#2C251C')}` }}>
        <span>{tip('Player', 'Player', 'Her usual position, and the positions you have played her in this season, by quarters.')}</span>
        <span>{tip('Skills', 'Skills', 'All twelve of her skills. The ones her usual position uses most are underlined.')}</span>
        <span>{tip(`Last ${FORM_MATCHES} matches`, 'Recent matches', `Her numbers over the last ${FORM_MATCHES} matches she played, her best match among them, and any awards.`)}</span>
        <span>{tip('Extra work', 'Extra work', 'Her own session this week. If you leave it, she chooses one for a skill her usual position needs. What you choose stays set until you change it.')}</span>
      </div>}
      {everyone.map((p, idx) => {
        const reserve = idx >= squad.length;
        const session = reserve ? reserveSession : squadSession;
        const f = recentForm(league, p);
        const keys = POS_KEY_ATTRS[preferredPos(p)] || [];
        const mor = you.morale && you.morale[p.id];
        return (
          <React.Fragment key={p.id}>
          {reserve && idx === squad.length && (
            <div style={{ fontSize: fs(9.5), letterSpacing: ls('1.2px'), textTransform: tt('uppercase'), color: fg('#7A6849'), padding: '14px 0 4px', borderBottom: `1px solid ${bd('#2C251C')}` }}>
              Reserves · their session this week: {TRAINING[reserveSession].label}
            </div>
          )}
          <div style={{ display: 'grid', gap: isCompact() ? '8px 14px' : '0 14px', alignItems: 'start', padding: isCompact() ? '11px 0' : '9px 0', borderBottom: `1px solid ${bd('#2C251C')}`,
                                   gridTemplateColumns: cols('minmax(170px, 1.1fr) minmax(250px, 1.3fr) minmax(220px, 1.6fr) minmax(160px, 0.9fr)', { tablet: 'minmax(0, 1fr) minmax(0, 1fr)' }) }}>
            {/* Who she is, and where she has been playing */}
            <div>
              <div style={{ fontSize: fs(12.5), color: fg('#E8DCC6') }}>
                {onOpen ? (
                  <button onClick={() => onOpen(p)} title={`Open ${p.name}’s page`}
                          style={{ background: 'transparent', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer',
                                   textAlign: 'left', borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{p.name}</button>
                ) : p.name}
                {mor && <span style={{ fontSize: fs(9.5), color: ac(moodWord(mor.value).c), marginLeft: 6 }}>{moodWord(mor.value).t}</span>}
              </div>
              <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginTop: 2 }}>
                {isAllRounder(p)
                  ? <>Happy anywhere: <strong style={{ color: ac(ALL_ROUNDER_COLOUR) }}>an all-rounder</strong></>
                  : <>Prefers <strong style={{ color: ac(prefColour(p)) }}>{prefLabel(p)}</strong></>}
              </div>
              <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginTop: 1 }}>
                {f.mostPlayed.length ? (
                  <>
                    {f.spreadSeason ? 'Played this season: ' : 'Played: '}
                    {f.mostPlayed.slice(0, 3).map(([pos, q], i) => (
                      <span key={pos}>
                        {i > 0 && ', '}
                        <strong style={{ color: ac(POSITIONS[pos].colour) }}>{pos}</strong>
                        <span style={{ color: fg('#6B5B42') }}> {q}q</span>
                      </span>
                    ))}
                  </>
                ) : <span style={{ color: fg('#5C4E39') }}>{reserve ? 'In the reserves' : 'No matches recorded yet'}</span>}
              </div>
            </div>

            {/* Every skill */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '2px 4px' }}>
              {FOCUS_SKILLS.map((k) => (
                <Info key={k} block title={`${SKILL_INFO[k].label} — ${SKILL_INFO[k].short}`} body={SKILL_INFO[k].text} width={230}>
                  <span style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'baseline', gap: 4, fontSize: fs(10.5),
                                 borderBottom: keys.includes(k) ? `1px solid ${bd(POSITIONS[preferredPos(p)].colour)}` : '1px solid transparent' }}>
                    <span style={{ color: fg('#6B5B42'), fontSize: fs(9.5) }}>{FOCUS_ABBR[k]}</span>
                    <span style={{ color: ac(attrColour(p.attr[k])), fontWeight: keys.includes(k) ? 800 : 600 }}>{p.attr[k]}</span>
                  </span>
                </Info>
              ))}
            </div>

            {/* Recent matches */}
            <div style={{ fontSize: fs(11), lineHeight: lh(1.45) }}>
              {f.recent.length ? (
                <>
                  <div style={{ color: fg('#C4B49A') }}>
                    {f.recent.length} match{f.recent.length === 1 ? '' : 'es'}, {f.tot.quarters} quarter{f.tot.quarters === 1 ? '' : 's'}, mostly at {f.formPos}.
                    {positionBits(f.formPos, f.tot, f.tot.quarters).length ? ` She ${andList(positionBits(f.formPos, f.tot, f.tot.quarters))}.` : ''}
                  </div>
                  {f.best && f.recent.length > 1 && positionBits(f.best.e.pos, f.best.e.stats, f.best.e.quarters).length > 0 && (
                    <div style={{ color: fg('#9FBF9F') }}>
                      Best match: at {f.best.e.pos} against {f.best.r.opponent} in week {f.best.r.week}, she {andList(positionBits(f.best.e.pos, f.best.e.stats, f.best.e.quarters))}.
                    </div>
                  )}
                  {(f.tot.turnovers > 0 || f.tot.penalties > 0) && (
                    <div style={{ color: fg('#8A7758'), fontSize: fs(10.5) }}>
                      {[f.tot.turnovers ? `${f.tot.turnovers} turnover${f.tot.turnovers === 1 ? '' : 's'}` : null,
                        f.tot.penalties ? `${f.tot.penalties} penalt${f.tot.penalties === 1 ? 'y' : 'ies'} against` : null].filter(Boolean).join(', ')}.
                    </div>
                  )}
                  {(f.ppom > 0 || f.theirs > 0) && (
                    <div style={{ color: fg('#E3C98A'), fontSize: fs(10.5) }}>
                      {[f.ppom ? `Players' Player of the Match ×${f.ppom}` : null,
                        f.theirs ? `Coach's Player of the Match ×${f.theirs}` : null].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </>
              ) : (
                <span style={{ color: fg('#5C4E39') }}>{reserve ? 'Plays in the reserves’ weekly game.' : f.matches ? 'Not played lately.' : 'No matches recorded yet.'}</span>
              )}
            </div>

            {/* Her extra work */}
            <div>
              <select value={individual[p.id] || ''}
                      onChange={(e) => setIndividual((prev) => ({ ...prev, [p.id]: e.target.value || null }))}
                      style={{ width: '100%', fontSize: fs(11), background: bg('#2A2319'), color: individual[p.id] ? fg('#E8DCC6') : fg('#8A7758'),
                               border: `1px solid ${individual[p.id] ? bd('#6B5325') : bd('#3E342A')}`, borderRadius: 4, padding: '4px 5px' }}>
                <option value="">{(() => { const own = ownFocusFor(p, session); return own ? `Her choice: ${TRAINING[own].label}` : '— none —'; })()}</option>
                {TRAINING_KEYS.map((k) => (
                  <option key={k} value={k}>{sessionOption(k)}</option>
                ))}
              </select>
            </div>
          </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

/* The six team plans. */
const ALL_PLANS = ['patient', 'fast'].flatMap((a) => ['oneOnOne', 'zone', 'pressureFeed']
  .map((d) => ({ attackStyle: a, defenceStyle: d })));

/* THE FOUR AREAS TRAINING BUILDS, in the order the Training tab shows them.
   Each sub-tab opens with the area's intro: what it is, in netball terms,
   and which routes build it. Nothing here says how much anything is worth;
   the manager learns that from what happens in matches. */
const TRAINING_AREAS = [
  { id: 'players', tab: 'Players', title: 'What each player can do',
    intro: 'Her skills, and the bad habits she still has. Choose a squad session here. Each one works mainly on skills. Some also work on understanding and bad habits. The tags on each card name the skills it trains, the main ones first. Every player also does extra work of her own in Individual focus, below. You can choose it, or leave it to her. And every quarter she plays teaches her something about the position she plays.' },
  { id: 'team', tab: 'The team', title: 'What the team can do',
    intro: 'The moves the team practises together, and how well the players understand the game. For this week’s squad session, choose a session here, or practise a move from the playbook. Players also learn in matches: every quarter teaches the parts of the game her position lives with.' },
  { id: 'plan', tab: 'The plan', title: 'How well the team knows its plan',
    intro: 'Your team plan is how the team plays. It says how they attack: patient build-up, or a fast break. And how they defend: one on one, guarding areas (a zone), or protecting the edge of the circle. A team that knows its plan well plays it without thinking. Some plans work better against some opponents.' },
  { id: 'fitness', tab: 'Fitness', title: 'Fitness',
    intro: 'How much energy the players have. It depends on fitness work in training, on rest, and on how many quarters each player plays.' },
];
/* A session's `area` in the training table, to the sub-tab it lives on. */
const AREA_OF = { player: 'players', team: 'team', fitness: 'fitness' };
const PLAN_DRILL_ABOUT = 'Every player learns where she should be in attack and in defence, until she does it without thinking: who runs, who stays, who helps, and where the space will be. It takes the whole squad session.';
const REST_ABOUT = 'Rest is part of training. Players recover between matches, and more so when they sit out a quarter or a match.';
const SCHOOL_VISIT_ABOUT = 'No squad session this week. Instead, the coaches run a session at a university or college club. It is how new players find out about this one.';

/* One squad session to choose: what the girls do, and what it is for. */
function SessionCard({ id, picked, locked, onPick, S }) {
  const t = TRAINING[id];
  return (
    <button onClick={locked ? undefined : onPick} disabled={locked}
            style={{ ...S.btn(picked), display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'stretch',
                     width: '100%', textAlign: 'left', padding: '10px 12px',
                     cursor: locked ? 'default' : 'pointer', opacity: locked && !picked ? 0.7 : 1 }}>
      <div style={{ fontWeight: 700, fontSize: fs(12.5), marginBottom: 3 }}>{t.label}</div>
      <div style={{ fontSize: fs(10.5), fontWeight: 600, lineHeight: lh(1.4), marginBottom: 6, opacity: 0.85 }}>{t.blurb}</div>
      {/* Dyslexia mode: the long description only on the chosen card, so the
          choice is between short summaries. */}
      {(!dyslexic() || picked) && (
        <div style={{ fontSize: fs(11), fontWeight: 400, lineHeight: lh(1.5), color: picked ? fg('#2A2114') : fg('#A8977A') }}>{t.about}</div>
      )}
      {dyslexic() && !picked && !locked && (
        <div style={{ fontSize: fs(10.5), fontWeight: 400, color: fg('#8A7758') }}>Choose it to read more.</div>
      )}
      {/* What it builds: skills, understanding, bad habits. */}
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 7 }}>
        {/* The skills by name, most first, so a reader looking for one
            (speed, say) can find the session that trains it. */}
        {sessionSkills(id).map(({ k, label, main }) => (
          <span key={k} style={{ fontSize: fs(9.5), fontWeight: main ? 700 : 500, letterSpacing: ls('0.4px'), padding: '1px 6px', borderRadius: 3,
                                 border: `1px solid ${picked ? bd('#6B5325') : bd('#3E342A')}`, color: picked ? fg('#2A2114') : fg(main ? '#C4B49A' : '#8A7758') }}>
            {skillIcon(k) && <span aria-hidden="true" style={{ marginRight: 4 }}>{skillIcon(k)}</span>}{label}{main ? '' : ' (a little)'}
          </span>
        ))}
        {sessionBuilds(id).filter((b) => b !== 'skills').map((b) => (
          <span key={b} style={{ fontSize: fs(9.5), fontWeight: 600, letterSpacing: ls('0.4px'), padding: '1px 6px', borderRadius: 3,
                                 border: `1px solid ${picked ? bd('#6B5325') : bd('#3E342A')}`, color: picked ? fg('#2A2114') : fg('#8A7758') }}>
            {b}
          </span>
        ))}
      </div>
    </button>
  );
}

function SchoolVisitCard({ picked, locked, onPick, S }) {
  return (
    <button onClick={locked ? undefined : onPick} disabled={locked}
            style={{ ...S.btn(picked), display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'stretch',
                     width: '100%', textAlign: 'left', padding: '10px 12px',
                     cursor: locked ? 'default' : 'pointer', opacity: locked && !picked ? 0.7 : 1 }}>
      <div style={{ fontWeight: 700, fontSize: fs(12.5), marginBottom: 3 }}>University visit</div>
      <div style={{ fontSize: fs(11), fontWeight: 400, lineHeight: lh(1.5), color: picked ? fg('#2A2114') : fg('#A8977A') }}>{SCHOOL_VISIT_ABOUT}</div>
    </button>
  );
}

/* In dyslexia mode a news story's colour also comes with a mark, so the
   colour is never the only sign of what kind of story it is. */
const NEWS_MARK = { press: '■', tier: '▲', skill: '▲', lapse: '◆', out: '✗', morale: '●', arrival: '★', flounder: '▼' };

/* THE SESSION REPORT, from the assistant coach, after the week's training. */
const REPORT_TONE = {
  good: { mark: '▲', c: '#9FD8A8' },
  bad: { mark: '▼', c: '#E5A99B' },
  flat: { mark: '•', c: '#C4B49A' },
  note: { mark: '◆', c: '#A8C0D8' },
};
function SessionReport({ report, S }) {
  const session = report.lines.filter((l) => l.tone !== 'note');
  const squad = report.lines.filter((l) => l.tone === 'note');
  return (
    <div style={{ ...S.panel, marginBottom: 12, borderColor: bd('#4A5A3A') }}>
      <h2 style={S.h}>
        <Info title="Session report" width={260}
              body="The assistant coach’s report on this week’s training: how it went, who improved, who stood out, and how the squad compares with the other teams in the division.">
          <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Session report</span>
        </Info>
      </h2>
      <div style={{ fontSize: fs(13), color: fg('#E8DCC6'), marginBottom: 8, lineHeight: lh(1.45) }}>{report.headline}</div>
      <div style={{ display: 'grid', gridTemplateColumns: dyslexic() ? '1fr' : cols('repeat(auto-fit, minmax(280px, 1fr))'), gap: dyslexic() ? 12 : '4px 18px', ...(dyslexic() ? { maxWidth: '65ch' } : {}) }}>
        <div>
          {session.map((l, i) => (
            <div key={i} style={{ display: 'flex', gap: 7, fontSize: fs(11.5), lineHeight: lh(1.5), padding: '2px 0', color: fg('#C4B49A') }}>
              <span style={{ color: ac(REPORT_TONE[l.tone].c), fontSize: fs(9), paddingTop: 3 }}>{REPORT_TONE[l.tone].mark}</span>
              <span>{l.text}</span>
            </div>
          ))}
        </div>
        {squad.length > 0 && (
          <div style={dyslexic() ? { borderTop: `1px solid ${bd('#2C251C')}`, paddingTop: 10 } : { borderLeft: `1px solid ${bd('#2C251C')}`, paddingLeft: 12 }}>
            <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 3 }}>
              <Info title="The squad" width={240}
                    body="How your first team compares with the first teams of the other clubs in the division.">
                <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>The squad</span>
              </Info>
            </div>
            {squad.map((l, i) => (
              <div key={i} style={{ fontSize: fs(11.5), lineHeight: lh(1.5), padding: '2px 0', color: fg('#A8C0D8') }}>{l.text}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* THE QUARTER BREAK. Shown at the top of the Line-up tab while the side waits
   for the next quarter: the score, the score quarter by quarter, the team
   numbers so far, and what each of your players has done. Facts only; what to
   make of them is the coach's job. */
/* How a girl's own position is shown in the lists: her bib, or "All" for an
   all-rounder, who is happy anywhere. */
const ALL_ROUNDER_COLOUR = '#D9B45A';
const prefLabel = (p) => (isAllRounder(p) ? 'All' : preferredPos(p));
const prefColour = (p) => (isAllRounder(p) ? ALL_ROUNDER_COLOUR : POSITIONS[preferredPos(p)]?.colour || '#C4B49A');

/* The sideline's priority: set before the match to start that way, or
   changed during it. Not part of the plan, so changing it causes no
   confusion and is not drilled. It lasts until the final whistle. */
const EMPHASIS_CHOICES = [
  ['balanced', 'Balanced', 'Everyone does their usual job at both ends.'],
  ['attack', 'Prioritise attack', 'Push players forward and play the longer ball. Your GA hangs high, pinning their GD back, and plays almost as a second shooter; when you win the ball your WA cuts straight into the pocket and you shoot within a few passes. Neither helps in midfield, so a side that beats your first press has space.'],
  ['defence', 'Prioritise defence', 'Keep players back to make every shot against you harder. Your GA drops into the centre third with the C and WA to screen their attack, and is the outlet when you win the ball. Your passes are shorter and safer, but the GA mostly feeds: she has to work hard to get back into the circle, and tires faster.'],
];
const EMPHASIS_LABEL = { attack: 'prioritising attack', defence: 'prioritising defence' };

function QuarterBreakPanel({ m, kits, lineup, avail, S }) {
  const [open, setOpen] = useState(true);
  const H = m.stats.home || {}, A = m.stats.away || {};
  const n = (v) => v || 0;
  const qs = m.quarterScores || [];
  const perQ = qs.map((q, i) => ({
    home: q.home - (i ? qs[i - 1].home : 0), away: q.away - (i ? qs[i - 1].away : 0),
  }));
  const us = m.score.home, them = m.score.away;
  const col = { home: readable(kits.home.primary), away: readable(kits.away.primary) };
  const done = m.quarter - 1;

  const teamRows = [
    ['Goals / attempts', `${n(H.goals)}/${n(H.shots)}`, `${n(A.goals)}/${n(A.shots)}`, 'Shots that went in, out of all shots taken.'],
    ['Shooting', pct(H.goals, H.shots), pct(A.goals, A.shots), 'The percentage of shots that went in.'],
    ['Centre pass to goal', pct(H.cpGoals, H.cp), pct(A.cpGoals, A.cp), 'Of the attacks that started from a team’s own centre pass, how many ended in a goal.'],
    ['Passes found a teammate', pct(H.passesComplete, H.passes), pct(A.passesComplete, A.passes), 'Of all the passes thrown, how many a teammate caught.'],
    ['Gains', `${n(H.intercepts) + n(H.rebounds)}`, `${n(A.intercepts) + n(A.rebounds)}`, 'Times the defence won the ball: interceptions plus rebounds at their own end.'],
    ['Turnovers', `${n(H.turnovers)}`, `${n(A.turnovers)}`, 'Times the ball was lost without a shot.'],
    ['Penalties', `${n(H.penalties)}`, `${n(A.penalties)}`, 'Penalties given against the team: holding the ball too long, stepping, contact and offside.'],
  ];

  /* Your players, in bib order for whoever is on the sheet, then the rest. */
  const byId = new Map(m.homeTeam.players.map((p) => [p.id, p]));
  const part = (m.participation && m.participation.home) || {};
  const ids = [...new Set([
    ...POS_ORDER.map((pos) => (lineup || {})[pos]).filter(Boolean),
    ...Object.keys(part),
    ...m.homeTeam.players.map((p) => p.id),
  ])].filter((id) => byId.has(id));
  const bibs = (e) => (e ? Object.keys(e.positions).sort((a, b) => POS_ORDER.indexOf(a) - POS_ORDER.indexOf(b)).join(', ') : '');
  const pens = (id) => n(m.infringements && m.infringements.home && m.infringements.home[id]);

  /* Their players who have stood out so far: anyone with a goal, an intercept
     or a rebound, most involved first. */
  const theirs = Object.values((m.participation && m.participation.away) || {})
    .map((e) => ({ e, p: m.awayTeam.players.find((x) => x.id === e.playerId) }))
    .filter(({ e, p }) => p && (e.stats.goals || e.stats.intercepts || e.stats.rebounds))
    .sort((a, b) => (b.e.stats.goals + b.e.stats.intercepts + b.e.stats.rebounds) - (a.e.stats.goals + a.e.stats.intercepts + a.e.stats.rebounds))
    .slice(0, 4);

  const th = { ...S.th(false), padding: '4px 4px', cursor: 'default' };
  const td = { padding: '4px 4px', textAlign: 'right', color: fg('#C4B49A') };
  const tipHead = (label, title, body, left) => (
    <th style={{ ...th, ...(left ? { textAlign: 'left' } : {}) }}>
      <Info title={title} body={body} width={230}>
        <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{label}</span>
      </Info>
    </th>
  );

  /* What the assistant coach saw: a few lines about the match-ups, worth
     reading before deciding who needs a word. */
  const notes = quarterObservations(m);
  const toneCol = { warn: '#D08A7A', good: '#7FA98A', info: '#A8C0D8' };
  const notesPart = notes.length > 0 && (
    <div data-sideline-notes style={{ marginTop: 10, padding: '8px 10px', background: bg('#1E1914'),
                                      border: `1px solid ${bd('#3A3026')}`, borderRadius: 4 }}>
      <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 5 }}>
        <Info title="From the sideline" width={250}
              body="What your assistant noticed about the players on court last quarter. Use it to decide who needs a different instruction, a change of position or a rest.">
          <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>From the sideline</span>
        </Info>
      </div>
      {notes.map((o, i) => (
        <div key={i} style={{ display: 'flex', gap: 7, fontSize: fs(11.5), lineHeight: lh(1.45), padding: '3px 0',
                              color: fg('#D8CBB2') }}>
          <span style={{ color: ac(toneCol[o.tone]), fontWeight: 800 }}>{o.tone === 'good' ? '+' : o.tone === 'warn' ? '!' : '·'}</span>
          <span>{o.text}</span>
        </div>
      ))}
    </div>
  );

  const scorePart = (
          <>
            <div className="nm-scroll-x"><table style={{ borderCollapse: 'collapse', fontSize: fs(11.5), marginBottom: 10 }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: 'left' }}> </th>
                  {perQ.map((_, i) => <th key={i} style={th}>Q{i + 1}</th>)}
                  <th style={th}>Total</th>
                </tr>
              </thead>
              <tbody>
                {[['home', m.homeTeam.name], ['away', m.awayTeam.name]].map(([side, name]) => (
                  <tr key={side} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                    <td style={{ ...td, textAlign: 'left', color: ac(col[side]), whiteSpace: 'nowrap', paddingRight: 10 }}>{name}</td>
                    {perQ.map((q, i) => (
                      <td key={i} style={{ ...td, fontWeight: q[side] > q[side === 'home' ? 'away' : 'home'] ? 700 : 400 }}>{q[side]}</td>
                    ))}
                    <td style={{ ...td, fontWeight: 800, color: fg('#E8DCC6') }}>{m.score[side]}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: 'left' }}>So far</th>
                  <th style={{ ...th, color: ac(col.home) }}>Us</th>
                  <th style={{ ...th, color: ac(col.away) }}>Them</th>
                </tr>
              </thead>
              <tbody>
                {teamRows.map(([label, h, a, tip]) => (
                  <tr key={label} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                    <td style={{ ...td, textAlign: 'left', color: fg('#8A7758') }}>
                      <Info title={label} body={tip} width={230}>
                        <span style={{ borderBottom: `1px dotted ${bd('#3E342A')}` }}>{label}</span>
                      </Info>
                    </td>
                    <td style={{ ...td, color: fg('#E8DCC6') }}>{h}</td>
                    <td style={td}>{a}</td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </>
  );
  const theirsPart = theirs.length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 4 }}>
                  <Info title="Their players so far" width={230}
                        body="Players on the other team who have scored, intercepted or caught a rebound in this match.">
                    <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Their players so far</span>
                  </Info>
                </div>
                {theirs.map(({ e, p }) => (
                  <div key={p.id} style={{ display: 'flex', gap: 7, fontSize: fs(11), padding: '2px 0' }}>
                    <span style={{ width: wd(52), color: ac(POSITIONS[p.pos]?.colour), fontWeight: 700, fontSize: fs(10) }}>{bibs(e)}</span>
                    <span style={{ flex: 1, color: fg('#C4B49A') }}><Face p={p} />{p.name}</span>
                    <span style={{ color: fg('#8A7758'), fontSize: fs(10) }}>
                      {[e.stats.shots ? `${e.stats.goals}/${e.stats.shots} shooting` : null,
                        e.stats.intercepts ? `${e.stats.intercepts} int` : null,
                        e.stats.rebounds ? `${e.stats.rebounds} reb` : null].filter(Boolean).join(' · ')}
                    </span>
                  </div>
                ))}
              </div>
  );
  const yoursPart = (
          <div style={{ overflowX: 'auto', gridColumn: 'span 2' }}>
            <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
              <thead>
                <tr>
                  {tipHead('Your players', 'Your players', 'Everyone in your squad for this match. Players on the team sheet for the next quarter come first, in position order.', true)}
                  {tipHead('Next', 'Next quarter', 'Where she is on the team sheet for the next quarter. A dash means she is not on it.')}
                  {tipHead('Played', 'Positions played', 'The positions she has played in this match.')}
                  {tipHead('Qtrs', 'Quarters', 'How many quarters she has played so far.')}
                  {tipHead('Energy', 'Energy', 'How much she has left. 100% is fresh.')}
                  {tipHead('Pass', 'Passes', 'Passes she threw that a teammate caught, in this match.')}
                  {tipHead('G/Sh', 'Goals / shots', 'Goals scored, out of shots taken, in this match.')}
                  {tipHead('Ast', 'Assists', 'Passes that led straight to a goal, in this match.')}
                  {tipHead('Int', 'Intercepts', 'Passes from the other side that she caught or knocked away, in this match.')}
                  {tipHead('Reb', 'Rebounds', 'Missed shots she claimed, in this match.')}
                  {tipHead('Won', 'Won', 'Times she won the ball in this match because the player she was marking threw it away, or held it too long.')}
                  {tipHead('Mkd', 'Marked', MARKED_TIP)}
                  {tipHead('TO', 'Turnovers', 'Times she lost the ball, without a shot, in this match.')}
                  {tipHead('Pen', 'Penalties', 'Penalties given against her in this match.')}
                </tr>
              </thead>
              <tbody>
                {ids.map((id) => {
                  const p = byId.get(id);
                  const e = part[id];
                  const st = (e && e.stats) || {};
                  const next = POS_ORDER.find((pos) => (lineup || {})[pos] === id);
                  const quiet = (v) => ({ ...td, color: v ? fg('#C4B49A') : fg('#4A3F30') });
                  const av = avail && avail[id];
                  const out = av && !isAvailable(av);
                  return (
                    <tr key={id} style={{ borderTop: `1px solid ${bd('#2C251C')}`, opacity: out ? 0.45 : 1 }}>
                      <td style={{ ...td, textAlign: 'left', color: fg('#E8DCC6'), whiteSpace: 'nowrap' }}>
                        <Face p={p} />{p.name}
                        {out && (
                          <span title={absenceWhy(av)} style={{ fontSize: fs(9), color: ac(ABSENCE_REASONS[av.reason]?.colour), marginLeft: 5, ...(dyslexic() ? { display: 'block', marginLeft: 0, whiteSpace: 'normal' } : {}) }}>
                            {absenceShort(av)}
                          </span>
                        )}
                      </td>
                      <td style={{ ...td, color: ac(next ? POSITIONS[next].colour : fg('#4A3F30')), fontWeight: 700 }}>{next || '—'}</td>
                      <td style={{ ...td, color: fg('#8A7758'), whiteSpace: 'nowrap' }}>{bibs(e) || '—'}</td>
                      <td style={quiet(e && e.quarters)}>{(e && e.quarters) || 0}</td>
                      <td style={td}>{out ? '' : <EnergyPip fatigue={fatigueOf(m, id, true)} />}</td>
                      <td style={quiet(st.passes)}>{n(st.passes)}</td>
                      <td style={quiet(st.shots)}>{st.shots ? `${st.goals}/${st.shots}` : '—'}</td>
                      <td style={quiet(st.assists)}>{n(st.assists)}</td>
                      <td style={quiet(st.intercepts)}>{n(st.intercepts)}</td>
                      <td style={quiet(st.rebounds)}>{n(st.rebounds)}</td>
                      <td style={quiet(st.forced)}>{n(st.forced)}</td>
                      <td style={{ ...td, color: fg('#A8C0D8') }}>{(() => {
                        const main = e ? Object.keys(e.positions).sort((a, b) => e.positions[b] - e.positions[a])[0] : null;
                        return main ? markedCell(main, st) : '';
                      })()}</td>
                      <td style={quiet(st.turnovers)}>{n(st.turnovers)}</td>
                      <td style={{ ...quiet(pens(id)), color: pens(id) ? fg('#E3C98A') : fg('#4A3F30') }}>{pens(id)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          </div>
  );

  /* Dyslexia mode: the same numbers, a piece at a time, with your players'
     columns in groups and named in full. */
  const quiet = (v) => ({ color: v ? fg('#C4B49A') : fg('#5C4E3A') });
  const mainPos = (e) => (e ? Object.keys(e.positions).sort((x, y) => e.positions[y] - e.positions[x])[0] : null);
  const rows = ids.map((id) => ({ id, p: byId.get(id), e: part[id], st: (part[id] && part[id].stats) || {},
    next: POS_ORDER.find((pos) => (lineup || {})[pos] === id), av: avail && avail[id] }));
  const stat = (key, label, tip, get) => ({ key, label, tip, cell: (r) => get(r), style: (r) => quiet(get(r)) });
  const dxGroups = [
    { id: 'where', label: 'Where', cols: [
      { key: 'next', label: 'Next quarter', tip: 'Where she is on the team sheet for the next quarter. A dash means she is not on it.',
        cell: (r) => r.next || '—', style: (r) => ({ color: r.next ? ac(POSITIONS[r.next].colour) : fg('#5C4E3A'), fontWeight: 700 }) },
      { key: 'played', label: 'Played', tip: 'The positions she has played in this match.', cell: (r) => bibs(r.e) || '—', style: () => ({ color: fg('#8A7758') }) },
      stat('qtrs', 'Quarters', 'How many quarters she has played so far.', (r) => (r.e && r.e.quarters) || 0),
      { key: 'energy', label: 'Energy', tip: 'How much she has left. 100% is fresh.',
        cell: (r) => (r.av && !isAvailable(r.av) ? '' : <EnergyPip fatigue={fatigueOf(m, r.id, true)} />) },
    ] },
    { id: 'attack', label: 'Attacking', cols: [
      { key: 'gsh', label: 'Goals / shots', tip: 'Goals scored, out of shots taken, in this match.',
        cell: (r) => (r.st.shots ? `${r.st.goals}/${r.st.shots}` : '—'), style: (r) => quiet(r.st.shots) },
      stat('ast', 'Assists', 'Passes that led straight to a goal, in this match.', (r) => n(r.st.assists)),
    ] },
    { id: 'defend', label: 'Defending', cols: [
      stat('int', 'Intercepts', 'Passes from the other side that she caught or knocked away, in this match.', (r) => n(r.st.intercepts)),
      stat('reb', 'Rebounds', 'Missed shots she claimed, in this match.', (r) => n(r.st.rebounds)),
      stat('won', 'Won', 'Times she won the ball in this match because the player she was marking threw it away, or held it too long.', (r) => n(r.st.forced)),
      { key: 'mkd', label: 'Marked', tip: MARKED_TIP, cell: (r) => (mainPos(r.e) ? markedCell(mainPos(r.e), r.st) : ''), style: () => ({ color: ac('#A8C0D8') }) },
    ] },
    { id: 'mistakes', label: 'Mistakes', cols: [
      stat('to', 'Turnovers', 'Times she lost the ball, without a shot, in this match.', (r) => n(r.st.turnovers)),
      { key: 'pen', label: 'Penalties', tip: 'Penalties given against her in this match.',
        cell: (r) => pens(r.id), style: (r) => ({ color: pens(r.id) ? ac('#E3C98A') : fg('#5C4E3A') }) },
    ] },
  ];
  const dxYours = (
    <GroupedTable S={S} groups={dxGroups} rows={rows} rowKey={(r) => r.id}
                  /* No fading in dyslexia-friendly mode: faded text is hard to
                     read, and the reason under her name already says she is out. */
                  first={{ label: 'Your players', cell: (r) => (
                    <>
                      {r.p.name}
                      {r.av && !isAvailable(r.av) && (
                        <span title={absenceWhy(r.av)} style={{ display: 'block', fontSize: fs(10), color: ac(ABSENCE_REASONS[r.av.reason]?.colour) }}>
                          {absenceShort(r.av)}
                        </span>
                      )}
                    </>
                  ) }} />
  );

  return (
    <div style={{ ...S.panel, marginBottom: 12, borderColor: bd('#6B5325') }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ ...S.h, marginBottom: 0 }}>
          <Info title={done === 2 ? 'Half time' : 'Quarter break'} width={240}
                body={`The match so far, after ${done} quarter${done === 1 ? '' : 's'}. Make any changes on the team sheet, then press START QUARTER ${m.quarter}.`}>
            <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{done === 2 ? 'Half time' : `End of Q${done}`}</span>
          </Info>
        </h2>
        <span style={{ fontSize: fs(20), fontWeight: 800, color: ac(col.home) }}>{m.homeTeam.name} {us}</span>
        <span style={{ fontSize: fs(16), color: fg('#6B5B42') }}>–</span>
        <span style={{ fontSize: fs(20), fontWeight: 800, color: ac(col.away) }}>{them} {m.awayTeam.name}</span>
        <span style={{ flex: 1 }} />
        <button onClick={() => setOpen((o) => !o)} style={{ ...S.btn(false), padding: '4px 9px', fontSize: fs(10) }}>
          {open ? up('HIDE DETAILS') : up('SHOW DETAILS')}
        </button>
      </div>
      {m.awayTactics && (
        <div style={{ fontSize: fs(11), color: fg('#A8C0D8'), marginTop: 5 }}>
          {m.awayTeam.name} are playing {tacticsLabel(m.awayTactics).toLowerCase()}{withTheirGa(m.awayTactics)}; you are playing {tacticsLabel(m.tactics).toLowerCase()}{EMPHASIS_LABEL[m.tactics.emphasis] ? `, ${EMPHASIS_LABEL[m.tactics.emphasis]}` : ''}.
        </div>
      )}

      {open && !dyslexic() && notesPart}
      {open && dyslexic() && (
        <div style={{ marginTop: 12 }}>
          <Steps key={m.quarter} S={S} steps={[
            notesPart && { id: 'notes', title: 'From the sideline', body: notesPart },
            { id: 'score', title: 'Score so far', body: scorePart },
            theirsPart && { id: 'theirs', title: 'Their players', body: theirsPart },
            { id: 'yours', title: 'Your players', body: dxYours },
          ]} />
        </div>
      )}
      {open && !dyslexic() && (
        <div style={{ display: 'grid', gridTemplateColumns: cols('repeat(auto-fit, minmax(250px, 1fr))'), gap: 14, marginTop: 10 }}>
          {/* Quarter by quarter, and the team numbers. */}
          <div>
            {scorePart}
            {theirsPart}
          </div>

          {/* Your players, one row each. */}
          {yoursPart}
        </div>
      )}
    </div>
  );
}

/* The player layout's list: everyone at the club, first team then
   development group, to pick who is shown in detail. */
function PlayerPicker({ you, selected, onSelect, S }) {
  const groups = [['First team', you.team.players], ['Reserves', you.development || []]];
  return (
    <div style={{ ...S.panel, maxHeight: 760, overflowY: 'auto' }}>
      {groups.map(([title, list]) => list.length > 0 && (
        <div key={title} style={{ marginBottom: 10 }}>
          <div style={{ fontSize: fs(10), color: fg('#B39B78'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginBottom: 4 }}>
            <Info title={title} width={240}
                  body={title === 'First team'
                    ? 'The players registered for league matches.'
                    : 'The players who train together each week and play their own games.'}
                  note="Tap a name to see her details.">
              <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>{title} · {list.length}</span>
            </Info>
          </div>
          {list.map((p) => {
            const mo = you.morale && you.morale[p.id];
            const on = selected && selected.id === p.id;
            return (
              <button key={p.id} onClick={() => onSelect(p)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 7, width: '100%', textAlign: 'left',
                        padding: '5px 7px', marginBottom: 2, borderRadius: 4, cursor: 'pointer', fontSize: fs(11.5),
                        background: on ? bg('#33291A') : 'transparent', border: `1px solid ${on ? bd('#C08A3E') : 'transparent'}`,
                        color: on ? fg('#F5E9D4') : fg('#C4B49A'),
                      }}>
                <span style={{ width: wd(22), fontSize: fs(10), fontWeight: 700, color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
                <span style={{ flex: 1 }}><Face you={you} p={p} />{shortName(p.name, [...you.team.players, ...(you.development || [])].map((q) => q.name))}</span>
                {mo && (
                  <Info passThrough title={`Mood: ${moodWord(mo.value).t}`} width={220}
                        body="How she feels about being at the club, in one word: Happy, Settled, Unsettled or Unhappy.">
                    <span style={{ fontSize: fs(10), color: ac(moodWord(mo.value).c) }}>{moodWord(mo.value).t}</span>
                  </Info>
                )}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* What she said when the coach checked in, and the coach's answer. */
/* DEVELOPERS ONLY: the hidden trust state (docs/trust-plan.html, "Seeing
   the hidden state"). Shown on the squad screen only when
   localStorage['nm:dev'] is 'trust'; never reachable from the menus and not
   in Help. Turning it on also starts the story log (league.trustLog), which
   "Copy JSON" hands over with the snapshot for a bug report. */
const DEV_FLAG_KEY = 'nm:dev';
function trustDevOn() {
  try { return localStorage.getItem(DEV_FLAG_KEY) === 'trust'; } catch { return false; }
}

function TrustInspector({ league, S }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { league.trustLogOn = true; }, [league]);
  const snap = trustSnapshot(league);
  const log = league.trustLog || [];
  const copy = () => {
    const text = JSON.stringify({ season: league.seasonNo, week: league.week, snapshot: snap, log }, null, 2);
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1500); };
    try { navigator.clipboard.writeText(text).then(done, () => {}); } catch { /* no clipboard: fine */ }
  };
  const cell = { padding: '3px 8px', fontSize: fs(11), fontFamily: 'monospace', textAlign: 'right', whiteSpace: 'nowrap' };
  const head = { ...cell, color: fg('#8A7758'), textAlign: 'right' };
  return (
    <div style={{ ...S.panel, marginTop: 12 }} data-dev="trust">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <h2 style={S.h}>Developer: trust</h2>
        <button onClick={copy} style={S.btn(true)}>{copied ? 'Copied' : 'Copy JSON'}</button>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', width: '100%' }}>
          <thead><tr>
            {['Name', 'Squad', 'τ', 'Record', 'Base', 'Talk', 'Mood', 'Form', 'Capt', 'Exp'].map((h, i) => (
              <th key={h} style={{ ...head, textAlign: i < 2 ? 'left' : 'right' }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {snap.map((r) => (
              <tr key={r.id}>
                <td style={{ ...cell, textAlign: 'left', fontFamily: 'inherit' }}>{r.name}</td>
                <td style={{ ...cell, textAlign: 'left', fontFamily: 'inherit' }}>{r.squad}</td>
                <td style={cell}>{r.tau.toFixed(3)}</td>
                <td style={cell}>{r.trustRecord.toFixed(3)}</td>
                <td style={cell}>{r.baseline.toFixed(2)}</td>
                <td style={cell}>{r.talkReadiness.toFixed(2)}</td>
                <td style={cell}>{r.mood ?? '—'}</td>
                <td style={cell}>{r.form === null ? '—' : r.form.toFixed(2)}</td>
                <td style={cell}>{r.captain ? 'C' : ''}</td>
                <td style={cell}>{r.expectations.length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <pre style={{ fontSize: fs(10.5), maxHeight: 180, overflow: 'auto', margin: '10px 0 0', color: fg('#B9A88A') }}>
        {log.slice(-20).map((e) => JSON.stringify(e)).join('\n') || 'Story log: nothing yet this session.'}
      </pre>
    </div>
  );
}

function ChatBubble({ chat, onReply, pinned = null, S }) {
  const reply = chat.reply;
  const said = reply ? REPLIES.find((r) => r.id === reply.id) : null;
  const tone = reply ? (reply.outcome === 'good' ? ac('#9FD8A8') : reply.outcome === 'bad' ? ac('#E5A99B') : fg('#C4B49A')) : null;
  return (
    <div style={{
      position: 'relative', margin: '2px 0 12px', padding: '9px 12px', borderRadius: 10,
      background: bg('#2A2318'), border: `1px solid ${bd('#4A3D2A')}`, color: fg('#EDE2CC'),
      fontSize: fs(12), lineHeight: lh(1.5), ...(dyslexic() ? { maxWidth: '65ch' } : {}),
    }}>
      {chat.repeat && (
        <div style={{ fontSize: fs(10), color: fg('#8A7758'), marginBottom: 3 }}>
          You already checked in with {chat.first} this week.
        </div>
      )}
      {pinned && (
        <div style={{ fontSize: fs(10.5), color: fg('#B39B78'), marginBottom: 4 }}>📌 {pinned}</div>
      )}
      💬 {chat.text}
      {!reply && onReply && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
          <span style={{ fontSize: fs(10), color: fg('#8A7758') }}>Answer:</span>
          {REPLIES.map((r) => (
            <button key={r.id} onClick={() => onReply(chat.id, r.id)} title={`${r.label}. You can answer once.`}
                    style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10) }}>
              {up(r.label.toUpperCase())}
            </button>
          ))}
        </div>
      )}
      {reply && (
        <div style={{ marginTop: 7, paddingTop: 6, borderTop: `1px solid ${bd('#4A3D2A')}` }}>
          <div style={{ fontSize: fs(10), color: fg('#8A7758'), marginBottom: 2 }}>You: {said ? said.label.toLowerCase() : ''}.</div>
          <div style={{ color: tone }}>
            {/* Colour is never the only signal in dyslexia-friendly mode. */}
            {dyslexic() && reply.outcome !== 'ok' && <span aria-hidden="true" style={{ marginRight: 6 }}>{reply.outcome === 'good' ? '▲' : '▼'}</span>}
            {reply.text}
          </div>
        </div>
      )}
    </div>
  );
}

/* THE MANAGER'S NOTEBOOK (trust plan, phase 4; notebook.js). What was said
   and when, gathered from what the screen already showed, plus the
   manager's own notes. It never shows anything the game keeps hidden. */
const NOTE_KIND = { checkin: 'Check-in', word: 'A word with her', talk: 'Position talk', role: 'Role', squad: 'Squad', note: 'Your note' };
const NOTE_SHOW = 25;

/* Free text, kept locally while typing and saved when you leave the box. */
function NotebookText({ value, onSave, label }) {
  const [text, setText] = useState(value || '');
  useEffect(() => { setText(value || ''); }, [value]);
  return (
    <label style={{ display: 'block', marginTop: 10 }}>
      <span style={{ fontSize: fs(10.5), color: fg('#8A7758') }}>{label}</span>
      <textarea value={text} maxLength={NOTEBOOK_TEXT_MAX} rows={4}
                onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== (value || '')) onSave(text); }}
                style={{
                  display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 4, padding: '7px 9px', borderRadius: 6,
                  background: bg('#17130E'), color: fg('#EDE2CC'), border: `1px solid ${bd('#4A3D2A')}`,
                  fontFamily: 'inherit', fontSize: fs(12), lineHeight: lh(1.5), resize: 'vertical',
                  ...(dyslexic() ? { letterSpacing: '0.04em', wordSpacing: '0.12em' } : {}),
                }} />
      <span style={{ fontSize: fs(9.5), color: fg('#6F6047') }}>{text.length} / {NOTEBOOK_TEXT_MAX}. Saved when you click away.</span>
    </label>
  );
}

function NotebookEntry({ e, who, onPin, onRemove, S }) {
  const tone = e.outcome === 'good' ? ac('#9FD8A8') : e.outcome === 'bad' ? ac('#E5A99B') : fg('#C4B49A');
  return (
    <div style={{ padding: '7px 0', borderBottom: `1px solid ${bd('#2A241C')}`, fontSize: fs(11.5), lineHeight: lh(1.5) }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
        {who && <strong style={{ color: fg('#E8DCC6'), fontSize: fs(12) }}>{who}</strong>}
        <span style={{ flex: 1, fontSize: fs(9.5), color: fg('#8A7758'), letterSpacing: ls('0.6px'), textTransform: tt('uppercase') }}>
          {e.pinned ? '📌 ' : ''}{NOTE_KIND[e.kind]} · season {e.seasonNo}, week {e.week}
        </span>
        <button onClick={() => onPin(e.n)} title={e.pinned ? 'Unpin it' : 'Pin it to the top of the notebook'}
                style={{ ...S.btn(false), padding: '2px 7px', fontSize: fs(9.5) }}>{up(e.pinned ? 'UNPIN' : 'PIN')}</button>
        {e.kind === 'note' && (
          <button onClick={() => onRemove(e.n)} title="Delete your note"
                  style={{ ...S.btn(false), padding: '2px 7px', fontSize: fs(9.5) }}>{up('DELETE')}</button>
        )}
      </div>
      {e.her && <div style={{ color: fg('#EDE2CC') }}>💬 {e.her}</div>}
      {e.text && <div style={{ color: fg('#E8DCC6') }}>{e.text}</div>}
      {e.you && <div style={{ fontSize: fs(10.5), color: fg('#8A7758') }}>You: {e.you}.</div>}
      {e.reaction && (
        <div style={{ color: tone }}>
          {dyslexic() && e.outcome && e.outcome !== 'ok' && <span aria-hidden="true" style={{ marginRight: 6 }}>{e.outcome === 'good' ? '▲' : '▼'}</span>}
          {e.reaction}
        </div>
      )}
    </div>
  );
}

/* The one notebook, on its own tab: everything that was said and done with
   every girl, and the manager's own lines, in one list. Each entry is marked
   with the girl it is about. Show can narrow it to one girl (a player's
   NOTEBOOK button opens it that way). */
function NotebookTab({ league, you, only, setOnly, onChange, S }) {
  const [line, setLine] = useState('');
  const [about, setAbout] = useState('');
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); setAbout(only && only !== 'club' ? only : ''); }, [only]);
  const nb = notebookOf(you);
  const people = [...you.team.players, ...(you.development || [])];
  const byId = new Map(people.map((p) => [p.id, p]));
  const { pinned, log: all, pageTexts } = allEntries(you, only);
  const log = more ? all : all.slice(0, NOTE_SHOW);
  const who = (id) => {
    if (!id) return <span>🏠 The club</span>;
    const p = byId.get(id);
    return p ? <span><Face you={you} p={p} />{p.name}</span> : <span>A former player</span>;
  };
  const pin = (id) => (n) => { togglePin(you, id, n); onChange(); };
  const remove = (id) => (n) => { removeNote(you, id, n); onChange(); };
  const add = () => { if (addNote(league, you, about || null, line)) { setLine(''); onChange(); } };
  const field = {
    padding: '5px 8px', borderRadius: 5, background: bg('#17130E'), color: fg('#EDE2CC'),
    border: `1px solid ${bd('#4A3D2A')}`, fontFamily: 'inherit', fontSize: fs(11.5),
  };
  const row = ({ e, playerId }) => (
    <NotebookEntry key={e.n} e={e} who={only && only !== 'club' ? null : who(playerId)} onPin={pin(playerId)} onRemove={remove(playerId)} S={S} />
  );
  const shownTexts = pageTexts.filter((t) => byId.has(t.playerId));
  return (
    <div style={{ ...S.panel, marginBottom: 12, maxWidth: 820 }}>
      <h2 style={S.h}>📓 Notebook</h2>
      <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginBottom: 8, lineHeight: lh(1.5) }}>
        What was said, and when, with every player, and your own notes. Players remember what you tell them.
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={line} maxLength={NOTE_LINE_MAX} onChange={(e) => setLine(e.target.value)}
               onKeyDown={(e) => { if (e.key === 'Enter') add(); }}
               placeholder="A line to remember, e.g. told Mia she'd start next week" aria-label="A line to pin"
               style={{ ...field, flex: '1 1 260px' }} />
        <select value={about} onChange={(e) => setAbout(e.target.value)} aria-label="Who the line is about" style={field}>
          <option value="">About: the club</option>
          {people.map((p) => <option key={p.id} value={p.id}>About: {p.name}</option>)}
        </select>
        <button onClick={add} style={{ ...S.btn(true), padding: '4px 10px', fontSize: fs(10) }}>{up('PIN A NOTE')}</button>
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
        <span style={{ fontSize: fs(10.5), color: fg('#8A7758') }}>Show:</span>
        <select value={only || ''} onChange={(e) => setOnly(e.target.value || null)} aria-label="Show entries about" style={field}>
          <option value="">Everyone</option>
          <option value="club">The club only</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {pinned.map(row)}
      {!only && (
        <NotebookText label="Plans, things to try, notes on the opposition" value={nb.club.text} S={S}
                      onSave={(t) => { setClubText(you, t); onChange(); }} />
      )}
      {shownTexts.length > 0 && (!only || only !== 'club') && (
        <div style={{ marginTop: 6 }}>
          {shownTexts.map(({ playerId, text }) => (
            <NotebookText key={playerId} label={<>Longer notes on {who(playerId)}</>} value={text} S={S}
                          onSave={(t) => { setPageText(you, playerId, t); onChange(); }} />
          ))}
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        {log.length === 0 && pinned.length === 0 && (
          <div style={{ fontSize: fs(11), color: fg('#8A7758') }}>Nothing yet. Check-ins, talks and squad moves are written here as they happen.</div>
        )}
        {log.map(row)}
        {!more && all.length > NOTE_SHOW && (
          <button onClick={() => setMore(true)} style={{ ...S.btn(false), padding: '3px 9px', fontSize: fs(10), marginTop: 6 }}>
            {up(`SHOW ALL ${all.length}`)}
          </button>
        )}
      </div>
    </div>
  );
}

/* Why she cannot play, in a few words for a list, and in full for a hint:
   the knock, the excuse she gave, or the label, and how long she is out. */
const absenceLabel = (av) => (av.reason === 'knock' ? av.knock : ABSENCE_REASONS[av.reason]?.label) || 'Unavailable';
/* Why she is out, as shown beside her name. Classic mode: one word, with the
   reason in the tooltip. Dyslexia mode: the reason in full, because a
   tooltip is easy to miss and does not open on a touch screen without a tap. */
function absenceShort(av) {
  const label = absenceLabel(av);
  if (!dyslexic()) return label;
  const why = absenceWhy(av);
  return why.toLowerCase().startsWith(label.toLowerCase()) ? capFirst(why) : `${label}: ${why}`;
}
function absenceWhy(av) {
  const n = av.matchesOut || 0;
  const forN = n > 1 ? `, out for ${n} matches` : '';
  if (av.reason === 'knock') return `${av.knock}${forN}`;
  if (av.reason === 'suspended') return `suspended${forN}`;
  if (av.excuse) return `${av.excuse}${forN}`;
  return (ABSENCE_REASONS[av.reason]?.label || 'unavailable').toLowerCase() + forN;
}

/* A WORD WITH HER (trust plan, phase 3). At the hard moments (stood down,
   short of court time for three matches, the armband taken) the manager can say
   something, with the same five replies as a check-in, or skip it. It does
   not use up her check-in. Nothing here says what she now expects. */
const WORD_INTRO = {
  stoodDown: (f) => `You have just stood ${f} down. A word with her?`,
  dropped: (f, w) => (w && w.why === 'notStarting'
    ? `${f} has not started any of her last four matches. A word with her?`
    : `${f} has had less than two quarters a match in her last three. A word with her?`),
  stripped: (f) => `You have just taken the armband from ${f}. A word with her?`,
};
function WordWithHer({ word, player, onWord, onSkip, S }) {
  const first = player.name.split(' ')[0];
  const reply = word.reply;
  const said = reply ? REPLIES.find((r) => r.id === reply.id) : null;
  const tone = reply ? (reply.outcome === 'good' ? ac('#9FD8A8') : reply.outcome === 'bad' ? ac('#E5A99B') : fg('#C4B49A')) : null;
  return (
    <div style={{
      margin: '2px 0 12px', padding: '9px 12px', borderRadius: 10,
      background: bg('#2A2318'), border: `1px solid ${bd('#4A3D2A')}`, color: fg('#EDE2CC'),
      fontSize: fs(12), lineHeight: lh(1.5), ...(dyslexic() ? { maxWidth: '65ch' } : {}),
    }}>
      🗨️ {WORD_INTRO[word.moment](first, word)}
      {!reply && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
          {REPLIES.map((r) => (
            <button key={r.id} onClick={() => onWord(player.id, word.moment, r.id)} title={`${r.label}. You can say one thing.`}
                    style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10) }}>
              {up(r.label.toUpperCase())}
            </button>
          ))}
          <button onClick={() => onSkip(player.id, word.moment)} title="Say nothing more"
                  style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10), opacity: 0.75 }}>
            {up('SKIP IT')}
          </button>
        </div>
      )}
      {reply && (
        <div style={{ marginTop: 7, paddingTop: 6, borderTop: `1px solid ${bd('#4A3D2A')}` }}>
          <div style={{ fontSize: fs(10), color: fg('#8A7758'), marginBottom: 2 }}>You: {said ? said.label.toLowerCase() : ''}.</div>
          <div style={{ color: tone }}>
            {dyslexic() && reply.outcome !== 'ok' && <span aria-hidden="true" style={{ marginRight: 6 }}>{reply.outcome === 'good' ? '▲' : '▼'}</span>}
            {reply.text}
          </div>
        </div>
      )}
    </div>
  );
}

/* MATCH DAY. Who is arriving tired, and why, before the team sheet is
   settled. Fatigue carries from match to match (a girl who played every
   quarter last week starts a little tired); the odd girl turns up worse than
   the week explains, and says why. */
function MatchDayPanel({ you, S }) {
  /* Who cannot play, and why, first: the reasons live here, beside who is
     arriving tired, rather than in the player lists, where they crowded the
     names (dyslexia log, V11). Then anyone called up to cover. */
  const missing = you.team.players.filter((p) => you.avail && you.avail[p.id] && !isAvailable(you.avail[p.id]));
  const up = you.team.players.filter((p) => p.playingUp);
  const tired = [];
  const carrying = [];
  for (const p of you.team.players) {
    const av = you.avail && you.avail[p.id];
    if (!av || !isAvailable(av)) continue;
    const f = Math.round(startFatigue(av.condition) * 100);
    if (av.arrival) tired.push({ p, av, f });
    else if (f >= 5) carrying.push({ p, f });
  }
  if (!tired.length && !carrying.length && !missing.length && !up.length) return null;
  carrying.sort((a, b) => b.f - a.f);
  const row = { padding: '5px 0', borderBottom: `1px solid ${bd('#2A241C')}`, fontSize: fs(11.5), lineHeight: lh(1.45) };
  return (
    <div style={{ ...S.panel, marginBottom: 12 }}>
      <h2 style={S.h}>Match day</h2>
      {missing.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginBottom: 2 }}>Cannot play this week · {missing.length}</div>
          {missing.map((p) => (
            <div key={p.id} style={{ ...row, color: ac(ABSENCE_REASONS[you.avail[p.id].reason]?.colour || '#A89A7C') }}>
              <strong style={{ color: fg('#E8DCC6') }}><Face you={you} p={p} />{p.name}</strong>{' '}
              <span>{absenceWhy(you.avail[p.id])}.</span>
            </div>
          ))}
        </div>
      )}
      {up.length > 0 && (
        <div style={{ marginBottom: 8 }}>
          <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginBottom: 2 }}>Called up from the reserves · {up.length}</div>
          {up.map((p) => (
            <div key={p.id} style={{ ...row, color: fg('#E3C98A') }}>
              <strong style={{ color: fg('#E8DCC6') }}><Face you={you} p={p} />{p.name}</strong> ({prefLabel(p)}) will play for the first team this week.
            </div>
          ))}
        </div>
      )}
      {(tired.length > 0 || carrying.length > 0) && missing.length + up.length > 0 && (
        <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginBottom: 2 }}>Arriving tired</div>
      )}
      {tired.map(({ p, av, f }) => (
        <div key={p.id} style={{ padding: '5px 0', borderBottom: `1px solid ${bd('#2A241C')}`, fontSize: fs(11.5), lineHeight: lh(1.45), color: fg('#E3C98A') }}>
          <strong style={{ color: fg('#E8DCC6') }}>{p.name}</strong> {av.arrival.text}.
          <span style={{ display: 'block', fontSize: fs(9.5), color: fg('#8A7B4B'), letterSpacing: ls('0.6px'), textTransform: tt('uppercase'), marginTop: 1 }}>
            {ARRIVAL_LABEL[av.arrival.cat]} · will start with about {f}% already in her legs
          </span>
        </div>
      ))}
      {carrying.length > 0 && (
        <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginTop: tired.length ? 7 : 0, lineHeight: lh(1.5) }}>
          Carrying fatigue in from the week: {carrying.map(({ p, f }) => `${p.name.split(' ')[0]} ${f}%`).join(', ')}. A player who has played a lot starts the match tired, and sitting on the bench does not fix all of it.
        </div>
      )}
    </div>
  );
}

/* "I think you might be a GD." The manager suggests a different preferred
   position; whether she agrees is up to her (positionTalk in career.js).
   Nothing about how she will take it is shown before the talk: not her trust
   in you, not the fit. Finding out is the conversation; judging the fit is
   the manager's job. */
/* CLUB ROLES. Captain, and looking after a newer girl. Both are the manager's
   to give; how each girl takes them is hers (career.js, RELATIONSHIPS). */
function ClubRoles({ you, player, onCaptain, onMentor, reply, S }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState('');
  useEffect(() => { setOpen(false); setPick(''); }, [player.id]);
  const first = player.name.split(' ')[0];
  const inFirst = you.team.players.some((x) => x.id === player.id);
  const cap = captainOf(you);
  const isCap = !!(cap && cap.id === player.id);
  const mentor = mentorOf(you, player);
  const mentee = menteeOf(you, player);
  const everyone = [...you.team.players, ...(you.development || [])];
  const choices = everyone.filter((x) => x.id !== player.id && !mentorOf(you, x)
    && !(mentor && mentor.mentor.id === x.id));
  const small = { ...S.btn(false), padding: '3px 8px', fontSize: fs(10) };
  const note = { color: fg('#8A7758') };
  return (
    <div style={{ margin: '0 0 12px', padding: '7px 10px', borderRadius: 5, background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}`, fontSize: fs(11) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span style={note}>
          {isCap ? <strong style={{ color: fg('#E3C98A') }}>Captain</strong>
            : cap ? <>Captain: {cap.name}</> : 'No captain'}
        </span>
        <span style={{ flex: 1 }} />
        {isCap && <button onClick={() => onCaptain(null)} style={small}>{up('STOP BEING CAPTAIN')}</button>}
        {!isCap && inFirst && (
          <button onClick={() => onCaptain(player.id)} title={`Make ${first} captain`} style={small}>{up('MAKE HER CAPTAIN')}</button>
        )}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
        {mentor && <span style={note}>Looked after by {mentor.mentor.name}</span>}
        {mentor && <button onClick={() => onMentor(player.id, null)} style={small}>{up('STOP LOOKING AFTER HER')}</button>}
        {mentee && <span style={note}>Looking after {mentee.name}</span>}
        {mentee && <button onClick={() => onMentor(mentee.id, null)} style={small}>{up('STOP LOOKING AFTER')} {dyslexic() ? mentee.name.split(' ')[0] : mentee.name.split(' ')[0].toUpperCase()}</button>}
        {!mentor && !open && (
          <button onClick={() => setOpen(true)} title={`Ask somebody to look after ${first}`} style={small}>
            {up('ASK SOMEBODY TO LOOK AFTER HER')}
          </button>
        )}
        {!mentor && open && (
          <>
            <span style={{ color: fg('#C4B49A') }}>Ask</span>
            <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Who will look after her"
                    style={{ fontSize: fs(11), background: bg('#2A2319'), color: fg('#E8DCC6'), border: `1px solid ${bd('#3E342A')}`, borderRadius: 4, padding: '3px 4px' }}>
              <option value="">choose…</option>
              {choices.map((x) => (
                <option key={x.id} value={x.id} disabled={!!menteeOf(you, x)}>
                  {x.name}{menteeOf(you, x) ? ' (already looking after somebody)' : ''}
                </option>
              ))}
            </select>
            <span style={{ color: fg('#C4B49A') }}>to look after {first}</span>
            <button onClick={() => { if (pick) { onMentor(player.id, pick); setOpen(false); setPick(''); } }} disabled={!pick}
                    style={{ ...small, opacity: pick ? 1 : 0.35 }}>{up('ASK')}</button>
            <button onClick={() => { setOpen(false); setPick(''); }} style={small}>{up('NOT NOW')}</button>
          </>
        )}
      </div>
      {reply && (
        <div style={{ fontSize: fs(11), color: reply.bad ? ac('#E5A99B') : fg('#E3C98A'), marginTop: 6, lineHeight: lh(1.45), ...(dyslexic() ? { maxWidth: '65ch' } : {}) }}>
          {dyslexic() && reply.bad && <span aria-hidden="true" style={{ marginRight: 6 }}>▼</span>}
          {reply.text}
        </div>
      )}
    </div>
  );
}

function PositionTalk({ league, player, onTalk, reply, S }) {
  const status = positionTalkStatus(league, player.id);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState('');
  useEffect(() => { setOpen(false); setPick(''); }, [player.id]);
  if (!status) return null;
  const first = player.name.split(' ')[0];
  const others = POS_ORDER.filter((pos) => pos !== status.prefers);
  const replyColour = reply ? (reply.bad ? ac('#E5A99B') : reply.outcome === 'agreed' ? ac('#9FD8A8')
    : reply.outcome === 'refused' ? ac('#E5A99B') : ac('#E3C98A')) : null;
  return (
    <div style={{ margin: '0 0 12px', padding: '7px 10px', borderRadius: 5, background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: fs(11) }}>
        <span style={{ color: fg('#8A7758') }}>
          {status.allRounder
            ? <>Happy anywhere: <strong style={{ color: ac(ALL_ROUNDER_COLOUR) }}>an all-rounder</strong>. {first} will play wherever the team needs her.</>
            : <>Prefers <strong style={{ color: ac(POSITIONS[status.prefers].colour) }}>{status.prefers}</strong></>}
        </span>
        <span style={{ flex: 1 }} />
        {!open && !status.allRounder && (
          <button onClick={() => setOpen(true)} disabled={!status.canTalk}
                  title={status.canTalk ? `Suggest to ${first} that a different position is hers`
                    : `You talked to ${first} about her position recently. Wait until week ${status.nextWeek}.`}
                  style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10), opacity: status.canTalk ? 1 : 0.35 }}>
            {status.canTalk ? up('TALK ABOUT HER POSITION') : up(`TALK AGAIN IN WEEK ${status.nextWeek}`)}
          </button>
        )}
      </div>
      {open && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 7, flexWrap: 'wrap', fontSize: fs(11), color: fg('#C4B49A') }}>
          <span>I think you are a</span>
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Position to suggest"
                  style={{ fontSize: fs(11), background: bg('#2A2319'), color: fg('#E8DCC6'), border: `1px solid ${bd('#3E342A')}`, borderRadius: 4, padding: '3px 4px' }}>
            <option value="">choose…</option>
            {others.map((pos) => <option key={pos} value={pos}>{pos} · {POSITIONS[pos].name}</option>)}
          </select>
          <button onClick={() => { if (pick) { onTalk(player.id, pick); setOpen(false); setPick(''); } }} disabled={!pick}
                  style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10), opacity: pick ? 1 : 0.35 }}>{up("SAY IT")}</button>
          <button onClick={() => { setOpen(false); setPick(''); }}
                  style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10) }}>{up("NOT NOW")}</button>
        </div>
      )}
      {open && (
        <div style={{ fontSize: fs(10), color: fg('#6B5B42'), marginTop: 5, lineHeight: lh(1.45) }}>
          She is more likely to listen if she trusts you, and if she has already played there. You can only ask her every few weeks.
        </div>
      )}
      {reply && (
        <div style={{ fontSize: fs(11), color: ac(replyColour), marginTop: 6, lineHeight: lh(1.45), ...(dyslexic() ? { maxWidth: '65ch' } : {}) }}>
          {dyslexic() && (reply.bad || reply.outcome === 'refused' || reply.outcome === 'agreed') && (
            <span aria-hidden="true" style={{ marginRight: 6 }}>{reply.outcome === 'agreed' && !reply.bad ? '▲' : '▼'}</span>
          )}
          {reply.text}
        </div>
      )}
    </div>
  );
}

function moodWord(v) {
  if (v >= 65) return { t: 'Happy', c: fg('#9FD8A8') };
  if (v >= 45) return { t: 'Settled', c: fg('#C4B49A') };
  if (v >= 30) return { t: 'Unsettled', c: fg('#E3C98A') };
  return { t: 'Unhappy', c: fg('#E5A99B') };
}

function SquadsPanel({ league, you, onStandDown, onPromote, onInvite, onAskHelper, onCheckIn, onOpen, chat, detailed, S }) {
  /* Her name opens her player page. */
  const nameBtn = (p) => (
    <button onClick={() => onOpen(p)} title={`Open ${p.name}’s page`}
            style={{ background: 'transparent', border: 'none', padding: 0, margin: 0, font: 'inherit', color: 'inherit',
                     cursor: 'pointer', textAlign: 'left', borderBottom: `1px dotted ${bd('#4A3F30')}` }}>
      <Face you={you} p={p} />{shortName(p.name, [...you.team.players, ...(you.development || [])].map((q) => q.name))}
    </button>
  );
  const win = registrationWindow(league);
  const dev = you.development || [];
  const places = devPlacesOf(you);
  const helpers = you.helpers || [];
  const askedThisWindow = you.helperAskKey === `${league.seasonNo}:${league.week}`;
  /* Asking for a helper: at a window, or whenever the group is full. */
  const devFull = dev.length >= places;
  const helperBlock = helperAskBlock(league, you);
  const canAskHelper = helpers.length < 2 && (win.open || devFull);
  const first = you.team.players;
  const registered = first.filter((p) => !p.playingUp);
  /* A development girl can be registered at a window, or in any week the
     first team is short of twelve. */
  const canReg = !canPromote(league, you);
  const shortWeek = !win.open && canReg;
  const taster = league.taster && league.taster.key === `${league.seasonNo}:${league.week}` ? league.taster : null;
  const problem = squadProblem(league);
  const mor = (p) => (you.morale && you.morale[p.id] ? you.morale[p.id] : null);
  const keyAvg = (p) => {
    const keys = POS_KEY_ATTRS[preferredPos(p)] || [];
    return keys.length ? Math.round(keys.reduce((a, k) => a + (p.attr[k] || 0), 0) / keys.length) : 0;
  };
  const row = { display: 'flex', alignItems: 'center', gap: 7, padding: '5px 0', borderBottom: `1px solid ${bd('#2A241C')}`, fontSize: fs(11) };
  const small = (on) => ({ ...S.btn(false), padding: '3px 8px', fontSize: fs(10), opacity: on ? 1 : 0.35 });
  const posTag = (p) => (
    <span style={{ width: wd(22), fontSize: fs(10), fontWeight: 700, color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
  );
  const talk = (p) => (
    <button onClick={() => onCheckIn(p.id)} title={`Check in with ${p.name.split(' ')[0]}`}
            aria-label={`Check in with ${p.name}`}
            style={{ background: 'transparent', border: 'none', cursor: 'pointer', fontSize: fs(12), padding: '0 2px', opacity: 0.8 }}>
      💬
    </button>
  );

  return (
    <div style={{ ...S.panel, marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
        <h2 style={{ ...S.h, margin: 0 }}>Squads</h2>
        <span style={{ fontSize: fs(11), color: win.open || shortWeek ? fg('#9FD8A8') : fg('#8A7758') }}>
          {win.open
            ? `${win.label} is open this week.`
            : shortWeek
              ? `The first team has ${registered.length} of ${FIRST_TEAM_MAX}: you can register a reserve this week.`
              : win.nextWeek
              ? `Squads are fixed until the mid-season window in week ${win.nextWeek}.`
              : 'Squads are fixed until pre-season.'}
        </span>
      </div>
      {problem && <div style={{ fontSize: fs(11), color: fg('#E5A99B'), marginBottom: 8 }}>{problem}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: cols(taster ? 'repeat(auto-fit, minmax(240px, 1fr))' : 'repeat(auto-fit, minmax(260px, 1fr))'), gap: 14 }}>
        <div>
          <div style={{ fontSize: fs(10), color: fg('#B39B78'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginBottom: 4 }}>
            First team · {registered.length}/{FIRST_TEAM_MAX}
          </div>
          {first.map((p) => {
            const mo = mor(p);
            return (
              <div key={p.id} style={row}>
                {posTag(p)}
                <span style={{ flex: 1, color: fg('#E8DCC6') }}>
                  {nameBtn(p)}
                  {you.captainId === p.id && <span title="Captain" style={{ color: fg('#E3C98A'), fontSize: fs(10), marginLeft: 6 }}>(captain)</span>}
                  {p.playingUp && <span style={{ color: fg('#E3C98A'), fontSize: fs(10), marginLeft: 6 }}>called up</span>}
                  {/* In the Squads layout there is room to say more about everyone. */}
                  {detailed && (
                    <Info title={p.name} width={240}
                          body={`${heightWord(p)}. Usually plays ${preferredPos(p)}. The number after ${preferredPos(p)}, ${keyAvg(p)}, is the average of the ${(POS_KEY_ATTRS[preferredPos(p)] || []).length} skills a ${preferredPos(p)} uses most: ${(POS_KEY_ATTRS[preferredPos(p)] || []).join(', ')}.`}
                          note={you.seasonStats && you.seasonStats[p.id] && you.seasonStats[p.id].matches
                            ? `Played in ${you.seasonStats[p.id].matches} league match${you.seasonStats[p.id].matches === 1 ? '' : 'es'} this season.` : 'No league matches yet this season.'}>
                      <span style={{ color: fg('#6B5B42'), marginLeft: 6, fontSize: fs(10), borderBottom: `1px dotted ${bd('#3E342A')}` }}>
                        {heightWord(p).toLowerCase()} · {preferredPos(p)} {keyAvg(p)}
                        {you.seasonStats && you.seasonStats[p.id] && you.seasonStats[p.id].matches
                          ? ` · ${you.seasonStats[p.id].matches} played` : ''}
                      </span>
                    </Info>
                  )}
                </span>
                {mo && <span style={{ fontSize: fs(10), color: ac(moodWord(mo.value).c) }}>{moodWord(mo.value).t}</span>}
                {talk(p)}
                {win.open && !p.playingUp && (
                  <button onClick={() => onStandDown(p.id)} style={small(registered.length > FIRST_TEAM_MIN)}
                          title="Move her to the reserves">{up("STAND DOWN")}</button>
                )}
                {canReg && p.playingUp && (
                  <button onClick={() => onPromote(p.id)} style={small(registered.length < FIRST_TEAM_MAX)}
                          title="Register her for the first team">{up("REGISTER")}</button>
                )}
              </div>
            );
          })}
        </div>

        <div>
          <div style={{ fontSize: fs(10), color: fg('#B39B78'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginBottom: 4 }}>
            Reserves · {dev.length}/{places}
          </div>
          {(helpers.length > 0 || canAskHelper) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: fs(10.5), color: fg('#8A7758'), margin: '0 0 4px' }}>
              <span style={{ flex: 1 }}>
                {helpers.length
                  ? `Helping: ${helpers.map((h) => `${h.of.split(' ')[0]}’s ${h.parent}`).join(', ')}.`
                  : 'No volunteer coaches yet.'}
                {devFull && helpers.length < 2 && ' The reserves are full: a volunteer coach would make room for two more.'}
              </span>
              {canAskHelper && (
                <button onClick={onAskHelper} disabled={!!helperBlock}
                        style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10), opacity: helperBlock ? 0.35 : 1 }}
                        title={helperBlock || 'Ask around the club for someone to help coach the reserves'}>
                  {askedThisWindow ? up('ASKED') : up('ASK FOR A VOLUNTEER')}
                </button>
              )}
            </div>
          )}
          {dev.length === 0 && (
            <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic'), padding: '5px 0' }}>Nobody in the group yet.</div>
          )}
          {dev.map((p) => {
            const mo = mor(p);
            const reason = mo && mo.reasons && mo.reasons[0] && MORALE_REASONS[mo.reasons[0]];
            return (
              <div key={p.id} style={row}>
                {posTag(p)}
                <span style={{ flex: 1, color: fg('#E8DCC6') }}>
                  {nameBtn(p)}
                  <span style={{ color: fg('#6B5B42'), marginLeft: 6, fontSize: fs(10) }}>
                    {heightWord(p).toLowerCase()} · {preferredPos(p)} {keyAvg(p)}
                  </span>
                </span>
                {mo && (
                  <span style={{ fontSize: fs(10), color: ac(moodWord(mo.value).c) }} title={reason ? reason.note : undefined}>
                    {reason ? reason.label : moodWord(mo.value).t}
                  </span>
                )}
                {talk(p)}
                {canReg && (
                  <button onClick={() => onPromote(p.id)} style={small(registered.length < FIRST_TEAM_MAX)}
                          title="Register her for the first team">{up("REGISTER")}</button>
                )}
              </div>
            );
          })}
          <div style={{ fontSize: fs(10), color: fg('#6B5B42'), marginTop: 6, lineHeight: lh(1.45) }}>
            The group trains every week and finishes with a game. They play their own matches away from the league.
          </div>
        </div>

        {taster && (
          <div>
            <div style={{ fontSize: fs(10), color: fg('#B39B78'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginBottom: 4 }}>
              {taster.kind === 'midseason' ? 'Mid-season trials' : 'Open trials'} · {taster.attendees.length} came
            </div>
            {taster.attendees.map((a) => (
              <div key={a.player.id} style={{ ...row, alignItems: 'flex-start' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ color: fg('#E8DCC6') }}>
                    {a.player.name}
                    {a.returning && <span style={{ color: fg('#9FD8A8'), fontSize: fs(10), marginLeft: 6 }}>returning</span>}
                    {a.comingUp && <span style={{ color: fg('#9FD8A8'), fontSize: fs(10), marginLeft: 6 }}>from our {a.from}s</span>}
                    {a.experienced && <span style={{ color: fg('#E3C98A'), fontSize: fs(10), marginLeft: 6 }}>from {a.from}</span>}
                  </div>
                  <div style={{ fontSize: fs(10), color: fg('#8A7758'), lineHeight: lh(1.45), marginTop: 1 }}>{a.notes.join(' ')}</div>
                </div>
                {a.invited
                  ? <span style={{ fontSize: fs(10), color: fg('#9FD8A8') }}>Invited</span>
                  : <button onClick={() => onInvite(a.player.id)} style={small(dev.length < places)}>{up("INVITE")}</button>}
              </div>
            ))}
            {taster.notice && (
              <div style={{ fontSize: fs(10.5), color: fg('#9FD8A8'), marginTop: 6, lineHeight: lh(1.45) }}>{taster.notice}</div>
            )}
            <div style={{ fontSize: fs(10), color: fg('#6B5B42'), marginTop: 6, lineHeight: lh(1.45) }}>
              Anyone not invited this week goes elsewhere.
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- The club: name, kit and players' names ----------
   Edits are made to a draft and applied together with SAVE CHANGES, so a
   half-typed name never reaches the team sheet. Locked while a match is being
   played: the match took its own copy of the names and colours at the whistle. */
const NAME_MAX = 24;
const CLUB_NAME_MAX = 28;

function KitPreview({ kits, homeName, awayName }) {
  /* A strip of court: three of ours and three of theirs, as they will look. */
  const W = 360, H = 92;
  const ours = [['GS', 50, 30], ['GA', 105, 58], ['WA', 160, 30]];
  const theirs = [['GK', 72, 50], ['GD', 128, 30], ['WD', 190, 60]];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', maxWidth: 420, display: 'block' }}>
      <rect x="0" y="0" width={W} height={H} rx="5" fill="#BE9A63" />
      <line x1="232" y1="0" x2="232" y2={H} stroke="#FFFFFF" strokeWidth="2" opacity="0.85" />
      {theirs.map(([p, x, y]) => <KitDot key={p} cx={x} cy={y} kit={kits.away} pos={p} r={11} />)}
      {ours.map(([p, x, y]) => <KitDot key={p} cx={x} cy={y} kit={kits.home} pos={p} r={11} />)}
      <text x="242" y="34" style={{ font: dyslexic() ? '700 10.5px Verdana, sans-serif' : '700 9px ui-sans-serif', letterSpacing: dyslexic() ? 0 : undefined, wordSpacing: dyslexic() ? 0 : undefined, fill: ac('#2A1F12') }}>{(homeName || '').slice(0, 20)}</text>
      <text x="242" y="64" style={{ font: dyslexic() ? '700 10.5px Verdana, sans-serif' : '700 9px ui-sans-serif', letterSpacing: dyslexic() ? 0 : undefined, wordSpacing: dyslexic() ? 0 : undefined, fill: ac('#2A1F12') }}>{(awayName || '').slice(0, 20)}</text>
    </svg>
  );
}

/* The kit's full design: the two court colours plus the dress's pattern,
   cut and extras. Older saves only have the two colours; the pattern colour
   then borrows the trim. */
const kitDesignOf = (club) => {
  const { primary, secondary } = kitOf(club);
  return cleanDesign({ accent: secondary, ...(club.kit || {}), primary, secondary });
};

/* Both sides' kit designs as worn in a fixture: the away side may have
   changed into its change kit, which is worn plain. */
function matchDesigns(you, opponent, atHome) {
  const k = atHome ? matchKits(you, opponent) : matchKits(opponent, you);
  const worn = (club, colours, changed) => (changed
    ? cleanDesign({ primary: colours.primary, secondary: colours.secondary, accent: colours.secondary, pattern: 'plain' })
    : kitDesignOf(club));
  return atHome
    ? { ours: worn(you, k.home, false), theirs: worn(opponent, k.away, k.awayChanged) }
    : { ours: worn(you, k.away, k.awayChanged), theirs: worn(opponent, k.home, false) };
}

function ClubEditor({ you, opponent, atHome, locked, onSave, onKit, S }) {
  const fresh = () => ({
    name: you.name,
    ...(({ name, ...rest }) => ({ ...rest, kitName: name }))(kitDesignOf(you)),
    players: Object.fromEntries(you.team.players.map((p) => [p.id, p.name])),
  });
  const [d, setD] = useState(fresh);
  const [saved, setSaved] = useState(false);
  /* Not on a kit change: the kit is saved as it is designed (below), and
     starting again then would throw away a half-typed name. */
  useEffect(() => { setD(fresh()); }, [you.id, you.name, you.team.players.length]);

  const set = (patch) => { setD((x) => ({ ...x, ...patch })); setSaved(false); };
  const setPlayer = (id, name) => { setD((x) => ({ ...x, players: { ...x.players, [id]: name } })); setSaved(false); };

  const draftClub = { ...you, name: d.name, kit: { primary: d.primary, secondary: d.secondary } };
  const designOf = () => ({ ...cleanDesign({ ...d, name: d.kitName }) });
  let kits = { home: { primary: d.primary, secondary: d.secondary }, away: null };
  let changeNote = null;
  if (opponent) {
    const k = atHome ? matchKits(draftClub, opponent) : matchKits(opponent, draftClub);
    kits = atHome ? { home: k.home, away: k.away } : { home: k.away, away: k.home };
    if (k.awayChanged) {
      changeNote = atHome
        ? `${opponent.name} are the visitors and their kit is too like yours, so they will wear their change kit.`
        : `You are the visitors and your kit is too like ${opponent.name}'s, so you will wear your change kit this week.`;
    }
  }

  /* Problems that stop the save. */
  const problems = [];
  const clubName = d.name.trim();
  if (!clubName) problems.push('The club needs a name.');
  const names = you.team.players.map((p) => (d.players[p.id] || '').trim());
  if (names.some((n) => !n)) problems.push('Every player needs a name.');
  const seen = new Set(); const dupes = new Set();
  for (const n of names) { const k = n.toLowerCase(); if (seen.has(k)) dupes.add(n); seen.add(k); }
  if (dupes.size) problems.push(`Two players can't share a name: ${[...dupes].join(', ')}.`);
  const trimDiff = kitsClash({ primary: d.primary, secondary: d.primary }, { primary: d.secondary, secondary: d.secondary });
  const kitProblem = trimDiff ? 'The trim needs to be a different colour from the main colour, or the outline disappears. Your kit is saved once it is.' : null;

  /* THE KIT SAVES ITSELF. It used to wait for SAVE CHANGES, at the bottom of
     the Players panel, so a kit designed and left behind on another tab was
     lost, and the papers went on printing the old dress. Now every change
     that makes a wearable kit is the club's kit a moment later. */
  const design = designOf();
  const designKey = JSON.stringify(design);
  useEffect(() => {
    if (locked || trimDiff) return undefined;
    if (designKey === JSON.stringify(kitDesignOf(you))) return undefined;
    const t = setTimeout(() => onKit(JSON.parse(designKey)), 250);
    return () => clearTimeout(t);
  }, [designKey, locked, trimDiff, you, onKit]);

  /* SAVE CHANGES is for the names only now. */
  const changed = clubName !== you.name
    || you.team.players.some((p) => (d.players[p.id] || '').trim() !== p.name);

  const input = {
    background: bg('#1E1811'), border: `1px solid ${bd('#3A3125')}`, borderRadius: 4, color: fg('#F0E7D8'),
    padding: '6px 8px', fontSize: fs(12), width: '100%', boxSizing: 'border-box',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <KitDesigner d={d} set={set} locked={locked} clubName={clubName} problem={kitProblem} S={S} />
    <div style={{ fontSize: fs(11), color: kitProblem ? fg('#E5A99B') : fg('#7A6849'), lineHeight: lh(1.45) }}>
      {kitProblem
        ? 'Your last wearable kit is still the one on court and in the papers.'
        : <>Your kit is saved as you design it. The club name and players’ names below take effect when you press {up('SAVE CHANGES')}.</>}
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(280px, 1fr) minmax(260px, 1fr)'), gap: 12 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={S.panel}>
          <h2 style={S.h}>Club name</h2>
          <input value={d.name} maxLength={CLUB_NAME_MAX} disabled={locked}
                 onChange={(e) => set({ name: e.target.value })} style={{ ...input, fontSize: fs(14) }} />
        </div>

        <div style={S.panel}>
          <h2 style={S.h}>Kit on court</h2>
          <div style={{ fontSize: fs(10), color: fg('#8A7758'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), margin: '4px 0 6px' }}>
            {opponent ? `This week ${atHome ? 'at home to' : 'away to'} ${opponent.name}` : 'On court'}
          </div>
          <KitPreview kits={{ home: kits.home, away: kits.away || { primary: '#A8A8A8', secondary: '#141414' } }}
                      homeName={clubName} awayName={opponent ? opponent.name : 'Opposition'} />
          <div style={{ fontSize: fs(11), color: changeNote ? fg('#E3C98A') : fg('#7A6849'), marginTop: 7, lineHeight: lh(1.45) }}>
            {changeNote || 'The home team keeps its colours. If the two teams look too alike, the visitors change.'}
          </div>
        </div>
      </div>

      <div style={S.panel}>
        <h2 style={S.h}>Players</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          {you.team.players.map((p) => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: wd(24), fontSize: fs(10), fontWeight: 700, color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
              <input value={d.players[p.id] ?? ''} maxLength={NAME_MAX} disabled={locked}
                     onChange={(e) => setPlayer(p.id, e.target.value)} style={input} aria-label={`Name for ${p.name}`} />
            </div>
          ))}
        </div>

        <div style={{ marginTop: 12 }}>
          {locked && (
            <div style={{ fontSize: fs(11), color: fg('#E3C98A'), marginBottom: 8 }}>
              A match is being played. Changes can be made once it is over.
            </div>
          )}
          {problems.map((t) => (
            <div key={t} style={{ fontSize: fs(11), color: fg('#E5A99B'), marginBottom: 4 }}>{t}</div>
          ))}
          <div style={{ display: 'flex', gap: 7 }}>
            <button disabled={locked || !changed || problems.length > 0}
                    onClick={() => {
                      onSave({
                        name: clubName,
                        players: Object.fromEntries(Object.entries(d.players).map(([k, v]) => [k, v.trim()])),
                      });
                      setSaved(true);
                    }}
                    style={{ ...S.btn(true), flex: 1, padding: '10px 12px', fontSize: fs(12),
                             opacity: locked || !changed || problems.length ? 0.45 : 1 }}>
              {up("SAVE CHANGES")}
            </button>
            <button disabled={locked || !changed} onClick={() => { setD((x) => ({ ...x, name: you.name, players: fresh().players })); setSaved(false); }}
                    style={{ ...S.btn(false), padding: '10px 12px', fontSize: fs(12), opacity: locked || !changed ? 0.45 : 1 }}>
              {up("UNDO")}
            </button>
          </div>
          {saved && !changed && <div style={{ fontSize: fs(11), color: fg('#9FD8A8'), marginTop: 7 }}>Saved.</div>}
        </div>
      </div>
    </div>
    </div>
  );
}

/* READING SETTINGS: the dyslexia-friendly mode, its background tint and its
   font. A setting of the device, not of the career: it lives in its own
   localStorage key and loading a save never changes it. Drawn on the title
   screen, behind the Aa button in the header, and in the Club tab. */
function ReadingSettings({ reading, onChange, S, compact = false }) {
  const on = reading.on;
  const label = { fontSize: fs(10), letterSpacing: ls('1.2px'), textTransform: tt('uppercase'), color: fg('#8A7758'), margin: '0 0 6px' };
  const swatch = {
    cream: ['#F6EFDF', '#2E2A24'], peach: ['#F8E6D8', '#2F2824'], blue: ['#E4ECF3', '#252A31'], dark: ['#26231F', '#E6DFD2'],
  };
  return (
    <div style={{ display: 'grid', gap: compact ? 10 : 14 }}>
      <div>
        <div style={label}>Dyslexia-friendly mode</div>
        <div role="group" aria-label="Dyslexia-friendly mode" style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => onChange({ on: false })} aria-pressed={!on}
                  style={{ ...S.btn(!on), flex: 1, padding: '8px 10px' }}>{up('OFF')}</button>
          <button onClick={() => onChange({ on: true })} aria-pressed={on}
                  style={{ ...S.btn(on), flex: 1, padding: '8px 10px' }}>{up('ON')}</button>
        </div>
        {!compact && (
          <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '8px 0 0', lineHeight: lh(1.5) }}>
            Larger, more spaced-out text on a soft background, with busy screens split into steps.
          </p>
        )}
      </div>
      {on && (
        <>
          <div>
            <div style={label}>Background</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 6 }}>
              {TINTS.map((t) => (
                <button key={t.id} onClick={() => onChange({ tint: t.id })} aria-pressed={reading.tint === t.id}
                        style={{
                          padding: '10px 8px', borderRadius: 6, cursor: 'pointer', fontFamily: 'inherit', fontSize: fs(11),
                          background: swatch[t.id][0], color: swatch[t.id][1],
                          border: `3px solid ${reading.tint === t.id ? bd('#C08A3E') : swatch[t.id][0]}`,
                          fontWeight: reading.tint === t.id ? 700 : 400,
                        }}>
                  {reading.tint === t.id ? '✓ ' : ''}{t.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div style={label}>Font</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 6 }}>
              {FONTS.map((f) => (
                <button key={f.id} onClick={() => onChange({ font: f.id })} aria-pressed={reading.font === f.id}
                        style={{
                          ...S.btn(reading.font === f.id), padding: '10px', textAlign: 'left',
                          fontFamily: f.id === 'opendyslexic' ? 'OpenDyslexic, Verdana, sans-serif' : 'Verdana, Tahoma, sans-serif',
                        }}>
                  <div>{reading.font === f.id ? '✓ ' : ''}{f.label}</div>
                  <div style={{ fontWeight: 400, fontSize: fs(10), marginTop: 2 }}>{f.note}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div style={label}>Pictures</div>
            <div style={{ display: 'grid', gap: 8 }}>
              {[
                ['faces', 'Player faces', '🦊', 'A different animal face beside each player’s name.'],
                ['skillIcons', 'Skill pictures', '🎯', 'A picture beside each skill, such as 🎯 for Shooting.'],
              ].map(([key, title, icon, note]) => {
                const v = reading[key] !== false;
                return (
                  <div key={key}>
                    <div style={{ fontSize: fs(11), color: fg('#E8DCC6'), marginBottom: 4 }}>
                      <span aria-hidden="true" style={{ marginRight: 6 }}>{icon}</span>{title}
                    </div>
                    <div role="group" aria-label={title} style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => onChange({ [key]: false })} aria-pressed={!v}
                              style={{ ...S.btn(!v), flex: 1, padding: '8px 10px' }}>{up('OFF')}</button>
                      <button onClick={() => onChange({ [key]: true })} aria-pressed={v}
                              style={{ ...S.btn(v), flex: 1, padding: '8px 10px' }}>{up('ON')}</button>
                    </div>
                    {!compact && (
                      <p style={{ fontSize: fs(10.5), color: fg('#8A7758'), margin: '4px 0 0', lineHeight: lh(1.5) }}>{note}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* What an opponent's plan says of its GA, to follow the plan's name. Nothing
   for a plan met before clubs chose a role. */
const withTheirGa = (plan) => (plan && GA_ROLE_CHOICES[plan.gaRole] ? `, with their GA as ${GA_ROLE_CHOICES[plan.gaRole].as}` : '');

/* GAME OPTIONS: which engine plays the matches. */
function OptionsPanel({ options, onChange, S, matchOn }) {
  const label = { fontSize: fs(10), letterSpacing: ls('1.2px'), textTransform: tt('uppercase'), color: fg('#8A7758'), margin: '0 0 6px' };
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div>
        <div style={label}>Match engine</div>
        <div role="group" aria-label="Match engine" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 6 }}>
          {ENGINE_CHOICES.map((e) => (
            <button key={e.id} onClick={() => onChange({ engine: e.id })} aria-pressed={options.engine === e.id}
                    data-engine={e.id}
                    style={{ ...S.btn(options.engine === e.id), padding: '10px', textAlign: 'left' }}>
              <div>{options.engine === e.id ? '✓ ' : ''}{e.label}{e.id === 'chain' ? ' (default)' : ''}</div>
              <div style={{ fontWeight: 400, fontSize: fs(10.5), marginTop: 3, lineHeight: lh(1.4) }}>{e.note}</div>
            </button>
          ))}
        </div>
        <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '8px 0 0', lineHeight: lh(1.5) }}>
          {matchOn
            ? 'The match being played keeps its engine. The change applies from the next match, for every club.'
            : 'Applies from the next match, for every club in the league.'}
        </p>
      </div>
    </div>
  );
}

export default function NetballManager() {
  /* Reading settings first: the theme helpers read them while everything
     below renders. */
  const [reading, setReadingState] = useState(loadReading);
  setReading(reading);
  /* The kind of screen (mobile, tablet or desktop) likewise: layouts read it
     through cols() and pick() while everything below renders. */
  const deviceKind = useDevice();
  setDevice(deviceKind);
  const [readingOpen, setReadingOpen] = useState(false);
  /* Game options, kept in this browser. The engine choice is handed to the
     match adapter on every render, so the other clubs' fixtures use it too. */
  const [options, setOptionsState] = useState(loadOptions);
  setMatchEngine(options.engine);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const changeOptions = useCallback((patch) => {
    setOptionsState((o) => {
      const next = { ...o, ...patch };
      storeOptions(next);
      return next;
    });
  }, []);
  const changeReading = useCallback((patch) => {
    setReadingState((r) => {
      const next = { ...r, ...patch };
      storeReading(next);
      return next;
    });
  }, []);
  useEffect(() => {
    ensureFont();
    ensureGlobalStyles();
    document.body.style.background = dyslexic() ? palette().page : '';
  }, [reading]);

  // 'title' | 'new' | 'load' | 'playing'
  const [screen, setScreen] = useState('title');
  const [manager, setManager] = useState({ name: '' });
  const [saveSlot, setSaveSlot] = useState(null);
  const [saves, setSaves] = useState([]);
  const [saveMsg, setSaveMsg] = useState(null);
  const [newName, setNewName] = useState('');
  const [newClub, setNewClub] = useState(0);
  const [newLevel, setNewLevel] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [fileMsg, setFileMsg] = useState(null);   // the load screen: how a save file went
  const fileInput = useRef(null);
  const [seasonReport, setSeasonReport] = useState(null);
  /* Both sides' kits for a cutting's photo, as worn that day. A cutting
     from before photos, or about no match, or against a club no longer in
     the league, has the club in its own kit and the other side as painted. */
  const pressKitsOf = (c) => {
    const opp = c && c.opponentId && league && league.clubs.find((x) => x.id === c.opponentId);
    return opp && you ? matchDesigns(you, opp, c.atHome !== false) : { ours: you ? kitDesignOf(you) : null, theirs: null };
  };
  /* The cutting spinning in over the screen (Newspaper.jsx), if any. */
  const [paper, setPaper] = useState(null);

  const [league, setLeague] = useState(() => makeLeague(20260720, 0));
  const [tab, setTab] = useState('squad');
  /* On a phone the tab strip scrolls sideways: keep the open tab in view. */
  const tabStrip = useRef(null);
  useEffect(() => {
    const strip = tabStrip.current;
    const btn = strip && strip.querySelector(`[data-tab="${tab}"]`);
    if (!btn || strip.scrollWidth <= strip.clientWidth) return;
    const left = btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2;
    strip.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [tab, deviceKind]);
  const [selected, setSelected] = useState(null);
  /* The player page: one player's everything, over the whole screen. Opened
     by tapping a player in any of the squad lists. */
  const [profileId, setProfileId] = useState(null);
  const openPlayer = useCallback((p) => { setSelected(p); setProfileId(p.id); }, []);
  useEffect(() => {
    if (!profileId) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setProfileId(null); };
    window.addEventListener('keydown', esc);
    const was = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', esc); document.body.style.overflow = was; };
  }, [profileId]);
  /* On a phone the player's details sit below the list, out of sight: bring
     them into view when a player is chosen. */
  const detailRef = useRef(null);
  useEffect(() => {
    const el = detailRef.current;
    if (!el || !selected || deviceKind !== 'mobile') return;
    const top = el.getBoundingClientRect().top;
    if (top > window.innerHeight * 0.6 || top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [selected?.id, deviceKind]);  // eslint-disable-line react-hooks/exhaustive-deps
  const [sortKey, setSortKey] = useState('name');
  const [sortDir, setSortDir] = useState(1);

  const [lineup, setLineup] = useState(() => emptyLineup());
  /* The match plan: each quarter's planned line-up, { 1: {...}, 2: ..., 4: ... }.
     The quarter being picked now always matches the team sheet. */
  const [quarterPlan, setQuarterPlan] = useState({});
  const quarterPlanRef = useRef(quarterPlan);
  quarterPlanRef.current = quarterPlan;
  const [instructions, setInstructions] = useState({});
  const [pickingFor, setPickingFor] = useState(null);
  const [instructingId, setInstructingId] = useState(null);

  const [teamSession, setTeamSession] = useState(null);
  /* The playbook. `tacticDrill` shares the team-session slot — picking one
     clears the other — because a week rehearsing a pattern is a week not spent
     on anything else, and pretending otherwise would make the tactics free.
     `playbook` is the manager's selection for the team sheet; it is filtered
     against what she has actually learned on the way into a match. */
  const [tacticDrill, setTacticDrill] = useState(null);
  const [playbook, setPlaybook] = useState({ team: [], plays: [], player: {} });
  const [studying, setStudying] = useState(null);      // tactic id being watched
  const [rehearsal, setRehearsal] = useState(null);    // its frames
  const [rehearsalFrame, setRehearsalFrame] = useState(0);
  const [rehearsalPlaying, setRehearsalPlaying] = useState(true);
  const [tactics, setTactics] = useState(DEFAULT_TACTICS);
  /* Which team plan the week's plan session drills: null means the plan on
     the Line-up tab, so preparing a different shape for next week does not
     mean changing the one on the team sheet. */
  const [planToDrill, setPlanToDrill] = useState(null);
  const [tacticNews, setTacticNews] = useState(null);
  const [recap, setRecap] = useState(null);
  const [playersPlayer, setPlayersPlayer] = useState(null);
  const [individual, setIndividual] = useState({});
  const [weekNews, setWeekNews] = useState([]);
  const [trainingDone, setTrainingDone] = useState(false);

  const [running, setRunning] = useState(false);
  /* Set if a match could not start or stopped with an error: shown on the
     match screen, instead of a court that silently never moves. */
  const [matchError, setMatchError] = useState(null);
  /* Dyslexia mode starts at the slowest speed, so there is time to read each line. */
  const [speed, setSpeed] = useState(() => (loadReading().on ? 1 : 2));
  const [matchView, setMatchView] = useState('commentary'); // dyslexia mode: commentary or stats
  const [newsPage, setNewsPage] = useState(0); // dyslexia mode: the week's news, five stories a page
  useEffect(() => { setNewsPage(0); }, [weekNews]);
  const [showGhosts, setShowGhosts] = useState(true);
  const [slowCircle, setSlowCircle] = useState(true);
  const [replayIdx, setReplayIdx] = useState(0);
  const [replayFrame, setReplayFrame] = useState(0);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [showMarking, setShowMarking] = useState(true);
  const [forceTick, force] = useState(0);

  const matchRef = useRef(null);
  const workerRef = useRef(null);
  const liveFrameRef = useRef(null);
  const liveFrameListenersRef = useRef(new Set());
  const workerModeRef = useRef(false);
  const rafRef = useRef(null);
  const accRef = useRef(0);
  const lastRef = useRef(0);
  const rngRef = useRef(makeSeededRng(20260720 ^ 0x5f3759df));

  const subscribeLiveFrame = useCallback((listener) => {
    liveFrameListenersRef.current.add(listener);
    return () => liveFrameListenersRef.current.delete(listener);
  }, []);

  const publishLiveFrame = useCallback((frame) => {
    liveFrameRef.current = frame;
    for (const listener of liveFrameListenersRef.current) listener(frame);
  }, []);

  const you = useMemo(() => {
    const club = playerClub(league) || league.clubs[0];
    // Every girl's face for dyslexia mode (faces.js). Idempotent, and saved
    // with the club so she keeps it.
    assignFaces(club);
    return club;
  }, [league]);
  const squad = you.team.players;
  /* The Fast5 Cup wants attention in its week (pick the side) and the week
     after (the results). */
  // The board's offer, the first time it is on the table each season.
  const financesNews = proOffer(league).open && !(league.finance && league.finance.seenOffer === league.seasonNo);
  const cupNews = (league.week === cupWeek(league) && !cupThisSeason(league))
    || (!!cupThisSeason(league) && league.week === cupThisSeason(league).week + 1);
  const m = matchRef.current;
  const matchSummary = m ? managedMatchSummary(m) : null;

  const fixture = useMemo(() => playerFixture(league), [league]);
  const opponent = fixture
    ? clubById(league, fixture.home === you.id ? fixture.away : fixture.home)
    : null;
  const atHome = fixture ? fixture.home === you.id : true;

  /* This week's kits. The side at its own court keeps its colours; the
     visitors change if the two are too alike. Re-keyed so that `home` is
     always the manager's side, which is how the match object counts. */
  const fixtureKits = useMemo(() => {
    if (!opponent) return { home: kitOf(you), away: { primary: '#A8A8A8', secondary: '#141414' } };
    const k = atHome ? matchKits(you, opponent) : matchKits(opponent, you);
    return atHome
      ? { home: k.home, away: k.away, changed: k.awayChanged ? 'away' : null }
      : { home: k.away, away: k.home, changed: k.awayChanged ? 'home' : null };
  }, [you, opponent, atHome, you.kit, you.name]);

  const availableSquad = squad.filter((p) => isAvailable(you.avail[p.id]));
  const bench = squad.filter((p) => !Object.values(lineup).includes(p.id));
  const playerById = useCallback((id) => squad.find((p) => p.id === id), [squad]);

  const played = m ? m.quartersPlayed : {};

  /* ---------- Sorting the dashboard ---------- */
  const sortedSquad = useMemo(() => {
    const arr = [...squad];
    arr.sort((a, b) => {
      let va, vb;
      if (sortKey === 'name') { va = a.name; vb = b.name; return sortDir * va.localeCompare(vb); }
      if (sortKey === 'pos') { va = POS_ORDER.indexOf(preferredPos(a)); vb = POS_ORDER.indexOf(preferredPos(b)); }
      else if (sortKey === 'height') { va = heightBand(a).z; vb = heightBand(b).z; }
      else if (sortKey === 'hand') { va = handOf(a) === 'L' ? 0 : 1; vb = handOf(b) === 'L' ? 0 : 1; }
      else if (sortKey === 'age') { va = a.age ?? 12; vb = b.age ?? 12; }
      else if (sortKey === 'morale') {
        va = you.morale && you.morale[a.id] ? you.morale[a.id].value : MORALE_START;
        vb = you.morale && you.morale[b.id] ? you.morale[b.id].value : MORALE_START;
      }
      else if (sortKey === 'condition') { va = you.avail[a.id].condition; vb = you.avail[b.id].condition; }
      else if (sortKey.startsWith('fit:')) { va = posKeyAvg(a, sortKey.slice(4)); vb = posKeyAvg(b, sortKey.slice(4)); }
      else if (UNDERSTANDING_KEYS.includes(sortKey)) { va = a.understanding[sortKey]; vb = b.understanding[sortKey]; }
      else { va = a.attr[sortKey] ?? 0; vb = b.attr[sortKey] ?? 0; }
      return sortDir * (va - vb);
    });
    return arr;
  }, [squad, sortKey, sortDir, you.avail]);

  const toggleSort = useCallback((k) => {
    setSortKey((prev) => { if (prev === k) { setSortDir((d) => -d); return prev; } setSortDir(-1); return k; });
  }, []);

  /* ---------- Lineup ---------- */
  const assign = useCallback((pos, playerId) => {
    setLineup((prev) => {
      const next = { ...prev };
      const currentPos = POS_ORDER.find((p) => next[p] === playerId);
      if (currentPos) next[currentPos] = next[pos];
      next[pos] = playerId;
      return next;
    });
    setPickingFor(null);
  }, []);

  const clearPos = useCallback((pos) => {
    setLineup((prev) => ({ ...prev, [pos]: null }));
    setPickingFor(null);
  }, []);

  /* ---------- Training ---------- */
  const runTraining = useCallback(() => {
    const prepared = prepareWeeklyLifecycle(rngRef.current, league, {
      teamSession,
      individual,
      tactics: teamSession === 'plan_drill' ? (planToDrill || tactics) : tactics,
      tacticDrill,
      lineup,
    });
    const news = [...prepared.news];

    // If the manager picked her team before training, anyone unavailable for
    // this fixture must come out. Availability has already been decided for
    // every club and will not be rolled again later in the week.
    setLineup((prev) => {
      const next = { ...prev };
      for (const pos of POS_ORDER) {
        const id = next[pos];
        if (!id) continue;
        if (!isAvailable(you.avail[id])) {
          const p = squad.find((x) => x.id === id);
          next[pos] = null;
          if (p) {
            news.push({
              kind: 'dropped',
              text: `${p.name} was named at ${pos} but is unavailable — that position is now empty.`,
            });
          }
        }
      }
      return next;
    });

    /* More than two first-team girls out: the club calls up development
       girls by itself (career.js autoCallUps). The coach can still send
       them back from the team sheet. */
    news.push(...autoCallUps(league).news);

    setLeague({ ...league });
    setWeekNews(news);
    setTrainingDone(true);
    force((n) => n + 1);
  }, [squad, you, teamSession, individual, league, tactics, planToDrill, tacticDrill, lineup]);

  /* ---------- Playing the match ---------- */
  const startMatch = useCallback(() => {
    // Guard here as well as in the UI: the screens can be visited in any order
    if (!lineupValid(lineup, you.avail) || !opponent) return;
    /* A priority set before the match is how the team kicks off. It is for
       this match only: finishWeek clears it. */
    const args = [
      you.team, opponent.team, tactics,
      Math.floor(Math.random() * 1e9), lineup, instructions, opponent.avail,
      {
        managedVenue: atHome ? 'home' : 'away',
        // Condition from the week: each girl starts as tired as she arrives.
        managedAvail: you.avail,
        leagueWeek: league.week,
        leagueSeasonNo: league.seasonNo,
        managedFamiliarity: you.familiarity,
        opponentFamiliarity: opponent.familiarity,
        opponentTactics: opponent.tactics || DEFAULT_TACTICS,
        // The set plays this opponent has learned, at its own sharpness.
        opponentPlaybook: clubPlaybook(opponent),
        // Filtered against the club's actual playbook, so a stale save or a
        // rotation away from an eligible bib cannot field an unlearned tactic.
        playbook: validatePlaybookSelection(you, playbook),
        // Who wears what, clash resolved, with the manager's side as `home`.
        kits: fixtureKits,
        // Each girl's trust in you, which she carries onto court (trust plan P5).
        trust: trustOnCourt(you),
        // The engine chosen in Options (the worker has its own copy of the
        // adapter, so it is passed, not read from the page's setting).
        engine: options.engine,
      },
    ];
    setMatchError(null);
    /* The match on this page, if the worker cannot run it. If that fails too,
       say so on screen. */
    const startHere = (why) => {
      if (why) console.error('Match worker failed, running the match on the page instead:', why);
      workerModeRef.current = false;
      try {
        matchRef.current = createMatch(...args);
        centrePass(matchRef.current);
        matchRef.current.lastCentre = 'away';
        return true;
      } catch (e) {
        console.error('The match could not start:', e);
        matchRef.current = null;
        setMatchError(String((e && e.message) || e));
        setRunning(false);
        return false;
      }
    };
    if (typeof Worker !== 'undefined') {
      workerRef.current?.terminate();
      const worker = new Worker(new URL('./match-worker.js', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      workerModeRef.current = true;
      worker.onmessage = ({ data }) => {
        if (data.type === 'frame') publishLiveFrame(data.frame);
        if (data.match) {
          matchRef.current = data.match;
          force((n) => n + 1); // worker throttles these messages to 4Hz
        }
        if (data.type === 'finished' || data.type === 'paused') setRunning(false);
        if (data.type === 'tactics-result') setTacticNews(data.result);
        if (data.type === 'error') {
          console.error('Match error:', data.message, data.stack);
          worker.terminate();
          workerRef.current = null;
          workerModeRef.current = false;
          matchRef.current = null;          // so PLAY MATCH appears again
          setRunning(false);
          setMatchError(data.message);
          force((n) => n + 1);
        }
      };
      worker.onerror = (ev) => {
        if (ev && ev.preventDefault) ev.preventDefault();
        worker.terminate();
        workerRef.current = null;
        if (startHere((ev && ev.message) || 'the worker did not load')) setRunning(true);
        force((n) => n + 1);
      };
      worker.postMessage({ type: 'init', args, speed, slowCircle });
    } else if (!startHere(null)) {
      setTab('match');
      force((n) => n + 1);
      return;
    }
    setTab('match');
    setRunning(true);
    force((n) => n + 1);
  }, [lineup, instructions, opponent, you, tactics, atHome, league.week, league.seasonNo, speed, slowCircle, publishLiveFrame, playbook, fixtureKits, options.engine]);

  const confirmLineup = useCallback(() => {
    if (!matchRef.current || !lineupValid(lineup, you.avail)) return;
    if (workerModeRef.current && workerRef.current) {
      workerRef.current.postMessage({ type: 'resume', lineup, instructions });
    } else {
      applyLineup(matchRef.current, lineup, instructions);
    }
    setTab('match');
    setRunning(true);
    force((n) => n + 1);
  }, [lineup, instructions, you]);

  /* Declared here rather than with the other save handlers below: finishWeek
     auto-saves at the end of the week and lists it as a dependency, and a
     const is not usable before it is evaluated. */
  const refreshSaves = useCallback(() => { setSaves(listSaves()); }, []);

  /* Build the round-up and show it. finishWeek only runs once she has
     read it and picked her Coach's Player of the Match.                            */
  const openRecap = useCallback(() => {
    const mm = matchRef.current;
    if (!mm || !mm.finished) return;
    const r = buildRecap(rngRef.current, mm, you, opponent);
    setRecap(r);
    setRecapPick(null);
    setPlayersPlayer(null);
    setRunning(false);
    setTab('recap');
    force((n) => n + 1);
  }, [you, opponent]);

  /* A WORD WITH HER, at the hard moments. One entry per girl and moment this
     week: { id, moment, key, why?, reply?, skipped? }. */
  const [words, setWords] = useState([]);

  const finishWeek = useCallback(() => {
    const mm = matchRef.current;
    if (!mm || !mm.finished || !fixture) return;
    const rng = rngRef.current;
    // The week and season this match belonged to, before the rollover.
    const playedWeek = mm.leagueWeek ?? league.week;
    const playedSeason = mm.leagueSeasonNo ?? league.seasonNo;
    const next = { ...league };
    /* For the papers: where everyone stood before this week, and the club's
       best score before this match. Read before anything below moves them. */
    const tableBefore = leagueTable(league);
    const posBefore = tableBefore.findIndex((c) => c.isPlayer) + 1;
    const oppPos = opponent ? tableBefore.findIndex((c) => c.id === opponent.id) + 1 : 0;
    const bestBefore = league.clubRecords && league.clubRecords.highestScore ? league.clubRecords.highestScore.us : null;
    const divLabelBefore = divisionName(league.tier, league.division);
    const tierBefore = league.tier, divisionBefore = league.division;
    const completed = completeWeeklyLifecycle(rng, next, mm);
    // The club's long memory: career totals, the two awards, records.
    recordMatch(next, mm, you, opponent ? (opponent.name || opponent.team.name) : 'the opposition', playersPlayer);
    const news = [...completed.news];
    const fixtureAvailability = completed.availabilityAtFixture[you.id] || {};

    // Morale: how did each of them feel about this week? Then their
    // expectations (career.js, managedSquadWeek: the same code harnesses run).
    if (!you.morale) you.morale = {};
    const managed = managedMatchSummary(mm);
    const result = managed.result;
    const oppName = opponent ? (opponent.name || opponent.team.name) : 'the opposition';
    const { shortOfTime } = managedSquadWeek(next, you, mm, { playedWeek, playedSeason, oppName, fixtureAvailability, result });
    /* Short of court time over her last three matches: a word with her this
       coming week, on the Squad tab and her page. */
    if (shortOfTime && shortOfTime.length) {
      const key = `${next.seasonNo}:${next.week}`;
      setWords((prev) => [...prev.filter((w) => w.key === key && !shortOfTime.some((x) => x.id === w.id && w.moment === 'dropped')),
        ...shortOfTime.map((x) => ({ id: x.id, moment: 'dropped', key, why: x.why }))]);
      for (const x of shortOfTime) {
        const p = squad.find((q) => q.id === x.id);
        if (p) news.push({ kind: 'morale', text: x.why === 'notStarting'
          ? `${p.name} has not started any of her last four matches. A word with her?`
          : `${p.name} has had less than two quarters a match lately. A word with her?` });
      }
    }
    // Warn once, clearly, when someone is drifting away
    for (const p of squad) {
      const mor = you.morale[p.id];
      if (mor.value < 35 && !mor.warned) {
        mor.warned = true;
        news.push({
          kind: 'morale',
          text: `${p.name} is unhappy. ${mor.reasons.length ? MORALE_REASONS[mor.reasons[0]].note : 'She has lost heart.'} She may not come back next season.`,
        });
      } else if (mor.value > 55) {
        mor.warned = false;
      }
    }
    // Anyone talked into a new bib who has now played there knows whether you were right.
    news.push(...reviewPositionTalks(you, next));
    // Trust fades slowly back towards nothing (career.js, TRUST).
    trustWeek(next, you);
    /* How the week has shaped who they are (career.js, PERSONALITIES THAT
       CHANGE). Never announced: they say so when checked in with. */
    for (const p of [...you.team.players, ...(you.development || [])]) {
      const lm = you.morale && you.morale[p.id] && you.morale[p.id].lastMatch;
      personalityWeek(next, you, p, lm && lm.week === playedWeek && lm.seasonNo === playedSeason ? lm : null);
    }


    // The Coach's Player of the Match (the manager's pick). A lift for the
    // winner, and a small one for the Players' Player of the Match (the
    // opposition's pick) too — being noticed by the other lot
    // counts for something.
    if (playersPlayer && you.morale && you.morale[playersPlayer]) {
      you.morale[playersPlayer].value = clamp(you.morale[playersPlayer].value + 9, 0, 100);
      const p = squad.find((x) => x.id === playersPlayer);
      if (p) news.push({ kind: 'award', text: `${p.name} is your Coach's Player of the Match.` });
    }
    if (recap && recap.oppChoice) {
      const id = recap.oppChoice.player.id;
      if (you.morale && you.morale[id] && id !== playersPlayer) {
        you.morale[id].value = clamp(you.morale[id].value + 4, 0, 100);
      }
    }

    // Coach of the Month closes every fourth fixture. Judged on performance
    // against expectation, so holding a strong side can win it and beating
    // the bottom club need not.
    const motm = coachOfTheMonth(next);
    if (motm) {
      if (motm.earned) {
        // At the top of the week's news, with its picture.
        news.unshift({
          kind: 'award',
          // Facts only: the measure it was judged on stays hidden.
          text: `You are Coach of the Month. ${motm.won} of your last ${motm.played} won.`,
          picture: 'coach-of-the-month',
        });
      } else {
        news.push({
          kind: 'note',
          text: `Coach of the Month went to another coach. ${motm.won} of your last ${motm.played} won.`,
        });
      }
    }

    let seasonFacts = null;
    if (next.week > next.fixtures.length) {
      const levelBefore = levelForTier(next.tier);
      const divBefore = divisionName(next.tier, next.division);
      const awards = seasonAwards(next);
      // Read before advanceSeason clears the season's numbers.
      const honours = seasonHonours(awards, you);
      const topScorer = seasonTopScorer(you);
      // Who has had enough? Worked out before the season's birthdays; any
      // replacement takes a team-mate's age and has birthdays of her own.
      next.usedExcuses = next.usedExcuses || [];
      // Squads: nobody is put in automatically; new faces come to the open
      // trials at the start of the next season.
      // How the squad took to you this season, in what they do (trust plan P5).
      // Read before anyone leaves or the season rolls over.
      const trustLines = seasonTrustLines(next, you);
      const turnover = processDepartures(rng, you, next.seasonNo, next.usedExcuses, { squads: true });
      const report = advanceSeason(next);
      report.trustLines = trustLines;
      // Who has more time for netball this year, and who has less.
      news.push(...(report.squadNews || []));
      report.turnover = turnover;
      // Parent helpers who will not be back.
      news.push(...(turnover.notes || []));
      next.history = [...(next.history || []), {
        seasonNo: next.seasonNo - 1,
        band: levelBefore.short,
        division: divBefore,
        position: awards.position,
        champion: awards.champion ? awards.champion.name : null,
        action: report.playerMove.action,
        levelChange: !!report.levelChange,
        // The coaching record: what she actually did, judged against what an
        // average coach would have done with the same fixtures.
        coaching: report.coaching || null,
        honours,
        topScorer,
        trophies: [
          awards.position === 1 ? 'TEAM_CHAMPIONS' : null,
          report.playerMove.action === 'PROMOTE' ? 'TEAM_PROMOTION' : null,
          awards.countyCallUp ? 'COUNTY_CALL_UP' : null,
        ].filter(Boolean),
      }];
      next.awards = awards;
      next.lastReport = report;
      setSeasonReport({ awards, report });
      seasonFacts = {
        position: awards.position,
        action: report.playerMove.action,
        levelChange: !!report.levelChange,
        nextDivisionLabel: divisionName(next.tier, next.division),
        nextBand: levelForTier(next.tier).label,
        county: awards.countyCallUp ? awards.countyCallUp.name : null,
      };
    }
    /* Individual focus carries over from week to week until the coach
       changes it: re-picking the same extra work for twelve girls every
       week was admin, not a decision. Only players still at the club, in the
       first team or the reserves, keep theirs. */
    const nextClub = playerClub(next) || you;
    const stillHere = new Set([...nextClub.team.players, ...(nextClub.development || [])].map((p) => p.id));
    const carried = Object.fromEntries(Object.entries(individual)
      .map(([id, k]) => [id, currentSession(k)])
      .filter(([id, k]) => k && stillHere.has(id) && TRAINING[k]));
    /* Keep this week's recap, so the coach can look back on it. Archived
       against the week that was played, before any season rollover. */
    if (recap) {
      next.recapHistory = [...(league.recapHistory || []),
        archiveRecap(recap, mm, { seasonNo: playedSeason, week: playedWeek }, playersPlayer)].slice(-RECAP_KEEP);
    }
    /* IN THE PAPERS (press.js). Did anything this week make the news? At
       most one cutting; it spins in over the next screen and is kept in
       league.press. Its draws are hashes, not the game's random numbers. */
    {
      const tableAfter = leagueTable(next);
      const rec = next.clubRecords || {};
      const scorers = Object.values((mm.participation && mm.participation.home) || {})
        .map((e) => ({ e, goals: (e.stats && e.stats.goals) || 0 }))
        .sort((a, b) => b.goals - a.goals);
      const top = scorers[0];
      const topPlayer = top && [...squad, ...(you.development || [])].find((p) => p.id === top.e.playerId);
      const coachName = manager.name && manager.name !== 'Manager' ? manager.name.trim().split(/\s+/).slice(-1)[0] : null;
      const cutting = weeklyPress(next, playerClub(next) || you, {
        seasonNo: playedSeason, week: playedWeek,
        tier: tierBefore, division: divisionBefore, divisionLabel: divLabelBefore,
        us: managed.ourScore, them: managed.theirScore,
        opponent: opponent ? baseClubName(opponent.name || opponent.team.name) : 'the opposition',
        opponentId: opponent ? opponent.id : null,
        atHome: managed.atHome,
        posBefore, oppPos,
        posAfter: seasonFacts ? null : tableAfter.findIndex((c) => c.isPlayer) + 1,
        haul: top && topPlayer && top.goals >= HAUL_GOALS ? { name: topPlayer.name, goals: top.goals } : null,
        record: bestBefore != null && managed.ourScore > bestBefore,
        winRun: rec.winRun || 0,
        coachMonth: !!(motm && motm.earned && coachName),
        season: seasonFacts,
      }, coachName);
      if (cutting) {
        news.unshift({ kind: 'press', cuttingId: cutting.id, text: `In the papers: “${cutting.headline}” (${cutting.outlet}).` });
        setPaper(cutting);
      }
    }
    setLeague(next);
    setWeekNews(news);
    setLineup(emptyLineup());
    setQuarterPlan({});
    setInstructions({});
    /* A priority lasts until the final whistle: next week starts balanced. */
    const { emphasis: _done, ...nextTactics } = tactics;
    if (_done) setTactics(nextTactics);
    setIndividual(carried);
    setTeamSession(null);
    setTrainingDone(false);
    matchRef.current = null;
    setRecap(null);
    setRecapPick(null);
    setPlayersPlayer(null);
    // Every week starts with its news (the season review comes first at the end of a season).
    setTab(next.awards ? 'season' : 'news');

    // Auto-save at the end of the week: the natural checkpoint, and it means
    // a closed tab does not cost a season.
    if (saveSlot) {
      const payload = makeSave(
        `${manager.name} · ${you.name}`, next, manager,
        {
          rngState: rngRef.current.state ? rngRef.current.state() : null,
          week: {
            trainingDone: false, teamSession: null, individual: carried,
            lineup: emptyLineup(), quarterPlan: {}, instructions: {}, weekNews: news,
            tactics: nextTactics, planToDrill,
          },
        }
      );
      writeSave(saveSlot, payload);
      refreshSaves();
    }
    force((n) => n + 1);
  }, [league, fixture, you, saveSlot, manager, refreshSaves, tactics, planToDrill,
      playersPlayer, recap, squad, opponent, individual]);
  /* (recap is a dependency above: the week's recap is archived as it closes.) */

  /* ---------- Match loop ---------- */
  useEffect(() => {
    if (m && m.awaitingLineup) {
      setRunning(false);
      // The match plan, if there is one for this quarter, fills the team sheet.
      const planned = quarterPlanRef.current[m.quarter];
      setLineup(planned ? lineupFromPlan(planned, m.homeLineup, you.avail) : { ...m.homeLineup });
      setTab('lineup');
    }
  }, [m && m.awaitingLineup]);

  /* The quarter being picked now (1 before the match, the next quarter at a
     break, none while a quarter is being played) keeps its column of the
     match plan in step with the team sheet. Only a change to the team sheet
     writes it, so the break above can read the plan before it is touched. */
  const planQ = m ? (m.awaitingLineup && !m.finished ? m.quarter : null) : 1;
  const planQRef = useRef(planQ);
  planQRef.current = planQ;
  useEffect(() => {
    const q = planQRef.current;
    if (!q) return;
    setQuarterPlan((pl) => (pl[q] && POS_ORDER.every((pos) => (pl[q][pos] || null) === (lineup[pos] || null))
      ? pl : { ...pl, [q]: { ...lineup } }));
  }, [lineup]);
  const setPlanCell = useCallback((q, pos, id) => {
    if (q === planQRef.current) setLineup((lu) => placeInQuarter(lu, pos, id || null));
    else setQuarterPlan((pl) => ({ ...pl, [q]: placeInQuarter(pl[q], pos, id || null) }));
  }, []);
  const copyPlanQuarter = useCallback((q) => {
    const from = quarterPlanRef.current[q - 1] || emptyLineup();
    if (q === planQRef.current) setLineup({ ...emptyLineup(), ...from });
    else setQuarterPlan((pl) => ({ ...pl, [q]: { ...emptyLineup(), ...from } }));
  }, []);

  useEffect(() => {
    if (!running || workerModeRef.current) return;
    lastRef.current = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.25, (now - lastRef.current) / 1000);
      lastRef.current = now;
      const cm = circleMoment(matchRef.current);
      let rate = speed;
      if (matchRef.current && matchRef.current.celebration) rate = 1;
      else if (slowCircle && cm) rate = Math.min(speed, cm.kind === 'shot' ? 0.55 : 1.1);
      accRef.current += dt * rate;
      let guard = 0;
      try {
        while (accRef.current >= TICK && guard < 400) {
          tick(matchRef.current);
          accRef.current -= TICK;
          guard++;
          if (matchRef.current.finished || matchRef.current.awaitingLineup) { setRunning(false); break; }
        }
      } catch (e) {
        console.error('Match error:', e);
        matchRef.current = null;          // so PLAY MATCH appears again
        setMatchError(String((e && e.message) || e));
        setRunning(false);
        force((n) => n + 1);
        return;
      }
      if (!lastRef.currentUi || now - lastRef.currentUi >= 250 || matchRef.current?.finished || matchRef.current?.awaitingLineup) {
        force((n) => n + 1);
        lastRef.currentUi = now;
      }
      if (matchRef.current && !matchRef.current.finished && !matchRef.current.awaitingLineup) {
        rafRef.current = requestAnimationFrame(loop);
      }
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [running, speed, slowCircle]);

  /* Pause and play reach the worker too. Starting a match and confirming a
     lineup already start its loop, and `startLoop` ignores a second start. */
  useEffect(() => {
    if (workerModeRef.current && workerRef.current) {
      workerRef.current.postMessage({ type: running ? 'play' : 'pause' });
    }
  }, [running]);

  useEffect(() => {
    if (workerModeRef.current && workerRef.current) {
      workerRef.current.postMessage({ type: 'settings', speed, slowCircle });
    }
  }, [speed, slowCircle]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  /* ---------- Replays ---------- */
  const moments = m ? m.moments : [];
  const currentMoment = moments[replayIdx] || null;
  useEffect(() => {
    if (!replayPlaying || !currentMoment) return;
    const id = setInterval(() => {
      setReplayFrame((f) => {
        if (f + 1 >= currentMoment.frames.length) { setReplayPlaying(false); return f; }
        return f + 1;
      });
    }, 110);
    return () => clearInterval(id);
  }, [replayPlaying, currentMoment]);

  const selectMoment = useCallback((i) => {
    setReplayIdx(i); setReplayFrame(0); setReplayPlaying(true);
  }, []);

  /* ---------- The training animation ----------
     Same frames, same court component as a match replay. The rehearsal is
     computed once per tactic and cached in state; it is deterministic, so
     watching it twice shows the same thing, which matters for a teaching aid. */
  const study = useCallback((id) => {
    if (studying === id) { setStudying(null); setRehearsal(null); return; }
    const r = rehearseTactic(id);
    setStudying(id);
    setRehearsal(r);
    setRehearsalFrame(0);
    setRehearsalPlaying(true);
  }, [studying]);

  useEffect(() => {
    if (!rehearsalPlaying || !rehearsal) return;
    const id = setInterval(() => {
      setRehearsalFrame((f) => {
        if (f + 1 >= rehearsal.frames.length) return 0;   // the ideal loops
        return f + 1;
      });
    }, 90);
    return () => clearInterval(id);
  }, [rehearsalPlaying, rehearsal]);

  /* ---------- New game, saving and loading ---------- */

  /* Everything on screen that belongs to one career. Both entry points into a
     career must clear all of it: a leaked recap shows the previous squad's
     match round-up under a marked tab, and a leaked playersPlayer id is still
     read by finishWeek() when it hands out morale. Kept in one place because
     the two paths had already drifted apart once — declared above both callers
     so neither hits a temporal dead zone. */
  const resetCareerView = useCallback(() => {
    workerRef.current?.terminate();
    workerRef.current = null;
    workerModeRef.current = false;
    liveFrameRef.current = null;
    setSeasonReport(null);
    setRecap(null);
    setPlayersPlayer(null);
    setWeekNews([]);
    setTacticNews(null);
    setTrainingDone(false);
    setTeamSession(null);
    setTacticDrill(null);
    setPlaybook({ team: [], plays: [], player: {} });
    setStudying(null);
    setRehearsal(null);
    setRehearsalFrame(0);
    setIndividual({});
    setLineup(emptyLineup());
    setQuarterPlan({});
    setInstructions({});
    setTactics(DEFAULT_TACTICS);
    setPlanToDrill(null);
    setSelected(null);
    setPickingFor(null);
    setInstructingId(null);
    setReplayIdx(0);
    setReplayFrame(0);
    setReplayPlaying(false);
    setRunning(false);
    setConfirmDelete(null);
    setSaveMsg(null);
  }, []);

  const startNewGame = useCallback(() => {
    const seed = Math.floor(Math.random() * 1e9);
    const fresh = makeLeague(seed, newClub, newLevel);
    const who = { name: newName.trim() || 'Manager' };
    rngRef.current = makeSeededRng(seed ^ 0x5f3759df);
    matchRef.current = null;
    resetCareerView();
    setLeague(fresh);
    setManager(who);
    setSaveSlot(`slot-${Date.now()}`);
    setTab('squad');
    setScreen('playing');
    force((n) => n + 1);
  }, [newClub, newLevel, newName, resetCareerView]);

  /* Write the game as it stands to its slot. Used by the SAVE button and by
     the auto-save below; returns writeSave's result, or null with no slot. */
  const writeCurrent = useCallback(() => {
    if (!saveSlot) return null;
    const payload = makeSave(
      `${manager.name} · ${you.name}`,
      league,
      manager,
      {
        rngState: rngRef.current.state ? rngRef.current.state() : null,
        week: { trainingDone, teamSession, individual, lineup, quarterPlan, instructions, weekNews, tactics, planToDrill, tacticDrill, playbook },
      }
    );
    return writeSave(saveSlot, payload);
  }, [saveSlot, manager, league, you, trainingDone, teamSession, individual, lineup, quarterPlan, instructions, weekNews, tactics, planToDrill, tacticDrill, playbook]);

  const saveGame = useCallback(() => {
    const res = writeCurrent();
    if (!res) return;
    setSaveMsg(res.ok
      ? { tone: 'good', text: 'Saved.' }
      : { tone: 'bad', text: res.error });
    refreshSaves();
    setTimeout(() => setSaveMsg(null), 2600);
  }, [writeCurrent, refreshSaves]);

  /* AUTO-SAVE. Whenever anything the save holds changes (a training choice,
     a name on the team sheet, a tab change after a squad move), the game is
     written to its slot a moment later, quietly. Not while a match is on:
     the save holds the week, not the match, and a half-played match cannot
     be put back. The end of the week saves itself in finishWeek as before.
     Also on closing or hiding the tab, so nothing is lost to a closed
     browser. A failure is shown, since the player is relying on it. */
  const autoSaveRef = useRef(null);
  const liveMatch = !!matchRef.current;
  useEffect(() => {
    if (screen !== 'playing' || !saveSlot || liveMatch) { autoSaveRef.current = null; return undefined; }
    autoSaveRef.current = writeCurrent;
    const t = setTimeout(() => {
      const res = writeCurrent();
      if (res && !res.ok) setSaveMsg({ tone: 'bad', text: res.error });
    }, 700);
    return () => clearTimeout(t);
  }, [screen, saveSlot, liveMatch, writeCurrent, tab, forceTick]);
  useEffect(() => {
    const flush = () => { if (autoSaveRef.current) autoSaveRef.current(); };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  /* Apply the club editor's changes. Names already written into the record
     book follow the player; past seasons keep the names they were won under. */
  const saveClub = useCallback((d) => {
    you.name = d.name;
    you.team.name = d.name;
    you.baseName = baseClubName(d.name);
    for (const p of you.team.players) {
      if (d.players[p.id]) p.name = d.players[p.id];
      const rec = league.clubRecords && league.clubRecords.players[p.id];
      if (rec) rec.name = p.name;
    }
    setLeague({ ...league });
    force((n) => n + 1);
    // Straight into the save slot, so a closed tab does not lose the new kit.
    if (saveSlot) saveGame();
  }, [you, league, saveSlot, saveGame]);

  /* The kit, as it is designed (ClubEditor saves it itself). The autosave
     below writes it to the slot; finishWeek does if a match is waiting. */
  const saveKit = useCallback((design) => {
    you.kit = { ...design };
    you.colour = design.primary;
    setLeague({ ...league });
    force((n) => n + 1);
  }, [you, league]);

  /* Squad moves. Each one is the career layer's decision; the app only shows
     the result, files the news, and takes a stood-down girl off the team
     sheet so she cannot be picked by accident. */
  const [squadMsg, setSquadMsg] = useState(null);
  const squadMove = useCallback((res, removedId) => {
    if (!res.ok) { setSquadMsg({ bad: true, text: res.error }); return; }
    /* Her reaction is the only window onto how she took it, so it is shown
       right here as well as in the week's news. */
    setSquadMsg(res.news && res.news.length ? { bad: false, text: res.news.map((n) => n.text).join(' ') } : null);
    if (removedId) {
      setLineup((prev) => {
        const next = { ...prev };
        for (const pos of POS_ORDER) if (next[pos] === removedId) next[pos] = null;
        return next;
      });
      /* Her extra work stays set while she is still at the club: stood down,
         she does it with the reserves. */
      const club = playerClub(league);
      const still = !!club && [...club.team.players, ...developmentOf(club)].some((p) => p.id === removedId);
      if (!still) setIndividual((prev) => { const n = { ...prev }; delete n[removedId]; return n; });
    }
    setWeekNews((prev) => [...(res.news || []), ...prev]);
    setLeague({ ...league });
    force((n) => n + 1);
  }, [league]);
  /* A WORD WITH HER: `words` is declared above finishWeek, which offers one. */
  const weekKey = `${league.seasonNo}:${league.week}`;
  const offerWord = useCallback((id, moment) => {
    setWords((prev) => [...prev.filter((w) => w.key === weekKey && !(w.id === id && w.moment === moment)), { id, moment, key: weekKey }]);
  }, [weekKey]);
  const onWord = useCallback((id, moment, replyId) => {
    const p = [...you.team.players, ...(you.development || [])].find((x) => x.id === id);
    if (!p) return;
    const r = wordWithHer(league, you, p, moment, replyId);
    if (!r.ok) return;
    setWords((prev) => {
      const was = prev.find((w) => w.id === id && w.moment === moment) || {};
      return [...prev.filter((w) => !(w.id === id && w.moment === moment)),
        { id, moment, key: weekKey, why: was.why, reply: { id: r.id, text: r.text, outcome: r.outcome } }];
    });
    setLeague({ ...league });
    force((n) => n + 1);
  }, [league, you, weekKey]);
  const onSkipWord = useCallback((id, moment) => {
    setWords((prev) => [...prev.filter((w) => !(w.id === id && w.moment === moment)), { id, moment, key: weekKey, skipped: true }]);
  }, [weekKey]);
  const wordsShown = (filter) => words.filter((w) => w.key === weekKey && !w.skipped && filter(w)).map((w) => {
    const p = [...you.team.players, ...(you.development || [])].find((x) => x.id === w.id);
    return p ? <WordWithHer key={`${w.id}:${w.moment}`} word={w} player={p} onWord={onWord} onSkip={onSkipWord} S={S} /> : null;
  });
  /* THE NOTEBOOK. Which pages are open; editing it redraws and is saved
     with the career. */
  const [notebookOnly, setNotebookOnly] = useState(null);
  const onNotebookChange = useCallback(() => { setLeague({ ...league }); force((n) => n + 1); }, [league]);
  const onStandDown = useCallback((id) => {
    const res = standDown(league, id);
    squadMove(res, id);
    if (res.ok) offerWord(id, 'stoodDown');
  }, [league, squadMove, offerWord]);
  const onPromote = useCallback((id) => squadMove(promote(league, id)), [league, squadMove]);
  const onInvite = useCallback((id) => squadMove(inviteFromTaster(league, id)), [league, squadMove]);
  const onCallUp = useCallback((id) => squadMove(callUp(league, id)), [league, squadMove]);
  const onAskHelper = useCallback(() => squadMove(askForHelper(league)), [league, squadMove]);

  /* CHECKING IN. Once a week per player; asking again gets the same answer.
     It reads her situation and changes nothing (see checkin.js). */
  const [chat, setChat] = useState(null);
  /* Training's two sub-tabs: this week's sessions, and individual focus. */
  const [trainingView, setTrainingView] = useState('week');
  /* Which recap is showing: null for the newest, or an index into the archive. */
  const [recapPick, setRecapPick] = useState(null);

  /* THE SQUAD TAB'S LAYOUT. One button cycles through four arrangements, each
     giving one part of the screen the room: everything at once; the two
     squads; the full squad table; one player in detail. Remembered on this
     device only (a viewer convenience, so browser storage is fine). */
  const [squadLayout, setSquadLayoutState] = useState(() => {
    try { return SQUAD_LAYOUTS.some((l) => l.id === localStorage.getItem(SQUAD_LAYOUT_KEY)) ? localStorage.getItem(SQUAD_LAYOUT_KEY) : 'overview'; }
    catch { return 'overview'; }
  });
  const setSquadLayout = useCallback((id) => {
    setSquadLayoutState(id);
    try { localStorage.setItem(SQUAD_LAYOUT_KEY, id); } catch { /* storage unavailable: fine */ }
  }, []);
  /* The lineup tab's layout, the same idea: everything; the team sheet with
     every player's statistics beside it; or the match plan spread out. */
  const [lineupLayout, setLineupLayoutState] = useState(() => {
    try { const v = localStorage.getItem(LINEUP_LAYOUT_KEY); return LINEUP_LAYOUTS.some((l) => l.id === v) ? v : 'overview'; }
    catch { return 'overview'; }
  });
  const setLineupLayout = useCallback((id) => {
    setLineupLayoutState(id);
    try { localStorage.setItem(LINEUP_LAYOUT_KEY, id); } catch { /* storage unavailable: fine */ }
  }, []);
  const cycleLineupLayout = useCallback(() => {
    const i = LINEUP_LAYOUTS.findIndex((l) => l.id === lineupLayout);
    setLineupLayout(LINEUP_LAYOUTS[(i + 1) % LINEUP_LAYOUTS.length].id);
  }, [lineupLayout, setLineupLayout]);

  const cycleSquadLayout = useCallback(() => {
    const i = SQUAD_LAYOUTS.findIndex((l) => l.id === squadLayout);
    setSquadLayout(SQUAD_LAYOUTS[(i + 1) % SQUAD_LAYOUTS.length].id);
  }, [squadLayout, setSquadLayout]);
  const onCheckIn = useCallback((id) => {
    const p = [...you.team.players, ...(you.development || [])].find((x) => x.id === id);
    if (!p) return;
    const r = checkIn(league, you, p);
    setChat({ id, text: r.text, repeat: r.repeat, reply: r.reply || null, first: p.name.split(' ')[0] });
  }, [league, you]);
  /* ANSWERING HER. One answer per check-in; how it lands is up to her (see
     checkin.js). It moves her mood, so the screens are redrawn. */
  const onReply = useCallback((id, replyId) => {
    const p = [...you.team.players, ...(you.development || [])].find((x) => x.id === id);
    if (!p) return;
    const r = replyToCheckIn(league, you, p, replyId);
    if (!r.ok) return;
    setChat((c) => (c && c.id === id ? { ...c, reply: { id: r.id, text: r.text, outcome: r.outcome } } : c));
    setLeague({ ...league });
    force((n) => n + 1);
  }, [league, you]);
  /* CLUB ROLES. The captain, and who looks after whom. Her answer is shown
     under the roles and filed in the news. */
  const [roleChat, setRoleChat] = useState(null);
  const onCaptain = useCallback((id) => {
    const before = captainOf(you);
    const res = setCaptain(league, id);
    if (!res.ok) { setRoleChat({ id: id || (before && before.id), bad: true, text: res.error }); return; }
    const p = id ? you.team.players.find((x) => x.id === id) : null;
    const text = p
      ? `${p.name} is captain.${before ? ` ${before.name.split(' ')[0]} hands over the armband.` : ''} ${roleReaction(league, you, p, 'captain', res.mood)}`
      : res.text;
    setRoleChat({ id: id || (before && before.id), text });
    setWeekNews((prev) => [{ kind: 'squad', text }, ...prev]);
    /* The notebook: on her page, and on the page of the girl it came from. */
    if (p) logEntry(league, you, p.id, { kind: 'role', text });
    if (before && (!p || before.id !== p.id)) {
      logEntry(league, you, before.id, { kind: 'role', text: p ? `The armband went to ${p.name}.` : 'No longer captain.' });
    }
    /* Taken from a girl who wanted it: a hard moment. */
    const hm = before && you.morale && you.morale[before.id] && you.morale[before.id].hardMoment;
    if (hm && hm.moment === 'stripped' && hm.seasonNo === league.seasonNo && hm.week === league.week && !hm.word) offerWord(before.id, 'stripped');
    setLeague({ ...league });
    force((n) => n + 1);
  }, [league, you, offerWord]);
  const onMentor = useCallback((menteeId, mentorId) => {
    const all = [...you.team.players, ...(you.development || [])];
    const mentee = all.find((x) => x.id === menteeId);
    const was = mentee ? mentorOf(you, mentee) : null;
    const res = setMentor(league, menteeId, mentorId);
    if (!res.ok) { setRoleChat({ id: menteeId, bad: true, text: res.error }); return; }
    const mentor = mentorId ? all.find((x) => x.id === mentorId) : null;
    const text = mentor
      ? `You ask ${mentor.name} to look after ${mentee.name}. ${roleReaction(league, you, mentor, 'mentor', res.mood, mentee)}`
      : `${was ? was.mentor.name : 'Nobody'} is no longer looking after ${mentee.name}.`;
    setRoleChat({ id: menteeId, other: mentorId || (was && was.mentor.id), text });
    logEntry(league, you, menteeId, { kind: 'role', text });
    if (mentor) logEntry(league, you, mentor.id, { kind: 'role', text });
    else if (was) logEntry(league, you, was.mentor.id, { kind: 'role', text });
    setWeekNews((prev) => [{ kind: 'squad', text }, ...prev]);
    setLeague({ ...league });
    force((n) => n + 1);
  }, [league, you]);
  /* TALKING ABOUT HER POSITION. The career layer decides whether she agrees
     (positionTalk); her answer is shown under her name and filed in the news. */
  const [posChat, setPosChat] = useState(null);
  const onPositionTalk = useCallback((id, pos) => {
    const res = positionTalk(league, id, pos);
    if (!res.ok) { setPosChat({ id, bad: true, text: res.error }); return; }
    setPosChat({ id, outcome: res.outcome, text: res.news.map((n) => n.text).join(' ') });
    setWeekNews((prev) => [...res.news, ...prev]);
    setLeague({ ...league });
    force((n) => n + 1);
  }, [league]);
  useEffect(() => { setChat(null); setPosChat(null); setRoleChat(null); }, [league.week, league.seasonNo]);
  const onCancelCallUp = useCallback((id) => squadMove(cancelCallUp(league, id), id), [league, squadMove]);

  /* Open the pre-season taster session when week 1 comes round. */
  useEffect(() => {
    if (screen !== 'playing') return;
    developmentOf(you);
    /* Squads for the whole league: AI clubs run development groups
       too. Saves from before carry on with it from here. */
    league.squads = true;
    const key = `${league.seasonNo}:${league.week}`;
    if (registrationWindow(league).open && !(league.taster && league.taster.key === key)) {
      tasterSession(league);
      force((n) => n + 1);
    }
  }, [screen, league, league.week, league.seasonNo, you]);
  const squadIssue = screen === 'playing' ? squadProblem(league) : null;
  useEffect(() => { setSquadMsg(null); }, [league.week, league.seasonNo]);

  const loadGame = useCallback((key) => {
    const raw = readSave(key);
    if (!raw) {
      setSaveMsg({ tone: 'bad', text: 'That save could not be read.' });
      return;
    }
    const revived = reviveLeague(raw.league);
    const pendingSeasonReport = revived.awards && revived.lastReport
      ? { awards: revived.awards, report: revived.lastReport }
      : null;
    // A save from an older or interrupted build may contain the lock without
    // the report needed to dismiss it. Unlock it rather than strand the career.
    const restoredLeague = revived.awards && !pendingSeasonReport
      ? acknowledgeSeasonEnd(revived)
      : revived;
    rngRef.current = makeSeededRng(
      typeof raw.rngState === 'number' ? raw.rngState : Math.floor(Math.random() * 1e9)
    );
    matchRef.current = null;          // a match in progress is not saved
    // Clear the outgoing career first, then restore only what the save holds.
    resetCareerView();
    setLeague(restoredLeague);
    setSeasonReport(pendingSeasonReport);
    setManager(raw.manager || { name: 'Manager' });
    setSaveSlot(key.slice(SAVE_PREFIX.length));
    const w = raw.week || {};
    setTrainingDone(!!w.trainingDone);
    // Sessions merged into others are read as the session they joined.
    setTeamSession(currentSession(w.teamSession) || null);
    setIndividual(Object.fromEntries(Object.entries(w.individual || {})
      .map(([id, k]) => [id, currentSession(k)]).filter(([, k]) => k)));
    setLineup(w.lineup || emptyLineup());
    // Saves from before the match plan have none.
    setQuarterPlan(w.quarterPlan && typeof w.quarterPlan === 'object' ? w.quarterPlan : {});
    setInstructions(w.instructions || {});
    setWeekNews(w.weekNews || []);
    // Plans saved before the attacking channel was retired may still carry it.
    setTactics(w.tactics ? {
      attackStyle: w.tactics.attackStyle, defenceStyle: w.tactics.defenceStyle,
      // Saves from before a plan had a role for the GA have none: the second shooter.
      ...(GA_ROLE_CHOICES[w.tactics.gaRole] ? { gaRole: w.tactics.gaRole } : {}),
      // A priority chosen before this week's match, saved with the week.
      ...(w.tactics.emphasis === 'attack' || w.tactics.emphasis === 'defence' ? { emphasis: w.tactics.emphasis } : {}),
    } : DEFAULT_TACTICS);
    // Saves from before plan drilling became a session carried a tickbox here.
    setPlanToDrill(w.planToDrill || null);
    setTacticDrill(w.tacticDrill || null);
    // Careers saved before the playbook existed simply have none.
    setPlaybook(w.playbook || { team: [], plays: [], player: {} });
    setTab(pendingSeasonReport ? 'season' : (w.trainingDone ? 'lineup' : 'news'));
    setScreen('playing');
    force((n) => n + 1);
  }, [resetCareerView]);

  const continueToNextSeason = useCallback(() => {
    const next = acknowledgeSeasonEnd(league);
    setLeague(next);
    setSeasonReport(null);
    setTab('news');

    // The end-of-week autosave still contains the pending report. Persist the
    // acknowledgement now so quitting immediately cannot reload the old lock.
    if (saveSlot) {
      const managedClub = playerClub(next) || next.clubs[0];
      const payload = makeSave(
        `${manager.name} · ${managedClub.name}`,
        next,
        manager,
        {
          rngState: rngRef.current.state ? rngRef.current.state() : null,
          week: {
            trainingDone, teamSession, individual, lineup, quarterPlan, instructions,
            weekNews, tactics, planToDrill, tacticDrill, playbook,
          },
        }
      );
      const res = writeSave(saveSlot, payload);
      if (!res.ok) setSaveMsg({ tone: 'bad', text: res.error });
      refreshSaves();
    }
  }, [
    league, saveSlot, manager, trainingDone, teamSession, individual, lineup, quarterPlan,
    instructions, weekNews, tactics, planToDrill, refreshSaves, tacticDrill, playbook,
  ]);

  /* QUIT asks first, so a stray tap does not end the session. The game is
     saved on the way out unless a match is being played. */
  const [confirmQuit, setConfirmQuit] = useState(false);
  const quitToTitle = useCallback(() => {
    setConfirmQuit(false);
    setPaper(null);
    if (!matchRef.current) writeCurrent();
    setRunning(false);
    matchRef.current = null;
    setScreen('title');
    refreshSaves();
  }, [refreshSaves, writeCurrent]);

  useEffect(() => { refreshSaves(); }, [refreshSaves]);

  /* ---------- Styles ---------- */
  const S = {
    page: {
      minHeight: '100vh', background: bg('#191510'), color: fg('#F0E7D8'),
      fontFamily: ff('ui-sans-serif, system-ui, -apple-system, sans-serif'),
      padding: pick({ desktop: '14px', mobile: '10px 8px' }), boxSizing: 'border-box',
      ...pageType(),
    },
    panel: { background: bg('#221C15'), border: `1px solid ${bd('#372E23')}`, borderRadius: 8, padding: pick({ desktop: 14, mobile: 11 }) },
    h: { font: ft('700 12px ui-sans-serif'), letterSpacing: ls('1.4px'), textTransform: tt('uppercase'), color: fg('#B39B78'), margin: '0 0 10px' },
    btn: (on) => ({
      padding: '7px 11px', fontSize: fs(12), fontWeight: 600, borderRadius: 5, cursor: 'pointer',
      border: `1px solid ${on ? bd('#C08A3E') : bd('#3E342A')}`,
      background: on ? bg('#C08A3E') : bg('#2A2319'), color: on ? fg('#191510') : fg('#C4B49A'),
    }),
    q: {
      display: 'inline-grid', placeItems: 'center', width: dyslexic() ? 22 : 13, height: dyslexic() ? 22 : 13,
      marginLeft: 3, borderRadius: '50%', border: `1px solid ${bd('#4A3F30')}`,
      color: fg('#8A7758'), font: ft('700 8px ui-sans-serif'), verticalAlign: 'middle',
    },
    th: (active) => ({
      padding: '5px 4px', fontSize: fs(9), letterSpacing: ls('0.5px'), textTransform: tt('uppercase'),
      color: active ? fg('#E3C98A') : fg('#7A6849'), cursor: 'pointer', textAlign: 'right',
      whiteSpace: 'nowrap', userSelect: 'none',
    }),
  };

  const seasonOver = !!league.awards;
  /* Dyslexia mode leaves out the "everything at once" layouts. */
  const sqLayout = dyslexic() && squadLayout === 'overview' ? 'players' : squadLayout;
  const luLayout = dyslexic() && lineupLayout === 'sheet' ? 'overview' : lineupLayout;

  /* ============ TITLE / NEW / LOAD ============ */
  if (screen !== 'playing') {
    const wrap = {
      minHeight: '100vh', background: bg('#191510'), color: fg('#F0E7D8'),
      fontFamily: ff('ui-sans-serif, system-ui, -apple-system, sans-serif'),
      padding: pick({ desktop: 20, mobile: 10 }), boxSizing: 'border-box',
      display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
      ...pageType(),
    };
    const card = { ...S.panel, width: '100%', maxWidth: 560, marginTop: 28 };

    return (
      <div style={wrap} className={dyslexic() ? 'dx-root' : undefined}>
        <div style={card}>
          {/* On the title screen the artwork carries the name, so the text
              heading would only repeat it. The other screens still need one. */}
          {screen === 'title' ? (
            <img
              src="/netball-title.jpg"
              srcSet="/netball-title.jpg 1x, /netball-title@2x.jpg 2x"
              alt="Netball Manager Pro — a goal shooter and goal keeper contest the ball at the post in a packed arena"
              style={{
                display: 'block', width: '100%', height: 'auto',
                // The art is portrait and taller than it is wide, so at the
                // card's full width it would push the buttons off a laptop
                // screen. Cap it against the viewport and let it letterbox.
                maxHeight: 'min(58vh, 620px)', objectFit: 'contain',
                margin: '0 auto 18px', borderRadius: 4,
                // Keep the pixel edges crisp when the panel is wider than the
                // source. Browsers that don't know 'pixelated' fall back to
                // their default smoothing, which is no worse than before.
                imageRendering: 'pixelated',
              }}
            />
          ) : (
            <>
              <h1 style={{ font: ft('800 26px ui-sans-serif'), letterSpacing: ls('-0.6px'), margin: '0 0 4px', color: fg('#F5E9D4') }}>
                {dyslexic() ? 'Netball Manager' : 'NETBALL MANAGER'}
              </h1>
              <p style={{ fontSize: fs(12), color: fg('#8A7758'), margin: '0 0 20px', lineHeight: lh(1.5) }}>
                Pick a squad, run training, and see whether you can turn them into a side.
              </p>
            </>
          )}

          {/* ---- TITLE ---- */}
          {screen === 'title' && (
            <>
              <button onClick={() => { setNewName(manager.name || ''); setNewClub(0); setNewLevel(0); setScreen('new'); }}
                      style={{ ...S.btn(true), width: '100%', padding: '13px', fontSize: fs(14), marginBottom: 8 }}>
                {up("NEW GAME")}
              </button>
              {/* Always open: with nothing saved here, a save can still be
                  loaded from a file. */}
              <button onClick={() => { refreshSaves(); setFileMsg(null); setScreen('load'); }}
                      style={{ ...S.btn(false), width: '100%', padding: '13px', fontSize: fs(14) }}>
                {saves.length ? up(`LOAD GAME (${saves.length})`) : up('LOAD A SAVED GAME')}
              </button>
              {saveMsg && (
                <div style={{ marginTop: 12, fontSize: fs(12), color: saveMsg.tone === 'bad' ? fg('#E5A99B') : fg('#9FD8A8') }}>
                  {dyslexic() ? (saveMsg.tone === 'bad' ? '✗ ' : '✓ ') : ''}{saveMsg.text}
                </div>
              )}
              <div style={{ marginTop: 18, paddingTop: 14, borderTop: `1px solid ${bd('#2C251C')}` }}>
                <ReadingSettings reading={reading} onChange={changeReading} S={S} />
              </div>
            </>
          )}

          {/* ---- NEW GAME ---- */}
          {screen === 'new' && (
            <>
              <div style={{ marginBottom: 18 }}>
                <label style={{ display: 'block', fontSize: fs(10), letterSpacing: ls('1.2px'), color: fg('#7A6849'),
                                textTransform: tt('uppercase'), marginBottom: 6 }}>
                  Your name
                </label>
                <input value={newName} onChange={(e) => setNewName(e.target.value)}
                       placeholder="Manager"
                       maxLength={28}
                       style={{
                         width: '100%', boxSizing: 'border-box', padding: '10px 11px',
                         background: bg('#1E1811'), border: `1px solid ${bd('#3E342A')}`, borderRadius: 5,
                         color: fg('#F0E7D8'), fontSize: fs(14), fontFamily: ff('inherit'),
                       }} />
              </div>

              <div style={{ fontSize: fs(10), letterSpacing: ls('1.2px'), color: fg('#7A6849'),
                            textTransform: tt('uppercase'), marginBottom: 8 }}>
                Where to start
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 4, marginBottom: 16 }}>
                {START_LEVELS.map((lvl, i) => (
                  <div key={lvl.key} onClick={() => setNewLevel(i)}
                       style={{
                         padding: '9px 10px', borderRadius: 5, cursor: 'pointer',
                         background: newLevel === i ? bg('#2E2519') : bg('#1E1811'),
                         border: `1px solid ${newLevel === i ? bd('#C08A3E') : bd('#2C251C')}`,
                       }}>
                    <div style={{ fontSize: fs(13), color: fg('#E8DCC6'), fontWeight: newLevel === i ? 700 : 500 }}>
                      {lvl.label}
                    </div>
                    <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), lineHeight: lh(1.4) }}>
                      {lvl.blurb}
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ fontSize: fs(10), letterSpacing: ls('1.2px'), color: fg('#7A6849'),
                            textTransform: tt('uppercase'), marginBottom: 8 }}>
                Choose your club
              </div>
              <div style={{ marginBottom: 16 }}>
                {startingClubNames(newLevel).map((name, i) => (
                  <div key={name} onClick={() => setNewClub(i)}
                       style={{
                         display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px',
                         marginBottom: 4, borderRadius: 5, cursor: 'pointer',
                         background: newClub === i ? bg('#2E2519') : bg('#1E1811'),
                         border: `1px solid ${newClub === i ? bd('#C08A3E') : bd('#2C251C')}`,
                       }}>
                    <span style={{
                      width: 6, alignSelf: 'stretch', borderRadius: 2, background: CLUB_COLOURS[i],
                    }} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: fs(13), color: fg('#E8DCC6'), fontWeight: newClub === i ? 700 : 500 }}>
                        {name}
                      </div>
                      <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), lineHeight: lh(1.4) }}>
                        {CLUB_BLURB[i]}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: fs(9), color: fg('#6B5B42'), textTransform: tt('uppercase'), letterSpacing: ls('0.8px') }}>
                        {i <= 1 ? 'Hardest' : i <= 3 ? 'Hard' : i <= 5 ? 'Steady' : 'Comfortable'}
                      </div>
                      <div style={{ display: 'flex', gap: 2, marginTop: 3, justifyContent: 'flex-end' }}>
                        {[0, 1, 2, 3, 4].map((d) => (
                          <div key={d} style={{
                            width: 7, height: 7, borderRadius: '50%',
                            background: d < Math.round((startingStrengths(0)[i] - 8) / 1.2)
                              ? ac('#8FA84E') : bd('#2A241E'),
                          }} />
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setScreen('title')} style={{ ...S.btn(false), padding: '11px 14px', fontSize: fs(13) }}>
                  {up("BACK")}
                </button>
                <button onClick={startNewGame} style={{ ...S.btn(true), flex: 1, padding: '11px 14px', fontSize: fs(13) }}>
                  {up("START WITH")} {dyslexic() ? startingClubNames(newLevel)[newClub] : startingClubNames(newLevel)[newClub].toUpperCase()}
                </button>
              </div>
            </>
          )}

          {/* ---- LOAD GAME ---- */}
          {screen === 'load' && (
            <>
              <div style={{ fontSize: fs(10), letterSpacing: ls('1.2px'), color: fg('#7A6849'),
                            textTransform: tt('uppercase'), marginBottom: 8 }}>
                Saved games
              </div>
              {/* Saves live in this browser only. A downloaded save file can be
                  loaded here on any device, or after the browser is cleared. */}
              <p style={{ fontSize: fs(11), color: fg('#8A7758'), lineHeight: lh(1.5), margin: '0 0 8px' }}>
                Saves are kept in this browser only. Download a save to keep a copy, or to carry
                on with it on another device.
              </p>
              <input ref={fileInput} type="file" accept=".json,application/json" style={{ display: 'none' }}
                     aria-label="Choose a save file"
                     onChange={(e) => {
                       const file = e.target.files && e.target.files[0];
                       e.target.value = '';
                       if (!file) return;
                       file.text().then((text) => {
                         const res = importSave(text);
                         if (!res.ok) { setFileMsg({ tone: 'bad', text: res.error }); return; }
                         setFileMsg(null);
                         refreshSaves();
                         loadGame(res.key);
                       }, () => setFileMsg({ tone: 'bad', text: 'That file could not be read.' }));
                     }} />
              <button onClick={() => fileInput.current && fileInput.current.click()}
                      style={{ ...S.btn(false), width: '100%', padding: '9px 12px', fontSize: fs(12), marginBottom: 10 }}>
                {up("LOAD FROM A FILE…")}
              </button>
              {fileMsg && (
                <div role="alert" style={{ marginBottom: 10, fontSize: fs(12), lineHeight: lh(1.5), color: fileMsg.tone === 'bad' ? fg('#E5A99B') : fg('#9FD8A8') }}>
                  {dyslexic() ? (fileMsg.tone === 'bad' ? '✗ ' : '✓ ') : ''}{fileMsg.text}
                </div>
              )}
              {saves.length === 0 && (
                <p style={{ fontSize: fs(12), color: fg('#8A7758'), lineHeight: lh(1.5) }}>
                  Nothing saved yet.
                </p>
              )}
              {saves.map((sv) => (
                <div key={sv.key} style={{
                  padding: '10px 11px', marginBottom: 6, borderRadius: 5,
                  background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}`,
                }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 3 }}>
                    <span style={{ fontSize: fs(13), color: fg('#E8DCC6'), flex: 1 }}>{sv.club}</span>
                    <span style={{ fontSize: fs(10), color: fg('#6B5B42') }}>
                      {sv.seasonEnd && sv.season > 1 ? `End of season ${sv.season - 1}` : `Season ${sv.season} · week ${sv.week}`}
                    </span>
                  </div>
                  <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginBottom: 7 }}>
                    {sv.manager && sv.manager.name ? sv.manager.name : 'Manager'}
                    {sv.record && !sv.seasonEnd ? ` · ${sv.record.w}W ${sv.record.d}D ${sv.record.l}L` : ''}
                    {sv.savedAt ? ` · ${new Date(sv.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}` : ''}
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => loadGame(sv.key)} style={{ ...S.btn(true), padding: '6px 11px', fontSize: fs(11) }}>
                      {up("LOAD")}
                    </button>
                    <button onClick={() => {
                              const ex = exportSave(sv.key);
                              if (!ex) { setFileMsg({ tone: 'bad', text: 'That save could not be read.' }); return; }
                              const url = URL.createObjectURL(new Blob([ex.text], { type: 'application/json' }));
                              const a = document.createElement('a');
                              a.href = url; a.download = ex.filename;
                              document.body.appendChild(a); a.click(); a.remove();
                              setTimeout(() => URL.revokeObjectURL(url), 1000);
                            }}
                            style={{ ...S.btn(false), padding: '6px 11px', fontSize: fs(11) }}>
                      {up("DOWNLOAD")}
                    </button>
                    {confirmDelete === sv.key ? (
                      <>
                        <button onClick={() => { deleteSave(sv.key); setConfirmDelete(null); refreshSaves(); }}
                                style={{ ...S.btn(false), padding: '6px 11px', fontSize: fs(11), borderColor: bd('#8A4234'), color: fg('#E5A99B') }}>
                          {up("REALLY DELETE")}
                        </button>
                        <button onClick={() => setConfirmDelete(null)} style={{ ...S.btn(false), padding: '6px 11px', fontSize: fs(11) }}>
                          {up("KEEP")}
                        </button>
                      </>
                    ) : (
                      <button onClick={() => setConfirmDelete(sv.key)} style={{ ...S.btn(false), padding: '6px 11px', fontSize: fs(11) }}>
                        {up("DELETE")}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              <button onClick={() => { setConfirmDelete(null); setScreen('title'); }}
                      style={{ ...S.btn(false), padding: '11px 14px', fontSize: fs(13), marginTop: 8 }}>
                {up("BACK")}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  /* ONE PLAYER, IN DETAIL: who she is, her mood, skills, understanding,
     habits, notes and progress, and (playerWeekPart) where she stands this
     week: her squad, availability, team sheet, extra training and season.
     Shared by the Squad tab's details panel, the Player layout and the
     player page that opens from any squad list. */
  const playerDetail = (selected) => {
                /* Her details, in sections. Classic mode shows them in one long
                   column; dyslexia mode as three steps. */
                const headerPart = (
<>
<div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 style={{ ...S.h, flex: 1 }}><Face you={you} p={selected} />{selected.name}</h2>
                    <button onClick={() => { setNotebookOnly(selected.id); setProfileId(null); setTab('notebook'); }}
                            title="Open the notebook at what was said with her"
                            style={{ ...S.btn(false), padding: '4px 9px', fontSize: fs(10), marginBottom: 10 }}>
                      {up("📓 NOTEBOOK")}
                    </button>
                    <button onClick={() => onCheckIn(selected.id)} title="Ask her how she is getting on"
                            style={{ ...S.btn(false), padding: '4px 9px', fontSize: fs(10), marginBottom: 10 }}>
                      {up("💬 CHECK IN")}
                    </button>
                  </div>
                  {chat && chat.id === selected.id && <ChatBubble chat={chat} onReply={onReply} pinned={pinnedLine(you, chat.id)} S={S} />}
                  <ClubRoles you={you} player={selected} onCaptain={onCaptain} onMentor={onMentor}
                             reply={roleChat && (roleChat.id === selected.id || roleChat.other === selected.id) ? roleChat : null} S={S} />
                  {wordsShown((w) => w.moment === 'stripped' || (w.moment === 'dropped' && w.id === selected.id))}
                  <PositionTalk league={league} player={selected} onTalk={onPositionTalk}
                                reply={posChat && posChat.id === selected.id ? posChat : null} S={S} />
                  <div style={{ fontSize: fs(11), color: fg('#B39B78'), marginBottom: 12 }}>
                    Usually plays {selected.pos} · age {selected.age ?? 12} · {heightWord(selected).toLowerCase()} ·{' '}
                    {HAND_LABEL[handOf(selected)].toLowerCase()}-handed ·
                    condition {Math.round(you.avail[selected.id].condition)}
                  </div>
</>
);
                const moralePart = (() => {
                    const mor = you.morale && you.morale[selected.id];
                    if (!mor) return null;
                    const v = Math.round(mor.value);
                    const col = v < 25 ? ac('#E5645A') : v < 40 ? ac('#E09A5A') : v < 60 ? ac('#C9A34E') : ac('#7FA98A');
                    const mood = v < 25 ? 'Wants to leave' : v < 40 ? 'Unhappy'
                               : v < 60 ? 'Getting on with it' : v < 80 ? 'Happy' : 'Loving it';
                    return (
                      <div style={{
                        marginBottom: 12, padding: '8px 10px', borderRadius: 5,
                        background: v < 40 ? bg('#2B1E1A') : bg('#1E1811'),
                        border: `1px solid ${v < 40 ? bd('#7A4234') : bd('#2C251C')}`,
                      }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                          <span style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'), textTransform: tt('uppercase') }}>
                            Morale
                          </span>
                          <span style={{ flex: 1 }} />
                          <span style={{ fontSize: fs(12), color: ac(col), fontWeight: 700 }}>{v}</span>
                          <span style={{ fontSize: fs(11), color: ac(col) }}>{mood}</span>
                        </div>
                        <div style={{ height: 4, background: bg('#2A241E'), borderRadius: 2, marginTop: 6 }}>
                          <div style={{ width: `${v}%`, height: '100%', background: ac(col), borderRadius: 2 }} />
                        </div>
                        {mor.reasons && mor.reasons.length > 0 && (
                          <div style={{ marginTop: 7 }}>
                            {mor.reasons.map((r) => (
                              <div key={r} style={{ fontSize: fs(10.5), color: fg('#C49A8A'), lineHeight: lh(1.45), display: 'flex', gap: 6 }}>
                                <span style={{ opacity: 0.6 }}>—</span>
                                <span>{MORALE_REASONS[r].note}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })();
                const skillsStar = (
                  <div key="star" style={{ maxWidth: 260, margin: '0 auto 12px' }}>
                    <StarDiagram p={selected} spokes={starSpokes('areas')} size={240} colour={ac(prefColour(selected))}
                                 average={you.team.players.length ? starSpokes('areas').map((sp) => you.team.players.reduce((a, q) => a + sp.value(q), 0) / you.team.players.length) : null} />
                    <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), textAlign: 'center', marginTop: 4 }}>
                      Her five skill areas. The dashed line is the squad average.
                    </div>
                  </div>
                );
                const skillsPart = [skillsStar, ...SKILL_GROUPS.map((g) => (
                    <div key={g.label} style={{ marginBottom: 10 }}>
                      <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 5 }}>
                        {g.label}
                      </div>
                      {g.keys.map((k) => (
                        <div key={k} style={{ display: 'grid', gridTemplateColumns: dyslexic() ? (isMobile() ? '118px 1fr' : '160px 1fr') : '82px 1fr', gap: 8, alignItems: 'center', marginBottom: 3 }}>
                          <Info title={`${SKILL_INFO[k].label} — ${SKILL_INFO[k].short}`}
                                body={SKILL_INFO[k].text}
                                note={`${SKILL_INFO[k].matters} Matters most for: ${SKILL_INFO[k].key.join(', ')}. ${trainedIn(k)}`}>
                            <span style={{
                              fontSize: fs(10), color: fg('#C4B49A'), textTransform: tt('capitalize'),
                              borderBottom: `1px dotted ${bd('#4A3F30')}`,
                            }}>{skillIcon(k) ? <><span aria-hidden="true" style={{ fontSize: '1.3em', marginRight: 6 }}>{skillIcon(k)}</span>{SKILL_INFO[k].label}</> : k}</span>
                          </Info>
                          <Bar value={selected.attr[k]} />
                        </div>
                      ))}
                    </div>
                  ))];
                const understandingPart = (
<div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${bd('#372E23')}` }}>
                    <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7FA98A'), textTransform: tt('uppercase'), marginBottom: 8 }}>
                      <Info title="Understanding of the game"
                            width={280}
                            body="This is not the same as skill. A fast player who does not know where to stand is less use than a slower one who does. Each area goes from tier 0, the lowest, to tier 3, the highest."
                            note="She moves up a tier through training, and through being asked to do it in matches. Not every player can reach tier 3 in everything.">
                        <span style={{ borderBottom: `1px dotted ${bd('#4A6A54')}` }}>Understanding</span>
                      </Info>
                    </div>
                    {UNDERSTANDING_KEYS.map((k) => {
                      const t = selected.understanding[k] ?? 0;
                      const prog = you.dev[selected.id].tierProg[k] || 0;
                      const spec = UNDERSTANDING[k];
                      return (
                        <div key={k} style={{ marginBottom: 9 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                            <Info title={spec.label}
                                  width={280}
                                  body={spec.why || ''}
                                  note={`Tier 0: ${spec.tiers[0]}  ·  Tier 3: ${spec.tiers[3]}`}>
                              <span style={{ fontSize: fs(10), color: fg('#C4B49A'), borderBottom: `1px dotted ${bd('#4A3F30')}` }}>
                                {spec.label}
                              </span>
                            </Info>
                            <span style={{ flex: 1 }} />
                            <div style={{ display: 'flex', gap: 2 }}>
                              {[0, 1, 2, 3].map((i) => (
                                <div key={i} style={{
                                  width: 14, height: 5, borderRadius: 1,
                                  background: i <= t ? (t >= 3 ? ac('#4E9B6A') : t >= 2 ? ac('#8FA84E') : ac('#B99A3E')) : bd('#2A241E'),
                                }} />
                              ))}
                            </div>
                          </div>
                          <div style={{ fontSize: fs(10), color: fg('#8A7758'), lineHeight: lh(1.35) }}>{spec.tiers[t]}</div>
                          {t < 3 && prog > 0 && (
                            <div style={{ height: 2, background: bg('#2A241E'), marginTop: 3, borderRadius: 1 }}>
                              <div style={{ width: `${Math.min(100, prog)}%`, height: '100%', background: bg('#5E7C8A') }} />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
);
                const lapsesPart = selected.lapses.length > 0 && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${bd('#372E23')}` }}>
                      <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#B44A3E'), textTransform: tt('uppercase'), marginBottom: 8 }}>
                        <Info title="Lapses"
                              width={280}
                              body="Habits that lose her the ball or put her in the wrong place. Every player has one or two. They do not mean she is a bad player."
                              note="Training can get rid of them. The type of habit tells you which session helps: attention, discipline, decisions or composure.">
                          <span style={{ borderBottom: `1px dotted ${bd('#6A3F36')}` }}>Lapses</span>
                        </Info>
                      </div>
                      {selected.lapses.map((w) => {
                        const prog = you.dev[selected.id].lapseProg[w] || 0;
                        return (
                          <div key={w} style={{ marginBottom: 7 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 5 }}>
                              <span style={{ fontSize: fs(11), color: fg('#E5A99B'), fontWeight: 600 }}>{LAPSES[w].label}</span>
                              <span style={{ fontSize: fs(9), color: fg('#7A6849'), textTransform: tt('uppercase') }}>{LAPSES[w].cat}</span>
                            </div>
                            <div style={{ fontSize: fs(10), color: fg('#8A7758'), lineHeight: lh(1.35) }}>{LAPSES[w].hint}</div>
                            {prog > 0 && (
                              <div style={{ height: 2, background: bg('#2A241E'), marginTop: 3, borderRadius: 1 }}>
                                <div style={{ width: `${Math.min(100, prog)}%`, height: '100%', background: bg('#8A6A5A') }} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                const notesPart = (() => {
                    const notes = coachNotes(selected, you.dev[selected.id], you.avail[selected.id]);
                    if (!notes.length) return null;
                    return (
                      <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${bd('#372E23')}` }}>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#9A8B6E'), textTransform: tt('uppercase'), marginBottom: 6 }}>
                          What you have noticed
                        </div>
                        {notes.map((n, i) => (
                          <div key={i} style={{
                            fontSize: fs(11), lineHeight: lh(1.45), marginBottom: 4, display: 'flex', gap: 6,
                            color: ac(n.tone === 'good' ? fg('#9FD8A8') : n.tone === 'bad' ? fg('#E5A99B') : fg('#B39B78')),
                          }}>
                            <span style={{ opacity: 0.6 }}>—</span>
                            <span>{n.text}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })();
                const progressPart = you.dev[selected.id].log.length > 0 && (
                    <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px solid ${bd('#372E23')}` }}>
                      <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 6 }}>
                        Progress this season
                      </div>
                      {you.dev[selected.id].log.slice(-6).reverse().map((l, i) => (
                        <div key={i} style={{ fontSize: fs(10), color: fg('#9A8B6E'), lineHeight: lh(1.4), marginBottom: 3 }}>
                          {l.text}
                        </div>
                      ))}
                    </div>
                  );
                const weekPart = playerWeekPart(selected);
                if (!dyslexic()) {
                  return (
                <>
                  {headerPart}
                  {weekPart}
                  {moralePart}
                  {skillsPart}
                  {understandingPart}
                  {lapsesPart}
                  {notesPart}
                  {progressPart}
                </>
                  );
                }
                return (
                  <>
                    {headerPart}
                    <Steps key={selected.id} S={S} ordered={false} steps={[
                      { id: 'week', title: 'This week', body: weekPart },
                      { id: 'skills', title: 'Skills', body: <>{moralePart}{skillsPart}</> },
                      { id: 'understanding', title: 'Understanding', body: <>{understandingPart}{lapsesPart}</> },
                      (notesPart || progressPart) && { id: 'notes', title: 'Notes', body: <>{notesPart}{progressPart}</> },
                    ]} />
                  </>
                );
  };

  /* Her week: which group she is in, whether she can play, where she is on
     the team sheet, her own extra work in training, and her season so far. */
  const playerWeekPart = (p) => {
    const isFirst = you.team.players.some((x) => x.id === p.id);
    const isReg = isFirst && !p.playingUp;
    const av = you.avail[p.id];
    const out = av && !isAvailable(av);
    const onAt = POS_ORDER.find((pos) => lineup[pos] === p.id);
    const st = (you.seasonStats || {})[p.id] || {};
    const f = isFirst ? recentForm(league, p) : null;
    const squadSession = teamSession && TRAINING[teamSession] ? teamSession : null;
    const own = ownFocusFor(p, isFirst ? squadSession : reserveSessionFor(league.week));
    const chosen = individual[p.id] || null;
    const label = { fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 5 };
    const line = { fontSize: fs(11), color: fg('#C4B49A'), lineHeight: lh(1.5), marginBottom: 3 };
    return (
      <div style={{ marginBottom: 12, padding: '9px 11px', borderRadius: 5, background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}` }}>
        <div style={label}>This week</div>
        <div style={line}>
          {isReg ? 'First team' : isFirst ? 'Reserves, called up to the first team this week' : 'Reserves'}
          {you.captainId === p.id ? ' · captain' : ''}
          {' · '}
          {out
            ? <span title={absenceWhy(av)} style={{ color: ac(ABSENCE_REASONS[av.reason]?.colour) }}>{absenceShort(av)}</span>
            : <span style={{ color: fg('#9FD8A8') }}>available</span>}
          {isFirst && (onAt
            ? <> · on the team sheet at <strong style={{ color: ac(POSITIONS[onAt].colour) }}>{onAt}</strong></>
            : ' · not on the team sheet')}
        </div>

        <div style={{ ...label, marginTop: 10 }}>Personal training</div>
        {(
          <>
            <div style={line}>
              {chosen
                ? <>You have set her extra work: <strong style={{ color: fg('#E8DCC6') }}>{TRAINING[chosen].label}</strong>.</>
                : own
                  ? <>Her own choice: <strong style={{ color: fg('#E8DCC6') }}>{TRAINING[own].label}</strong>, for a skill her usual position needs.</>
                  : 'No extra work set.'}
              {trainingDone ? ' This week’s training is done; a change now applies from next week.' : ''}
            </div>
            <select value={chosen || ''} aria-label={`Extra work for ${p.name}`}
                    onChange={(e) => setIndividual((prev) => ({ ...prev, [p.id]: e.target.value || null }))}
                    style={{ width: '100%', maxWidth: 360, fontSize: fs(11), background: bg('#2A2319'), color: chosen ? fg('#E8DCC6') : fg('#8A7758'),
                             border: `1px solid ${chosen ? bd('#6B5325') : bd('#3E342A')}`, borderRadius: 4, padding: '5px 6px' }}>
              <option value="">{own ? `Her choice: ${TRAINING[own].label}` : '— none —'}</option>
              {TRAINING_KEYS.map((k) => <option key={k} value={k}>{sessionOption(k)}</option>)}
            </select>
            {chosen && TRAINING[chosen].blurb && (
              <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), lineHeight: lh(1.45), marginTop: 5 }}>{TRAINING[chosen].blurb}</div>
            )}
            {isFirst && squadSession && (
              <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginTop: 5 }}>
                Squad session this week: {TRAINING[squadSession].label}.
              </div>
            )}
            {!isFirst && (
              <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), marginTop: 5 }}>
                She trains with the reserves: {TRAINING[reserveSessionFor(league.week)].label} this week, then her extra work, then a game.
              </div>
            )}
          </>
        )}

        <div style={{ ...label, marginTop: 10 }}>This season</div>
        {isFirst ? (
          <>
            <div style={line}>
              {st.matches
                ? `${st.matches} league match${st.matches === 1 ? '' : 'es'} · ${st.goals || 0} goal${st.goals === 1 ? '' : 's'} · ${st.assists || 0} assist${st.assists === 1 ? '' : 's'} · ${st.intercepts || 0} intercept${st.intercepts === 1 ? '' : 's'} · ${st.rebounds || 0} rebound${st.rebounds === 1 ? '' : 's'}`
                : 'No league matches yet this season.'}
            </div>
            {f && f.recent.length > 0 && (
              <div style={line}>
                Last {f.recent.length} match{f.recent.length === 1 ? '' : 'es'}: {f.tot.quarters} quarter{f.tot.quarters === 1 ? '' : 's'}, mostly at {f.formPos}.
                {positionBits(f.formPos, f.tot, f.tot.quarters).length ? ` She ${andList(positionBits(f.formPos, f.tot, f.tot.quarters))}.` : ''}
              </div>
            )}
            {f && f.mostPlayed.length > 0 && (
              <div style={line}>
                Played at: {f.mostPlayed.slice(0, 4).map(([pos, q], i) => (
                  <span key={pos}>{i > 0 && ', '}<strong style={{ color: ac(POSITIONS[pos].colour) }}>{pos}</strong> {q}q</span>
                ))}
              </div>
            )}
            {f && (f.ppom > 0 || f.theirs > 0) && (
              <div style={{ ...line, color: fg('#E3C98A') }}>
                {[f.ppom ? `Players' Player of the Match ×${f.ppom}` : null,
                  f.theirs ? `Coach's Player of the Match ×${f.theirs}` : null].filter(Boolean).join(' · ')}
              </div>
            )}
          </>
        ) : (
          <div style={line}>
            {st.matches
              ? `Played up in ${st.matches} league match${st.matches === 1 ? '' : 'es'} this season.`
              : 'Plays her own matches with the reserves.'}
          </div>
        )}
      </div>
    );
  };

  const profilePlayer = profileId && screen === 'playing'
    ? [...you.team.players, ...(you.development || [])].find((x) => x.id === profileId) : null;

  return (
    <ClubCtx.Provider value={you}>
    <div style={S.page} className={dyslexic() ? 'dx-root' : undefined}>
      {profilePlayer && (
        <div role="dialog" aria-modal="true" aria-label={`${profilePlayer.name}: player page`} data-player-page
             style={{ position: 'fixed', inset: 0, zIndex: 50, overflowY: 'auto', background: S.page.background || bg('#17130E'),
                      padding: pick({ desktop: '18px 20px 40px', mobile: '10px 8px 40px' }) }}>
          <div style={{ maxWidth: 820, margin: '0 auto' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, position: 'sticky', top: 0, zIndex: 2,
                          background: S.page.background || bg('#17130E'), padding: '6px 0' }}>
              <button onClick={() => setProfileId(null)} autoFocus
                      style={{ ...S.btn(true), padding: '8px 14px', fontSize: fs(12) }}>
                {up('◂ BACK')}
              </button>
              <span style={{ fontSize: fs(11), color: fg('#8A7758') }}>Player page</span>
            </div>
            <div style={{ ...S.panel, fontSize: fs(13) }}>
              {playerDetail(profilePlayer)}
            </div>
          </div>
        </div>
      )}
      <div style={{ maxWidth: 1220, margin: '0 auto' }}>

        <div style={{ display: 'flex', alignItems: 'baseline', gap: pick({ desktop: 12, mobile: 8 }), marginBottom: pick({ desktop: 12, mobile: 8 }), flexWrap: 'wrap' }}>
          <h1 style={{ font: ft(isMobile() ? '800 18px ui-sans-serif' : '800 22px ui-sans-serif'), letterSpacing: ls('-0.5px'), margin: 0, color: fg('#F5E9D4'),
                       ...(isMobile() ? { order: 0, flex: 1 } : {}) }}>
            {dyslexic() ? 'Netball Manager' : 'NETBALL MANAGER'}
          </h1>
          <span style={{ fontSize: fs(11), color: fg('#8A7758'), letterSpacing: ls('1px'),
                         ...(isMobile() ? { order: 2, flexBasis: '100%', letterSpacing: ls('0.3px') } : {}) }}>
            {manager.name ? `${manager.name} · ` : ''}{you.name} · {divisionName(league.tier, league.division)} ·
            {seasonOver ? ' Season complete' : ` Week ${league.week} of ${league.fixtures.length}`}
          </span>
          {!isMobile() && <span style={{ flex: 1 }} />}
          {saveMsg && (
            <span style={{ fontSize: fs(11), color: saveMsg.tone === 'bad' ? fg('#E5A99B') : fg('#9FD8A8'),
                           ...(isMobile() ? { order: 3, flexBasis: '100%' } : {}) }}>
              {dyslexic() ? (saveMsg.tone === 'bad' ? '✗ ' : '✓ ') : ''}{saveMsg.text}
            </span>
          )}
          <button onClick={() => setReadingOpen((o) => !o)} aria-expanded={readingOpen}
                  aria-label="Reading settings" title="Reading settings: dyslexia-friendly mode"
                  style={{ ...S.btn(readingOpen), padding: '5px 10px', fontSize: fs(11), fontFamily: 'Verdana, Tahoma, sans-serif' }}>
            Aa
          </button>
          <button onClick={() => setOptionsOpen((o) => !o)} aria-expanded={optionsOpen}
                  title="Options: which match engine plays the games"
                  style={{ ...S.btn(optionsOpen), padding: '5px 10px', fontSize: fs(11) }}>
            {up('OPTIONS')}
          </button>
          <button onClick={saveGame} disabled={!!(m && !m.finished)}
                  title={m && !m.finished ? 'Finish the match first' : 'Save your game'}
                  style={{ ...S.btn(false), padding: '5px 10px', fontSize: fs(11),
                           opacity: m && !m.finished ? 0.4 : 1 }}>
            {up("SAVE")}
          </button>
          <button onClick={() => setConfirmQuit(true)} style={{ ...S.btn(false), padding: '5px 10px', fontSize: fs(11) }}>
            {up("QUIT")}
          </button>
        </div>

        {paper && (
          <PaperPopup cutting={paper} kit={pressKitsOf(paper).ours} opponentKit={pressKitsOf(paper).theirs} onClose={() => setPaper(null)}
                      closeLabel={dyslexic() ? 'Read all about it! Close' : 'READ ALL ABOUT IT!'} />
        )}

        {confirmQuit && (
          <div onClick={() => setConfirmQuit(false)}
               style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', zIndex: 1000,
                        display: 'grid', placeItems: 'center', padding: 16 }}>
            <div role="alertdialog" aria-modal="true" aria-labelledby="quit-title" onClick={(e) => e.stopPropagation()}
                 style={{ ...S.panel, maxWidth: 380, width: '100%' }}>
              <h2 id="quit-title" style={S.h}>Quit to the title screen?</h2>
              <p style={{ fontSize: fs(12.5), color: fg('#C4B49A'), lineHeight: lh(1.5), margin: '0 0 14px' }}>
                {m && !m.finished
                  ? 'A match is being played. If you quit now, this match will be lost and you will start the week again from the line-up.'
                  : m
                    ? 'Your game is saved, but this match has not been reviewed yet. If you quit now, you will play the match again next time.'
                    : 'Your game is saved. You can carry on from here next time.'}
              </p>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button autoFocus onClick={() => setConfirmQuit(false)} style={{ ...S.btn(true), padding: '7px 14px' }}>
                  {up("KEEP PLAYING")}
                </button>
                <button onClick={quitToTitle} style={{ ...S.btn(false), padding: '7px 14px' }}>
                  {up("QUIT")}
                </button>
              </div>
            </div>
          </div>
        )}

        {readingOpen && (
          <div style={{ ...S.panel, marginBottom: 12, maxWidth: 560, marginLeft: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 10 }}>
              <h2 style={{ ...S.h, margin: 0, flex: 1 }}>Reading settings</h2>
              <button onClick={() => setReadingOpen(false)} style={{ ...S.btn(false), padding: '4px 10px', fontSize: fs(11) }}>{up('CLOSE')}</button>
            </div>
            <ReadingSettings reading={reading} onChange={changeReading} S={S} compact />
          </div>
        )}

        {optionsOpen && (
          <div data-options-panel style={{ ...S.panel, marginBottom: 12, maxWidth: 560, marginLeft: 'auto' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', marginBottom: 10 }}>
              <h2 style={{ ...S.h, margin: 0, flex: 1 }}>Options</h2>
              <button onClick={() => setOptionsOpen(false)} style={{ ...S.btn(false), padding: '4px 10px', fontSize: fs(11) }}>{up('CLOSE')}</button>
            </div>
            <OptionsPanel options={options} onChange={changeOptions} S={S} matchOn={!!(m && !m.finished)} />
          </div>
        )}

        {dyslexic() && (() => {
          /* Dyslexia mode: the tabs in two labelled rows, each with an icon and
             a plain name, and the word "New" where classic shows a dot. */
          const isNew = (t) => (t === 'lineup' && m && m.awaitingLineup) || (t === 'season' && seasonReport) || (t === 'recap' && recap) || (t === 'cup' && cupNews) || (t === 'finances' && financesNews);
          const row = (label, ids) => (
            <div role="group" aria-label={label} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: fs(10.5), color: fg('#8A7758'), width: 92, ...(isMobile() ? { flexBasis: '100%' } : {}) }}>{label}</span>
              {ids.map((t) => (
                <button key={t} onClick={() => setTab(t)} aria-current={tab === t ? 'page' : undefined}
                        style={{ ...S.btn(tab === t), padding: '8px 12px', ...(isNew(t) && tab !== t ? { borderColor: bd('#C08A3E'), borderWidth: 2 } : {}) }}>
                  <span aria-hidden="true" style={{ marginRight: 6 }}>{TAB_ICON[t]}</span>
                  {TAB_NAME[t]}
                  {isNew(t) && <span style={{ marginLeft: 6, fontSize: fs(10), fontWeight: 800 }}>· New</span>}
                </button>
              ))}
            </div>
          );
          return (
            <div style={{ marginBottom: 12 }}>
              {row('This week', ['news', 'squad', 'training', 'lineup', 'match', 'recap', 'cup', 'notebook'])}
              {row('Club', ['league', 'season', 'record', 'replays', 'finances', 'club', 'help'])}
            </div>
          );
        })()}
        {!dyslexic() && (
        /* On a phone the tabs are one row that scrolls sideways and stays at
           the top of the screen; elsewhere they wrap. */
        <div ref={tabStrip} className="nm-tabstrip" style={isMobile()
          ? { display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'nowrap', overflowX: 'auto', position: 'sticky', top: 0, zIndex: 20,
              background: bg('#191510'), margin: '0 -8px 10px', padding: '6px 8px', borderBottom: `1px solid ${bd('#2C251C')}` }
          : { display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
          {['news', 'squad', 'training', 'lineup', 'match', 'recap', 'cup', 'notebook', 'replays', 'league', 'season', 'record', 'finances', 'club', 'help'].map((t) => (
            <button key={t} onClick={() => setTab(t)} data-tab={t} style={{
              ...(isMobile() ? { flex: '0 0 auto', whiteSpace: 'nowrap' } : {}),
              ...S.btn(tab === t),
              ...(t === 'lineup' && m && m.awaitingLineup ? { borderColor: bd('#C08A3E') } : {}),
              ...(t === 'season' && seasonReport ? { borderColor: bd('#C08A3E') } : {}),
              ...(t === 'recap' && recap ? { borderColor: bd('#C08A3E') } : {}),
              ...(t === 'cup' && cupNews ? { borderColor: bd('#C08A3E') } : {}),
              ...(t === 'finances' && financesNews ? { borderColor: bd('#C08A3E') } : {}),
            }}>
              {up(t.toUpperCase())}{t === 'lineup' && m && m.awaitingLineup ? ' •' : ''}
              {t === 'season' && seasonReport ? ' •' : ''}
              {t === 'recap' && recap ? ' •' : ''}
              {t === 'cup' && cupNews ? ' •' : ''}
              {t === 'finances' && financesNews ? ' •' : ''}
            </button>
          ))}
        </div>
        )}

        {/* ============ SQUAD DASHBOARD ============ */}
        {tab === 'help' && <HelpTab S={S} />}
        {tab === 'finances' && <FinanceTab league={league} you={you} S={S} onOpen={openPlayer}
                                        onChange={() => { setLeague({ ...league }); force((n) => n + 1); }} />}
        {tab === 'cup' && <CupTab league={league} you={you} S={S} onOpen={openPlayer}
                                  onChange={() => { setLeague({ ...league }); force((n) => n + 1); }} />}

        {tab === 'club' && (
          <ClubEditor you={you} opponent={opponent} atHome={atHome}
                      locked={!!(m && !m.finished)} onSave={saveClub} onKit={saveKit} S={S} />
        )}
        {tab === 'club' && (
          <div style={{ ...S.panel, marginTop: 12, maxWidth: 560 }}>
            <h2 style={S.h}>Reading settings</h2>
            <ReadingSettings reading={reading} onChange={changeReading} S={S} />
          </div>
        )}

        {tab === 'squad' && (
          <LayoutBar layout={sqLayout} onCycle={cycleSquadLayout} onPick={setSquadLayout} S={S} />
        )}
        {tab === 'notebook' && (
          <NotebookTab league={league} you={you} only={notebookOnly} setOnly={setNotebookOnly} onChange={onNotebookChange} S={S} />
        )}

        {tab === 'squad' && (sqLayout === 'overview' || sqLayout === 'squads') && (
          <>
            <SquadsPanel league={league} you={you} S={S} onOpen={openPlayer}
                         onStandDown={onStandDown} onPromote={onPromote} onInvite={onInvite}
                         onAskHelper={onAskHelper} onCheckIn={onCheckIn} chat={chat}
                         detailed={sqLayout === 'squads'} />
            {chat && !(selected && chat.id === selected.id) && <ChatBubble chat={chat} onReply={onReply} pinned={pinnedLine(you, chat.id)} S={S} />}
            {trustDevOn() && <TrustInspector league={league} S={S} />}
            {squadMsg && (
              <div style={{
                fontSize: fs(11.5), margin: '-4px 0 12px', padding: '8px 11px', borderRadius: 5,
                color: squadMsg.bad ? fg('#E5A99B') : fg('#E8DCC6'),
                background: squadMsg.bad ? bg('#241A16') : bg('#1E1811'),
                border: `1px solid ${squadMsg.bad ? bd('#3E2A22') : bd('#3A3125')}`,
              }}>{squadMsg.text}</div>
            )}
            {wordsShown((w) => w.moment === 'stoodDown' || w.moment === 'dropped')}
          </>
        )}

        {tab === 'squad' && sqLayout === 'club' && (
          <ClubTable you={you} onOpen={openPlayer} S={S} />
        )}

        {tab === 'squad' && sqLayout === 'stars' && (
          <StarOverview you={you} onOpen={openPlayer} S={S} />
        )}

        {tab === 'squad' && sqLayout !== 'squads' && sqLayout !== 'club' && sqLayout !== 'stars' && (
          <div style={{ display: 'grid', gap: 12, gridTemplateColumns: cols(
            sqLayout === 'players' ? 'minmax(300px, 1fr)'
              : sqLayout === 'player' ? (dyslexic() ? 'minmax(260px, 340px) minmax(300px, 1fr)' : 'minmax(200px, 270px) minmax(300px, 1fr)')
                : 'minmax(300px, 1.4fr) minmax(260px, 1fr)') }}>
            {sqLayout === 'player' && (
              <PlayerPicker you={you} selected={selected} onSelect={setSelected} S={S} />
            )}
            {sqLayout !== 'player' && dyslexic() && (
              <div style={S.panel}>
                <h2 style={S.h}>Squad · {squad.length} players</h2>
                <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5), maxWidth: '65ch' }}>
                  Choose which columns to show. Tap a heading to sort. Tap a player to see her in detail.
                </p>
                <SquadTable rows={sortedSquad} you={you} selected={selected} S={S}
                            sort={{ key: sortKey, toggle: toggleSort }}
                            onPick={(p) => { openPlayer(p); setSquadLayout('player'); }} />
              </div>
            )}
            {sqLayout !== 'player' && !dyslexic() && (
            <div style={{ ...S.panel, overflowX: 'auto' }}>
              <h2 style={S.h}>Squad · {squad.length} players</h2>
              <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 10px', lineHeight: lh(1.5) }}>
                Tap a column heading to sort. Point at or tap the short headings to see what each one means.
              </p>
              <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
                <thead>
                  <tr>
                    <th style={{ ...S.th(sortKey === 'name'), textAlign: 'left' }} onClick={() => toggleSort('name')}>Player</th>
                    <th style={S.th(sortKey === 'pos')} onClick={() => toggleSort('pos')}>
                      Pos
                      <Info title="Usual position"
                            body="The position she usually plays. It is only a starting point. She may turn out to suit somewhere else."
                            note="Try her elsewhere and watch what happens.">
                        <span style={S.q}>?</span>
                      </Info>
                    </th>
                    <th style={S.th(sortKey === 'age')} onClick={() => toggleSort('age')}>
                      Age
                      <Info title="Age"
                            body="Her age, in years. Most players improve into their mid-twenties; speed and stamina start to go after about thirty."
                            note="Reading the game keeps improving for longer: an older player sees things a younger one does not.">
                        <span style={S.q}>?</span>
                      </Info>
                    </th>
                    <th style={S.th(sortKey === 'height')} onClick={() => toggleSort('height')}>
                      Ht
                      <Info title="Height"
                            body={HEIGHT_TIP}
                            note="Adults have stopped growing, so it does not change.">
                        <span style={S.q}>?</span>
                      </Info>
                    </th>
                    <th style={S.th(sortKey === 'hand')} onClick={() => toggleSort('hand')}>
                      Hand
                      <Info title="Dominant hand"
                            body="The hand she uses most. She catches on that side, runs that way, stands on that side of the post, and reaches further that way for an interception."
                            note="About one player in eight is left-handed. It matters more the better she is: a skilled player uses her strong side well.">
                        <span style={S.q}>?</span>
                      </Info>
                    </th>
                    {['shooting', 'leading', 'feed', 'vision', 'decisions', 'accuracy', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'].map((k) => {
                      const info = SKILL_INFO[k];
                      const abbr = { shooting: 'Sh', leading: 'Ld', feed: 'Fd', vision: 'Vi', decisions: 'De', accuracy: 'Ac',
                                     marking: 'Mk', intercepting: 'In', rebounding: 'Rb', speed: 'Sp', stamina: 'St' }[k];
                      return (
                        <th key={k} style={S.th(sortKey === k)} onClick={() => toggleSort(k)}>
                          {abbr}
                          <Info title={`${info.label} — ${info.short}`}
                                body={info.text}
                                note={`${info.matters} Matters most for: ${info.key.join(', ')}. ${trainedIn(k)}`}>
                            <span style={S.q}>?</span>
                          </Info>
                        </th>
                      );
                    })}
                    <th style={S.th(sortKey === 'morale')} onClick={() => toggleSort('morale')}>
                      Mood
                      <Info title="Morale"
                            body="How happy she is at the club. It drops if she hardly plays, if she plays somewhere that does not suit her, or if she stops improving."
                            note="Below about 35, you get a warning in the news. If she is still unhappy at the end of the season, she may not come back.">
                        <span style={S.q}>?</span>
                      </Info>
                    </th>
                    <th style={S.th(sortKey === 'condition')} onClick={() => toggleSort('condition')}>
                      Cond
                      <Info title="Condition"
                            body="How fresh she is. Playing four quarters tires a player out. A week off brings her back."
                            note="Tired players learn less in training and get worse in the last quarter. Below about 45, she needs a rest.">
                        <span style={S.q}>?</span>
                      </Info>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedSquad.map((p) => {
                    const av = you.avail[p.id];
                    const out = !isAvailable(av);
                    return (
                      <tr key={p.id} onClick={() => { openPlayer(p); if (sqLayout === 'players') setSquadLayout('player'); }}
                          style={{
                            borderTop: `1px solid ${bd('#2C251C')}`, cursor: 'pointer',
                            background: selected?.id === p.id ? bg('#2E2519') : 'transparent',
                            opacity: out ? 0.5 : 1,
                          }}>
                        <td style={{ padding: '6px 4px', color: fg('#E8DCC6'), whiteSpace: 'nowrap' }}>
                          {p.name}
                          {out && (
                            <span title={absenceWhy(av)} style={{ fontSize: fs(9), color: ac(ABSENCE_REASONS[av.reason]?.colour), marginLeft: 5, ...(dyslexic() ? { display: 'block', marginLeft: 0, whiteSpace: 'normal' } : {}) }}>
                              {absenceShort(av)}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'right', color: ac(prefColour(p)), fontWeight: 700 }}>{prefLabel(p)}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right', color: fg('#8A7758') }}>{p.age ?? 12}</td>
                        <td style={{ padding: '6px 4px', textAlign: 'right', color: fg('#8A7758'), whiteSpace: 'nowrap' }}>{heightWord(p)}</td>
                        <td style={{
                          padding: '6px 4px', textAlign: 'right',
                          // The unusual one is worth spotting at a glance; the
                          // common one should not shout.
                          color: handOf(p) === 'L' ? fg('#C9A34E') : fg('#6B5B42'),
                          fontWeight: handOf(p) === 'L' ? 700 : 400,
                        }}>{handOf(p)}</td>
                        {['shooting', 'leading', 'feed', 'vision', 'decisions', 'accuracy', 'marking', 'intercepting', 'rebounding', 'speed', 'stamina'].map((k) => (
                          <td key={k} style={{ padding: '6px 4px', textAlign: 'right', color: ac(attrColour(p.attr[k])), fontWeight: 600 }}>
                            {p.attr[k]}
                          </td>
                        ))}
                        <td style={{ padding: '6px 4px', textAlign: 'right' }}>
                          {(() => {
                            const mor = you.morale && you.morale[p.id];
                            const v = mor ? Math.round(mor.value) : MORALE_START;
                            const col = v < 25 ? ac('#E5645A') : v < 40 ? ac('#E09A5A') : v < 60 ? ac('#C9A34E') : ac('#7FA98A');
                            return <span style={{ color: ac(col), fontWeight: v < 40 ? 700 : 400 }}>{v}</span>;
                          })()}
                        </td>
                        <td style={{ padding: '6px 4px', textAlign: 'right', color: ac(av.condition > 70 ? fg('#7FA98A') : av.condition > 45 ? fg('#C9A34E') : fg('#D08A7A')) }}>
                          {Math.round(av.condition)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </div>

            )}

            {sqLayout !== 'players' && (
            <div ref={detailRef} style={{ ...S.panel, scrollMarginTop: isMobile() && !dyslexic() ? 64 : 8,
                                          ...(sqLayout === 'player' ? { fontSize: fs(13) } : isMobile() ? {} : { maxHeight: 640, overflowY: 'auto' }) }}>
              {selected ? playerDetail(selected) : (
                <p style={{ fontSize: fs(12), color: fg('#8A7758'), lineHeight: lh(1.5) }}>
                  Choose a player to see her skills, what she understands about the game, and the bad habits she still has.
                </p>
              )}
            </div>
            )}
          </div>
        )}

        {/* ============ TRAINING ============ */}
        {/* ============ NEWS: where every week starts ============ */}
        {tab === 'news' && (
          <div style={{ maxWidth: wd(820) }}>
      {(() => {
      /* Dyslexia mode: five stories a page, each with room around it. */
      const stories = weekNews.filter((n) => n.kind !== 'report');
      const pages = Math.max(1, Math.ceil(stories.length / 5));
      const pg = Math.min(newsPage, pages - 1);
      const shown = dyslexic() ? stories.slice(pg * 5, pg * 5 + 5) : stories;
      return (
      <div style={dyslexic() ? { ...S.panel, minHeight: 160 } : { ...S.panel, minHeight: 160 }}>
        <h2 style={S.h}>News</h2>
        {stories.length === 0 && (
          <p style={{ fontSize: fs(11), color: fg('#8A7758') }}>Nothing to report yet.</p>
        )}
        {shown.map((n, i) => (
          <div key={i} style={{
            fontSize: fs(11), padding: dyslexic() ? '10px 0' : '5px 0', borderBottom: `1px solid ${bd('#2A241C')}`, lineHeight: lh(1.45),
            color: ac(n.kind === 'tier' ? fg('#7FD3A0') : n.kind === 'skill' ? fg('#C9E08A')
                 : n.kind === 'lapse' ? fg('#8FC7E8') : n.kind === 'out' ? fg('#E5A99B')
                 : n.kind === 'morale' ? fg('#E09A5A')
                 : n.kind === 'arrival' ? fg('#E3C98A')
                 : n.kind === 'flounder' ? fg('#D08A7A') : fg('#C4B49A')),
          }}>
            {n.picture === 'coach-of-the-month' && (
              <AwardPicture name="coach-of-the-month" maxWidth={640}
                            alt="The Coach of the Month trophy and certificate, on a table at the side of the court."
                            style={{ margin: '4px 0 8px', borderRadius: 4 }} />
            )}
            {dyslexic() && NEWS_MARK[n.kind] && <span aria-hidden="true" style={{ marginRight: 6, fontWeight: 700 }}>{NEWS_MARK[n.kind]}</span>}
            {n.kind === 'press' && (league.press || []).some((c) => c.id === n.cuttingId) ? (() => {
              /* This week's paper: the cutting itself, small. Tap to read it again. */
              const c = league.press.find((x) => x.id === n.cuttingId);
              return (
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                  <PressStrip cuttings={[c]} kit={kitDesignOf(you)} kitsOf={pressKitsOf} onOpen={setPaper} />
                  <span style={{ flex: 1, minWidth: 140 }}>
                    <strong style={{ color: fg('#E8DCC6') }}>In the papers.</strong> {c.outlet}: “{c.headline}”
                    <span style={{ display: 'block', fontSize: fs(10), color: fg('#8A7758'), marginTop: 3 }}>Tap the paper to read it.</span>
                  </span>
                </div>
              );
            })() : n.text}
            {n.kind === 'arrival' && n.cat && (
              <span style={{ display: 'block', fontSize: fs(9), letterSpacing: ls('0.8px'), textTransform: tt('uppercase'), color: fg('#8A7B4B'), marginTop: 2 }}>
                {ARRIVAL_LABEL[n.cat]}
              </span>
            )}
            {n.kind === 'out' && n.cat && (
              <span style={{
                display: 'block', fontSize: fs(9), letterSpacing: ls('0.8px'), textTransform: tt('uppercase'),
                color: ac(n.cat === 'genuine' ? fg('#6B7A5B') : n.cat === 'drama' ? fg('#7A6B4B') : fg('#7A5B4B')),
                marginTop: 2,
              }}>
                {ABSENCE_CATEGORY_LABEL[n.cat]}
              </span>
            )}
          </div>
        ))}
        {dyslexic() && pages > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button onClick={() => setNewsPage(pg - 1)} disabled={pg === 0}
                    style={{ ...S.btn(false), padding: '7px 12px', opacity: pg === 0 ? 0.4 : 1 }}>← Newer</button>
            <span style={{ fontSize: fs(11), color: fg('#8A7758') }}>Page {pg + 1} of {pages}</span>
            <button onClick={() => setNewsPage(pg + 1)} disabled={pg === pages - 1}
                    style={{ ...S.btn(false), padding: '7px 12px', opacity: pg === pages - 1 ? 0.4 : 1 }}>Older →</button>
          </div>
        )}
      </div>
      );
      })()}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
              {trainingDone ? (
                <button onClick={() => setTab('lineup')} style={{ ...S.btn(true), padding: '10px 14px', fontSize: fs(12) }}>
                  {up('ON TO THE LINE-UP ▸')}
                </button>
              ) : (
                <button onClick={() => setTab('training')} style={{ ...S.btn(true), padding: '10px 14px', fontSize: fs(12) }}>
                  {up('ON TO TRAINING ▸')}
                </button>
              )}
            </div>
          </div>
        )}

        {tab === 'training' && (() => {
          /* TRAINING, BY AREA. A squad has four things training can build:
             what each girl can do, what the team can run, how settled the side
             is in its plan, and fitness. One sub-tab for each, plus This week
             for the report and the news. The bar above them carries the week's
             choices and the RUN button, so the week can be run from anywhere. */
          const nIndiv = [...squad, ...developmentOf(you)].filter((p) => individual[p.id]).length;
          const area = (id) => TRAINING_AREAS.find((a) => a.id === id);
          const drillPlan = planToDrill || tactics;
          const sessionLabel = tacticDrill ? `Practise ${TACTICS[tacticDrill].name}`
            : teamSession === 'school_visit' ? 'University visit (no squad session)'
              : teamSession === 'plan_drill' ? `Practise the team plan: ${tacticsLabel(drillPlan)}`
                : teamSession ? TRAINING[teamSession].label : null;
          const sessionArea = tacticDrill ? area('team')
            : teamSession === 'plan_drill' ? area('plan')
              : teamSession && TRAINING[teamSession] ? area(AREA_OF[TRAINING[teamSession].area]) : null;
          const fam = Math.round(familiarityOf(you.familiarity, tactics));
          const pick = (k) => { if (trainingDone) return; setTeamSession(k); setTacticDrill(null); };
          const cards = (ids) => (
            <div style={{ display: 'grid', gridTemplateColumns: cols(`repeat(auto-fill, minmax(${wd(250)}px, 1fr))`), gap: 8, ...(dyslexic() ? { alignItems: 'start' } : {}) }}>
              {ids.map((k) => (
                <SessionCard key={k} id={k} picked={teamSession === k} locked={trainingDone} onPick={() => pick(k)} S={S} />
              ))}
            </div>
          );
          const kindHead = (label) => (
            <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'), textTransform: tt('uppercase'), margin: '4px 0 6px' }}>{label}</div>
          );
          const areaHead = (id) => (
            <div style={{ ...S.panel, marginBottom: 12 }}>
              <h2 style={S.h}>{area(id).title}</h2>
              <p style={{ fontSize: fs(11.5), color: fg('#A8977A'), margin: 0, lineHeight: lh(1.55) }}>{area(id).intro}</p>
            </div>
          );
          return (
          <div>
            {/* This week's choices and the RUN button, above every sub-tab. */}
            <div style={{ ...S.panel, marginBottom: 10, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 260, fontSize: fs(11.5), lineHeight: lh(1.6), color: fg('#C4B49A') }}>
                <div>
                  <span style={{ color: fg('#7A6849') }}>Squad session: </span>
                  {sessionLabel ? <strong style={{ color: fg('#E8DCC6') }}>{sessionLabel}</strong>
                    : <span style={{ color: fg('#E3C98A') }}>not chosen yet — pick one from Players, The team, The plan or Fitness</span>}
                  {sessionArea && <span style={{ color: fg('#7A6849') }}> · {sessionArea.tab}</span>}
                </div>
                <div>
                  <span style={{ color: fg('#7A6849') }}>Team plan for the match: </span>
                  {tacticsLabel(tactics)}
                  <span style={{ color: fg('#7A6849') }}> · Individual focus: </span>
                  {nIndiv ? `${nIndiv} chosen by you, the rest their own choice` : 'each player’s own choice'}
                </div>
              </div>
              {trainingDone ? (
                <span style={{ fontSize: fs(12), color: fg('#7FA98A') }}>This week's training is done. Pick your team and play the match.</span>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                  {squadIssue && (
                    <div style={{ fontSize: fs(11), color: fg('#E5A99B') }}>
                      {squadIssue}{' '}
                      <button onClick={() => setTab('squad')} style={{ ...S.btn(true), padding: '3px 8px', fontSize: fs(10) }}>{up("SQUADS")}</button>
                    </div>
                  )}
                  <button onClick={runTraining} disabled={(!teamSession && !tacticDrill) || !!squadIssue}
                          style={{ ...S.btn(!!(teamSession || tacticDrill) && !squadIssue), padding: '11px 14px', fontSize: fs(13), opacity: (teamSession || tacticDrill) && !squadIssue ? 1 : 0.4 }}>
                    {up("RUN THIS WEEK'S TRAINING")}
                  </button>
                </div>
              )}
            </div>

            {/* The sub-tabs. */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
              {[['week', 'This week'], ...TRAINING_AREAS.map((a) => [a.id, a.tab])].map(([id, label]) => (
                <button key={id} onClick={() => setTrainingView(id)}
                        style={{ ...S.btn(trainingView === id), padding: '6px 12px', fontSize: fs(11) }}>
                  {up(label.toUpperCase())}
                </button>
              ))}
            </div>

            {trainingView === 'week' && (<>
              {(() => {
                /* The assistant coach's report on this week's session. It
                   travels in the week's news, so it is saved and restored with
                   it, but it is drawn here rather than in the news list. */
                const rep = weekNews.find((n) => n.kind === 'report');
                return rep && rep.report ? <SessionReport report={rep.report} S={S} /> : null;
              })()}
              <div style={{ display: 'grid', gridTemplateColumns: cols('repeat(auto-fit, minmax(280px, 1fr))'), gap: 12, alignItems: 'start' }}>
                <div style={S.panel}>
                  <h2 style={S.h}>How training works</h2>
                  <p style={{ fontSize: fs(11.5), color: fg('#A8977A'), margin: '0 0 8px', lineHeight: lh(1.55) }}>
                    Each week the squad has one session together. Choose it from Players, The team, The plan or Fitness. Any player can also have extra work of her own, on the Players page. Then press
                    {' '}{prose("RUN THIS WEEK'S TRAINING")}.
                  </p>
                  {TRAINING_AREAS.map((a) => (
                    <div key={a.id} onClick={() => setTrainingView(a.id)}
                         style={{ padding: '6px 0', borderTop: `1px solid ${bd('#2C251C')}`, cursor: 'pointer', fontSize: fs(11.5) }}>
                      <span style={{ color: fg('#E8DCC6') }}>{a.title}</span>
                      <span style={{ color: fg('#6B5B42') }}> · {a.tab} ▸</span>
                    </div>
                  ))}
                </div>
                <div style={S.panel}>
                  <h2 style={S.h}>Instead of training</h2>
                  <SchoolVisitCard picked={teamSession === 'school_visit'} locked={trainingDone} onPick={() => pick('school_visit')} S={S} />
                </div>
              </div>
            </>)}

            {trainingView === 'players' && (<>
              {areaHead('players')}
              <div style={{ ...S.panel, marginBottom: 12 }}>
                {kindHead('Squad sessions')}
                {cards(TRAINING_KEYS.filter((k) => TRAINING[k].area === 'player'))}
              </div>
              <IndividualFocusPage league={league} you={you} squad={squad} reserves={developmentOf(you)} individual={individual}
                                   setIndividual={setIndividual} trainingDone={trainingDone} onOpen={openPlayer}
                                   squadSession={teamSession && TRAINING[teamSession] ? teamSession : null} S={S} />
            </>)}

            {trainingView === 'team' && (<>
              {areaHead('team')}
              <div style={{ ...S.panel, marginBottom: 12 }}>
                {kindHead('Squad sessions')}
                {cards(TRAINING_KEYS.filter((k) => TRAINING[k].area === 'team'))}
              </div>
            <div style={{ ...S.panel }}>
              <h2 style={S.h}>The playbook</h2>
              <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 8px', lineHeight: lh(1.5) }}>
                Moves the team practises together until they can do them in a match. Practising one takes this week's squad session.
                {trainingDone ? ' This week’s work is done; you can still watch any of these to see how it should look.' : ''}
              </p>
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, marginBottom: 6 }}>
                  <span style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'), textTransform: tt('uppercase') }}>
                    Tactics
                  </span>
                  <Info title="Practising a move"
                        width={290}
                        body="A tactic is not something you can just switch on. It takes weeks of squad sessions before they can do it under pressure. The bar fills as fast as the players you picked can learn."
                        note="Once they have learned it, the same session keeps it sharp. Anything you stop practising gets a little rusty, so you cannot keep every tactic at its best.">
                    <span style={{ fontSize: fs(9), color: fg('#7A6849'), borderBottom: `1px dotted ${bd('#4A3F30')}` }}>
                      how this works
                    </span>
                  </Info>
                </div>
                {['play', 'team', 'player'].map((scope) => (
                  <div key={scope} style={{ marginBottom: 8 }}>
                    <div style={{ fontSize: fs(9), color: fg('#5C4E39'), marginBottom: 4 }}>
                      {scope === 'play' ? 'Set plays — a few seconds, two or three of them'
                        : scope === 'team' ? 'Standing arrangements — the whole side, all match'
                        : 'Individual moves — one player, all match'}
                    </div>
                    {TACTIC_KEYS.filter((id) => TACTICS[id].scope === scope).map((id) => {
                      const pr = tacticProgress(you, id);
                      const picked = tacticDrill === id;
                      const col = pr.learned ? ac('#C08A3E') : ac('#7FA98A');
                      return (
                        <div key={id} style={{
                          padding: '6px 8px', marginBottom: 3, borderRadius: 4,
                          background: picked ? bg('#33291A') : bg('#221C15'),
                          border: `1px solid ${picked ? bd('#C08A3E') : bd('#2C251C')}`,
                        }}>
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 7 }}>
                            <span onClick={() => { if (trainingDone) return; setTacticDrill(picked ? null : id); if (!picked) setTeamSession(null); }}
                                  style={{ fontSize: fs(11), color: fg('#E8DCC6'), flex: 1, cursor: 'pointer' }}>
                              {TACTICS[id].name}
                              {pr.learned && <span style={{ color: fg('#7FA98A'), fontSize: fs(9), marginLeft: 6 }}>learned</span>}
                            </span>
                            <span style={{ fontSize: fs(9), color: fg('#6B5B42') }}>
                              {pr.learned ? `sharp ${pr.percent}` : `${pr.percent}%`}
                            </span>
                            <button onClick={() => study(id)}
                                    style={{ ...S.btn(studying === id), padding: '2px 7px', fontSize: fs(9) }}>
                              {studying === id ? up('HIDE') : up('WATCH')}
                            </button>
                          </div>
                          <div style={{ height: 3, background: bg('#241D15'), borderRadius: 2, marginTop: 4 }}>
                            <div style={{ width: `${pr.percent}%`, height: '100%', background: ac(col), borderRadius: 2 }} />
                          </div>
                          <div style={{ fontSize: fs(9.5), color: fg('#7A6849'), lineHeight: lh(1.35), marginTop: 3 }}>
                            {TACTICS[id].blurb}
                            {TACTICS[id].when && <span style={{ color: fg('#6B7A5B') }}> For: {TACTICS[id].when.charAt(0).toLowerCase() + TACTICS[id].when.slice(1)}</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
              <TacticStudy rehearsal={rehearsal} frame={rehearsalFrame} setFrame={setRehearsalFrame}
                           playing={rehearsalPlaying} setPlaying={setRehearsalPlaying}
                           onClose={() => { setStudying(null); setRehearsal(null); }}
                           kits={fixtureKits} />
            </div>
            </>)}

            {trainingView === 'plan' && (<>
              {areaHead('plan')}
              <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(260px, 1fr) minmax(280px, 1.2fr)'), gap: 12, alignItems: 'start' }}>
                <div style={S.panel}>
                  {kindHead('A squad session')}
                  <button onClick={() => pick('plan_drill')} disabled={trainingDone}
                          style={{ ...S.btn(teamSession === 'plan_drill'), display: 'flex', flexDirection: 'column', alignItems: 'stretch',
                                   width: '100%', textAlign: 'left', padding: '10px 12px', cursor: trainingDone ? 'default' : 'pointer',
                                   opacity: trainingDone && teamSession !== 'plan_drill' ? 0.7 : 1 }}>
                    <div style={{ fontWeight: 700, fontSize: fs(12.5), marginBottom: 3 }}>Practise the team plan</div>
                    <div style={{ fontSize: fs(10.5), fontWeight: 600, lineHeight: lh(1.4), marginBottom: 6, opacity: 0.85 }}>
                      They walk through it first, then run it at full speed against the second team.
                    </div>
                    <div style={{ fontSize: fs(11), fontWeight: 400, lineHeight: lh(1.5), color: teamSession === 'plan_drill' ? fg('#2A2114') : fg('#A8977A') }}>
                      {PLAN_DRILL_ABOUT}
                    </div>
                  </button>
                </div>

                <div style={S.panel}>
                  <h2 style={S.h}>Which plan to practise</h2>
                  <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 8px', lineHeight: lh(1.5) }}>
                    The plan on the Line-up tab, unless you choose another to prepare for a later match.
                    {opponent ? (() => {
                      const mem = rememberedPlan(league, opponent);
                      return mem
                        ? <> The last time you played this week's opponents, {opponent.team.name} ({whenRemembered(league, mem)}), they set up {tacticsLabel(mem.plan).toLowerCase()}.</>
                        : <> You have not played this week's opponents, {opponent.team.name}, before.</>;
                    })() : null}
                  </p>
                  {ALL_PLANS.map((p) => {
                    const k = tacticsKey(p);
                    const f = Math.round(familiarityOf(you.familiarity, p));
                    const col = f >= 70 ? ac('#7FA98A') : f >= 40 ? ac('#C9A34E') : ac('#D08A7A');
                    const chosen = tacticsKey(drillPlan) === k;
                    const onSheet = tacticsKey(tactics) === k;
                    return (
                      <div key={k} onClick={() => { if (!trainingDone) setPlanToDrill(onSheet ? null : p); }}
                           style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '7px 8px', marginBottom: 3, borderRadius: 4,
                                    cursor: trainingDone ? 'default' : 'pointer',
                                    background: chosen ? bg('#33291A') : 'transparent', border: `1px solid ${chosen ? bd('#C08A3E') : bd('#2C251C')}` }}>
                        <span style={{ flex: 1, fontSize: fs(11.5), color: chosen ? fg('#F5E9D4') : fg('#C4B49A') }}>
                          {tacticsLabel(p)}
                          {onSheet && <span style={{ fontSize: fs(9.5), color: fg('#7A6849'), marginLeft: 6 }}>on the team sheet</span>}
                          <span style={{ display: 'block', fontSize: fs(10.5), lineHeight: lh(1.45), marginTop: 2, color: fg('#8A7758') }}>
                            {ATTACK_STYLES[p.attackStyle].text} {DEFENCE_STYLES[p.defenceStyle].text}
                          </span>
                        </span>
                        <div style={{ width: 90, height: 4, background: bg('#2A241E'), borderRadius: 2 }}>
                          <div style={{ width: `${f}%`, height: '100%', background: ac(col), borderRadius: 2 }} />
                        </div>
                        <span style={{ width: wd(24), textAlign: 'right', fontSize: fs(11), color: ac(col) }}>{f}</span>
                      </div>
                    );
                  })}
                  <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '8px 0 0', lineHeight: lh(1.5) }}>
                    Playing a plan in matches also teaches it, and every instruction you give the players from the sideline adds to that. Only training makes it second nature.
                    {' '}The plan for the match itself is chosen on the Line-up tab, under Team plan.{' '}
                    <span onClick={() => setTab('lineup')} style={{ color: fg('#C9A34E'), cursor: 'pointer', borderBottom: `1px dotted ${bd('#6B5325')}` }}>Line-up ▸</span>
                  </p>
                </div>
              </div>
            </>)}

            {trainingView === 'fitness' && (<>
              {areaHead('fitness')}
              <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(260px, 1fr) minmax(240px, 1fr)'), gap: 12, alignItems: 'start' }}>
                <div style={S.panel}>
                  {kindHead('Fitness — a squad session')}
                  {cards(TRAINING_KEYS.filter((k) => TRAINING[k].area === 'fitness'))}
                  <div style={{ height: 10 }} />
                  {kindHead('Rest')}
                  <p style={{ fontSize: fs(11.5), color: fg('#A8977A'), margin: 0, lineHeight: lh(1.55) }}>{REST_ABOUT}</p>
                </div>
                <div style={S.panel}>
                  <h2 style={S.h}>Condition this week</h2>
                  {[...squad].sort((a, b) => you.avail[a.id].condition - you.avail[b.id].condition).map((p) => {
                    const c = Math.round(you.avail[p.id].condition);
                    const col = c > 70 ? ac('#7FA98A') : c > 45 ? ac('#C9A34E') : ac('#D08A7A');
                    return (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11.5) }}>
                        <span style={{ width: wd(22), fontSize: fs(10), fontWeight: 700, color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
                        <span style={{ flex: 1, color: fg('#C4B49A') }}>{p.name}</span>
                        <div style={{ width: 90, height: 4, background: bg('#2A241E'), borderRadius: 2 }}>
                          <div style={{ width: `${c}%`, height: '100%', background: ac(col), borderRadius: 2 }} />
                        </div>
                        <span style={{ width: wd(26), textAlign: 'right', color: ac(col) }}>{c}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>)}
          </div>
          );
        })()}

        {/* ============ LINEUP + INSTRUCTIONS ============ */}
        {tab === 'lineup' && (
          <LayoutBar layout={luLayout} onCycle={cycleLineupLayout} onPick={setLineupLayout} S={S} layouts={LINEUP_LAYOUTS} />
        )}

        {tab === 'lineup' && m && m.awaitingLineup && !m.finished && (
          <QuarterBreakPanel m={m} kits={fixtureKits} lineup={lineup} avail={you.avail} S={S} />
        )}

        {tab === 'lineup' && !m && !seasonOver && <MatchDayPanel you={you} S={S} />}
        {tab === 'lineup' && !m && !seasonOver && (() => {
          /* Short of court time over her last three matches (noted after the
             last match, career.js noteCourtTime): a word with her. */
          const shown = wordsShown((w) => w.moment === 'dropped').filter(Boolean);
          return shown.length ? <div style={{ ...S.panel, marginBottom: 12 }}><h2 style={S.h}>Short of court time</h2>{shown}</div> : null;
        })()}

        {tab === 'lineup' && (() => {
            /* The line-up's panels, each built once. Classic mode lays them out
               by the chosen layout; dyslexia mode's default is step by step. */
            /* Her energy before the match is what the week's training leaves
               her with, so it is not shown until training has been run. */
            const showEnergy = !!m || trainingDone;
            const playPart = lineupValid(lineup, you.avail) && (
                m && m.awaitingLineup ? (
                  <button onClick={confirmLineup} style={{ ...S.btn(true), padding: '11px 14px', fontSize: fs(13), marginTop: 8, width: '100%' }}>
                    {up("START QUARTER")} {m.quarter}
                  </button>
                ) : !m && !seasonOver ? (
                  <button onClick={startMatch} disabled={!trainingDone}
                          style={{ ...S.btn(trainingDone), padding: '11px 14px', fontSize: fs(13), marginTop: 8, width: '100%', opacity: trainingDone ? 1 : 0.4 }}>
                    {trainingDone ? up('PLAY MATCH') : up('RUN TRAINING FIRST')}
                  </button>
                ) : null
              );
            if (luLayout === 'match') {
              return (
                <MatchPlanSheet you={you} plan={{ ...quarterPlan, ...(planQ ? { [planQ]: lineup } : {}) }} currentQ={planQ}
                                onSet={setPlanCell} onCopy={copyPlanQuarter} playPart={playPart} S={S} />
              );
            }
            const sheetPart = luLayout !== 'plan' && (
            <div style={S.panel}>
              <h2 style={S.h}>
                {m && m.awaitingLineup ? `Pick your seven for Q${m.quarter}` : 'Team sheet'}
              </h2>
              {/* PLAYING UP. Only offered when knocks and holidays leave fewer
                  than nine registered players available. */}
              {!m && !seasonOver && (() => {
                const pu = playUpOptions(league);
                if (!pu.called.length && !(pu.slots > 0 && pu.eligible.length)) return null;
                return (
                  <div style={{ background: bg('#2A2114'), border: `1px solid ${bd('#6B5325')}`, borderRadius: 5, padding: '9px 11px', marginBottom: 10 }}>
                    <div style={{ fontSize: fs(11), color: fg('#E3C98A'), marginBottom: 6, lineHeight: lh(1.45) }}>
                      {pu.absent > 2 ? `${pu.absent} first-team players are out this week, so players from the reserves are called up. ` : ''}Only {pu.available} first-team players are available.
                      {pu.slots > 0 ? ` Up to ${pu.slots} more from the reserves can be called up to the first team.` : ''}
                    </div>
                    {pu.called.map((p) => (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: fs(11), padding: '3px 0' }}>
                        <span style={{ width: wd(22), fontSize: fs(10), fontWeight: 700, color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
                        <span style={{ flex: 1, color: fg('#E8DCC6') }}><Face p={p} />{p.name} <span style={{ color: fg('#E3C98A'), fontSize: fs(10) }}>called up</span></span>
                        <button onClick={() => onCancelCallUp(p.id)} style={{ ...S.btn(false), padding: '3px 8px', fontSize: fs(10) }}>{up("CANCEL")}</button>
                      </div>
                    ))}
                    {pu.slots > 0 && pu.eligible.map((p) => (
                      <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: fs(11), padding: '3px 0' }}>
                        <span style={{ width: wd(22), fontSize: fs(10), fontWeight: 700, color: ac(prefColour(p)) }}>{prefLabel(p)}</span>
                        <span style={{ flex: 1, color: fg('#C4B49A') }}><Face p={p} />{p.name}</span>
                        <button onClick={() => onCallUp(p.id)} style={{ ...S.btn(true), padding: '3px 8px', fontSize: fs(10) }}>{up("CALL UP")}</button>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {opponent && !m && (
                <div style={{ fontSize: fs(12), color: fg('#C4B49A'), marginBottom: 10 }}>
                  {atHome ? 'Home' : 'Away'} to <strong style={{ color: ac(readable(kitOf(opponent).primary)) }}>{opponent.team.name}</strong>
                </div>
              )}
              {!m && !trainingDone && !seasonOver && (
                <div style={{
                  marginBottom: 10, padding: '8px 10px', borderRadius: 5,
                  background: bg('#1E2530'), border: `1px solid ${bd('#3A5068')}`,
                  fontSize: fs(11), color: fg('#A8C0D8'), lineHeight: lh(1.45),
                }}>
                  Training for week {league.week} has not been run yet. You can pick your team now. But injuries and absences are decided at training, and anyone who cannot play will be taken off the team sheet.
                  <button onClick={() => setTab('training')}
                          style={{ ...S.btn(false), marginLeft: 8, padding: '4px 9px', fontSize: fs(10) }}>
                    {up("GO TO TRAINING")}
                  </button>
                </div>
              )}
              {POS_ORDER.map((pos) => {
                const p = lineup[pos] ? playerById(lineup[pos]) : null;
                return (
                  <div key={pos} style={{ marginBottom: 5 }}>
                    <div onClick={() => setPickingFor(pickingFor === pos ? null : pos)}
                         style={{
                           display: 'flex', alignItems: 'center', gap: 9, padding: '8px 8px',
                           borderRadius: 5, cursor: 'pointer',
                           background: pickingFor === pos ? bg('#33291A') : p ? bg('#251E16') : bg('#1E1811'),
                           border: `1px solid ${pickingFor === pos ? bd('#C08A3E') : p ? bd('#312A20') : bd('#4A3B26')}`,
                         }}>
                      <Info title={`${pos} — ${POSITIONS[pos].name}`}
                            width={270}
                            body={POSITION_INFO[pos].text}
                            note={`Where she may go: ${POSITION_INFO[pos].area}`}>
                        <span style={{
                          width: 30, height: 24, display: 'grid', placeItems: 'center', borderRadius: 3,
                          background: bg(POSITIONS[pos].colour), color: fg('#191510'), font: ft('800 11px ui-sans-serif'),
                        }}>{pos}</span>
                      </Info>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {p ? (
                          <>
                            <div style={{ fontSize: fs(12), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              <Face you={you} p={p} />{p.name}
                            </div>
                            <div style={{ fontSize: fs(10), color: fg('#7A6849'), display: 'flex', alignItems: 'center', gap: 6, ...(dyslexic() ? { flexWrap: 'wrap', columnGap: 12 } : {}) }}>
                              <span style={dyslexic() ? { flexBasis: '100%' } : undefined}>{POS_KEY_ATTRS[pos].map((k) => `${dyslexic() ? `${skillIcon(k) ? `${skillIcon(k)} ` : ''}${k}` : k.slice(0, 2)} ${p.attr[k]}`).join(' · ')}</span>
                              {handOf(p) === 'L' && (
                                <span style={{ color: fg('#C9A34E'), fontWeight: 700 }}>left</span>
                              )}
                              {showEnergy && <EnergyPip fatigue={lineupFatigue(m, you.avail, p.id)} />}
                            </div>
                          </>
                        ) : (
                          <span style={{ fontSize: fs(12), color: fg('#7A6849'), fontStyle: fst('italic') }}>Empty — tap to fill</span>
                        )}
                      </div>
                      {p && (
                        <span onClick={(e) => { e.stopPropagation(); clearPos(pos); }}
                              style={{ fontSize: fs(14), color: fg('#6B5B42'), padding: '0 4px' }}>×</span>
                      )}
                    </div>

                    {/* In the Team sheet layout the statistics board does the choosing. */}
                    {pickingFor === pos && luLayout !== 'sheet' && (
                      <div style={{ padding: '7px 8px 4px', background: bg('#1E1811'), borderRadius: '0 0 5px 5px' }}>
                        <div style={{ fontSize: fs(9), color: fg('#7A6849'), textTransform: tt('uppercase'), letterSpacing: ls('1px'), marginBottom: 5 }}>
                          {POSITIONS[pos].name} · showing{' '}
                          {POS_KEY_ATTRS[pos].map((k, i) => (
                            <span key={k}>
                              {i > 0 && ', '}
                              <Info title={`${SKILL_INFO[k].label} — ${SKILL_INFO[k].short}`}
                                    body={SKILL_INFO[k].text}
                                    note={`Shown here because it is one of the skills a ${pos} uses most.`}>
                                <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}`, color: fg('#9A8B6E') }}>{k}</span>
                              </Info>
                            </span>
                          ))}
                          {showEnergy && <>
                            {' · '}
                            <Info title="Energy — how much she has left"
                                  body={'How much energy she has left: 100% is fresh, 0% is worn out. Tired legs go first: her speed, her marking, and how sharp her runs are. Her shooting goes next. What she knows lasts longest.'}
                                  note={m ? 'A player who sits out a quarter gets most of it back. One who stays on gets a short breather at the break, and not much else.' : 'Before the match, this is what she will start on. A player who played a lot this week starts a little tired, and sitting on the bench does not fix all of it.'}>
                              <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}`, color: fg('#9A8B6E') }}>energy</span>
                            </Info>
                          </>}
                        </div>
                        {squad.map((cand) => {
                          const av = you.avail[cand.id];
                          const out = !isAvailable(av);
                          const onCourt = POS_ORDER.find((pp) => lineup[pp] === cand.id);
                          const q = played[cand.id] || 0;
                          return (
                            <div key={cand.id} onClick={() => !out && assign(pos, cand.id)}
                                 style={{
                                   display: 'flex', alignItems: 'center', gap: 7, padding: '5px 6px',
                                   fontSize: fs(11), cursor: out ? 'not-allowed' : 'pointer', borderRadius: 4,
                                   background: cand.id === lineup[pos] ? bg('#33291A') : 'transparent',
                                   opacity: out ? (dyslexic() ? 0.8 : 0.4) : onCourt && onCourt !== pos ? 0.65 : 1,
                                 }}>
                              <span style={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                <Face p={cand} />{cand.name}
                              </span>
                              <span style={{ fontSize: fs(10), color: fg('#6B5B42') }}>{cand.pos}</span>
                              {/* Only the unusual hand is marked. Writing "R"
                                  beside eleven of twelve names would be noise,
                                  and finding the left-hander is the point. */}
                              <span style={{ fontSize: fs(9), color: fg('#C9A34E'), fontWeight: 700, width: wd(8), textAlign: 'center' }}>
                                {handOf(cand) === 'L' ? 'L' : ''}
                              </span>
                              {POS_KEY_ATTRS[pos].map((k) => (
                                <span key={k} style={{ fontSize: fs(10), color: ac(attrColour(cand.attr[k])), fontWeight: 700, width: wd(16), textAlign: 'right' }}>
                                  {cand.attr[k]}
                                </span>
                              ))}
                              {!out && showEnergy && <EnergyPip fatigue={lineupFatigue(m, you.avail, cand.id)} showPct={false} />}
                              {m && <span style={{ fontSize: fs(9), color: fg('#6B5B42'), width: wd(20), textAlign: 'right' }}>{q}/4</span>}
                              {out && <span title={absenceWhy(av)} style={{ fontSize: fs(9), color: ac(ABSENCE_REASONS[av.reason]?.colour || '#A89A7C'), whiteSpace: 'nowrap' }}>{absenceLabel(av)}</span>}
                              {onCourt && onCourt !== pos && <span style={{ fontSize: fs(9), color: fg('#8A7758') }}>swap</span>}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {(() => {
                const problems = lineupProblems(lineup, you.avail, squad);
                const empty = POS_ORDER.filter((p) => !lineup[p]).length;
                if (!problems.length && !empty) return null;
                return (
                  <div style={{
                    marginTop: 8, padding: '8px 10px', borderRadius: 5,
                    background: problems.length ? bg('#31201B') : bg('#2E2416'),
                    border: `1px solid ${problems.length ? bd('#8A4234') : bd('#6B5325')}`,
                    fontSize: fs(11), color: problems.length ? fg('#E5A99B') : fg('#E3C98A'), lineHeight: lh(1.45),
                  }}>
                    {problems.map((pr, i) => (
                      <div key={i} style={{ marginBottom: 4 }}>
                        {pr.player ? <><Face p={pr.player} />{pr.player.name}</> : 'A player'} is named at {pr.pos} but is unavailable
                        {` (${absenceWhy(pr.av)})`}. Pick someone else.
                      </div>
                    ))}
                    {empty > 0 && (
                      <div>{empty} position{empty === 1 ? '' : 's'} still to fill.</div>
                    )}
                  </div>
                );
              })()}

              {/* Step by step: Play comes at the end of the steps, not here. */}
              {!(dyslexic() && luLayout === 'overview') && playPart}
            </div>
            );
            const boardPart = luLayout === 'sheet' && (
              <LineupBoard squad={squad} you={you} lineup={lineup} pickingFor={pickingFor}
                           onAssign={assign} m={m} played={played} trainingDone={trainingDone} S={S} />
            );
            const planPart = (() => {
                const fam = Math.round(familiarityOf(you.familiarity, tactics));
                const famCol = fam >= 70 ? ac('#7FA98A') : fam >= 40 ? ac('#C9A34E') : ac('#D08A7A');
                const inMatch = !!(m && !m.finished);
                const pick = (dim, key) => {
                  const next = { ...tactics, [dim]: key };
                  if (inMatch) {
                    /* The match runs in the worker when there is one, so the
                       change has to go there. Changing the copy here did
                       nothing: the worker's next update overwrote it, and the
                       side carried on in the old plan. The worker answers
                       with 'tactics-result', which sets the note below. */
                    if (workerModeRef.current && workerRef.current) {
                      workerRef.current.postMessage({ type: 'tactics', tactics: next });
                    } else if (matchRef.current) {
                      const info = changeTactics(matchRef.current, next);
                      if (info) setTacticNews(info);
                    }
                  }
                  setTactics(next);
                  force((n) => n + 1);
                };
                return (
                  <div style={S.panel}>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <h2 style={{ ...S.h, marginBottom: 4 }}>Team plan</h2>
                      <span style={{ flex: 1 }} />
                      <Info title="How well drilled they are"
                            width={280}
                            body="How well the team knows this plan. You can practise it as the squad session on the Training tab, under The plan.">
                        <span style={{ fontSize: fs(10), color: fg('#7A6849'), borderBottom: `1px dotted ${bd('#4A3F30')}` }}>
                          drilled
                        </span>
                      </Info>
                      <span style={{ fontSize: fs(13), color: ac(famCol), fontWeight: 700 }}>{fam}</span>
                    </div>
                    <div style={{ height: 4, background: bg('#2A241E'), borderRadius: 2, margin: '4px 0 10px' }}>
                      <div style={{ width: `${fam}%`, height: '100%', background: ac(famCol), borderRadius: 2 }} />
                    </div>

                    {[['attackStyle', ATTACK_STYLES, 'In attack'],
                      ['defenceStyle', DEFENCE_STYLES, 'In defence']].map(([dim, table, label]) => (
                      <div key={dim} style={{ marginBottom: 9 }}>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'),
                                      textTransform: tt('uppercase'), marginBottom: 4 }}>
                          {label}
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {Object.entries(table).map(([key, spec]) => (
                            <Info key={key} title={spec.label} width={250}
                                  body={spec.text}
                                  note={spec.good ? `${spec.good} ${spec.bad}` : undefined}>
                              <button onClick={() => pick(dim, key)}
                                      style={{ ...S.btn(tactics[dim] === key), padding: '6px 10px', fontSize: fs(11) }}>
                                {spec.label}
                              </button>
                            </Info>
                          ))}
                        </div>
                      </div>
                    ))}

                    {(inMatch ? m.engine : options.engine) !== 'emulate' && (
                      <div style={{ marginBottom: 9 }} data-ga-role>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'),
                                      textTransform: tt('uppercase'), marginBottom: 4 }}>
                          <Info title="Your GA" width={260}
                                body="How your team uses its GA. It does not need practising, and you can change it at any time. Whoever wears the bib takes the role.">
                            <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Your GA</span>
                          </Info>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {Object.entries(GA_ROLE_CHOICES).map(([key, role]) => (
                            <Info key={key} title={role.label} width={250} body={role.text} note={role.suits}>
                              <button onClick={() => pick('gaRole', key)} aria-pressed={gaRoleOf(tactics) === key}
                                      style={{ ...S.btn(gaRoleOf(tactics) === key), padding: '6px 10px', fontSize: fs(11) }}>
                                {role.label}
                              </button>
                            </Info>
                          ))}
                        </div>
                      </div>
                    )}

                    {!(m && m.finished) && (
                      <div style={{ marginBottom: 9 }}>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'),
                                      textTransform: tt('uppercase'), marginBottom: 4 }}>
                          <Info title="Priority" width={260}
                                body={inMatch
                                  ? 'Tell the team where to put the effort for the rest of the match. You can change it at any time; it lasts until the final whistle.'
                                  : 'Tell the team where to put the effort from the first whistle. You can change it at any time during the match; it lasts until the final whistle.'}>
                            <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Priority</span>
                          </Info>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} data-emphasis>
                          {EMPHASIS_CHOICES.map(([key, label, body]) => (
                            <Info key={key} title={label} width={250} body={body}>
                              <button onClick={() => pick('emphasis', key)}
                                      style={{ ...S.btn((tactics.emphasis || 'balanced') === key), padding: '6px 10px', fontSize: fs(11) }}>
                                {label}
                              </button>
                            </Info>
                          ))}
                        </div>
                      </div>
                    )}

                    {inMatch && m.awayTactics && (
                      <div style={{ fontSize: fs(11), color: fg('#A8C0D8'), marginTop: 6, lineHeight: lh(1.45) }}>
                        On court today, {m.awayTeam.name} are playing {tacticsLabel(m.awayTactics).toLowerCase()}{withTheirGa(m.awayTactics)}.
                      </div>
                    )}
                    {!inMatch && (
                      <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginTop: 8 }}>
                        Drill a plan as the squad session on{' '}
                        <span onClick={() => { setTab('training'); setTrainingView('plan'); }}
                              style={{ color: fg('#C9A34E'), cursor: 'pointer', borderBottom: `1px dotted ${bd('#6B5325')}` }}>
                          Training › The plan
                        </span>.
                      </div>
                    )}
                  </div>
                );
              })();
            const playbookPart = (() => {
                /* THE TEAM SHEET SIDE OF THE PLAYBOOK. Only what she has
                   actually learned appears here; everything else lives on the
                   training screen with a bar under it. Player tactics are
                   assigned to a bib rather than to a girl, the same rule
                   instructions follow, so a substitution hands the habit on. */
                const teamIds = learnedTactics(you, 'team');
                const playIds = learnedTactics(you, 'play');
                const playerIds = learnedTactics(you, 'player');
                if (!teamIds.length && !playIds.length && !playerIds.length) {
                  return (
                    <div style={S.panel}>
                      <h2 style={S.h}>Playbook</h2>
                      <p style={{ fontSize: fs(11), color: fg('#8A7758'), lineHeight: lh(1.5), margin: 0 }}>
                        Nothing practised yet. Spend training sessions on a tactic, and it will appear here once they can do it.
                        <button onClick={() => setTab('training')}
                                style={{ ...S.btn(false), marginLeft: 8, padding: '4px 9px', fontSize: fs(10) }}>
                          {up("GO TO TRAINING")}
                        </button>
                      </p>
                    </div>
                  );
                }
                const toggle = (kind, id) => setPlaybook((pb) => {
                  const list = pb[kind] || [];
                  if (list.includes(id)) return { ...pb, [kind]: list.filter((x) => x !== id) };
                  if (kind === 'plays' && list.length >= MAX_SET_PLAYS) return pb;
                  return { ...pb, [kind]: [...list, id] };
                });
                const chip = (id, on, onClick, disabled) => (
                  <Info key={id} title={TACTICS[id].name} width={260}
                        body={TACTICS[id].blurb}
                        note={TACTICS[id].when}>
                    <button onClick={onClick} disabled={disabled}
                            style={{
                              ...S.btn(on), padding: '6px 10px', fontSize: fs(11),
                              opacity: disabled ? 0.4 : 1,
                            }}>
                      {TACTICS[id].name}
                    </button>
                  </Info>
                );
                return (
                  <div style={S.panel}>
                    <h2 style={S.h}>Playbook</h2>
                    {teamIds.length > 0 && (
                      <div style={{ marginBottom: 9 }}>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 4 }}>
                          Standing arrangements
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {teamIds.map((id) => chip(id, playbook.team.includes(id), () => toggle('team', id), false))}
                        </div>
                      </div>
                    )}
                    {playIds.length > 0 && (
                      <div style={{ marginBottom: 9 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 }}>
                          <span style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase') }}>
                            Set plays
                          </span>
                          <span style={{ fontSize: fs(9), color: fg('#6B5B42') }}>
                            {playbook.plays.length} of {MAX_SET_PLAYS}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {playIds.map((id) => chip(
                            id, playbook.plays.includes(id), () => toggle('plays', id),
                            !playbook.plays.includes(id) && playbook.plays.length >= MAX_SET_PLAYS,
                          ))}
                        </div>
                        <div style={{ fontSize: fs(9.5), color: fg('#5C4E39'), marginTop: 5, lineHeight: lh(1.4) }}>
                          The players look for chances to use these on their own. If they know more than a few, they may use the first one they think of, not the one that fits.
                        </div>
                      </div>
                    )}
                    {playerIds.length > 0 && (
                      <div>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'), textTransform: tt('uppercase'), marginBottom: 4 }}>
                          Individual moves
                        </div>
                        {POS_ORDER.filter((pos) => lineup[pos]
                          && playerIds.some((id) => TACTICS[id].forPos.includes(pos))).map((pos) => {
                          const p = playerById(lineup[pos]);
                          const eligible = playerIds.filter((id) => TACTICS[id].forPos.includes(pos));
                          return (
                            <div key={pos} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 0' }}>
                              <span style={{ fontSize: fs(10), color: ac(POSITIONS[pos].colour), fontWeight: 700, width: wd(24) }}>{pos}</span>
                              <span style={{ fontSize: fs(11), flex: 1, color: fg('#C4B49A'), whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                <Face p={p} />{p.name}
                              </span>
                              <select value={playbook.player[pos] || ''}
                                      onChange={(e) => setPlaybook((pb) => {
                                        const next = { ...pb.player };
                                        if (e.target.value) next[pos] = e.target.value; else delete next[pos];
                                        return { ...pb, player: next };
                                      })}
                                      style={{
                                        fontSize: fs(10), background: bg('#2A2319'), color: fg('#C4B49A'),
                                        border: `1px solid ${bd('#3E342A')}`, borderRadius: 4, padding: '3px 4px', maxWidth: 140,
                                      }}>
                                <option value="">—</option>
                                {eligible.map((id) => (
                                  <option key={id} value={id}>{TACTICS[id].name}</option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })();
            const scoutPart = !m && opponent && (() => {
                const sc = scoutReport(opponent, league);
                return (
                  <div style={S.panel}>
                    <h2 style={S.h}>
                      <Info title="Scouting" width={250}
                            body="What you know about this week’s opponents: how they played the last time you met them, if you have, and their best players against other teams this season.">
                        <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Scouting {opponent.team.name}</span>
                      </Info>
                    </h2>
                    <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginBottom: 8, lineHeight: lh(1.5) }}>
                      {sc.confidence === 'none'
                        ? 'You have not seen them yet this season. This is what people around the league reckon.'
                        : sc.confidence === 'thin'
                        ? `This is from only ${sc.played} match${sc.played === 1 ? '' : 'es'}, so do not rely on it too much.`
                        : `Based on ${sc.played} matches${sc.form ? ` (${sc.form})` : ''}.`}
                    </div>
                    <div style={{ padding: '8px 10px', borderRadius: 5, background: bg('#1E1811'),
                                  border: `1px solid ${bd('#2C251C')}`, marginBottom: 8 }}>
                      <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#7A6849'),
                                    textTransform: tt('uppercase'), marginBottom: 3 }}>
                        How they set up
                      </div>
                      {sc.tactics ? (
                        <>
                          <div style={{ fontSize: fs(12), color: fg('#E8DCC6') }}>{tacticsLabel(sc.tactics)}{withTheirGa(sc.tactics)}</div>
                          <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), lineHeight: lh(1.45), marginTop: 3 }}>
                            The last time you played them, {sc.seen}. They may have changed since.
                          </div>
                        </>
                      ) : (
                        <div style={{ fontSize: fs(11), color: fg('#8A7758'), lineHeight: lh(1.45) }}>
                          You have not played them yet, so you do not know how they set up. You will see on the day.
                        </div>
                      )}
                    </div>
                    {sc.threats.length > 0 && (
                      <>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), color: fg('#B44A3E'),
                                      textTransform: tt('uppercase'), marginBottom: 5 }}>
                          Watch out for
                        </div>
                        {sc.threats.map((t, i) => (
                          <div key={i} style={{
                            display: 'flex', alignItems: 'baseline', gap: 8, padding: '4px 0',
                            borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11),
                          }}>
                            <span style={{ color: ac(prefColour(t.player)), fontWeight: 700, width: wd(26) }}>
                              {prefLabel(t.player)}
                            </span>
                            <span style={{ color: fg('#E8DCC6') }}>{t.player.name}</span>
                            <span style={{ flex: 1 }} />
                            <span style={{ color: fg('#8A7758'), fontSize: fs(10) }}>
                              {t.line}{t.tall ? ` \u00b7 ${heightWord(t.player).toLowerCase()}` : ''}
                              {t.leftHanded ? ' \u00b7 left-handed' : ''}
                            </span>
                          </div>
                        ))}
                      </>
                    )}
                    <div style={{ marginTop: 9 }}>
                      {sc.counters.length > 0 && (
                        <div style={{ fontSize: fs(9.5), color: fg('#6B7A5B'), marginBottom: 3 }}>If they set up the same way:</div>
                      )}
                      {sc.counters.map((c, i) => (
                        <div key={i} style={{ fontSize: fs(10.5), color: fg('#9FBF9F'), lineHeight: lh(1.5),
                                              display: 'flex', gap: 6, marginBottom: 3 }}>
                          <span style={{ opacity: 0.6 }}>{'\u2014'}</span><span>{c}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })();
            const instrPart = (
<div style={{ ...S.panel, maxHeight: 420, overflowY: 'auto' }}>
                <h2 style={S.h}>Match instructions</h2>
                <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 8px', lineHeight: lh(1.5) }}>
                  Ask a player to do something specific, to cover a weakness or to answer an opponent’s strength. One step beyond her, she manages it only some of the time. Further beyond, she gets it wrong and is worse off than if you left her alone.
                </p>
                {POS_ORDER.filter((pos) => lineup[pos]).map((pos) => {
                  const p = playerById(lineup[pos]);
                  const cur = instructions[pos];
                  const groups = briefsForPosition(pos);
                  if (!groups.length) return null;
                  const dev = you.dev[p.id];
                  return (
                    <div key={pos} style={{ marginBottom: 7, paddingBottom: 7, borderBottom: `1px solid ${bd('#2C251C')}` }}>
                      <div onClick={() => setInstructingId(instructingId === pos ? null : pos)}
                           style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                        <span style={{ fontSize: fs(10), color: ac(POSITIONS[pos].colour), fontWeight: 700, width: wd(24) }}>{pos}</span>
                        <span style={{ fontSize: fs(11), flex: 1, color: fg('#C4B49A') }}><Face p={p} />{p.name}</span>
                        <span style={{ fontSize: fs(10), color: cur ? fg('#E3C98A') : fg('#6B5B42') }}>
                          {cur && INSTRUCTIONS[cur] ? INSTRUCTIONS[cur].label : 'no instruction'}
                        </span>
                      </div>

                      {instructingId === pos && (
                        <div style={{ marginTop: 6, paddingLeft: 30 }}>
                          <div onClick={() => { setInstructions((v) => { const n = { ...v }; delete n[pos]; return n; }); setInstructingId(null); }}
                               style={{ fontSize: fs(10), color: fg('#8A7758'), padding: '4px 0 7px', cursor: 'pointer' }}>
                            {'\u2014 leave her to it \u2014'}
                          </div>

                          {groups.map(({ need, keys }) => {
                            const lad = instructionLadder(p, dev, need);
                            return (
                              <div key={need} style={{ marginBottom: 9 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 3 }}>
                                  <Info title={`${lad.label} \u2014 ${lad.now}`}
                                        body={UNDERSTANDING[need].why}
                                        note={lad.next
                                          ? `Next step: ${lad.next} She learns it in training, and by playing in a position that uses it.`
                                          : 'She is on the top step. She carries out every instruction here well.'}>
                                    <span style={{
                                      fontSize: fs(9), color: fg('#9A8B6E'), textTransform: tt('uppercase'), letterSpacing: ls('1px'),
                                      borderBottom: `1px dotted ${bd('#4A3F30')}`,
                                    }}>{lad.label}</span>
                                  </Info>
                                  <span style={{ flex: 1 }} />
                                  <span style={{ fontSize: fs(9), color: fg('#6B5B42') }}>step {lad.tier} of 3</span>
                                </div>

                                {/* Progress toward the next rung. Fills and the rung arrives together. */}
                                <Info block
                                      title={lad.next ? 'Progress to the next step' : 'Top step reached'}
                                      body={lad.next
                                        ? 'How close she is to the next step on this ladder. It fills with training sessions that work on it, and with every quarter she plays in a position that uses it.'
                                        : 'She has learned everything this ladder can teach, and she carries out every instruction on it well.'}
                                      note={lad.next
                                        ? 'When the bar fills, she moves up a step straight away, so it never shows 100. If a bar has not moved for a long time, she has probably gone as far as she can here.'
                                        : undefined}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 5 }}>
                                    <div style={{
                                      flex: 1, height: 4, borderRadius: 2, background: bg('#241D15'),
                                      overflow: 'hidden', border: `1px solid ${bd('#2C251C')}`,
                                    }}>
                                      <div style={{
                                        width: `${lad.percent}%`, height: '100%',
                                        background: lad.next ? bg('#7FA98A') : bg('#C08A3E'),
                                      }} />
                                    </div>
                                    <span style={{ fontSize: fs(9), color: fg('#6B5B42'), width: wd(26), textAlign: 'right' }}>
                                      {lad.percent}%
                                    </span>
                                  </div>
                                </Info>
                                <div style={{ fontSize: fs(9.5), color: fg('#6B5B42'), lineHeight: lh(1.4), marginBottom: 4 }}>
                                  {lad.next ? `Working towards: ${lad.next}` : 'Top step reached.'}
                                </div>

                                {keys.map((k) => {
                                  const ins = INSTRUCTIONS[k];
                                  const outcome = instructionOutcome(p, k);
                                  const col = outcome === 'executes' ? ac('#7FA98A')
                                            : outcome === 'stretched' ? ac('#C9A34E') : ac('#D08A7A');
                                  const picked = cur === k;
                                  return (
                                    <div key={k} onClick={() => { setInstructions((v) => ({ ...v, [pos]: k })); setInstructingId(null); }}
                                         style={{
                                           padding: '4px 6px', marginBottom: 2, borderRadius: 4, cursor: 'pointer',
                                           background: picked ? bg('#33291A') : 'transparent',
                                           border: `1px solid ${picked ? bd('#C08A3E') : 'transparent'}`,
                                         }}>
                                      <div style={{ display: 'flex', gap: 6, alignItems: 'baseline' }}>
                                        <span style={{ fontSize: fs(9), color: fg('#5C4E39'), width: wd(8) }}>{ins.tier}</span>
                                        <span style={{ fontSize: fs(11), color: fg('#E8DCC6'), flex: 1 }}>{ins.label}</span>
                                        <span style={{ fontSize: fs(9), color: ac(col), textTransform: tt('uppercase'), letterSpacing: ls('0.5px') }}>
                                          {outcome}
                                        </span>
                                      </div>
                                      {picked && (
                                        <div style={{ fontSize: fs(10), color: fg('#7A6849'), lineHeight: lh(1.35), paddingLeft: 14 }}>
                                          {ins.blurb}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
);
            const benchPart = (
<div style={S.panel}>
                <h2 style={S.h}>
                  <Info title="Not selected" width={240}
                        body="First-team players who are not on this week’s team sheet, with how fresh they are, or why they cannot play.">
                    <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Not selected</span>
                  </Info>
                </h2>
                {bench.map((p) => {
                  const av = you.avail[p.id];
                  const out = !isAvailable(av);
                  return (
                    <div key={p.id} style={{
                      display: 'flex', alignItems: 'center', gap: 7, padding: '5px 0',
                      borderBottom: `1px solid ${bd('#2C251C')}`, opacity: out && !dyslexic() ? 0.55 : 1,
                    }}>
                      <span style={{ fontSize: fs(10), color: fg('#6B5B42'), width: wd(24) }}>{prefLabel(p)}</span>
                      <span style={{ fontSize: fs(11), flex: 1, color: fg('#C4B49A') }}><Face p={p} />{p.name}</span>
                      {out ? (
                        <span title={absenceWhy(av)} style={{ fontSize: fs(10), color: ac(ABSENCE_REASONS[av.reason]?.colour) }}>
                          {absenceLabel(av)}
                        </span>
                      ) : (
                        <span style={{ fontSize: fs(10), color: av.condition > 70 ? fg('#7FA98A') : fg('#C9A34E') }}>
                          cond {Math.round(av.condition)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
);
            if (dyslexic() && luLayout === 'overview') {
              return (
                <Steps key={m && m.awaitingLineup ? `q${m.quarter}` : `w${league.week}`} S={S} finish={playPart} steps={[
                  { id: 'sheet', title: m && m.awaitingLineup ? `Pick your seven` : 'Pick the team',
                    body: <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{sheetPart}{benchPart}</div> },
                  planPart && { id: 'plan', title: 'Team plan', body: planPart },
                  playbookPart && { id: 'playbook', title: 'Playbook', body: playbookPart },
                  { id: 'instr', title: 'Instructions', body: instrPart },
                  scoutPart && { id: 'scout', title: 'Scouting', body: scoutPart },
                ]} />
              );
            }
            return (
          <div style={{ display: 'grid', gap: 12, alignItems: 'start', gridTemplateColumns: cols(
            luLayout === 'sheet' ? 'minmax(240px, 290px) minmax(400px, 1fr)'
              : luLayout === 'plan' ? 'minmax(260px, 1fr)'
                : 'minmax(280px, 1fr) minmax(260px, 1fr)',
            { tablet: luLayout === 'sheet' ? 'minmax(240px, 290px) minmax(0, 1fr)' : undefined }) }}>
            {sheetPart}

            {boardPart}

{luLayout !== 'sheet' && (
            <div style={luLayout === 'plan'
              ? { display: 'grid', gridTemplateColumns: cols('repeat(auto-fit, minmax(320px, 1fr))'), gap: 12, alignItems: 'start' }
              : { display: 'flex', flexDirection: 'column', gap: 12 }}>
              {planPart}
              {playbookPart}
              {scoutPart}
              {instrPart}

              {benchPart}
            </div>
            )}
          </div>
            );
        })()}

        {/* ============ MATCH ============ */}
        {tab === 'match' && matchError && (
          <div role="alert" style={{ ...S.panel, marginBottom: 12, border: `1px solid ${bd('#8A3E2E')}`, color: fg('#E5A99B'), fontSize: fs(12), lineHeight: lh(1.5) }}>
            <strong>The match stopped because of a problem in the game.</strong> The message was: “{matchError}”.
            {' '}Press PLAY MATCH on the Line-up tab to try again. If it keeps happening, please send this message and a downloaded save.
          </div>
        )}
        {tab === 'match' && (
          /* On a phone: the score and controls first, then the court, sized so
             both fit on the screen together, then the numbers and commentary. */
          <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(230px, 310px) minmax(280px, 1fr)'), gap: isMobile() ? 10 : 12 }}>
            <div style={{ ...S.panel, ...(isMobile() ? { order: 1 } : {}) }}>
              <div style={isMobile() ? { maxWidth: 'min(100%, 31vh)', margin: '0 auto' } : undefined}>
                <CourtSVG match={m} showGhosts={showGhosts} highlight={selected?.id}
                          circleFocus={slowCircle ? circleMoment(m) : null} />
              </div>
              {(() => {
                const cm = m ? circleMoment(m) : null;
                if (!cm || !slowCircle) return null;
                const sf = m.shotFlight;
                return (
                  <div style={{ marginTop: 9, padding: '8px 10px', borderRadius: 5, background: bg('#1E1811'), border: `1px solid ${bd('#3E3427')}`, fontSize: fs(11), lineHeight: lh(1.45) }}>
                    <div style={{ color: fg('#C08A3E'), letterSpacing: ls('1.2px'), fontSize: fs(9), textTransform: tt('uppercase'), marginBottom: 3 }}>
                      In the circle · slowed
                    </div>
                    {sf ? (
                      <>
                        <div style={{ color: fg('#E8DCC6') }}><Face p={sf.shooter.player} />{sf.shooter.player.name} ({sf.shooter.pos}) shooting</div>
                        <div style={{ color: fg('#8A7758') }}>
                          Chance {Math.round(sf.p * 100)}%
                          {sf.defender ? <> · contested by <Face p={sf.defender.player} />{sf.defender.player.name}</> : ' · unopposed'}
                        </div>
                      </>
                    ) : cm.kind === 'holding' ? (
                      <div style={{ color: fg('#E8DCC6') }}><Face p={cm.player.player} />{cm.player.player.name} ({cm.player.pos}) has it in the D</div>
                    ) : (
                      <div style={{ color: fg('#E8DCC6') }}>Feed going into the circle</div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div style={isMobile() ? { display: 'contents' } : { display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ ...S.panel, ...(isMobile() ? { order: 0 } : {}) }}>
                {m ? (
                  <>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 9, flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <div style={{ fontSize: fs(10), color: fg('#8A7758'), letterSpacing: ls('1px') }}>
                          Q{m.quarter} · {fmtClock(m.clock)}
                        </div>
                        <div style={{ font: ft('800 20px ui-sans-serif'), letterSpacing: ls('-0.5px') }}>
                          <span style={{ color: ac(sideColour(m, 'home')) }}>{matchSummary.ourScore}</span>
                          <span style={{ color: fg('#5C4E3A'), margin: '0 7px' }}>–</span>
                          <span style={{ color: ac(sideColour(m, 'away')) }}>{matchSummary.theirScore}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button onClick={() => setRunning((r) => !r)} disabled={m.awaitingLineup || m.finished}
                                style={{ ...S.btn(running), opacity: m.awaitingLineup || m.finished ? 0.4 : 1 }}>
                          {running ? up('PAUSE') : up('PLAY')}
                        </button>
                        {/* 1x is the watchable speed: a highlight takes about
                            four and a half seconds and a match about four
                            minutes. The list used to start at 4x, which was
                            right when every possession was simulated and wrong
                            now that only the highlights are drawn. */}
                        {[1, 2, 4, 8, 20].map((s) => (
                          <button key={s} onClick={() => setSpeed(s)} style={S.btn(speed === s)}>{s}×</button>
                        ))}
                      </div>
                    </div>

                    {m.awaitingLineup && (
                      <div style={{ background: bg('#2E2416'), border: `1px solid ${bd('#6B5325')}`, borderRadius: 5, padding: '9px 11px', marginBottom: 9, fontSize: fs(11), color: fg('#E3C98A'), lineHeight: lh(1.45) }}>
                        Quarter break. Rotate your squad before Q{m.quarter}.
                        <button onClick={() => setTab('lineup')} style={{ ...S.btn(true), marginLeft: 8, padding: '4px 9px', fontSize: fs(10) }}>
                          {up("PICK SEVEN")}
                        </button>
                      </div>
                    )}

                    {m.finished && (
                      <div style={{ background: bg('#1F2A1E'), border: `1px solid ${bd('#3E6B3A')}`, borderRadius: 5, padding: '10px 12px', marginBottom: 9 }}>
                        <div style={{ fontSize: fs(12), color: fg('#9FD8A8'), marginBottom: 7, lineHeight: lh(1.45) }}>
                          Full time. {matchSummary.margin > 0 ? 'A win.' : matchSummary.margin < 0 ? 'Beaten this time.' : 'A draw.'}
                        </div>
                        {/* Each team's Players' Player of the Match, chosen by the other team. */}
                        {m.awards && ['home', 'away'].map((side) => m.awards[side] && m.awards[side].ppom && (
                          <div key={side} style={{ fontSize: fs(11), color: fg('#E3C98A'), marginBottom: 6, lineHeight: lh(1.45) }}>
                            🏅 {m.awards[side].ppom.team} Players’ Player of the Match: <strong><Face p={{ id: m.awards[side].ppom.playerId }} />{m.awards[side].ppom.name}</strong> ({m.awards[side].ppom.pos})
                            <span style={{ color: fg('#A8977A') }}>, chosen by {m.awards[side].ppom.chosenBy}{m.awards[side].ppom.line ? `. She ${m.awards[side].ppom.line}.` : ''}</span>
                          </div>
                        ))}
                        <button onClick={openRecap} style={{ ...S.btn(true), padding: '9px 12px', fontSize: fs(12) }}>
                          {up("THE WEEK IN REVIEW →")}
                        </button>
                      </div>
                    )}

                    <div style={{ fontSize: fs(10), color: fg('#8A7758'), display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <span>{matchSummary.atHome ? 'Home' : 'Away'} · {m.homeTeam.name}</span>
                      <span style={{ color: fg('#5C4E3A') }}>vs</span><span>{m.awayTeam.name}</span>
                      <label style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                        <input type="checkbox" checked={slowCircle} onChange={(e) => setSlowCircle(e.target.checked)} />
                        Slow in circle
                      </label>
                    </div>
                  </>
                ) : (
                  <p style={{ fontSize: fs(12), color: fg('#8A7758'), lineHeight: lh(1.5) }}>
                    No match in progress. Run this week's training, pick your seven, then play.
                  </p>
                )}
              </div>

              {/* Dyslexia mode: the commentary or the numbers, one at a time. */}
              {m && dyslexic() && (
                <div role="group" aria-label="Show" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', ...(isMobile() ? { order: 2 } : {}) }}>
                  {[['commentary', 'Commentary'], ['stats', 'Match stats']].map(([id, label]) => (
                    <button key={id} onClick={() => setMatchView(id)} aria-pressed={matchView === id}
                            style={{ ...S.btn(matchView === id), padding: '8px 14px' }}>{label}</button>
                  ))}
                </div>
              )}

              {m && (!dyslexic() || matchView === 'stats') && (isMobile() ? <div style={{ order: 3 }}><MatchStats m={m} S={S} /></div> : <MatchStats m={m} S={S} />)}

              {(!dyslexic() || matchView === 'commentary') && (
              <div style={{ ...S.panel, flex: 1, minHeight: 180, maxHeight: dyslexic() ? 520 : 340, overflowY: 'auto', ...(isMobile() ? { order: 2 } : {}) }}>
                <h2 style={S.h}>Commentary</h2>
                {m && [...m.events].reverse().slice(0, 40).map((e, i) => (
                  <div key={i} style={{
                    fontSize: fs(11), padding: '4px 0', borderBottom: `1px solid ${bd('#2A241C')}`, lineHeight: lh(1.4),
                    /* Dyslexia mode: the newest line stands out, so the eye finds it again. */
                    ...(dyslexic() && i === 0 ? { padding: '8px 10px', background: palette().raised, borderLeft: `4px solid ${bd('#C08A3E')}`, borderRadius: 4, fontSize: fs(12.5) } : {}),
                    color: ac(COMMENTARY_COLOUR[e.kind] || fg('#C4B49A')),
                    fontWeight: e.kind === 'goal' || e.kind === 'potm' || e.kind === 'hooter' ? 700 : 400,
                    fontStyle: fst(e.kind === 'ritual' ? 'italic' : 'normal'),
                  }}>
                    <span style={{ color: fg('#6B5B42'), marginRight: 6, fontSize: fs(9) }}>Q{e.q} {fmtClock(e.t)}</span>
                    {/* Whose moment it was, as a tiny kit: main colour ringed in trim. */}
                    <span style={{
                      display: 'inline-block', width: 8, height: 8, borderRadius: 5, marginRight: 6, boxSizing: 'border-box',
                      background: e.side ? kitSide(m.kits, e.side === 'home').primary : 'transparent',
                      border: e.side ? `2px solid ${kitSide(m.kits, e.side === 'home').secondary}` : '2px solid transparent',
                    }} />
                    <WithFaces text={e.text} />
                  </div>
                ))}
              </div>
              )}
            </div>
          </div>
        )}

        {/* ============ REPLAYS ============ */}
        {tab === 'replays' && (
          <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(210px, 290px) minmax(280px, 1fr)'), gap: 12 }}>
            <div style={{ ...S.panel, maxHeight: pick({ desktop: 600, mobile: 240 }), overflowY: 'auto' }}>
              <h2 style={S.h}>Key moments</h2>
              {moments.length === 0 && (
                <p style={{ fontSize: fs(11), color: fg('#8A7758'), lineHeight: lh(1.5) }}>
                  Play a match, and its key moments appear here.
                </p>
              )}
              {moments.map((mo, i) => {
                const col = mo.kind === 'goal' ? ac('#7FD3A0') : mo.kind === 'intercept' ? ac('#8FC7E8')
                          : mo.kind === 'tactic' ? ac('#C9A3E0') : ac('#E8C87A');
                return (
                  <div key={mo.id} onClick={() => selectMoment(i)}
                       style={{
                         padding: '8px 9px', marginBottom: 5, borderRadius: 5, cursor: 'pointer',
                         background: i === replayIdx ? bg('#2E2519') : bg('#221C15'),
                         border: `1px solid ${i === replayIdx ? bd('#C08A3E') : bd('#312A20')}`,
                       }}>
                    <div style={{ display: 'flex', gap: 7, alignItems: 'baseline', marginBottom: 2 }}>
                      <span style={{ fontSize: fs(9), color: ac(col), letterSpacing: ls('1px'), textTransform: tt('uppercase'), fontWeight: 700 }}>
                        {mo.kind === 'tactic' ? (TACTICS[mo.detail.tacticId] || {}).scope || 'tactic' : mo.kind}
                      </span>
                      <span style={{ fontSize: fs(9), color: fg('#6B5B42') }}>Q{mo.quarter} {fmtClock(mo.clock)}</span>
                    </div>
                    <div style={{ fontSize: fs(11), color: fg('#E8DCC6'), lineHeight: lh(1.35) }}>{mo.title}</div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {currentMoment ? (
                <>
                  <div style={S.panel}>
                    {/* The same size as the court on the match screen. It used to
                        fill the whole column, several times taller than the window. */}
                    <div style={{ maxWidth: isMobile() ? `min(${COURT_VIEW_MAX}px, 34vh)` : COURT_VIEW_MAX, margin: '0 auto' }}>
                      <ReplayCourt
                        frame={currentMoment.frames[Math.min(replayFrame, currentMoment.frames.length - 1)]}
                        showMarking={showMarking}
                        focusIsHome={currentMoment.detail.isHome ?? true}
                        kits={m ? m.kits : null} />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 9, flexWrap: 'wrap' }}>
                      <button onClick={() => { setReplayFrame(0); setReplayPlaying(true); }} style={S.btn(replayPlaying)}>{up("REPLAY")}</button>
                      <button onClick={() => setReplayFrame((f) => Math.max(0, f - 1))} style={S.btn(false)}>{dyslexic() ? '◀ Back' : '◀'}</button>
                      <button onClick={() => setReplayFrame((f) => Math.min(currentMoment.frames.length - 1, f + 1))} style={S.btn(false)}>{dyslexic() ? 'On ▶' : '▶'}</button>
                      <input type="range" min="0" max={currentMoment.frames.length - 1}
                             value={Math.min(replayFrame, currentMoment.frames.length - 1)}
                             onChange={(e) => { setReplayPlaying(false); setReplayFrame(Number(e.target.value)); }}
                             style={{ flex: 1, minWidth: 80, accentColor: ac('#C08A3E') }} />
                      <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: fs(10), color: fg('#8A7758'), cursor: 'pointer' }}>
                        <input type="checkbox" checked={showMarking} onChange={(e) => setShowMarking(e.target.checked)} />
                        {dyslexic() ? 'Show who is marking whom' : 'Marking'}
                      </label>
                    </div>
                  </div>
                  <div style={S.panel}>
                    <h2 style={S.h}>What happened</h2>
                    <div style={{ fontSize: fs(12), color: fg('#E8DCC6'), marginBottom: 9 }}>{currentMoment.title}</div>
                    {currentMoment.notes.length > 0 ? currentMoment.notes.map((n, i) => (
                      <div key={i} style={{ display: 'flex', gap: 7, padding: '7px 0', borderTop: i === 0 ? 'none' : `1px solid ${bd('#2C251C')}` }}>
                        <span style={{ color: fg('#C08A3E'), fontSize: fs(11) }}>→</span>
                        <span style={{ fontSize: fs(11), color: fg('#C4B49A'), lineHeight: lh(1.45) }}>{n}</span>
                      </div>
                    )) : (
                      <p style={{ fontSize: fs(11), color: fg('#8A7758') }}>Nothing unusual about the shape here.</p>
                    )}
                  </div>
                </>
              ) : (
                <div style={S.panel}><p style={{ fontSize: fs(12), color: fg('#8A7758') }}>Select a moment.</p></div>
              )}
            </div>
          </div>
        )}

        {/* ============ THE WEEK IN REVIEW ============ */}
        {tab === 'recap' && (() => {
          /* The newest recap first: this week's while it is still open, then
             the archive. A past week is read-only. */
          const archive = league.recapHistory || [];
          const live = recap ? { ...archiveRecap(recap, m, { seasonNo: league.seasonNo, week: league.week }, playersPlayer), live: true } : null;
          const views = [...(live ? [live] : []), ...[...archive].reverse()];
          const idx = recapPick === null ? 0 : Math.min(recapPick, views.length - 1);
          const view = views[idx] || null;
          return (<>
          {views.length > 0 && (
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: fs(10), color: fg('#7A6849'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginRight: 4 }}>
                <Info title="Past weeks" width={240}
                      body={`The recap of each match, newest first. The last ${RECAP_KEEP} are kept with your saved game.`}>
                  <span style={{ borderBottom: `1px dotted ${bd('#4A3F30')}` }}>Weeks</span>
                </Info>
              </span>
              {views.map((v, i) => {
                const res = dyslexic() ? (v.won ? 'Won' : v.drew ? 'Drew' : 'Lost') : v.won ? 'W' : v.drew ? 'D' : 'L';
                const col = v.won ? ac('#9FD8A8') : v.drew ? ac('#E3C98A') : ac('#E5A99B');
                return (
                  <button key={`${v.seasonNo}:${v.week}:${i}`} onClick={() => setRecapPick(i)}
                          title={`${v.atHome ? 'Home' : 'Away'} v ${v.opponent}`}
                          style={{ ...S.btn(i === idx), padding: '4px 8px', fontSize: fs(10.5), display: 'flex', gap: 5, alignItems: 'baseline' }}>
                    <span>{v.live ? up('THIS WEEK') : dyslexic() ? (v.seasonNo !== league.seasonNo ? `Season ${v.seasonNo}, week ${v.week}` : `Week ${v.week}`) : `${v.seasonNo !== league.seasonNo ? `S${v.seasonNo} ` : ''}WK ${v.week}`}</span>
                    <span style={{ color: ac(i === idx ? undefined : col), fontWeight: 800 }}>{res} {v.ourScore}–{v.theirScore}</span>
                  </button>
                );
              })}
            </div>
          )}
          {view ? (() => {
            /* The sections, each built once. Classic mode lays them out in two
               columns; dyslexia mode shows them as steps. */
            /* The team after the final whistle, in the club's kit: worn out
               after a close one, celebrating a clear win, beaten after a clear
               defeat. */
            const close = Math.abs(view.ourScore - view.theirScore) <= CLOSE_MATCH;
            const afterScene = close ? 'team-exhausted' : view.won ? 'team-celebrates' : 'team-defeated';
            const afterAlt = close ? `${you.name}, worn out after a close match.`
              : view.won ? `${you.name} celebrate the win.` : `${you.name} walk off after the defeat.`;
            /* Each side in the kit it wore that day: a scene with the other
               team in it shows them in theirs. */
            const oppClub = league.clubs.find((c) => c.name === view.opponent);
            const afterKits = oppClub ? matchDesigns(you, oppClub, view.atHome) : { ours: kitDesignOf(you), theirs: null };
            const resultPart = (
<div style={{
                  ...S.panel,
                  border: `1px solid ${view.won ? bd('#3E6B3A') : view.drew ? bd('#6B5325') : bd('#7A4234')}`,
                }}>
                  <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7A6849'),
                                textTransform: tt('uppercase'), marginBottom: 4 }}>
                    {view.atHome ? 'Home' : 'Away'} to {view.opponent}
                    {view.oppPlan && <span style={{ textTransform: tt('none'), letterSpacing: ls('normal') }}> · they played {tacticsLabel(view.oppPlan).toLowerCase()}{withTheirGa(view.oppPlan)}</span>}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                    <span style={{
                      font: ft('800 30px ui-sans-serif'), letterSpacing: ls('-1px'),
                      color: ac(view.won ? fg('#9FD8A8') : view.drew ? fg('#E3C98A') : fg('#E5A99B')),
                    }}>
                      {view.ourScore}–{view.theirScore}
                    </span>
                    <span style={{ fontSize: fs(13), color: fg('#C4B49A') }}>
                      {view.won ? (view.margin >= 12 ? 'Comfortable.' : 'Got there.')
                       : view.drew ? 'All square.'
                       : (view.margin <= -12 ? 'A long afternoon.' : 'Close, but no.')}
                    </span>
                  </div>
                  <div style={{
                    display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 10,
                    paddingTop: 9, borderTop: `1px solid ${bd('#2C251C')}`, fontSize: fs(11), color: fg('#8A7758'),
                  }}>
                    <span><strong style={{ color: fg('#E8DCC6') }}>{view.stats.goals}</strong> from{' '}
                      <strong style={{ color: fg('#E8DCC6') }}>{view.stats.shots}</strong> shots
                      {view.stats.shots > 0 && ` (${Math.round(100 * view.stats.goals / view.stats.shots)}%)`}</span>
                    <span><strong style={{ color: fg('#E8DCC6') }}>
                      {view.stats.passes > 0 ? Math.round(100 * view.stats.complete / view.stats.passes) : 0}%
                    </strong> passes complete</span>
                    <span><strong style={{ color: fg('#E8DCC6') }}>{view.stats.intercepts}</strong> interceptions</span>
                    <span><strong style={{ color: fg('#E8DCC6') }}>{view.stats.turnovers}</strong> turnovers</span>
                  </div>
                  <KitScene key={afterScene} scene={afterScene} kit={afterKits.ours} opponent={afterKits.theirs}
                            maxWidth={480} alt={afterAlt}
                            style={{ margin: '12px auto 0', borderRadius: 4 }} />
                </div>
);
            /* The other team's two awards: their Players' Player of the Match,
               chosen by your players, and their Coach's Player of the Match,
               chosen by their coach. */
            const ta = view.theirAwards;
            const theirPart = ta && (ta.ppom || ta.cpom) && (
                  <div style={{ ...S.panel, border: `1px solid ${bd('#4A3D2A')}` }}>
                    <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#C4B49A'),
                                  textTransform: tt('uppercase'), marginBottom: 5 }}>
                      Awards for {view.opponent}
                    </div>
                    {[['ppom', 'Players’ Player of the Match', 'chosen by your players'],
                      ['cpom', 'Coach’s Player of the Match', 'chosen by their coach']].map(([k, label, by]) => ta[k] && (
                      <div key={k} style={{ fontSize: fs(11), color: fg('#8A7758'), marginTop: 4, lineHeight: lh(1.45) }}>
                        {label}, {by}: <strong style={{ color: fg('#E8DCC6') }}>{ta[k].name}</strong>
                        <span style={{ color: ac(POSITIONS[ta[k].pos]?.colour || fg('#C4B49A')), marginLeft: 6 }}>{ta[k].pos}</span>
                        {ta[k].line ? `. She ${ta[k].line}.` : ''}
                      </div>
                    ))}
                  </div>
                );
            const oppPart = view.oppChoice && (
                  <div style={{ ...S.panel, border: `1px solid ${bd('#6B5325')}` }}>
                    <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#E3C98A'),
                                  textTransform: tt('uppercase'), marginBottom: 5 }}>
                      Players’ Player of the Match, chosen by {view.opponent}
                    </div>
                    <div style={{ fontSize: fs(15), color: fg('#F5E9D4') }}>
                      {view.oppChoice.player.name}
                      <span style={{ fontSize: fs(11), color: ac(POSITIONS[view.oppChoice.pos].colour), marginLeft: 7 }}>
                        {view.oppChoice.pos}
                      </span>
                    </div>
                    <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginTop: 3, lineHeight: lh(1.45) }}>
                      The {view.opponent} players chose her as the best player on your side.
                      {positionBits(view.oppChoice.pos, view.oppChoice.stats, 4).length
                        ? ` She ${andList(positionBits(view.oppChoice.pos, view.oppChoice.stats, 4))}.` : ''}
                    </div>
                  </div>
                );
            const roomPart = (
<div style={S.panel}>
                  <h2 style={S.h}>From the changing room</h2>
                  {view.quotes.map((q, i) => (
                    <div key={i} style={{
                      fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.55),
                      padding: '7px 0', borderBottom: `1px solid ${bd('#2C251C')}`,
                    }}>
                      {q.quote}
                    </div>
                  ))}
                  <div style={{
                    marginTop: 10, padding: '8px 10px', borderRadius: 5,
                    background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}`,
                    fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.55),
                  }}>
                    {view.moraleLine}{view.trustLine ? ` ${view.trustLine}` : ''}
                  </div>
                  <div style={{
                    marginTop: 6, padding: '8px 10px', borderRadius: 5,
                    background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}`,
                    fontSize: fs(11.5), color: fg('#B39B78'), lineHeight: lh(1.55),
                  }}>
                    {view.parentLine}
                  </div>
                </div>
);
            const votePart = view.live && (
                <div style={S.panel}>
                  <h2 style={S.h}>Coach's Player of the Match</h2>
                  <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 9px', lineHeight: lh(1.5) }}>
                    Your award, to the player you thought was best. Everyone who played is listed. Pick one. She will be pleased with herself for a week, which is worth
                    more than it sounds.
                  </p>
                  {recap.candidates.map((c) => {
                    const chosen = playersPlayer === c.player.id;
                    const theirPick = view.oppChoice && view.oppChoice.player.id === c.player.id;
                    const where = Object.entries(c.positions || { [c.pos]: c.quarters }).filter(([, q]) => q > 0)
                      .sort((x, y) => y[1] - x[1])
                      .map(([pos, q], i) => `${i ? '' : 'Played '}${q} quarter${q === 1 ? '' : 's'} at ${POSITIONS[pos].name}`);
                    const did = positionBits(c.pos, c.stats, c.quarters);
                    return (
                      <div key={c.player.id} onClick={() => setPlayersPlayer(c.player.id)}
                           style={{
                             display: 'flex', alignItems: 'center', gap: 9, padding: '8px 10px',
                             marginBottom: 4, borderRadius: 5, cursor: 'pointer',
                             background: chosen ? bg('#2E2519') : bg('#1E1811'),
                             border: `1px solid ${chosen ? bd('#C08A3E') : bd('#2C251C')}`,
                           }}>
                        <span style={{ color: ac(POSITIONS[c.pos].colour), fontWeight: 700, width: wd(26), fontSize: fs(11) }}>
                          {c.pos}
                        </span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: fs(12.5), color: fg('#E8DCC6') }}>
                            {c.player.name}
                            {theirPick && <span style={{ fontSize: fs(10), color: fg('#E3C98A'), marginLeft: 8 }}>🏅 Chosen by {view.opponent}</span>}
                          </div>
                          <div style={{ fontSize: fs(10.5), color: fg('#A8977A'), lineHeight: lh(1.45) }}>
                            {andList(where)}.{did.length ? ` ${capFirst(andList(did))}.` : ''}
                          </div>
                        </div>
                        {chosen && <span style={{ fontSize: fs(10), color: fg('#E3C98A') }}>✓</span>}
                      </div>
                    );
                  })}
                  <button onClick={finishWeek}
                          style={{ ...S.btn(true), width: '100%', padding: '11px 14px', fontSize: fs(13), marginTop: 8 }}>
                    {playersPlayer ? up('FINISH WEEK →') : up('FINISH WEEK WITHOUT AWARDING →')}
                  </button>
                </div>
                );
            const pastPart = !view.live && (
                  <div style={S.panel}>
                    <h2 style={S.h}>Coach's Player of the Match</h2>
                    {view.playersPlayer ? (
                      <div style={{ fontSize: fs(13), color: fg('#E8DCC6') }}>
                        {view.playersPlayer.name}
                        <span style={{ fontSize: fs(11), color: ac(POSITIONS[view.playersPlayer.pos]?.colour), marginLeft: 7 }}>{view.playersPlayer.pos}</span>
                      </div>
                    ) : (
                      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: 0 }}>Not awarded that week.</p>
                    )}
                  </div>
                );
            const numbersPart = view.teams && (() => {
                  const U = view.teams.us, T = view.teams.them;
                  const qs = view.quarterScores || [];
                  const perQ = qs.map((q, i) => ({ us: q.home - (i ? qs[i - 1].home : 0), them: q.away - (i ? qs[i - 1].away : 0) }));
                  const rows = [
                    ['Goals / attempts', `${U.goals}/${U.shots}`, `${T.goals}/${T.shots}`, 'Shots that went in, out of all shots taken.'],
                    ['Shooting', pct(U.goals, U.shots), pct(T.goals, T.shots), 'The percentage of shots that went in.'],
                    ['Centre pass to goal', pct(U.cpGoals, U.cp), pct(T.cpGoals, T.cp), 'Of the attacks that started from a team’s own centre pass, how many ended in a goal.'],
                    ['Gains', `${U.intercepts + U.rebounds}`, `${T.intercepts + T.rebounds}`, 'Times the defence won the ball: interceptions plus rebounds at their own end.'],
                    ['Turnovers', `${U.turnovers}`, `${T.turnovers}`, 'Times the ball was lost without a shot.'],
                    ['Penalties', `${U.penalties}`, `${T.penalties}`, 'Penalties given against the team: holding the ball too long, stepping, contact and offside.'],
                  ];
                  const td = { padding: '4px 4px', textAlign: 'right', color: fg('#C4B49A') };
                  return (
                    <div style={S.panel}>
                      <h2 style={S.h}>Match numbers</h2>
                      {perQ.length > 0 && (
                        <div className="nm-scroll-x"><table style={{ borderCollapse: 'collapse', fontSize: fs(11.5), marginBottom: 10 }}>
                          <thead>
                            <tr style={{ color: fg('#7A6849'), fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px') }}>
                              <th style={{ textAlign: 'left', padding: '3px 4px' }}> </th>
                              {perQ.map((_, i) => <th key={i} style={{ textAlign: 'right', padding: '3px 6px' }}>Q{i + 1}</th>)}
                            </tr>
                          </thead>
                          <tbody>
                            {[['us', 'Us'], ['them', view.opponent]].map(([k, label]) => (
                              <tr key={k} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                                <td style={{ ...td, textAlign: 'left', color: fg('#8A7758'), paddingRight: 10 }}>{label}</td>
                                {perQ.map((q, i) => (
                                  <td key={i} style={{ ...td, padding: '4px 6px', fontWeight: q[k] > q[k === 'us' ? 'them' : 'us'] ? 700 : 400 }}>{q[k]}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table></div>
                      )}
                      <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
                        <thead>
                          <tr style={{ color: fg('#7A6849'), fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px') }}>
                            <th style={{ textAlign: 'left', padding: '3px 4px' }}> </th>
                            <th style={{ textAlign: 'right', padding: '3px 4px' }}>Us</th>
                            <th style={{ textAlign: 'right', padding: '3px 4px' }}>Them</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map(([label, a, b, tip]) => (
                            <tr key={label} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                              <td style={{ ...td, textAlign: 'left', color: fg('#8A7758') }}>
                                <Info title={label} body={tip} width={230}>
                                  <span style={{ borderBottom: `1px dotted ${bd('#3E342A')}` }}>{label}</span>
                                </Info>
                              </td>
                              <td style={{ ...td, color: fg('#E8DCC6') }}>{a}</td>
                              <td style={td}>{b}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table></div>
                    </div>
                  );
                })();
            const playedPart = (
<div style={{ ...S.panel, maxHeight: 340, overflowY: 'auto' }}>
                  <h2 style={S.h}>Everyone who played</h2>
                  <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
                    <thead>
                      <tr style={{ color: fg('#7A6849'), fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px') }}>
                        <th style={{ textAlign: 'left', padding: '4px 3px' }}>Player</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>Q</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>Gls</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>Ast</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>Int</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>Reb</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>
                          <Info title="Won" body="Times she won the ball because the player she was marking threw it away, or held it too long." width={220}><span style={{ borderBottom: `1px dotted ${bd('#3E342A')}` }}>Won</span></Info>
                        </th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }}>
                          <Info title="Marked" body={MARKED_TIP} width={240}><span style={{ borderBottom: `1px dotted ${bd('#3E342A')}` }}>Mkd</span></Info>
                        </th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }} title="Turnovers">TO</th>
                        <th style={{ textAlign: 'right', padding: '4px 3px' }} title="Penalties against">Pen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {view.performances.map((c) => (
                        <tr key={c.player.id} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                          <td style={{ padding: '5px 3px', color: fg('#E8DCC6'), whiteSpace: 'nowrap' }}>
                            {c.player.name}{' '}
                            <span style={{ color: ac(POSITIONS[c.pos].colour), fontSize: fs(9) }}>{c.pos}</span>
                          </td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.quarters}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: c.stats.goals ? fg('#C9E08A') : fg('#5C4E3A') }}>{c.stats.goals || 0}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: c.stats.assists ? fg('#8FC7E8') : fg('#5C4E3A') }}>{c.stats.assists || 0}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: c.stats.intercepts ? fg('#E8C87A') : fg('#5C4E3A') }}>{c.stats.intercepts || 0}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.stats.rebounds || 0}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: c.stats.forced ? fg('#E8C87A') : fg('#5C4E3A') }}>{c.stats.forced || 0}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: fg('#A8C0D8') }}>{markedCell(c.pos, c.stats)}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: c.stats.turnovers ? fg('#C4B49A') : fg('#5C4E3A') }}>{c.stats.turnovers || 0}</td>
                          <td style={{ padding: '5px 3px', textAlign: 'right', color: c.stats.penalties ? fg('#E3C98A') : fg('#5C4E3A') }}>{c.stats.penalties || 0}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                </div>
);
            if (!dyslexic()) {
              return (
            <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(280px, 1fr) minmax(260px, 1fr)'), gap: 12 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {resultPart}
                {theirPart}
                {roomPart}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {oppPart}
                {votePart}
                {pastPart}
                {numbersPart}
                {playedPart}
              </div>
            </div>
              );
            }
            /* Dyslexia mode: one section at a time. Each changing-room line
               gets a card of its own so every punchline lands by itself; the
               vote comes last, beside the button that ends the week. */
            const card = {
              padding: '14px 16px', marginBottom: 10, borderRadius: 6, maxWidth: '65ch',
              background: bg('#1E1811'), border: `1px solid ${bd('#2C251C')}`,
              fontSize: fs(12.5), color: fg('#E8DCC6'), lineHeight: lh(1.6),
            };
            const dxRoom = (
              <div style={S.panel}>
                <h2 style={S.h}>From the changing room</h2>
                {view.quotes.map((q, i) => <div key={i} style={card}>{q.quote}</div>)}
              </div>
            );
            const dxMood = (
              <div style={S.panel}>
                <h2 style={S.h}>Morale and supporters</h2>
                <div style={card}>{view.moraleLine}{view.trustLine ? ` ${view.trustLine}` : ''}</div>
                <div style={card}>{view.parentLine}</div>
              </div>
            );
            const dxPlayed = (
              <div style={S.panel}>
                <h2 style={S.h}>Everyone who played</h2>
                <PlayedTable view={view} S={S} />
              </div>
            );
            return (
              <Steps key={`${view.seasonNo}:${view.week}:${view.live ? 'live' : ''}`} S={S} steps={[
                { id: 'result', title: 'The result', body: resultPart },
                (oppPart || theirPart) && { id: 'awards', title: 'Awards', body: <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{oppPart}{theirPart}</div> },
                { id: 'room', title: 'Changing room', body: dxRoom },
                { id: 'mood', title: 'Morale and supporters', body: dxMood },
                numbersPart && { id: 'numbers', title: 'Match numbers', body: numbersPart },
                { id: 'played', title: 'Everyone who played', body: dxPlayed },
                { id: 'vote', title: 'Coach’s Player of the Match', body: votePart || pastPart },
              ]} />
            );
          })() : (
            <div style={S.panel}>
              <h2 style={S.h}>The week in review</h2>
              <p style={{ fontSize: fs(12), color: fg('#8A7758'), lineHeight: lh(1.5) }}>
                Once a match has finished, the round-up appears here: how it went, what the
                players made of it, and whether the supporters are still speaking to you.
              </p>
            </div>
          )}
          </>);
        })()}

        {/* ============ SEASON REVIEW ============ */}
        {tab === 'season' && (() => {
          /* The season's panels, each built once. Classic mode shows them on
             one page; dyslexia mode, at the end of a season, a step at a
             time, with one award to a step so each one lands. */
          const summaryPart = seasonReport && (
                  <div style={{ ...S.panel, border: `1px solid ${bd('#6B5325')}` }}>
                    {/* Division champions: the squad lifts the trophy, in the club's own kit. */}
                    {seasonReport.awards.position === 1 && (
                      <KitScene scene="league-title" kit={kitDesignOf(you)} maxWidth={640}
                                alt={`${you.name}, division champions, lift the trophy in their own kit.`}
                                style={{ margin: '0 auto 12px', borderRadius: 4 }} />
                    )}
                    <h2 style={{ ...S.h, color: fg('#E3C98A') }}>
                      {seasonReport.report.levelChange
                        ? (seasonReport.report.playerMove.action === 'PROMOTE' ? `Up to the ${seasonReport.report.level.label}` : `Down to the ${seasonReport.report.level.label}`)
                        : 'Season complete'}
                    </h2>
                    <div style={{ fontSize: fs(14), color: fg('#F5E9D4'), marginBottom: 6 }}>
                      Finished {seasonReport.awards.position}
                      {seasonReport.awards.position === 1 ? 'st' : seasonReport.awards.position === 2 ? 'nd'
                        : seasonReport.awards.position === 3 ? 'rd' : 'th'} of {league.clubs.length}
                    </div>
                    {(() => {
                      const mv = seasonReport.report.playerMove;
                      const tone = mv.action === 'PROMOTE' ? ac('#9FD8A8')
                                 : mv.action === 'RELEGATE' ? ac('#E5A99B') : ac('#C4B49A');
                      const text = mv.action === 'PROMOTE' ? (seasonReport.report.levelChange ? 'Promoted, and up a level.' : 'Promoted.')
                                 : mv.action === 'RELEGATE' ? (seasonReport.report.levelChange ? 'Relegated, and down a level.' : 'Relegated.')
                                 : 'Staying in the same division.';
                      return (
                        <div style={{ fontSize: fs(12), color: ac(tone), lineHeight: lh(1.5), marginBottom: 8 }}>
                          {text}
                        </div>
                      );
                    })()}
                    <div style={{ fontSize: fs(12), color: fg('#C4B49A'), lineHeight: lh(1.5) }}>
                      Next season: <strong style={{ color: fg('#F5E9D4') }}>{you.name}</strong> in{' '}
                      <strong style={{ color: fg('#E3C98A') }}>{divisionName(league.tier, league.division)}</strong>
                    </div>
                    {seasonReport.awards.managerOfSeason && (
                      <div style={{ marginTop: 10, padding: '8px 10px', borderRadius: 5,
                                    background: bg('#2A2A18'), border: `1px solid ${bd('#6B6325')}`, fontSize: fs(12), color: fg('#E3D98A') }}>
                        <AwardPicture name="coach-of-the-season" maxWidth={560}
                                      alt="The Coach of the Season trophy and certificate, on a table at the side of the court."
                                      style={{ margin: '0 auto 8px', borderRadius: 4 }} />
                        {AWARDS.MANAGER_OF_SEASON.name} — you won the division.
                      </div>
                    )}
                  </div>
          );
          const newOppPart = seasonReport && (seasonReport.report.newOpposition && (
                    <div style={{ ...S.panel, border: `1px solid ${bd('#3A5068')}` }}>
                      <h2 style={{ ...S.h, color: fg('#A8C0D8') }}>
                        {seasonReport.report.levelChange ? 'A new league' : 'New faces in the division'}
                      </h2>
                      <p style={{ fontSize: fs(11), color: fg('#8A7758'), margin: '0 0 9px', lineHeight: lh(1.5) }}>
                        {seasonReport.report.levelChange
                          ? `You are now playing ${seasonReport.report.newOpposition.poolLabel} opposition. The clubs you knew are in another league.`
                          : seasonReport.report.rivalMoves && seasonReport.report.rivalMoves.length
                            ? 'You stay in this division, but the table moves other clubs on.'
                            : 'Moving division means a different set of opponents.'}
                      </p>
                      {(seasonReport.report.rivalMoves || []).length > 0 && (
                        <div style={{ fontSize: fs(11), color: fg('#A8C0D8'), margin: '0 0 9px', lineHeight: lh(1.5) }}>
                          {seasonReport.report.rivalMoves.map((m, i) => (
                            <div key={i}>{m.outgoing} {m.action === 'PROMOTE' ? 'go up' : 'go down'}. {m.incoming} {m.action === 'PROMOTE' ? 'come down to replace them' : 'come up to replace them'}.</div>
                          ))}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        {seasonReport.report.newOpposition.newClubs.map((n, i) => (
                          <span key={i} style={{
                            fontSize: fs(11), padding: '4px 8px', borderRadius: 4,
                            background: bg('#1E2530'), border: `1px solid ${bd('#3A5068')}`, color: fg('#A8C0D8'),
                          }}>
                            {n}
                          </span>
                        ))}
                      </div>
                    </div>
                  ));
          const moneyPart = seasonReport && seasonReport.report.finance && (
            <SeasonAccounts f={seasonReport.report.finance} S={S} />
          );
          const retiredPart = seasonReport && ((seasonReport.report.retired || []).length > 0 && (
                    <div style={S.panel}>
                      <h2 style={S.h}>Retiring</h2>
                      {seasonReport.report.retired.map((r, i) => (
                        <div key={i} style={{ fontSize: fs(12), color: fg('#E8DCC6'), padding: '5px 0', borderBottom: `1px solid ${bd('#2C251C')}` }}>
                          <span style={{ color: ac(POSITIONS[r.pos]?.colour), fontWeight: 700, marginRight: 8 }}>{r.pos}</span>
                          {r.name} has retired from playing, at {r.age}.
                        </div>
                      ))}
                    </div>
                  ));
          const trustPart = seasonReport && (seasonReport.report.trustLines || []).length > 0 && (
                    <div style={S.panel}>
                      <h2 style={S.h}>On the way out</h2>
                      {seasonReport.report.trustLines.map((t, i) => (
                        <div key={i} style={{ fontSize: fs(12), color: fg('#E8DCC6'), lineHeight: lh(1.5), padding: '4px 0' }}>{t}</div>
                      ))}
                    </div>
          );
          const leavingPart = seasonReport && (seasonReport.report.turnover
                    && seasonReport.report.turnover.departures.length > 0 && (
                    <div style={{ ...S.panel, border: `1px solid ${bd('#7A4234')}` }}>
                      <h2 style={{ ...S.h, color: fg('#E5A99B') }}>Leaving the club</h2>
                      {seasonReport.report.turnover.departures.map((d, i) => (
                        <div key={i} style={{
                          padding: '9px 10px', marginBottom: 6, borderRadius: 5,
                          background: bg('#241A16'), border: `1px solid ${bd('#3E2A22')}`,
                        }}>
                          <div style={{ fontSize: fs(12), color: fg('#E8DCC6'), lineHeight: lh(1.5) }}>
                            {d.excuse}
                          </div>
                          <div style={{
                            marginTop: 6, paddingTop: 6, borderTop: `1px solid ${bd('#3A2A22')}`,
                            fontSize: fs(10.5), color: fg('#9A7768'), lineHeight: lh(1.45),
                          }}>
                            {d.steppingAway
                              ? 'Not unhappy: she has a lot on. She is welcome back any time.'
                              : d.reasons.length
                                ? `The real reason: ${d.reasons.map((r) => MORALE_REASONS[r].label.toLowerCase()).join(', ')}.`
                                : 'She had simply lost heart.'}
                          </div>
                        </div>
                      ))}
                      {seasonReport.report.turnover.arrivals.length === 0 && (
                        <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginTop: 10, lineHeight: lh(1.45) }}>
                          New players come along to the open trials at the start of next season.
                        </div>
                      )}
                      {seasonReport.report.turnover.arrivals.length > 0 && (
                        <>
                          <div style={{ fontSize: fs(9), letterSpacing: ls('1.2px'), color: fg('#7FA98A'),
                                        textTransform: tt('uppercase'), margin: '12px 0 6px' }}>
                            Joining
                          </div>
                          {seasonReport.report.turnover.arrivals.map((p) => (
                            <div key={p.id} style={{
                              display: 'flex', alignItems: 'baseline', gap: 8, padding: '5px 0',
                              borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11),
                            }}>
                              <span style={{ color: ac(prefColour(p)), fontWeight: 700, width: wd(26) }}>{prefLabel(p)}</span>
                              <span style={{ flex: 1, color: fg('#C4B49A') }}>{p.name}</span>
                              <span style={{ color: fg('#6B5B42') }}>age {p.age}</span>
                              <span style={{ color: fg('#6B5B42') }}>{heightWord(p).toLowerCase()}</span>
                            </div>
                          ))}
                          <p style={{ fontSize: fs(10.5), color: fg('#8A7758'), margin: '8px 0 0', lineHeight: lh(1.5) }}>
                            New players arrive a little behind the rest. What they become is up to you.
                          </p>
                        </>
                      )}
                    </div>
                  ));
          const historyPart = league.history && league.history.length > 0 && (
                <div style={{ ...S.panel, maxHeight: 260, overflowY: 'auto' }}>
                  <h2 style={S.h}>Your record</h2>
                  {[...league.history].reverse().map((h, i) => (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'baseline', gap: 8, padding: '6px 0',
                      borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11),
                    }}>
                      <span style={{ color: fg('#6B5B42'), width: wd(26) }}>S{h.seasonNo}</span>
                      <span style={{ color: fg('#8A7758'), width: wd(34) }}>{h.band}</span>
                      <span style={{ flex: 1, color: fg('#C4B49A') }}>{h.division}</span>
                      <span style={{ color: fg('#E8DCC6') }}>{h.position}
                        {h.position === 1 ? 'st' : h.position === 2 ? 'nd' : h.position === 3 ? 'rd' : 'th'}</span>
                      <span style={{
                        fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px'), width: wd(62), textAlign: 'right',
                        color: ac(h.action === 'PROMOTE' ? fg('#9FD8A8') : h.action === 'RELEGATE' ? fg('#E5A99B')
                             : h.action === 'GRADUATE' ? fg('#E3C98A') : fg('#6B5B42')),
                      }}>
                        {h.action === 'RETAIN' ? '' : h.action}
                      </span>
                    </div>
                  ))}
                </div>
              );
          const awardItems = (() => {
            if (!seasonReport) return [];
                    const a = seasonReport.awards;
                    const items = [];
                    if (a.champion) items.push({
                      k: AWARDS.TEAM_CHAMPIONS.name, who: a.champion.name,
                      detail: 'Division winners', mine: a.champion.isPlayer,
                    });
                    if (a.golden) items.push({
                      k: AWARDS.GOLDEN_HAND.name, who: a.golden.player.name,
                      detail: `${a.golden.value} goals · ${a.golden.club.name}`,
                      sub: AWARDS.GOLDEN_HAND.sub, mine: a.golden.club.isPlayer,
                    });
                    if (a.wall) items.push({
                      k: AWARDS.DEFENSIVE_WALL.name, who: a.wall.player.name,
                      detail: `${a.wall.value} interceptions · ${a.wall.club.name}`,
                      sub: AWARDS.DEFENSIVE_WALL.sub, mine: a.wall.club.isPlayer,
                    });
                    if (a.queen) items.push({
                      k: AWARDS.CENTRE_PASS_QUEEN.name, who: a.queen.player.name,
                      detail: `${a.queen.value} assists · ${a.queen.club.name}`,
                      sub: AWARDS.CENTRE_PASS_QUEEN.sub, mine: a.queen.club.isPlayer,
                    });
                    if (a.mostImproved) items.push({
                      k: AWARDS.MOST_IMPROVED.name, who: a.mostImproved.name,
                      detail: `${a.improvements} improvement${a.improvements === 1 ? '' : 's'} this season`,
                      mine: true,
                    });
                    if (a.countyCallUp) items.push({
                      k: AWARDS.COUNTY_CALL_UP.name, who: a.countyCallUp.name,
                      detail: 'Called up to the county squad',
                      sub: AWARDS.COUNTY_CALL_UP.sub, mine: true,
                    });
                    return items;
          })();
          const awardCard = (it, i) => (
                      <div key={i} style={{
                        padding: '8px 10px', marginBottom: 5, borderRadius: 5,
                        background: it.mine ? bg('#2A2318') : bg('#1E1811'),
                        border: `1px solid ${it.mine ? bd('#6B5325') : bd('#2C251C')}`,
                      }}>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), textTransform: tt('uppercase'),
                                      color: it.mine ? fg('#E3C98A') : fg('#7A6849'), marginBottom: 2 }}>
                          {it.k}
                        </div>
                        <div style={{ fontSize: fs(13), color: fg('#F5E9D4') }}>{it.who}</div>
                        <div style={{ fontSize: fs(10.5), color: fg('#8A7758'), lineHeight: lh(1.4) }}>{it.detail}</div>
                      </div>
                    );
          const nextSeasonBtn = (
                  <button onClick={continueToNextSeason}
                          style={{ ...S.btn(true), width: '100%', padding: '11px 14px', fontSize: fs(13), marginTop: 8 }}>
                    {up("ON TO NEXT SEASON →")}
                  </button>
          );
          /* THE DEVELOPMENT GROUP'S SEASON: each girl's honours and
             progress. At the end of a season, from the copy
             kept with the awards; before then, from the season so far. */
          const devSeason = (seasonReport && seasonReport.awards && seasonReport.awards.development)
            || (league.squads ? {
              players: (you.development || []).map((p) => {
                const h = (you.devHonours || {})[p.id] || {};
                return { id: p.id, name: p.name, pos: preferredPos(p), age: p.age ?? 12, picks: h.session || 0,
                         improvements: (you.dev[p.id] && you.dev[p.id].seasonImprovements) || 0 };
              }),
            } : null);
          const devPart = devSeason && (() => {
            const { players } = devSeason;
            const top = (k) => [...players].filter((r) => (r[k] || 0) > 0).sort((a, b) => b[k] - a[k])[0];
            const picked = top('picks'), improver = top('improvements');
            const line = { fontSize: fs(11.5), color: fg('#C4B49A'), lineHeight: lh(1.55), margin: '0 0 4px' };
            const who = (r, what) => <><strong style={{ color: fg('#F5E9D4') }}>{r.name}</strong> {what}</>;
            const rows = [...players].sort((a, b) => (b.picks || 0) - (a.picks || 0) || (b.improvements || 0) - (a.improvements || 0));
            return (
              <div style={S.panel}>
                <h2 style={S.h}>Reserves</h2>
                {!players.length ? (
                  <p style={{ fontSize: fs(11), color: fg('#8A7758') }}>Nobody in the reserves this season.</p>
                ) : (
                  <>
                    <p style={line}>
                      {players.length} player{players.length === 1 ? '' : 's'} in the group.
                    </p>
                    {picked && <p style={line}>{who(picked, `was the pick of the weekly game ${picked.picks === 1 ? 'once' : `${picked.picks} times`}, more than anyone.`)}</p>}
                    {improver && <p style={line}>{who(improver, 'came on the most in training this season.')}</p>}
                    <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
                      <thead>
                        <tr style={{ color: fg('#7A6849'), fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px') }}>
                          <th style={{ textAlign: 'left', padding: '4px 3px' }}>Player</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Pick of the week' : 'Pick'}</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Improvements' : 'Impr'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.id} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                            <td style={{ padding: '5px 3px', color: fg('#E8DCC6'), whiteSpace: 'nowrap' }}>
                              {r.name} <span style={{ color: fg('#6B5B42'), fontSize: fs(9) }}>{r.pos} · {r.age}</span>
                            </td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: r.picks ? fg('#C4B49A') : fg('#5C4E3A') }}>{r.picks || 0}</td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: r.improvements ? fg('#C9E08A') : fg('#5C4E3A') }}>{r.improvements || 0}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table></div>
                  </>
                )}
              </div>
            );
          })();
          const statsPart = (
              <div style={{ ...S.panel, maxHeight: 340, overflowY: 'auto' }}>
                <h2 style={S.h}>Squad statistics</h2>
                {(() => {
                  /* At the end of a season the live numbers have already been
                     cleared for the new one, so the review shows the copy kept
                     with the awards. */
                  const kept = seasonReport && seasonReport.awards && seasonReport.awards.squadStats;
                  const rows = (kept
                    ? kept.map((r) => ({ id: r.id, name: r.name, pos: r.pos, age: r.age ?? 12, s: r }))
                    : squad
                      .map((p) => ({ id: p.id, name: p.name, pos: preferredPos(p), age: p.age ?? 12, s: (you.seasonStats && you.seasonStats[p.id]) || null }))
                      .filter((r) => r.s && r.s.matches > 0))
                    .sort((a, b) => (b.s.goals + b.s.assists + b.s.intercepts) - (a.s.goals + a.s.assists + a.s.intercepts));
                  if (!rows.length) {
                    return <p style={{ fontSize: fs(11), color: fg('#8A7758') }}>No matches played yet this season.</p>;
                  }
                  return (
                    <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
                      <thead>
                        <tr style={{ color: fg('#7A6849'), fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px') }}>
                          <th style={{ textAlign: 'left', padding: '4px 3px' }}>Player</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>Age</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Goals' : 'Gls'}</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Assists' : 'Ast'}</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Intercepts' : 'Int'}</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Rebounds' : 'Reb'}</th>
                          <th style={{ textAlign: 'right', padding: '4px 3px' }}>{dyslexic() ? 'Matches' : 'Mch'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map(({ id, name, pos, age, s }) => (
                          <tr key={id} style={{ borderTop: `1px solid ${bd('#2C251C')}` }}>
                            <td style={{ padding: '5px 3px', color: fg('#E8DCC6'), whiteSpace: 'nowrap' }}>
                              {name} <span style={{ color: fg('#6B5B42'), fontSize: fs(9) }}>{pos}</span>
                            </td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: fg('#8A7758') }}>{age}</td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: s.goals ? fg('#C9E08A') : fg('#5C4E3A') }}>{s.goals}</td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: s.assists ? fg('#8FC7E8') : fg('#5C4E3A') }}>{s.assists}</td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: s.intercepts ? fg('#E8C87A') : fg('#5C4E3A') }}>{s.intercepts}</td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: fg('#8A7758') }}>{s.rebounds}</td>
                            <td style={{ padding: '5px 3px', textAlign: 'right', color: fg('#8A7758') }}>{s.matches}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table></div>
                  );
                })()}
              </div>
          );
          if (dyslexic() && seasonReport) {
            return (
              <Steps key={league.seasonNo} S={S} finish={nextSeasonBtn} steps={[
                { id: 'summary', title: 'How it went', body: summaryPart },
                newOppPart && { id: 'new', title: seasonReport.report.levelChange ? 'A new league' : 'New faces', body: newOppPart },
                moneyPart && { id: 'finances', title: 'The accounts', body: moneyPart },
                retiredPart && { id: 'retired', title: 'Retiring', body: retiredPart },
                trustPart && { id: 'way-out', title: 'On the way out', body: trustPart },
                leavingPart && { id: 'leaving', title: 'Leaving the club', body: leavingPart },
                ...awardItems.map((it, i) => ({ id: `award${i}`, title: it.k, body: (
                  <div style={{ ...S.panel, borderLeft: `5px solid ${it.mine ? bd('#C08A3E') : bd('#4A3F30')}` }}>
                    <h2 style={S.h}>{it.k}</h2>
                    {it.sub && <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginBottom: 10 }}>{it.sub}</div>}
                    <div style={{ fontSize: fs(22), fontWeight: 700, color: fg('#F5E9D4'), marginBottom: 4 }}>{it.who}</div>
                    <div style={{ fontSize: fs(12), color: fg('#C4B49A') }}>{it.detail}</div>
                    {it.mine && <div style={{ fontSize: fs(12), color: ac('#C9A34E'), fontWeight: 700, marginTop: 10 }}>★ One of yours</div>}
                  </div>
                ) })),
                { id: 'stats', title: 'Squad statistics', body: statsPart },
                devPart && { id: 'development', title: 'Reserves', body: devPart },
                historyPart && { id: 'history', title: 'Your record', body: historyPart },
              ]} />
            );
          }
          return (
          <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(280px, 1fr) minmax(260px, 1fr)'), gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {seasonReport ? (
                <>
                  {summaryPart}

                  {newOppPart}

                  {moneyPart}

                  {retiredPart}

                  {trustPart}

                  {leavingPart}


                  {devPart}
                </>
              ) : (
                <div style={S.panel}>
                  <h2 style={S.h}>Season</h2>
                  <p style={{ fontSize: fs(12), color: fg('#8A7758'), lineHeight: lh(1.5) }}>
                    Play through to the end of the season and the review will appear here: where you
                    finished, who won what, and whether the team goes up or down.
                  </p>
                  <div style={{ marginTop: 10, fontSize: fs(12), color: fg('#C4B49A'), lineHeight: lh(1.6) }}>
                    Currently <strong style={{ color: fg('#F5E9D4') }}>{you.name}</strong> in{' '}
                    <strong style={{ color: fg('#E3C98A') }}>{divisionName(league.tier, league.division)}</strong>,
                    season {league.bandSeason || 1} in the {levelForTier(league.tier).label}.
                  </div>
                  <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginTop: 8, lineHeight: lh(1.5) }}>
                    {levelForTier(league.tier).note}
                  </div>
                </div>
              )}

              {!seasonReport && devPart}

              {historyPart}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {seasonReport && (
                <div style={S.panel}>
                  <h2 style={S.h}>Awards</h2>
                  {awardItems.map(awardCard)}
                  {nextSeasonBtn}
                </div>
              )}

              {statsPart}
            </div>
          </div>
          );
        })()}

        {/* ============ YOUR RECORD ============ */}
        {tab === 'record' && (() => {
          const hist = league.history || [];
          const live = league.coaching || { matches: [], months: [] };
          /* THIS SCREEN REPORTS, IT DOES NOT EXPLAIN. Results, records and
             honours only: no expectation figures, no verdicts on the coaching,
             nothing about how the game decides anything. The over-expectation
             measure still runs underneath, because Coach of the Month is
             awarded on it, but it is never shown. */
          const seasons = hist.filter((h) => h.coaching);
          const tot = seasons.reduce((a, h) => ({
            w: a.w + h.coaching.won, d: a.d + h.coaching.drawn, l: a.l + h.coaching.lost,
            gf: a.gf + h.coaching.gf, ga: a.ga + h.coaching.ga,
          }), { w: 0, d: 0, l: 0, gf: 0, ga: 0 });
          const now = you.record || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0 };
          const career = { w: tot.w + now.w, d: tot.d + now.d, l: tot.l + now.l, gf: tot.gf + now.gf, ga: tot.ga + now.ga };
          const careerP = career.w + career.d + career.l;
          const tableNow = leagueTable(league);
          const posNow = tableNow.findIndex((c) => c.isPlayer) + 1;
          /* Each Coach of the Month block's results, read from the matches. */
          const monthResults = live.months.map((mm) => {
            const block = live.matches.slice((mm.monthNo - 1) * MONTH_LENGTH, mm.monthNo * MONTH_LENGTH);
            return {
              ...mm,
              w: block.filter((x) => x.gf > x.ga).length,
              d: block.filter((x) => x.gf === x.ga).length,
              l: block.filter((x) => x.gf < x.ga).length,
              gf: block.reduce((a, x) => a + x.gf, 0),
              ga: block.reduce((a, x) => a + x.ga, 0),
            };
          });
          /* County honours are named in a season's honours list when it has
             one, so the unnamed badge is only shown for older seasons. */
          const allTrophies = hist.flatMap((h) => (h.trophies || [])
            .filter((t) => !(t === 'COUNTY_CALL_UP' && (h.honours || []).some((x) => x.key === t)))
            .map((t) => ({ t, season: h.seasonNo })));
          const allHonours = hist.flatMap((h) => (h.honours || []).map((x) => ({ ...x, season: h.seasonNo })));
          const rec = league.clubRecords || null;
          const inSquad = new Set(squad.map((p) => p.id));
          const ordinal = (n) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
          const bestFinish = hist.length
            ? [...hist].sort((a, b) => a.position - b.position || b.seasonNo - a.seasonNo)[0] : null;
          const monthsWon = hist.reduce((a, h) => a + (h.coaching ? h.coaching.monthsWon : 0), 0)
            + live.months.filter((mm) => mm.earned).length;

          return (
            <div style={{ display: 'grid', gridTemplateColumns: cols('minmax(300px, 1.3fr) minmax(260px, 1fr)'), gap: 12 }}>
              {/* IN THE PAPERS: every cutting the club has made, newest first. */}
              <div style={{ ...S.panel, gridColumn: '1 / -1', minWidth: 0 }}>
                <h2 style={S.h}>In the papers</h2>
                {(league.press || []).length === 0 ? (
                  <div style={{ fontSize: fs(11), color: fg('#7A6849'), lineHeight: lh(1.5) }}>
                    Nothing yet. Big wins, shocks, records and titles make the papers. The bigger the moment, the bigger the paper.
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: fs(11), color: fg('#8A7758'), marginBottom: 8 }}>Tap a paper to read it.</div>
                    <PressStrip cuttings={league.press} kit={kitDesignOf(you)} kitsOf={pressKitsOf} onOpen={setPaper} />
                  </>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>

                <div style={S.panel}>
                  <h2 style={S.h}>Manager record</h2>
                  {careerP === 0 ? (
                    <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic') }}>No matches played yet.</div>
                  ) : (() => {
                    const cell = (label, value) => (
                      <div key={label} style={{ minWidth: 64 }}>
                        <div style={{ fontSize: fs(9), color: fg('#7A6849'), letterSpacing: ls('1px'), textTransform: tt('uppercase') }}>{label}</div>
                        <div style={{ font: ft('800 18px ui-sans-serif'), color: fg('#E8DCC6'), marginTop: 2 }}>{value}</div>
                      </div>
                    );
                    return (
                      <>
                        <div style={{ fontSize: fs(10), color: fg('#8A7758'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginBottom: 6 }}>
                          Career · {seasons.length} {seasons.length === 1 ? 'season' : 'seasons'} completed
                        </div>
                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 14 }}>
                          {cell('Played', careerP)}
                          {cell('Won', career.w)}
                          {cell('Drawn', career.d)}
                          {cell('Lost', career.l)}
                          {cell('Win %', `${Math.round((100 * career.w) / careerP)}%`)}
                          {cell('Goals', `${career.gf}–${career.ga}`)}
                        </div>
                        <div style={{ fontSize: fs(10), color: fg('#8A7758'), letterSpacing: ls('1px'), textTransform: tt('uppercase'), marginBottom: 6 }}>
                          This season · {divisionName(league.tier, league.division)}
                        </div>
                        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                          {cell('Played', now.w + now.d + now.l)}
                          {cell('Won', now.w)}
                          {cell('Drawn', now.d)}
                          {cell('Lost', now.l)}
                          {cell('Goals', `${now.gf}–${now.ga}`)}
                          {cell('Position', posNow ? ordinal(posNow) : '—')}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div style={S.panel}>
                  <h2 style={S.h}>Every season</h2>
                  {hist.length === 0 ? (
                    <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic') }}>
                      No seasons completed yet.
                    </div>
                  ) : [...hist].reverse().map((h, i) => (
                    <div key={i} style={{ padding: '6px 0', borderBottom: `1px solid ${bd('#2C251C')}` }}>
                    <div style={{
                      display: 'flex', alignItems: 'baseline', gap: 8, fontSize: fs(11),
                    }}>
                      <span style={{ color: fg('#6B5B42'), width: wd(26) }}>S{h.seasonNo}</span>
                      <span style={{ color: fg('#8A7758'), width: wd(40) }}>{h.band}</span>
                      <span style={{ flex: 1, color: fg('#C4B49A') }}>{h.division}</span>
                      {h.coaching && (
                        <>
                          <span style={{ color: fg('#9A8B6E'), width: wd(70) }}>{h.coaching.won}W {h.coaching.drawn}D {h.coaching.lost}L</span>
                          <span style={{ color: fg('#7A6849'), width: wd(54) }}>{h.coaching.gf}–{h.coaching.ga}</span>
                        </>
                      )}
                      <span style={{ color: fg('#E8DCC6'), width: wd(34), textAlign: 'right' }}>
                        {h.position}{h.position === 1 ? 'st' : h.position === 2 ? 'nd' : h.position === 3 ? 'rd' : 'th'}
                      </span>
                      <span style={{
                        fontSize: fs(9), textTransform: tt('uppercase'), letterSpacing: ls('0.6px'),
                        width: wd(62), textAlign: 'right',
                        color: ac(h.action === 'PROMOTE' ? fg('#9FD8A8') : h.action === 'RELEGATE' ? fg('#E5A99B')
                             : h.action === 'GRADUATE' ? fg('#E3C98A') : fg('#6B5B42')),
                      }}>
                        {{ PROMOTE: 'Promoted', RELEGATE: 'Relegated', GRADUATE: 'Moved up' }[h.action] || '—'}
                      </span>
                    </div>
                    {(h.topScorer || (h.honours && h.honours.length > 0)) && (
                      <div style={{ fontSize: fs(10), color: fg('#7A6849'), marginTop: 2, paddingLeft: 34, lineHeight: lh(1.4) }}>
                        {h.topScorer && <>Top scorer {h.topScorer.name} ({h.topScorer.goals})</>}
                        {h.honours && h.honours.length > 0 && (
                          <span style={{ color: fg('#B39B5E') }}>
                            {h.topScorer ? ' · ' : ''}{h.honours.map((x) => AWARDS[x.key]?.name).filter(Boolean).join(', ')}
                          </span>
                        )}
                      </div>
                    )}
                    </div>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={S.panel}>
                  <h2 style={S.h}>Trophy cabinet</h2>
                  {allTrophies.length === 0 && allHonours.length === 0 && monthsWon === 0 ? (
                    <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic'), lineHeight: lh(1.5) }}>
                      No trophies yet.
                    </div>
                  ) : (
                    <>
                      {monthsWon > 0 && (
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px',
                          marginBottom: 6, borderRadius: 5,
                          background: bg('#2E2416'), border: `1px solid ${bd('#6B5325')}`,
                        }}>
                          <span style={{ fontSize: fs(18) }}>🏅</span>
                          <div>
                            <div style={{ fontSize: fs(12), color: fg('#E3C98A'), fontWeight: 700 }}>
                              Coach of the Month × {monthsWon}
                            </div>
                            <div style={{ fontSize: fs(10), color: fg('#8A7758') }}>
                              {[...hist.flatMap((h) => h.coaching && h.coaching.monthsWon ? [`Season ${h.seasonNo} × ${h.coaching.monthsWon}`] : []),
                                ...(live.months.some((mm) => mm.earned) ? [`Season ${league.seasonNo} × ${live.months.filter((mm) => mm.earned).length}`] : [])].join(' · ')}
                            </div>
                          </div>
                        </div>
                      )}
                      {allTrophies.map((tr, i) => {
                        const a = AWARDS[tr.t];
                        if (!a) return null;
                        return (
                          <div key={i} style={{
                            display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px',
                            marginBottom: 6, borderRadius: 5,
                            background: bg('#251E16'), border: `1px solid ${bd('#3A3226')}`,
                          }}>
                            <span style={{ fontSize: fs(18) }}>
                              {tr.t === 'TEAM_CHAMPIONS' ? '🏆' : tr.t === 'TEAM_PROMOTION' ? '⬆️' : '⭐'}
                            </span>
                            <div>
                              <div style={{ fontSize: fs(12), color: fg('#E8DCC6'), fontWeight: 700 }}>{a.name}</div>
                              <div style={{ fontSize: fs(10), color: fg('#8A7758') }}>
                                Season {tr.season}{a.sub ? ` · ${a.sub}` : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {allHonours.map((x, i) => {
                        const a = AWARDS[x.key];
                        if (!a) return null;
                        const icon = { GOLDEN_HAND: '🥇', DEFENSIVE_WALL: '🛡️', CENTRE_PASS_QUEEN: '👑',
                          MOST_IMPROVED: '📈', COUNTY_CALL_UP: '⭐' }[x.key] || '🏅';
                        const unit = { GOLDEN_HAND: 'goals', DEFENSIVE_WALL: 'interceptions', CENTRE_PASS_QUEEN: 'assists' }[x.key];
                        return (
                          <div key={`h${i}`} style={{
                            display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px',
                            marginBottom: 6, borderRadius: 5,
                            background: bg('#251E16'), border: `1px solid ${bd('#3A3226')}`,
                          }}>
                            <span style={{ fontSize: fs(18) }}>{icon}</span>
                            <div>
                              <div style={{ fontSize: fs(12), color: fg('#E8DCC6'), fontWeight: 700 }}>
                                {a.name} <span style={{ fontWeight: 400, color: fg('#C4B49A') }}>— {x.player}{x.pos ? ` (${x.pos})` : ''}</span>
                              </div>
                              <div style={{ fontSize: fs(10), color: fg('#8A7758') }}>
                                Season {x.season}{a.sub ? ` · ${a.sub}` : ''}{unit && x.value ? ` · ${x.value} ${unit}` : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>

                <div style={S.panel}>
                  <h2 style={S.h}>Club records</h2>
                  {!rec || rec.matches === 0 ? (
                    <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic') }}>
                      No matches played yet.
                    </div>
                  ) : (() => {
                    const ppom = leaders(rec, 'ppom', 1)[0];
                    const cpom = leaders(rec, 'cpom', 1)[0];
                    const when = (r) => (dyslexic() ? `Season ${r.seasonNo}, week ${r.week}` : `S${r.seasonNo} wk ${r.week}`);
                    const items = [
                      rec.biggestWin && ['Biggest win', `${rec.biggestWin.us}–${rec.biggestWin.them} v ${rec.biggestWin.opponent}`, when(rec.biggestWin)],
                      rec.heaviestDefeat && ['Heaviest defeat', `${rec.heaviestDefeat.us}–${rec.heaviestDefeat.them} v ${rec.heaviestDefeat.opponent}`, when(rec.heaviestDefeat)],
                      rec.highestScore && ['Most goals in a match', `${rec.highestScore.us} v ${rec.highestScore.opponent}`, when(rec.highestScore)],
                      rec.bestWinRun && ['Longest winning run', `${rec.bestWinRun.n} ${rec.bestWinRun.n === 1 ? 'match' : 'matches'}`, rec.winRun >= rec.bestWinRun.n ? 'still going' : `ended S${rec.bestWinRun.seasonNo}`],
                      rec.bestUnbeatenRun && ['Longest unbeaten run', `${rec.bestUnbeatenRun.n} ${rec.bestUnbeatenRun.n === 1 ? 'match' : 'matches'}`, rec.unbeatenRun >= rec.bestUnbeatenRun.n ? 'still going' : `ended S${rec.bestUnbeatenRun.seasonNo}`],
                      bestFinish && ['Best finish', `${ordinal(bestFinish.position)} in ${bestFinish.division}`, `S${bestFinish.seasonNo}`],
                      ppom && ['Most Players’ Player of the Match', `${ppom.name} × ${ppom.ppom}`, inSquad.has(ppom.id) ? '' : 'left the club'],
                      cpom && ['Most Coach’s Player of the Match', `${cpom.name} × ${cpom.cpom}`, inSquad.has(cpom.id) ? '' : 'left the club'],
                    ].filter(Boolean);
                    return items.map(([label, value, note]) => (
                      <div key={label} style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '5px 0', borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11) }}>
                        <span style={{ color: fg('#8A7758'), width: 132 }}>{label}</span>
                        <span style={{ color: fg('#E8DCC6'), flex: 1 }}>{value}</span>
                        <span style={{ color: fg('#6B5B42'), fontSize: fs(10) }}>{note}</span>
                      </div>
                    ));
                  })()}
                </div>

                <div style={S.panel}>
                  <h2 style={S.h}>All-time leaders</h2>
                  {!rec || rec.matches === 0 ? (
                    <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic') }}>
                      No matches played yet.
                    </div>
                  ) : [
                    ['goals', 'Goals', 5],
                    ['intercepts', 'Intercepts', 3],
                    ['assists', 'Goal assists', 3],
                    ['matches', 'Appearances', 3],
                  ].map(([key, title, n]) => {
                    const list = leaders(rec, key, n);
                    if (!list.length) return null;
                    return (
                      <div key={key} style={{ marginBottom: 9 }}>
                        <div style={{ fontSize: fs(9), letterSpacing: ls('1px'), textTransform: tt('uppercase'), color: fg('#C08A3E'), marginBottom: 3 }}>{title}</div>
                        {list.map((p, i) => (
                          <div key={p.id} style={{ display: 'flex', gap: 7, fontSize: fs(11), padding: '2px 0' }}>
                            <span style={{ color: fg('#6B5B42'), width: wd(14) }}>{i + 1}</span>
                            <span style={{ color: inSquad.has(p.id) ? fg('#E8DCC6') : fg('#8A7758'), flex: 1 }}>
                              {p.name}{inSquad.has(p.id) ? '' : ' (left)'}
                            </span>
                            {key === 'goals' && p.shots > 0 && (
                              <span style={{ color: fg('#7A6849'), fontSize: fs(10) }}>{pct(p.goals, p.shots)}</span>
                            )}
                            <span style={{ color: fg('#E3C98A'), width: wd(34), textAlign: 'right', fontWeight: 700 }}>{p[key]}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>

                <div style={S.panel}>
                  <h2 style={S.h}>Coach of the Month</h2>
                  {monthResults.length === 0 ? (
                    <div style={{ fontSize: fs(11), color: fg('#7A6849'), fontStyle: fst('italic') }}>
                      First award after {MONTH_LENGTH} matches.
                    </div>
                  ) : monthResults.map((mm, i) => (
                    <div key={i} style={{
                      display: 'flex', alignItems: 'center', gap: 8,
                      padding: '6px 0', borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11),
                    }}>
                      <span style={{ color: fg('#6B5B42'), width: wd(56) }}>Month {mm.monthNo}</span>
                      <span style={{ color: fg('#9A8B6E'), width: wd(70) }}>{mm.w}W {mm.d}D {mm.l}L</span>
                      <span style={{ color: fg('#7A6849'), flex: 1 }}>{mm.gf}–{mm.ga}</span>
                      <span style={{ fontSize: fs(11), color: mm.earned ? fg('#E3C98A') : fg('#6B5B42') }}>
                        {mm.earned ? '🏅 Awarded' : 'Not awarded'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })()}

        {/* ============ LEAGUE ============ */}
        {tab === 'league' && (
          <div style={{ display: 'grid', gridTemplateColumns: dyslexic() ? 'minmax(0, 1fr)' : cols('minmax(280px, 1.2fr) minmax(240px, 1fr)'), gap: 12, ...(dyslexic() ? { maxWidth: 860 } : {}) }}>
            <div style={S.panel}>
              <h2 style={S.h}>{divisionName(league.tier, league.division)}</h2>
              <div className="nm-scroll-x"><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: fs(11) }}>
                <thead>
                  <tr style={{ color: fg('#7A6849'), fontSize: fs(9), letterSpacing: ls('0.8px'), textTransform: tt('uppercase') }}>
                    <th style={{ textAlign: 'left', padding: '5px 3px' }}>Club</th>
                    {/* Dyslexia mode names the columns in full. */}
                    {['P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts'].map((h, k) => (
                      <th key={h} style={{ textAlign: 'right', padding: '5px 3px' }}>
                        {dyslexic() ? ['Played', 'Won', 'Drawn', 'Lost', 'Goals for', 'Goals against', 'Difference', 'Points'][k] : h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {leagueTable(league).map((c, i) => (
                    <tr key={c.id} style={{
                      borderTop: `1px solid ${bd('#2C251C')}`,
                      background: c.isPlayer ? bg('#2A2318') : 'transparent',
                    }}>
                      <td style={{ padding: '6px 3px', color: c.isPlayer ? fg('#F5E9D4') : fg('#C4B49A'), fontWeight: c.isPlayer ? 700 : 400,
                                   /* Dyslexia mode: your club is marked by a bar as well as colour. */
                                   ...(dyslexic() && c.isPlayer ? { borderLeft: `5px solid ${bd('#C08A3E')}`, paddingLeft: 8 } : {}) }}>
                        <span style={{ color: fg('#6B5B42'), marginRight: 6 }}>{i + 1}</span>
                        {c.name}
                      </td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.p}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.w}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.d}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.l}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.gf}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.ga}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#8A7758') }}>{c.record.gf - c.record.ga}</td>
                      <td style={{ padding: '6px 3px', textAlign: 'right', color: fg('#E3C98A'), fontWeight: 700 }}>{c.record.pts}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {seasonOver && league.awards && (
                <div style={{ ...S.panel, border: `1px solid ${bd('#6B5325')}` }}>
                  <h2 style={{ ...S.h, color: fg('#E3C98A') }}>Season complete</h2>
                  <div style={{ fontSize: fs(13), color: fg('#F5E9D4'), marginBottom: 8 }}>
                    Champions: {league.awards.champion.name}
                  </div>
                  {league.awards.mostImproved && (
                    <div style={{ fontSize: fs(12), color: fg('#C4B49A'), lineHeight: lh(1.5) }}>
                      Most improved at {you.team.name}: <strong style={{ color: fg('#9FD8A8') }}>{league.awards.mostImproved.name}</strong>
                      {' '}with {league.awards.improvements} recorded improvement{league.awards.improvements === 1 ? '' : 's'}.
                    </div>
                  )}
                </div>
              )}

              <div style={S.panel}>
                <h2 style={S.h}>This week</h2>
                {(() => {
                  const wk = league.fixtures.find((f) => f.week === league.week);
                  if (!wk) return <p style={{ fontSize: fs(11), color: fg('#8A7758') }}>Season finished.</p>;
                  return wk.pairs.map((p, i) => {
                    const h = clubById(league, p.home), a = clubById(league, p.away);
                    const mine = p.home === you.id || p.away === you.id;
                    return (
                      <div key={i} style={{
                        display: 'flex', alignItems: 'center', gap: 7, padding: '6px 0',
                        borderBottom: `1px solid ${bd('#2C251C')}`, fontSize: fs(11),
                        color: mine ? fg('#E8DCC6') : fg('#8A7758'), fontWeight: mine ? 600 : 400,
                      }}>
                        <span style={{ flex: 1, textAlign: 'right' }}>{h.name}</span>
                        <span style={{ color: fg('#5C4E3A') }}>v</span>
                        <span style={{ flex: 1 }}>{a.name}</span>
                      </div>
                    );
                  });
                })()}
              </div>

              <div style={{ ...S.panel, maxHeight: 260, overflowY: 'auto' }}>
                <h2 style={S.h}>Recent results</h2>
                {[...league.results].reverse().slice(0, 14).map((r, i) => {
                  const h = clubById(league, r.homeId), a = clubById(league, r.awayId);
                  const mine = r.homeId === you.id || r.awayId === you.id;
                  return (
                    <div key={i} style={{
                      display: 'flex', gap: 6, padding: '4px 0', fontSize: fs(10),
                      borderBottom: `1px solid ${bd('#2A241C')}`,
                      color: mine ? fg('#E8DCC6') : fg('#7A6849'),
                    }}>
                      <span style={{ color: fg('#5C4E3A'), ...(dyslexic() ? { width: 72, flexShrink: 0 } : { width: wd(24) }) }}>{dyslexic() ? `Week ${r.week}` : `W${r.week}`}</span>
                      <span style={{ flex: 1, textAlign: 'right' }}>{h.name}</span>
                      <span style={{ color: fg('#C9A34E'), fontWeight: 700 }}>{r.score.home}–{r.score.away}</span>
                      <span style={{ flex: 1 }}>{a.name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
    </ClubCtx.Provider>
  );
}
