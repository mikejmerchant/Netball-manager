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

## Making a new scene

Ask Claude Code to use the `scene-mapper` agent (`.claude/agents/scene-mapper.md`)
with the picture and a name for the scene, for example:

> Use the scene-mapper agent to make a scene called coach-of-the-month from
> ~/Pictures/cotm.png

It writes the scene's settings, makes and checks the maps, and installs the
scene. One picture per run. Several can run side by side.

The picture works best with flat colours and a dark outline round each
dress, like the league title one. Paint the kit in red and navy with white
trim, and keep any bibs or badges as plain shapes.

### By hand

All the image work is done by `scene_maps.py`; a scene only needs its
settings in `configs/<scene>.json` (the format is at the top of the script,
and `configs/league-title.json` is an example). Run `python3
tools/scenes/scene_maps.py --help` for the commands. Needs numpy and Pillow.

1. `inspect` the picture, and `crop` round each girl, to read coordinates.
2. Write the config: a box round each dress, cores inside it, the bibs.
3. Run `masks` and look at `masks.png` until every dress is filled and
   nothing else is. Set `waist` for any girl whose waistband it misses.
4. Run `maps`, copy the picture in as `base.jpg`, and check it with
   `render.mjs` on the working folder.
5. Copy `base.jpg`, `uv.png` and `shade.png` into `public/scenes/<scene>/`.

Working folders go in `tools/scenes/.work/`, which git ignores.

Sleeves show only where the picture has sleeves. The league title girls are
sleeveless, so a kit with sleeves is shown without them there.
