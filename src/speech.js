/* ============================================================
   READ IT TO ME

   Reads a list of short texts aloud with the voice built into the device.
   One thing is read at a time, and the screen marks the text being read
   (dyslexia log, V24). Only a voice that lives on the device is ever chosen
   by name, so what is read is not sent to an online voice when there is a
   choice.
   ============================================================ */

const synth = () => (typeof window !== 'undefined' && window.speechSynthesis && window.SpeechSynthesisUtterance ? window.speechSynthesis : null);
export const canSpeak = () => !!synth();

/* What a voice should say for what is written: positions as letters (WA is
   said "W A"), no pictures or marks, and a pause where a dot stood. */
export function spoken(text) {
  return String(text || '')
    .replace(/\p{Extended_Pictographic}|\u{FE0F}|\u{200D}|[▲▼◆●★■✗✓→←▸ⓘ]/gu, ' ')
    .replace(/\b(GS|GA|WA|WD|GD|GK)\b/g, (p) => p.split('').join(' '))
    .replace(/(\d+)\/(\d+)/g, '$1 out of $2')
    .replace(/×\s?(\d+)/g, '$1 times')
    .replace(/\s*[·—–]\s*/g, ', ')
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .trim();
}

/* Sentence by sentence: some browsers cut a long reading off part way, and
   the screen marks the sentence being read. `written` keeps the text exactly
   as it is on the screen; joined together again, it is the same text. */
export function written(text) {
  const t = String(text || '');
  const parts = t.match(/[^.!?]+(?:[.!?]+(?=[\s”’")\]]|$)[”’")\]]*|[.!?]+(?=\S)[^.!?]*)*[.!?]*/g) || [];
  return parts.join('') === t ? parts : [t];
}
const sayable = (s) => /[\p{L}\p{N}]/u.test(s);
export const sentences = (text) => written(text).map(spoken).filter(sayable);

/** The voice to use: a British one on this device, else any English one on it. */
export function pickVoice(voices) {
  const here = (voices || []).filter((v) => v.localService);
  const lang = (v) => String(v.lang || '').replace('_', '-').toLowerCase();
  return here.find((v) => lang(v) === 'en-gb') || here.find((v) => lang(v).startsWith('en')) || null;
}

const QUIET = { key: null, index: -1, line: -1 };
let now = QUIET;
let run = 0;
let queue = [];                       // kept, or some browsers drop them mid-word
const listeners = new Set();
const set = (next) => { now = next; listeners.forEach((f) => f()); };
export const speaking = () => now;
export const onSpeaking = (f) => { listeners.add(f); return () => listeners.delete(f); };

export function stopSpeaking(key) {
  if (key !== undefined && now.key !== key) return;
  run += 1;
  queue = [];
  if (now.key === null) return;
  const s = synth();
  if (s) s.cancel();
  set(QUIET);
}

/** Read `texts` in order. `key` names what is being read. */
export function speak(key, texts) {
  const s = synth();
  if (!s) return;
  stopSpeaking();
  const me = run;
  const voice = pickVoice(s.getVoices());
  queue = texts.flatMap((t, index) => written(t).map((w, line) => ({ say: spoken(w), line })).filter((x) => sayable(x.say)).map(({ say, line }) => {
    const u = new window.SpeechSynthesisUtterance(say);
    u.lang = voice ? voice.lang : 'en-GB';
    if (voice) u.voice = voice;
    u.rate = 0.95;
    u.onstart = () => { if (me === run && (now.index !== index || now.line !== line)) set({ key, index, line }); };
    return u;
  }));
  if (!queue.length) return;
  const done = () => { if (me === run) { queue = []; set(QUIET); } };
  queue[queue.length - 1].onend = done;
  queue.forEach((u) => { u.onerror = done; });
  set({ key, index: 0, line: 0 });
  queue.forEach((u) => s.speak(u));
}
