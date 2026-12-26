/* A scene in the club's kit: a painted picture (public/scenes/<scene>/) with
   the girls' dresses repainted in `kit` by compositeKit (scene.js).

     <KitScene scene="league-title" kit={kitDesignOf(you)} alt="..." />
     <KitScene scene="team-defeated" kit={kitDesignOf(you)} opponent={kitDesignOf(them)} alt="..." />

   `opponent` is the other team's kit, for a scene with both teams in it
   (their dresses are mapped as the away team's). Without it, or in a scene
   with only one team, the other team stays as painted.

   Shows nothing until the picture is ready (a fraction of a second the first
   time), then fades it in. Shows nothing at all if the scene cannot be
   loaded, so a missing picture never breaks a screen: the moment it belongs
   to still reads without it.

   The picture is painted at no more than `maxWidth` pixels across (it is
   drawn no wider than that on screen either), which keeps it quick and small
   on a phone. The scene's files are fetched once a session; the painted
   picture is kept for the last few kits, so going back to a screen is
   instant.

   Like the newspaper, a scene is a picture: the reading settings leave it as
   painted. `alt` says what it shows, for a screen reader. */
import { useEffect, useRef, useState } from 'react';
import { compositeKit } from './scene.js';
import './KitScene.css';

const BASE_FILES = ['base.jpg', 'base.png', 'base.webp'];
const sceneUrl = (scene, file) => `${import.meta.env.BASE_URL}scenes/${scene}/${file}`;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = url;
  });
}

/* The picture's own file is whichever of base.jpg, .png or .webp is there. */
async function loadBase(scene) {
  for (const f of BASE_FILES) {
    try { return await loadImage(sceneUrl(scene, f)); } catch { /* try the next */ }
  }
  throw new Error(`Scene ${scene} has no base picture`);
}

/* An image's pixels at `w` × `h`. The maps are scaled pixel for pixel, never
   blended: a blend of two map pixels points somewhere else on the dress. */
function pixelsOf(img, w, h, smooth) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = smooth;
  if (smooth) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h).data;
}

/* scene|maxWidth → Promise of { width, height, base, uv, shade }. */
const scenes = new Map();
function loadScene(scene, maxWidth) {
  const key = `${scene}|${maxWidth}`;
  if (!scenes.has(key)) {
    const p = Promise.all([loadBase(scene), loadImage(sceneUrl(scene, 'uv.png')), loadImage(sceneUrl(scene, 'shade.png'))])
      .then(([base, uv, shade]) => {
        if (uv.naturalWidth !== base.naturalWidth || shade.naturalWidth !== base.naturalWidth) {
          throw new Error(`Scene ${scene}: the maps are not the size of the picture`);
        }
        const scale = Math.min(1, maxWidth / base.naturalWidth);
        const width = Math.round(base.naturalWidth * scale);
        const height = Math.round(base.naturalHeight * scale);
        return {
          width, height,
          base: pixelsOf(base, width, height, true),
          uv: pixelsOf(uv, width, height, false),
          shade: pixelsOf(shade, width, height, false),
        };
      });
    // A failure is not kept, so the scene is tried again next time.
    p.catch(() => scenes.delete(key));
    scenes.set(key, p);
  }
  return scenes.get(key);
}

/* Painted pictures, the most recent last. A handful is plenty: the club has
   one kit, and the Kit Room changes it one step at a time. */
const PAINTED_KEPT = 4;
const painted = new Map();
export async function paintScene(scene, kit, maxWidth = 960, opponent = null) {
  const key = `${scene}|${maxWidth}|${JSON.stringify(kit)}|${JSON.stringify(opponent)}`;
  if (painted.has(key)) {
    const hit = painted.get(key);
    painted.delete(key);
    painted.set(key, hit);
    return hit;
  }
  const s = await loadScene(scene, maxWidth);
  const out = new ImageData(compositeKit(s.base, s.uv, s.shade, kit, opponent), s.width, s.height);
  painted.set(key, out);
  while (painted.size > PAINTED_KEPT) painted.delete(painted.keys().next().value);
  return out;
}

/* Fetch a scene's files ahead of time, so it appears at once when its moment
   comes. Safe to call more than once. */
export function preloadScene(scene, maxWidth = 960) {
  loadScene(scene, maxWidth).catch(() => {});
}

export default function KitScene({ scene, kit, opponent = null, alt, maxWidth = 960, style, onReady }) {
  const ref = useRef(null);
  const [state, setState] = useState('loading');
  const kitKey = JSON.stringify(kit);
  const oppKey = JSON.stringify(opponent);
  // Told when the picture is drawn (a newspaper shows a stand-in until then).
  const onReadyRef = useRef(onReady);
  useEffect(() => { onReadyRef.current = onReady; });
  useEffect(() => {
    let live = true;
    paintScene(scene, JSON.parse(kitKey), maxWidth, JSON.parse(oppKey))
      .then((img) => {
        if (!live || !ref.current) return;
        const c = ref.current;
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d').putImageData(img, 0, 0);
        setState('ready');
        if (onReadyRef.current) onReadyRef.current();
      })
      .catch((e) => {
        if (!live) return;
        console.warn(`KitScene: ${e.message}`);
        setState('failed');
      });
    return () => { live = false; };
  }, [scene, kitKey, oppKey, maxWidth]);

  if (state === 'failed') return null;
  return (
    <canvas ref={ref} role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true} data-scene={scene} data-ready={state === 'ready' ? '' : undefined}
      className="kit-scene"
      style={{
        display: state === 'ready' ? 'block' : 'none', width: '100%', height: 'auto', maxWidth,
        ...style,
      }} />
  );
}
