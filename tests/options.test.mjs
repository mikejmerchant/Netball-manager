import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_OPTIONS, OPTIONS_KEY, loadOptions, storeOptions } from '../src/options.js';

test('the What next? button is off until it is turned on, and the choice is kept', () => {
  const kept = {};
  globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  assert.equal(loadOptions().nextButton, false);
  kept[OPTIONS_KEY] = '{"engine":"emulate"}';     // kept before there was such an option
  assert.deepEqual(loadOptions(), { engine: 'emulate', nextButton: false });
  storeOptions({ ...DEFAULT_OPTIONS, nextButton: true });
  assert.deepEqual(loadOptions(), { engine: 'chain', nextButton: true });
  delete globalThis.localStorage;
});
