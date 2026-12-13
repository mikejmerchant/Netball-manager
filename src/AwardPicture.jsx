/* A fixed award picture (public/awards/<name>.jpg): no kit to paint, so a
   plain image. It shows once loaded, and fades in like a KitScene. If it
   fails to load it is hidden. */
import { useState } from 'react';
import './KitScene.css';

export default function AwardPicture({ name, alt, maxWidth = 640, style, onLoad }) {
  const [state, setState] = useState('loading');
  if (state === 'failed') return null;
  return (
    <img
      className="kit-scene"
      src={`${import.meta.env.BASE_URL}awards/${name}.jpg`}
      alt={alt}
      width={1280}
      height={720}
      decoding="async"
      onLoad={() => { setState('ready'); if (onLoad) onLoad(); }}
      onError={() => setState('failed')}
      style={{ width: '100%', maxWidth, height: 'auto', ...style, display: state === 'ready' ? 'block' : 'none' }}
    />
  );
}
