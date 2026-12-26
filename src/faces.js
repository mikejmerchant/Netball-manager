/* A FACE FOR EVERY GIRL, for dyslexia-friendly mode: a picture beside her
   name, so a reader can find "the fox" without reading every name.

   Animal faces rather than human ones. Human face emojis differ mostly in
   hair and skin tone, which look alike at table size, and the game knows
   nothing about how a girl looks, so it would be guessing. Animal faces are
   easy to tell apart at a glance.

   Each girl at the club (first team and development group) has a different
   face. It is stored on the club (`club.faces`, by player id) so it stays
   with her for good: through promotions, stand-downs and saves. A girl who
   leaves gives her face back for a newcomer. */

export const FACES = [
  '🐶', '🐱', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵',
  '🐰', '🐹', '🐭', '🐔', '🐧', '🦉', '🦄', '🐲', '🐺', '🐴', '🦝', '🐗',
  '🦓', '🦒',
];

/* Where in the list a girl's search for a free face starts: from her id, so
   faces spread out rather than going in squad order. */
function startOf(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % FACES.length;
}

/* Give every girl at the club a face, keeping the ones already given and
   dropping those of girls who have left. Changes `club` in place; returns
   true if anything changed. */
export function assignFaces(club) {
  const members = [...(club.team?.players || []), ...(club.development || [])];
  const ids = new Set(members.map((p) => p.id));
  const old = club.faces || {};
  const faces = {};
  let changed = !club.faces;
  for (const [id, f] of Object.entries(old)) {
    if (ids.has(id)) faces[id] = f; else changed = true;
  }
  const used = new Set(Object.values(faces));
  for (const p of members) {
    if (faces[p.id]) continue;
    const s = startOf(p.id);
    let pick = null;
    for (let i = 0; i < FACES.length && !pick; i++) {
      const f = FACES[(s + i) % FACES.length];
      if (!used.has(f)) pick = f;
    }
    // More girls than faces (never in a normal club): share one.
    faces[p.id] = pick || FACES[s];
    used.add(faces[p.id]);
    changed = true;
  }
  club.faces = faces;
  return changed;
}

export const faceOf = (club, p) => (club && club.faces && p && club.faces[p.id]) || '';
