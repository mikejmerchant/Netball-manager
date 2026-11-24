/* `npm run help:shots`: the whole job in one command, after `npm run build`.

   Starts a server for the built game, waits until it answers, builds the
   saves, takes the screenshots, runs the check, and always stops the server.

   HELP_SERVE overrides the server command (default: vite preview on 4173),
   HELP_URL the address the screenshots are taken from. */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const URL = process.env.HELP_URL || 'http://localhost:4173';
const SERVE = process.env.HELP_SERVE || 'npx vite preview --port 4173 --strictPort';

const run = (file) => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(HERE, file)], { cwd: ROOT, stdio: 'inherit', env: { ...process.env, HELP_URL: URL } });
  child.on('exit', (code) => resolve(code ?? 1));
});

const server = spawn(SERVE, { cwd: ROOT, shell: true, stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid); } catch { /* already gone */ } };
process.on('SIGINT', () => { stop(); process.exit(130); });

let code = 1;
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    try { up = (await fetch(URL)).ok; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  if (!up) {
    console.error(`The game is not being served at ${URL}. Did you run "npm run build" first?`);
  } else {
    code = await run('make-saves.mjs');
    if (code === 0) code = await run('capture.mjs');
    if (code === 0) code = await run('check.mjs');
  }
} finally {
  stop();
}
process.exit(code);
