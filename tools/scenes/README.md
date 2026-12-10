# Scenes that wear the club's kit

A scene is a painted picture, such as the league title celebration, with two
maps the same size as the picture. Through the maps, `compositeKit` in
`src/scene.js` paints the club's own dress into the picture. The pattern lands
where it belongs on every girl, the picture's shading is kept, and faces,
bibs, the ball and the crowd are left alone.

```
public/scenes/<scene>/
  base.jpg    the picture
  uv.png      which pixel of the flat dress belongs at each pixel of a dress
  shade.png   how light or dark the picture is there
```

See a scene in random kits, the ones Surprise me would pick:

```
node tools/scenes/render.mjs league-title 4          # four kits side by side
node tools/scenes/render.mjs league-title 1 1234     # one kit, seed 1234
```

## Making the maps for a new picture

The picture works best with flat colours and a dark outline round each dress,
like the league title one. Paint the kit in two plain colours with white trim.

1. Copy the picture to a working folder as `src.jpg`.
2. Run `python3 find_dresses.py` and look at `masks.png`. Set each girl's box
   and core areas, and each bib, in its settings until every dress is filled
   and nothing else is. Needs numpy and Pillow.
3. Set each girl's waistband row in `make_uv.py` and run it.
4. Copy `src.jpg` as `base.jpg`, with `uv.png` and `shade.png`, into
   `public/scenes/<scene>/` and check with `render.mjs`.

Sleeves show only where the picture has sleeves. The league title girls are
sleeveless, so a kit with sleeves is shown without them there.
