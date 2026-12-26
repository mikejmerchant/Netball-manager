/* The Help page "The game and real netball" draws src/evidence-data.js. Both
   halves of it must be current: the evidence (the designer's CSV) and what the
   engine plays. There is deliberately no test of how CLOSE the two are: the
   evidence is a guide, not a target (docs/mechanistic-audit.md, "Match
   evidence"). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { EVIDENCE } from '../src/evidence-data.js';
import { readEvidence, probe } from '../tools/evidence-report.mjs';

const AGAIN = 'run: node tools/evidence-report.mjs (about 2 minutes), then read the notes in src/EvidenceChart.jsx against the new numbers';

test('the page shows the evidence as the CSV has it', () => {
  assert.deepEqual(EVIDENCE.rows.map(({ engine: _, ...row }) => row), readEvidence(), AGAIN);
});

test('the engine still plays the match the page was measured on', () => {
  assert.deepEqual(probe(), EVIDENCE.probe, `the engine has changed since the page was measured; ${AGAIN}`);
});
