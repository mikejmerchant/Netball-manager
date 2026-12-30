/* The "Read it to me" button (speech.js). In dyslexia-friendly mode only,
   and only where the device has a voice. Pressing it again stops it, and so
   does leaving the page. */
import { useEffect, useSyncExternalStore } from 'react';
import { Icon } from './icons.jsx';
import { bd, dyslexic, fs, palette } from './theme.js';
import { canSpeak, onSpeaking, speak, speaking, stopSpeaking, written } from './speech.js';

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

/* The part being read is ringed, and the sentence being read has a coloured
   ground, so the eye can follow the voice. Words that are not directly inside
   (beside a picture, say) go in a SpokenText. */
const ground = () => ({ background: palette().light ? '#FFE08A' : '#5A4A1C', color: palette().text, borderRadius: 3, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' });
export function SpokenText({ id, index, children }) {
  const now = useSyncExternalStore(onSpeaking, speaking);
  if (typeof children !== 'string' || now.key !== id || now.index !== index) return children;
  return written(children).map((s, i) => <span key={i} data-line={i === now.line ? '' : undefined} style={i === now.line ? ground() : undefined}>{s}</span>);
}
export function Spoken({ id, index, as: Tag = 'div', style, children }) {
  const now = useSyncExternalStore(onSpeaking, speaking);
  const on = now.key === id && now.index === index;
  return (
    <Tag data-spoken={on ? '' : undefined}
         style={{ ...style, ...(on ? { outline: `3px solid ${bd('#C08A3E')}`, outlineOffset: 3, borderRadius: 4 } : {}) }}>
      <SpokenText id={id} index={index}>{children}</SpokenText>
    </Tag>
  );
}
