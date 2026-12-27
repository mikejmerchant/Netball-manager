/* A PLAYER'S PORTRAIT, IN PIXELS: 32×32 pixel art from the designer's
   generator, with fuller hair so each style has its own outline in a list. What she looks like comes from looks.js; her dress and bib come
   from the club's kit and her position.

   Two views of the same drawing:
     full  head, shoulders and a bib with her position letters
     head  her head and hair only, for lists, where the bib would be a smudge */
import React from 'react';
import { SKIN_PALETTES, HAIR_PALETTES, EYE_COLORS } from './looks.js';

// Tiny 5-high pixel font for the bib. W is five wide: at three it reads as an H.
const PIXEL_FONT = {
  A: [[0,1,0],[1,0,1],[1,1,1],[1,0,1],[1,0,1]],
  C: [[0,1,1],[1,0,0],[1,0,0],[1,0,0],[0,1,1]],
  D: [[1,1,0],[1,0,1],[1,0,1],[1,0,1],[1,1,0]],
  G: [[0,1,1],[1,0,0],[1,0,1],[1,0,1],[0,1,1]],
  K: [[1,0,1],[1,0,1],[1,1,0],[1,0,1],[1,0,1]],
  S: [[0,1,1],[1,0,0],[0,1,0],[0,0,1],[1,1,0]],
  W: [[1,0,0,0,1],[1,0,0,0,1],[1,0,1,0,1],[1,0,1,0,1],[0,1,0,1,0]],
};

function BibText({ text, color }) {
  const glyphs = text.toUpperCase().slice(0, 2).split('').map((ch) => PIXEL_FONT[ch]).filter(Boolean);
  let x = Math.floor(16 - (glyphs.reduce((w, g) => w + g[0].length + 1, 0) - 1) / 2);
  const cells = [];
  for (const g of glyphs) {
    g.forEach((row, r) => row.forEach((on, c) => { if (on) cells.push(`M${x + c} ${26 + r}h1v1h-1z`); }));
    x += g[0].length + 1;
  }
  return <path d={cells.join('')} fill={color} />;
}

/* The part of the drawing each view shows: [x, y, width, height]. */
const VIEWS = { full: [0, 0, 32, 32], head: [3, 0, 26, 21] };

/** `size` is the height in px; the head view is a little wider than tall. */
export const NetballAvatar = React.memo(function NetballAvatar({
  size = 64,
  view = 'full',
  skin = 'brown',
  hairColor = 'darkBrown',
  hairStyle = 'ponytail',
  eyeColor = 'darkBrown',
  headbandColor = null,
  position = '',
  dressColor = '#1E7A3E',
  trimColor = '#D63E2F',
  bibColor = '#1E7A3E',
  bibTextColor = '#FFFFFF',
  bgColor = '#F3EFE4',
  style,
}) {
  const s = SKIN_PALETTES[skin] || SKIN_PALETTES.brown;
  const h = HAIR_PALETTES[hairColor] || HAIR_PALETTES.darkBrown;
  const e = EYE_COLORS[eyeColor] || EYE_COLORS.darkBrown;
  const OL = '#120D0A'; // Bold dark outline matching the retro pixel-art style
  const [vx, vy, vw, vh] = VIEWS[view] || VIEWS.full;

  return (
    <svg
      width={Math.round((size * vw) / vh)}
      height={size}
      viewBox={`${vx} ${vy} ${vw} ${vh}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      data-portrait={view}
      style={{ display: 'inline-block', flex: '0 0 auto', verticalAlign: 'middle', borderRadius: 4, background: bgColor, ...style }}
    >
      {/* 1. BACK HAIR LAYER (behind head & shoulders) */}
      {hairStyle === 'ponytail' && (
        <g>
          <path d="M21 6h4v2h2v7h-1v4h-3v-3h-2z" fill={OL} />
          <path d="M22 7h2v2h2v5h-1v3h-2v-3h-1z" fill={h.base} />
          <path d="M22 7h2v1h1v4h-1V9h-2z" fill={h.hi} />
          <path d="M23 14h2v3h-2z" fill={h.shade} />
        </g>
      )}
      {/* Braids: a wide curtain of them, down past the shoulders */}
      {hairStyle === 'braids' && (
        <g>
          <path d="M6 6h20v1h1v17h-6V12H11v12H5V7h1z" fill={OL} />
          <path d="M6 7h20v16h-4V11H10v12H6z" fill={h.base} />
          <path d="M7 8h1v14H7zM24 8h1v14h-1z" fill={h.shade} />
          {[10, 13, 16, 19].map((y) => <path key={y} d={`M6 ${y}h1v1H6zM8 ${y + 1}h1v1H8zM23 ${y + 1}h1v1h-1zM25 ${y}h1v1h-1z`} fill={h.hi} />)}
        </g>
      )}
      {hairStyle === 'puffs' && (
        <g>
          <path d="M4 1h5v1h1v6H9v1H4V8H3V2h1zM23 1h5v1h1v6h-1v1h-5V8h-1V2h1z" fill={OL} />
          <path d="M4 2h5v6H4zM23 2h5v6h-5z" fill={h.base} />
          <path d="M4 2h3v1H5v2H4zM23 2h3v1h-2v2h-1z" fill={h.hi} />
          <path d="M6 7h3v1H6zM25 7h3v1h-3z" fill={h.shade} />
        </g>
      )}
      {/* Plaits: two, tied low in the club's trim colour */}
      {hairStyle === 'plaits' && (
        <g>
          <path d="M5 13h4v7H8v4H4v-6h1zM23 13h4v5h1v6h-4v-4h-1z" fill={OL} />
          <path d="M6 14h2v5H6zM24 14h2v5h-2zM5 21h2v2H5zM25 21h2v2h-2z" fill={h.base} />
          <path d="M7 15h1v1H7zM6 17h1v1H6zM24 15h1v1h-1zM25 17h1v1h-1z" fill={h.hi} />
          <path d="M5 19h3v2H5zM24 19h3v2h-3z" fill={trimColor} />
        </g>
      )}

      {/* 2. SHOULDERS, NECK & NETBALL DRESS */}
      <g>
        {/* Outer silhouette */}
        <path d="M12 19h8v4h4v1h2v8H6v-8h2v-1h4z" fill={OL} />
        {/* Neck & collarbones */}
        <path d="M13 19h6v4h-6z" fill={s.base} />
        <path d="M13 19h6v2h-6z" fill={s.shade} />
        <path d="M12 22h8v2h-8z" fill={s.mid} />
        {/* Exposed athletic shoulders */}
        <path d="M7 24h2v8H7zM23 24h2v8h-2z" fill={s.base} />
        <path d="M7 24h1v8H7zM24 24h1v8h-1z" fill={s.hi} />
        {/* Dress body */}
        <path d="M9 22h3v1h8v-1h3v10H9z" fill={dressColor} />
        {/* Accent trim along straps and neckline */}
        <path d="M9 22h1v10H9zM22 22h1v10h-1zM12 23h8v1h-8z" fill={trimColor} />
        {/* Bib patch & position letters */}
        <rect x="10" y="24" width="12" height="8" fill={OL} />
        <rect x="11" y="25" width="10" height="7" fill={bibColor} />
        {view === 'full' && <BibText text={position} color={bibTextColor} />}
      </g>

      {/* 3. HEAD & FACE (adult athletic proportions) */}
      <g>
        {/* Ears */}
        <path d="M8 12h2v3H8zM22 12h2v3h-2z" fill={OL} />
        <path d="M9 13h1v1H9zM22 13h1v1h-1z" fill={s.mid} />
        {/* Head outline */}
        <path d="M10 6h12v1h1v10h-1v2h-1v1h-2v1h-6v-1h-2v-1h-1v-2H9V7h1z" fill={OL} />
        {/* Skin base */}
        <path d="M10 7h12v10h-1v2h-2v1h-6v-1h-2v-2h-1z" fill={s.base} />
        {/* Subtle shading on jaw & forehead */}
        <path d="M10 15h1v2h2v1h6v-1h2v-2h1v2h-1v2h-2v1h-6v-1h-2v-2h-1z" fill={s.mid} />
        <path d="M11 8h10v2H11z" fill={s.hi} />
        {/* Cheek highlights */}
        <path d="M11 14h2v1h-2zM19 14h2v1h-2z" fill={s.hi} opacity="0.55" />
        {/* Nose */}
        <rect x="15" y="13" width="1" height="2" fill={s.mid} />
        <rect x="16" y="14" width="1" height="1" fill={s.shade} />
        {/* Mouth (confident slight smile) */}
        <path d="M14 17h4v1h-4z" fill="#A64B4B" />
        <rect x="15" y="17" width="2" height="1" fill="#F2E9E4" opacity="0.85" />
      </g>

      {/* 4. EYES & EYEBROWS */}
      <path d="M11 10h4v1h-4zM17 10h4v1h-4z" fill={h.shade} />
      {[11, 17].map((x) => (
        <g key={x}>
          <rect x={x} y="11" width="4" height="2" fill={OL} />
          <path d={`M${x} 12h1v1h-1zM${x + 3} 12h1v1h-1zM${x + 1} 11h1v1h-1z`} fill="#FFFFFF" />
          <rect x={x + 1} y="12" width="2" height="1" fill={e} />
        </g>
      ))}

      {/* 5. FRONT HAIR & TOP KNOT: four rows deep, so its colour shows in a list */}
      {hairStyle === 'bun' && (
        <g>
          <path d="M12 0h8v4h-8z" fill={OL} />
          <path d="M13 1h6v2h-6z" fill={h.base} />
          <path d="M13 1h3v1h-3z" fill={h.hi} />
        </g>
      )}
      <path d="M11 2h10v1h1v1h1v1h1v6h-1V8H9v3H8V5h1V4h1V3h1z" fill={OL} />
      <path d="M11 3h10v1h1v1h1v6h-1V8H10v3H9V5h1V4h1z" fill={h.base} />
      <path d="M12 4h5v1h-2v1h-4V5h1z" fill={h.hi} />
      <path d="M9 8h1v3H9zM22 8h1v3h-1zM18 6h4v1h-4z" fill={h.shade} />
      {/* A short crop is curly: bumps all over the top */}
      {hairStyle === 'crop' && (
        <g>
          <path d="M9 2h3V1h3v1h2V1h3v1h3v2h1v3h1v4h-2V8H9v3H7V7h1V4h1z" fill={OL} />
          <path d="M10 3h2V2h2v1h4V2h2v1h2v2h1v2h1v3h-1V8H9v2H8V7h1V5h1z" fill={h.base} />
          <path d="M12 3h2v1h-2zM17 3h2v1h-2zM10 5h2v1h-2zM15 5h2v1h-2zM20 5h2v1h-2z" fill={h.hi} />
          <path d="M14 4h1v1h-1zM18 6h2v1h-2zM12 6h2v1h-2z" fill={h.shade} />
        </g>
      )}
      {/* Loose hair and plaits have a centre parting */}
      {(hairStyle === 'braids' || hairStyle === 'plaits') && (
        <path d="M15 3h1v4h-1zM14 7h4v1h-4z" fill={s.mid} />
      )}
      {/* Optional court headband */}
      {headbandColor && (
        <g>
          <path d="M8 6h16v2H8z" fill={OL} />
          <path d="M9 6h14v2H9z" fill={headbandColor} />
        </g>
      )}
    </svg>
  );
});
