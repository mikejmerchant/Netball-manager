/* The pass-chain engine now lives in src/chain.js; this keeps the harnesses'
   imports working. */
export * from '../../../src/chain.js';
/* The one-roll model the game used before, for "classic" (or "live") runs. */
export { playMatch as classic } from '../../../src/emulate.js';
