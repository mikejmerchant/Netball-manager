/* The pass-chain engine now lives in src/chain.js; this keeps the harnesses'
   imports working. */
export * from '../../../src/chain.js';
import { P } from '../../../src/chain.js';

/* CHAIN_P='{"BETA":1.2}' overrides the engine's settings for one run. */
if (process.env.CHAIN_P) Object.assign(P, JSON.parse(process.env.CHAIN_P));
/* The one-roll model the game used before, for "classic" (or "live") runs. */
export { playMatch as classic } from '../../../src/emulate.js';
