/* The "Read it to me" button (speech.js). In dyslexia-friendly mode only,
   and only where the device has a voice. Pressing it again stops it, and so
   does leaving the page. */
import { useEffect, useSyncExternalStore } from 'react';
import { Icon } from './icons.jsx';
import { bd, dyslexic, fs } from './theme.js';
import { canSpeak, onSpeaking, speak, speaking, stopSpeaking } from './speech.js';

export default function ReadAloud({ id, texts, style }) {
  const on = useSyncExternalStore(onSpeaking, speaking).key === id;
  useEffect(() => () => stopSpeaking(id), [id]);
  if (!dyslexic() || !canSpeak()) return null;
  return (
    <button type="button" data-read-aloud={id} aria-pressed={on} onClick={(e) => { e.stopPropagation(); if (on) stopSpeaking(id); else speak(id, texts.filter(Boolean)); }}
            style={{ padding: '7px 12px', fontSize: fs(11), display: 'inline-flex', alignItems: 'center', gap: 6, ...style }}>
      <Icon name={on ? 'stop' : 'speak'} />{on ? 'Stop reading' : 'Read it to me'}
    </button>
  );
}

/* The part being read, marked so the eye can follow the voice. */
export function Spoken({ id, index, as: Tag = 'div', style, children }) {
  const now = useSyncExternalStore(onSpeaking, speaking);
  const on = now.key === id && now.index === index;
  return (
    <Tag data-spoken={on ? '' : undefined}
         style={{ ...style, ...(on ? { outline: `3px solid ${bd('#C08A3E')}`, outlineOffset: 3, borderRadius: 4 } : {}) }}>
      {children}
    </Tag>
  );
}
