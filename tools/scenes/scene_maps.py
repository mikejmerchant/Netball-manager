"""Make the kit maps for a scene: a picture whose girls wear the club's kit.

    python3 tools/scenes/scene_maps.py inspect SRC OUT          see the picture
    python3 tools/scenes/scene_maps.py crop SRC X0 Y0 X1 Y1 OUT.png [--classes]
    python3 tools/scenes/scene_maps.py masks SRC CONFIG OUT     find every dress
    python3 tools/scenes/scene_maps.py maps SRC CONFIG OUT      uv.png + shade.png

SRC is the picture, CONFIG the scene's settings (JSON, below), OUT a folder
for what is written. All coordinates are pixels of the full-size picture.

inspect  grid.png    the picture, half size, a labelled line every 100px
         classes.png the same, with every pixel shown as the kit colour it is
                     taken for: red, blue (navy), white, black (outline), grey
                     (anything else). This is what the dress finder sees.
crop     a part of the picture at full size with a line every 50px, labelled
         every 100px; --classes shows the colour classes instead.
masks    masks.npz (one mask per girl) and masks.png (each girl's dress in its
         own bright colour over the darkened picture), and for each girl her
         pixel count, extent, waist row and any warnings.
maps     uv.png and shade.png, in the format described at the top of
         src/scene.js.

CONFIG:
{
  "girls": {
    "GD": { "box": [x0, y0, x1, y1],              where her dress can be
            "cores": [[x0, y0, x1, y1], ...],      areas well inside it
            "waist": 1345 },                       optional: the waistband row
    ...
  },
  "bibs": [[x0, y0, x1, y1], ...],                 bibs and badges to leave as painted
  "palette": "red-navy-white"                      the colours the kit is painted in
}

How a dress is found: every pixel is sorted by colour, then each girl's dress
grows from her cores through kit-coloured pixels, never leaving her box and
stopping at the black outline. Inside a bib box, only red counts as kit, so
the bib and its letters stay as painted.

How it is mapped: each row of a girl's bodice is laid across the bodice of the
flat dress (kitdesign.js rows 0-10) and each row of her skirt across its skirt
(rows 11-24), so a tilted or jumping girl still wears it the right way up. The
waist, where bodice meets skirt, is her white waistband: found by itself
unless the config gives it. White in the bodice and at the waistband is trim;
white lower on a skirt is a painted stripe and takes the fabric. The shading
is each pixel's lightness against the usual lightness of its colour.

Needs numpy and Pillow. See README.md in this folder.
"""
import json
import os
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageDraw

HEM_Y, TOP_END, SKIRT_START = 24, 9, 11   # the flat dress's rows (kitdesign.js)


def load(src):
    return np.asarray(Image.open(src).convert('RGB')).astype(np.int32)


def classes(im, palette='red-navy-white'):
    """Boolean maps of the kit's colours. Add a palette here for a kit painted
    in other colours; keep the same five names."""
    R, G, B = im[..., 0], im[..., 1], im[..., 2]
    mx, mn = im.max(-1), im.min(-1)
    if palette != 'red-navy-white':
        raise SystemExit(f'Unknown palette {palette!r}: add it to classes() in scene_maps.py.')
    skin = (R > G + 20) & (G > B + 18)
    red = (R > 90) & (R - G > 55) & (np.abs(G - B) < 45) & ~skin
    navy = (B > 45) & (B - R > 15) & (R < 120) & (G < 130) & (mx < 180)
    purple = (R > 55) & (R < 150) & (B > G + 12) & (R > G + 8) & (mx < 170)   # red/navy blur
    white = (mn > 175) & (mx - mn < 50)
    dark = mx < 45
    return dict(red=red, navy=navy, purple=purple, white=white, dark=dark, skin=skin)


def class_image(im, palette):
    c = classes(im, palette)
    out = np.full(im.shape, 70, np.uint8)
    out[c['red']] = (230, 40, 40)
    out[c['purple']] = (150, 60, 170)
    out[c['navy']] = (40, 70, 235)
    out[c['white']] = (255, 255, 255)
    out[c['dark']] = (0, 0, 0)
    return out


def draw_grid(img, x0, y0, step, label):
    d = ImageDraw.Draw(img)
    w, h = img.size
    for x in range((x0 // step + 1) * step, x0 + w, step):
        major = x % label == 0
        d.line([(x - x0, 0), (x - x0, h)], fill=(0, 255, 0) if major else (0, 130, 0))
        if major:
            d.text((x - x0 + 3, 3), str(x), fill=(255, 255, 0))
    for y in range((y0 // step + 1) * step, y0 + h, step):
        major = y % label == 0
        d.line([(0, y - y0), (w, y - y0)], fill=(0, 255, 0) if major else (0, 130, 0))
        if major:
            d.text((3, y - y0 + 3), str(y), fill=(255, 255, 0))
    return img


def cmd_inspect(src, out):
    os.makedirs(out, exist_ok=True)
    im = load(src)
    h, w, _ = im.shape
    for name, arr in (('grid.png', im.astype(np.uint8)), ('classes.png', class_image(im, 'red-navy-white'))):
        img = draw_grid(Image.fromarray(arr), 0, 0, 100, 100)
        img.resize((w // 2, h // 2), Image.NEAREST).save(os.path.join(out, name))
    print(f'{src}: {w} x {h}. Wrote grid.png and classes.png (half size; labels are full-size pixels).')


def cmd_crop(src, x0, y0, x1, y1, out, use_classes=False):
    im = load(src)
    arr = class_image(im, 'red-navy-white') if use_classes else im.astype(np.uint8)
    img = Image.fromarray(arr[y0:y1, x0:x1])
    draw_grid(img, x0, y0, 50, 100).save(out)
    print(f'Wrote {out}: x {x0}-{x1}, y {y0}-{y1}.')


def read_config(path):
    with open(path) as f:
        cfg = json.load(f)
    if not cfg.get('girls'):
        raise SystemExit('The config names no girls.')
    return cfg


def kit_pixels(im, cfg):
    c = classes(im, cfg.get('palette', 'red-navy-white'))
    kit = c['red'] | c['navy'] | c['white'] | c['purple']
    bib = np.zeros(kit.shape, bool)
    for x0, y0, x1, y1 in cfg.get('bibs', []):
        bib[y0:y1, x0:x1] = True
    return kit & ~(bib & ~c['red']), c


def grow(kit, box, cores):
    H, W = kit.shape
    x0, y0, x1, y1 = box
    allowed = np.zeros((H, W), bool)
    allowed[y0:y1, x0:x1] = kit[y0:y1, x0:x1]
    m = np.zeros((H, W), bool)
    q = deque()
    for a0, b0, a1, b1 in cores:
        ys, xs = np.nonzero(allowed[b0:b1, a0:a1])
        for y, x in zip(ys + b0, xs + a0):
            m[y, x] = True
            q.append((x, y))
    while q:
        x, y = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            a, b = x + dx, y + dy
            if 0 <= a < W and 0 <= b < H and allowed[b, a] and not m[b, a]:
                m[b, a] = True
                q.append((a, b))
    return m


def find_waist(m, white):
    """The waistband: the row, 40-80% of the way down the dress, with the most
    white in it; the band's bottom edge is the waist."""
    ys = np.nonzero(m.any(1))[0]
    top, bot = ys.min(), ys.max()
    lo, hi = top + int((bot - top) * 0.4), top + int((bot - top) * 0.8)
    counts = [(m[y] & white[y]).sum() for y in range(lo, hi)]
    best = int(np.argmax(counts))
    if counts[best] < 10:
        return None
    y = lo + best
    while y + 1 < hi and (m[y + 1] & white[y + 1]).sum() >= counts[best] * 0.5:
        y += 1
    return y + 1


COLOURS = [(255, 0, 0), (0, 255, 0), (0, 80, 255), (255, 255, 0), (255, 0, 255), (0, 255, 255),
           (255, 140, 0), (140, 255, 140), (180, 120, 255), (255, 255, 255)]


def cmd_masks(src, cfg_path, out):
    os.makedirs(out, exist_ok=True)
    im = load(src)
    cfg = read_config(cfg_path)
    kit, c = kit_pixels(im, cfg)
    masks, problems = {}, []
    for name, g in cfg['girls'].items():
        m = grow(kit, g['box'], g['cores'])
        masks[name] = m
        if not m.any():
            problems.append(f'{name}: nothing found. Are her cores on her dress?')
            print(f'{name}: EMPTY')
            continue
        ys, xs = np.nonzero(m)
        x0, y0, x1, y1 = g['box']
        notes = []
        if xs.min() <= x0 or xs.max() >= x1 - 1 or ys.min() <= y0 or ys.max() >= y1 - 1:
            notes.append('reaches the edge of her box (a leak, or the box is too small)')
        waist = g.get('waist') or find_waist(m, c['white'])
        if waist is None:
            notes.append('no white waistband found: give "waist" in the config')
        print(f'{name}: {m.sum()} px, x {xs.min()}-{xs.max()}, y {ys.min()}-{ys.max()}, '
              f'waist {waist}{" (from config)" if g.get("waist") else " (found)"}'
              + ''.join(f'\n    WARNING: {n}' for n in notes))
        problems += [f'{name}: {n}' for n in notes]
    names = list(masks)
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            both = (masks[a] & masks[b]).sum()
            if both:
                problems.append(f'{a} and {b} share {both} px: their dresses have run together')
                print(f'WARNING: {a} and {b} share {both} px')
    np.savez(os.path.join(out, 'masks.npz'), **masks)
    ov = (im * 0.35).astype(np.uint8)
    for k, name in enumerate(names):
        ov[masks[name]] = COLOURS[k % len(COLOURS)]
    img = Image.fromarray(ov)
    d = ImageDraw.Draw(img)
    for k, name in enumerate(names):
        x0, y0, x1, y1 = cfg['girls'][name]['box']
        d.rectangle([x0, y0, x1, y1], outline=COLOURS[k % len(COLOURS)])
        d.text((x0 + 4, y0 + 4), name, fill=COLOURS[k % len(COLOURS)])
    for x0, y0, x1, y1 in cfg.get('bibs', []):
        d.rectangle([x0, y0, x1, y1], outline=(200, 200, 200))
    img.save(os.path.join(out, 'masks.png'))
    print(f'Wrote masks.npz and masks.png. {len(problems)} warning(s).')


def span(row):
    """kitdesign.js span() for a dress: the columns row `row` covers."""
    if row <= TOP_END:
        return 11, 20
    if row < SKIRT_START:
        return 12, 19
    t = round(((row - SKIRT_START) * 3) / (HEM_Y - SKIRT_START))
    return 12 - t, 31 - (12 - t)


def cmd_maps(src, cfg_path, out):
    os.makedirs(out, exist_ok=True)
    im = load(src)
    cfg = read_config(cfg_path)
    _, c = kit_pixels(im, cfg)
    H, W, _ = im.shape
    imf = im.astype(np.float64)
    mx = im.max(-1)
    white, skin = c['white'], c['skin']
    R, G, B = im[..., 0], im[..., 1], im[..., 2]
    Y = 0.299 * imf[..., 0] + 0.587 * imf[..., 1] + 0.114 * imf[..., 2]
    path = os.path.join(out, 'masks.npz')
    if not os.path.exists(path):
        raise SystemExit(f'No {path}: run masks first.')
    M = dict(np.load(path))
    U = np.zeros((H, W))
    V = np.zeros((H, W))
    KIND = np.zeros((H, W), np.uint8)
    for name, m in M.items():
        m = m.copy()
        others = np.zeros((H, W), bool)
        for j, o in M.items():
            if j != name:
                others |= o
        # close pinholes: a pixel with 3+ masked neighbours joins
        for _ in range(2):
            n = np.zeros((H, W), int)
            n[1:, :] += m[:-1, :]; n[:-1, :] += m[1:, :]; n[:, 1:] += m[:, :-1]; n[:, :-1] += m[:, 1:]
            m |= (n >= 3) & (mx >= 45) & ~others
        # the blurred edge between the old kit and its outline: up to 2px, never
        # across the outline itself, never into skin or another girl's dress
        fringe = (mx >= 40) & ~skin & ((R > G + 15) | (B > R + 10)) & ~others
        for _ in range(2):
            n = np.zeros((H, W), bool)
            n[1:, :] |= m[:-1, :]; n[:-1, :] |= m[1:, :]; n[:, 1:] |= m[:, :-1]; n[:, :-1] |= m[:, 1:]
            m |= n & fringe
        ys = np.nonzero(m.any(1))[0]
        top, bot = ys.min(), ys.max()
        waist = cfg['girls'].get(name, {}).get('waist') or find_waist(M[name], white)
        if waist is None:
            raise SystemExit(f'{name}: no waistband found. Give "waist" in the config.')
        L = np.full(H, -1)
        Rr = np.full(H, -1)
        for y in ys:
            xs = np.nonzero(m[y])[0]
            L[y], Rr[y] = xs.min(), xs.max()
        # smooth the edges a little so a hand or the ball in front narrows it less
        Ls, Rs = L.copy(), Rr.copy()
        for y in ys:
            lo, hi = max(top, y - 12), min(bot, y + 12)
            Ls[y] = L[lo:hi + 1][L[lo:hi + 1] >= 0].min()
            Rs[y] = Rr[lo:hi + 1].max()
        for y in ys:
            if y < waist:
                row = (y - top) / max(1, waist - top) * 11          # rows 0..10, waist included
            else:
                row = 11 + (y - waist) / max(1, bot - waist + 1) * 14   # rows 11..24
            a, b = span(min(24, int(row)))
            xs = np.nonzero(m[y])[0]
            t = (xs - Ls[y] + 0.5) / max(1, Rs[y] - Ls[y] + 1)
            U[y, xs] = a + np.clip(t, 0, 0.999) * (b - a + 1)
            V[y, xs] = 1 + row                                   # dressPixels draws row r at y = r + 1
            KIND[y, xs] = np.where(white[y, xs] & (y < waist + 8), 2, 1)
    if not KIND.any():
        raise SystemExit('No kit found.')
    redish = R - G > 40
    fabric = KIND == 1
    def med(sel, fallback):
        return np.median(Y[sel]) if sel.any() else fallback
    ref = np.where(KIND == 2, med(KIND == 2, 230),
                   np.where(redish, med(fabric & redish, 120), med(fabric & ~redish & ~white, 70)))
    shade = np.clip(np.where(white & fabric, 1.0, Y / ref), 0.3, 1.9)
    uv = np.zeros((H, W, 3), np.uint8)
    uv[..., 0] = np.clip(U * 8, 0, 255).astype(np.uint8)
    uv[..., 1] = np.clip(V * 8, 0, 255).astype(np.uint8)
    uv[..., 2] = KIND * 100
    Image.fromarray(uv).save(os.path.join(out, 'uv.png'), optimize=True)
    Image.fromarray((np.where(KIND > 0, shade, 0) * 128).clip(0, 255).astype(np.uint8)).save(
        os.path.join(out, 'shade.png'), optimize=True)
    print(f'Wrote uv.png and shade.png: {(KIND > 0).sum()} kit pixels, {(KIND == 2).sum()} of them trim.')


def main(argv):
    if len(argv) < 2 or argv[1] in ('-h', '--help'):
        print(__doc__)
        return
    cmd, args = argv[1], argv[2:]
    if cmd == 'inspect' and len(args) == 2:
        cmd_inspect(*args)
    elif cmd == 'crop' and len(args) >= 6:
        cmd_crop(args[0], *map(int, args[1:5]), args[5], '--classes' in args[6:])
    elif cmd == 'masks' and len(args) == 3:
        cmd_masks(*args)
    elif cmd == 'maps' and len(args) == 3:
        cmd_maps(*args)
    else:
        print(__doc__)
        raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv)
