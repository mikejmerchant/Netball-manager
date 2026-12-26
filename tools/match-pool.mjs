/* Plays matches side by side in worker threads (play-match.mjs), for the tools
   that need many: a match on the court engine takes two or three seconds. */
import os from 'node:os';
import { Worker } from 'node:worker_threads';

/* One worker fewer than the computer's cores, so that it stays usable. */
export function matchPool(size = Math.min(8, Math.max(1, os.availableParallelism() - 1))) {
  const waiting = [];
  const idle = [];
  const next = () => {
    while (idle.length && waiting.length) {
      const w = idle.pop();
      w.playing = waiting.shift();
      w.postMessage(w.playing.job);
    }
  };
  const workers = Array.from({ length: size }, () => {
    const w = new Worker(new URL('./play-match.mjs', import.meta.url));
    w.on('message', (match) => { const { done } = w.playing; w.playing = null; idle.push(w); done(match); next(); });
    // Whatever goes wrong in a match stops the whole run, with its error.
    w.on('error', (e) => { throw e; });
    idle.push(w);
    return w;
  });
  return {
    /* A match: { home, away, seed, engine } for two of the computer's clubs. */
    play: (job) => new Promise((done) => { waiting.push({ job, done }); next(); }),
    close: () => Promise.all(workers.map((w) => w.terminate())),
  };
}
