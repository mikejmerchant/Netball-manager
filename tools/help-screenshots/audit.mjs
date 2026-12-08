/* The dyslexia-friendly mode's rules, checked on a live screen.

   audit(page, locator) looks at every piece of visible text inside the
   locator's element and returns a list of problems:
     - text drawn smaller than 15px;
     - italic text;
     - text shown in capitals (by text-transform, or written in capitals:
       a run of two or more capitalised words of three letters or more);
     - text under 4.5:1 contrast against the colour behind it;
   and, for the whole page, anything wider than the window (sideways
   scrolling).

   Used by capture.mjs when HELP_AUDIT is set. The rules come from
   docs/dyslexia-mode-plan.md. */
export async function audit(page, locator) {
  const handle = await locator.elementHandle();
  return page.evaluate((root) => {
    const out = [];
    const parse = (c) => {
      const m = /rgba?\(([^)]+)\)/.exec(c);
      if (!m) return null;
      const v = m[1].split(',').map((x) => parseFloat(x));
      return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 };
    };
    const lum = ({ r, g, b }) => {
      const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const blend = (top, under) => ({
      r: top.r * top.a + under.r * (1 - top.a),
      g: top.g * top.a + under.g * (1 - top.a),
      b: top.b * top.a + under.b * (1 - top.a), a: 1,
    });
    /* The colour behind an element: its own background, else its parents'.
       Elements with background images (the court, kit swatches) are skipped. */
    const behind = (el) => {
      const layers = [];
      for (let e = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e);
        if (cs.backgroundImage && cs.backgroundImage !== 'none') return null;
        const c = parse(cs.backgroundColor);
        if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
      }
      let col = parse(getComputedStyle(document.body).backgroundColor) || { r: 255, g: 255, b: 255, a: 1 };
      if (col.a === 0) col = { r: 255, g: 255, b: 255, a: 1 };
      for (let i = layers.length - 1; i >= 0; i--) col = blend(layers[i], col);
      return col;
    };
    const short = (t) => (t.length > 40 ? t.slice(0, 40) + '…' : t);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = n.nodeValue.trim();
      if (!/[A-Za-z0-9]/.test(text)) continue;
      const el = n.parentElement;
      // Pictures: SVG, and the newspaper miniatures (their print is part of
      // the picture; dyslexia mode captions each one in readable text).
      if (!el || el.closest('svg') || el.closest('.paper.small')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const size = parseFloat(cs.fontSize);
      if (size < 15) out.push(`${size}px text "${short(text)}"`);
      if (cs.fontStyle === 'italic') out.push(`italic "${short(text)}"`);
      if (cs.textTransform === 'uppercase') out.push(`capitals "${short(text)}"`);
      if (/\b[A-Z]{3,}\b[\s\S]*\b[A-Z]{3,}\b/.test(text) && !/[a-z]/.test(text.replace(/\b[A-Z]{2,3}\b/g, ''))) out.push(`written in capitals "${short(text)}"`);
      const fgc = parse(cs.color);
      const bgc = behind(el);
      if (fgc && bgc) {
        let opacity = 1;
        for (let e = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
        const f = blend({ ...fgc, a: fgc.a * opacity }, bgc);
        const [a, b] = [lum(f), lum(bgc)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        // Faded text (a disabled button, opacity < 0.6) is exempt, as WCAG exempts inactive controls.
        const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
        if (ratio < 4.5 && opacity >= 0.6) out.push(`contrast ${ratio.toFixed(1)}:1 (${hex(f)} on ${hex(bgc)}) "${short(text)}"`);
      }
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px wide)`);
    }
    return out;
  }, handle);
}
