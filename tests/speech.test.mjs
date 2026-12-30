/* "Read it to me": what the voice is given to say, and starting and stopping. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spoken, sentences, written, pickVoice, speak, speaking, stopSpeaking, canSpeak } from '../src/speech.js';
import { HELP_ENTRIES } from '../src/help.js';

test('positions are said as letters, and pictures and marks are not said', () => {
  assert.equal(spoken('💬 Mia (WA) scored 7/12 · in week 3.'), 'Mia (W A) scored 7 out of 12, in week 3.');
  assert.equal(spoken('▲ She said “fine”.'), 'She said fine.');
  assert.equal(spoken(null), '');
});

test('text is read in sentences, with nothing lost', () => {
  assert.deepEqual(sentences('One. Two at 3.5 metres! Three?'), ['One.', 'Two at 3.5 metres!', 'Three?']);
  for (const e of HELP_ENTRIES) for (const t of e.text) {
    assert.equal(sentences(t).join(' ').replace(/\s/g, ''), spoken(t).replace(/\s/g, ''), e.id);
  }
});

test('the text on the screen is split where the voice pauses, and is otherwise untouched', () => {
  assert.deepEqual(written('One.  Two “fine.” Three'), ['One.', '  Two “fine.”', ' Three']);
  assert.deepEqual(written('...odd'), ['...odd']);
  for (const e of HELP_ENTRIES) for (const t of e.text) assert.equal(written(t).join(''), t, e.id);
});

test('only a voice on the device is chosen, British first', () => {
  const v = (lang, localService) => ({ lang, localService });
  assert.equal(pickVoice([v('en-GB', false), v('en-US', true), v('en_GB', true)]).lang, 'en_GB');
  assert.equal(pickVoice([v('en-GB', false), v('en-US', true)]).lang, 'en-US');
  assert.equal(pickVoice([v('en-GB', false), v('fr-FR', true)]), null);
});

test('it reads in order, marks where it is, and stops', () => {
  assert.equal(canSpeak(), false);
  const said = [];
  globalThis.window = {
    SpeechSynthesisUtterance: function U(text) { this.text = text; },
    speechSynthesis: { getVoices: () => [], cancel: () => said.push('cancel'), speak: (u) => said.push(u) },
  };
  speak('a', ['One. Two.', 'Three.']);
  assert.deepEqual(said.map((u) => u.text), ['One.', 'Two.', 'Three.']);
  said[2].onstart();
  assert.deepEqual(speaking(), { key: 'a', index: 1, line: 0 });
  said[1].onstart();
  assert.deepEqual(speaking(), { key: 'a', index: 0, line: 1 });
  speak('b', ['Four.']);
  said[2].onend();                       // the old reading ending late changes nothing
  assert.equal(speaking().key, 'b');
  stopSpeaking('a');
  assert.equal(speaking().key, 'b');
  said.at(-1).onend();
  assert.equal(speaking().key, null);
  delete globalThis.window;
});
