import { applyLineup, centrePass, changeTactics, circleMoment, createMatch, snapshot, tick, TICK } from './engine.js';

let match = null;
let timer = null;
let speed = 8;
let slowCircle = true;
let accumulator = 0;
let last = 0;
let lastState = 0;
let lastFrame = 0;

function cloneableMatch(m) {
  if (!m) return null;
  const { rng, meanUnderstandingFn, ...state } = m;
  return state;
}

function emitState(kind = 'state') {
  if (!match) return;
  postMessage({ type: kind, match: cloneableMatch(match) });
}

function stopLoop() {
  if (timer !== null) clearInterval(timer);
  timer = null;
  last = 0;
  accumulator = 0;
}

/* Anything that goes wrong in here is reported to the page, which shows it,
   rather than leaving the court standing still with no word of why. */
function report(e) {
  stopLoop();
  postMessage({ type: 'error', message: String((e && e.message) || e), stack: (e && e.stack) || '' });
}

function loop() {
  try { step(); } catch (e) { report(e); }
}

function step() {
  if (!match || match.finished || match.awaitingLineup) {
    stopLoop();
    emitState(match?.finished ? 'finished' : 'paused');
    return;
  }
  const now = performance.now();
  if (!last) last = now;
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  const cm = circleMoment(match);
  let rate = speed;
  if (match.celebration) rate = 1;
  else if (slowCircle && cm) rate = Math.min(speed, cm.kind === 'shot' ? 0.55 : 1.1);
  accumulator += dt * rate;
  let guard = 0;
  while (accumulator >= TICK && guard < 400) {
    tick(match);
    accumulator -= TICK;
    guard++;
    if (match.finished || match.awaitingLineup) break;
  }
  if (now - lastFrame >= 50) {
    postMessage({ type: 'frame', frame: snapshot(match), circle: circleMoment(match) });
    lastFrame = now;
  }
  if (now - lastState >= 250 || match.finished || match.awaitingLineup) {
    emitState(match.finished ? 'finished' : match.awaitingLineup ? 'paused' : 'state');
    lastState = now;
  }
}

function startLoop() {
  if (timer !== null || !match || match.finished || match.awaitingLineup) return;
  last = performance.now();
  timer = setInterval(loop, 16);
}

self.onmessage = ({ data }) => {
  try { handle(data); } catch (e) { report(e); }
};

function handle(data) {
  switch (data.type) {
    case 'init':
      match = createMatch(...data.args);
      centrePass(match);
      match.lastCentre = 'away';
      speed = data.speed;
      slowCircle = data.slowCircle;
      emitState();
      startLoop();
      break;
    case 'resume':
      if (match) {
        applyLineup(match, data.lineup, data.instructions);
        emitState();
        startLoop();
      }
      break;
    case 'tactics':
      if (match) {
        const result = changeTactics(match, data.tactics);
        emitState();
        postMessage({ type: 'tactics-result', result });
      }
      break;
    case 'settings':
      speed = data.speed;
      slowCircle = data.slowCircle;
      break;
    /* The PAUSE / PLAY button. The UI's `running` flag only drove the
       non-worker loop, so in worker mode the match carried on regardless. */
    case 'pause':
      stopLoop();
      emitState();
      break;
    case 'play':
      startLoop();
      break;
    case 'stop':
      stopLoop();
      close();
      break;
  }
}
