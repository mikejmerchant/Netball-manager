/* A fixed award picture (public/awards/<name>.jpg): no kit to paint, so a
   plain image. Its size is known (16:9), so the page does not jump as it
   loads, and it fades in like a KitScene. If it fails to load it is hidden. */
import { useState } from 'react';
import './KitScene.css';

export default function AwardPicture({ name, alt, maxWidth = 640, style }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      className="kit-scene"
      src={`${import.meta.env.BASE_URL}awards/${name}.jpg`}
      alt={alt}
      width={1280}
      height={720}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      style={{ display: 'block', width: '100%', maxWidth, height: 'auto', ...style }}
    />
  );
}
