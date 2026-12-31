# Marks, backgrounds, pictures: every look with the same engine

**Roccia Vision · particle workflow.** For new 3D models, generative environments and music videos, start with [particles](particles.md). Import with `asset` for automatic RVP conversion or create a cloud from formulas with `particles`. Find recipes and inspect parts with `particle_catalog`. Use `particle_video` to direct shots, musical controls and cameras. Keep the model in 3D throughout. Use `render` with `as:"model"` for a native RVP from a scene. Reserve `as:"mesh"` for explicit triangle exports. A legacy `pictures.scene` flattens the model.

A video is a `background`, some worlds made of a million points, the `marks` the points become, and `pictures` that live inside. Everything here can stand at the top of the file (for the whole video) or inside one act; while an act becomes the next, background, ink and marks travel too.

```json
{"size":[1080,1350],"background":"#f4efe4","colors":{"main":"#1f4e8c","second":"#d0342c","ink":"#141414"},
 "marks":{"shape":"letters","cell":[8,12]},
 "acts":[{"world":"galaxy"},{"world":"planet","from":6,"background":"mesh","marks":{"shape":"triangles"}}]}
```

`duration` in seconds is needed when there is no `music`; `fps` 30 by default, 24 to 60. Sizes: 1080×1920 stories and reels, 1080×1350 posts, 1920×1080 screens.

## background
- `"#ffffff"` a colour. `{"gradient":["#101c3a","#c0563b"],"angle":90}` two to four colours.
- `"aurora"` or `{"name":"aurora","colors":["#..."],"set":{"speed":0.2}}`: moving backgrounds. The tool `worlds` lists them with their numbers.
- `{"picture":"sky","dim":0.4}` one of the `pictures`, darker by `dim`.

## mode: how the points lie on it
- `light`: they shine and add up. For dark backgrounds.
- `ink`: they darken the paper, like printing. Chosen by itself when the background is light.
- `solid`: marks with their own colour that cover each other, near over far. For 3D bodies and flat graphics.

White points become `colors.ink` in `ink` and `solid`. A photograph under ink keeps its own colours when `marks` are pixels; with letters it is written in ink. A picture on black that must sit on paper: `{"world":"photo","set":{"negative":1}}`.

## marks: what a point becomes
| Property | What it does |
|---|---|
| `shape` | `pixel` (default, a point per pixel), `letters capitals digits code blocks`, `dots rings squares frames triangles diamonds hexagons stars sparks lines dashes crosses arrows hearts drops leaves moons`, `{"path":"M..Z"}` any drawing of yours, `{"text":"ROCCIA"}` only those letters, or a list of these |
| `text`, `font` | with `"shape":"text"` the words are written in order through the figure; fonts `mono anton manrope` |
| `cell` | `[8,12]` pixels for each mark: small = detail, large = graphic. One for the whole video |
| `size` | 1 fills the cell. `"1+.6*kick"` |
| `bySize`, `byColor`, `change` | light changes the size, or the colour; `change` 0-10 makes letters change over time |
| `turn`, `follow` | degrees; `follow` 1 turns the mark along the movement: with `lines` it draws the wind |
| `vary` | 0-1, sizes all different |
| `pixels` | 0-1, how much of the fine points stays under the marks. 0.3-0.5 makes marks rich instead of poor |
| `gain` | default 5: more light in each mark |

Marks work on **big masses with light and dark**. Thin things (dust, threads) become confetti: raise `pixels`, or make the cell smaller.

## pictures: things that live inside the video
```json
"pictures":{"face":"assets/face.png","dance":{"clip":"assets/dance.mp4"},"card":{"web":"card.jsx"}},
"acts":[{"picture":"dance","set":{"relief":60}},{"world":"galaxy","from":6},{"picture":"card","from":9}],
"over":[{"picture":"card","from":1,"to":4,"in":0.4,"out":0.4,"blend":"normal"}]
```
- A picture can be a **world** (`"picture":"dance"`): made of points, it can open, travel, become letters. It can be the **background**. It can stay **over** everything, intact: titles, logos, interface.
- Sources: an image; a **clip**, also with a transparent background (Claude Motion, After Effects); a **web page or React element** (guide `elements`). For an intentional flat projection of a scene, pass `allowFlat3D:true` to MCP `write` or `patch`.
- An element does not know what is behind it: give it a `color` that reads on that background (white on cream disappears, and `check` cannot see it).
- Twelve at most in one video. Every picture is drawn at the size of the video: leave space inside it.

## worlds that draw
- `drawing`: `"text":"BOOM"` or `"path":"M..Z"`, standing in space with thickness. Any logo or object made of lines.
- `model`: `"scene":"assets/ring.rvp"`: a 3D body made of points, with a lamp, that can open in pieces.
- `presence`: a globe of threads that breathes and speaks.

## Taste
- From dark to light, or between two strong colours, give the travel 1.5 seconds or more, or put it on a hit: a fast change of the whole frame is a flash.
- A galaxy, a terrain, a tunnel have no edge: to see them smaller use `set.scale` 0.6, moving the camera away is not enough.
- A round world in marks becomes flat: tilt the light (`sunTurn` 50), smaller `cell`, `pixels` 0.3.
- One idea of mark for each video, two at most. Change it on a section, not at every bar.
- Paper: leave half of it empty. Black ink, one colour. No glow.
- The mark must have a reason: hearts for the hook that says love, digits for money, the letters of the name for the name.
- Look at the smallest size (a phone): if marks cannot be read they are only noise. Make them bigger or go back to pixels.
