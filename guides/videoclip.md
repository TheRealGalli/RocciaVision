# Videoclips: a whole song made only of points

**Roccia Vision · particle workflow.** For new 3D models, generative environments and music videos, start with [particles](particles.md). Import with `asset` for automatic RVP conversion or create a cloud from formulas with `particles`. Find recipes and inspect parts with `particle_catalog`. Use `particle_video` to direct shots, musical controls and cameras. Keep the model in 3D throughout. Use `render` with `as:"model"` for a native RVP from a scene. Reserve `as:"mesh"` for explicit triangle exports. A legacy `pictures.scene` flattens the model.

For music and framing see [direction](direction.md). Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

For a particular person performing a song, speaking, smiling or recording a podcast, use their actual video. Ask for the exact passage if missing. Read [performance](performance.md) and use the `performance` tool before attempting any synthetic pose study.

This is **one style** of the engine: light on black, one subject, points that travel. The same file can be ink on white paper, letters, triangles, a web page, a 3D body: guide `marks`. The order of work below is good for every style.

One picture, one point for every pixel (1.4 million). The points leave the picture, live a story on the song and go home: the first and the last frame are the picture itself. Nothing is added, nothing fades. About 20-40 ms a frame: three minutes of video in five to eight minutes.

## The order that works

1. **The song first.** `song` (a Roccia Audio project: exact hits, sections, stems) or `asset` + `music` (any file). Read the sections and the strongest moments. Read the words if there are any: the video must have the mood of the song, not of its title.
2. **The picture.** A photograph or artwork of the person (`asset`), or one you draw (`"photo":{"scene":"moon"}`). It decides the world: subject, colours, light. Look at it before anything else.
3. **One line of story.** One subject that changes state, not a list of effects: "a star falls, lights the constellations, burns out, explodes into a galaxy". If an act could belong to another video, it is out.
4. **The table of acts**, on the sections: what happens, which sound moves it, how it becomes the next. Show this to the person in five lines and get a yes.
5. `write`, then `sheet` with 12 to 20 moments: judge the film as a strip of pictures. Change worlds and order now, not later.
6. `sheet` with `passage`: every travel must look good in the middle.
7. `look` at full size on six or seven moments: grain, holes, burnt areas, dark areas.
8. `check`, fix every warn. `render` `quality:"draft"` of 10-15 seconds around the drop and the climax (`from`, `to`), then the whole.

## The file

```json
{"size":[1080,1350],"photo":"assets/cover.png","colors":{"main":"#7a5cff","second":"#4fa0ff"},
 "music":{"file":"assets/song.wav","voice":"assets/voice.wav","timing":"assets/song.timing.json"},
 "acts":[
  {"world":"photo","set":{"wave":18,"relief":"60*smooth(1,5,t)"},"camera":{"distance":"1500-60*smooth(0,8,t)"}},
  {"world":[{"name":"stream","share":0.94},{"name":"stars","share":0.06}],"from":{"section":"verse1"},
   "travel":{"seconds":3,"wave":"center","flow":1.2},"camera":{"distance":1300,"turn":{"speed":"6+10*kick","from":-20},"tilt":12}},
  {"world":"photo","from":{"section":"outro"},"travel":{"seconds":4,"wave":"scatter"}}],
 "titles":[{"text":"yourname.com","from":{"section":"outro","bar":2},"to":{"section":"outro","bar":5}}]}
```

- **Times**: seconds, `{"bar":n,"beat":n}`, or `{"section":"hook","time":2,"bar":1}` (the second hook, one bar in).
- **Numbers**: every number of `set`, `camera` and `light` can be a formula with `t` (seconds in the act), `T`, `p` (0-1 through the act), `beat`, `bar`, `kick snare hat bass harmony effects voice energy rise impact` (always there: 0 when the song does not have them) and every hit list of the song. What advances is `{"speed":"200+300*kick"}`: the road travelled, so a kick pushes and never jumps back.
- **`set`** also accepts for every world: `light scale x y z turn tilt roll`, `tint` (0-1, main colour toward the second) and `pure` (0-1, white grains take the main colour: use 0.5-0.9 when a strong colour must stay strong).
- **Camera**: `distance turn tilt roll lens x y z` (degrees; `lens` 1500 normal, 900 wide, 2600 tight), `shake` (tie it to a hit: `"0.6*kick"`), `blur` + `focus`.
- **Light**: `exposure tone glow whiteGlow`. **Colours** per act, two at most, close to each other.
- **The picture as a world**: if its background is not black its edges show when the camera turns: keep `turn` under 8 degrees or bring the camera a little closer (`distance` 1350).
- **Travel**: `seconds`, `wave` (`center left right top bottom scatter out dark together`), `spread` 0-0.95 (0 all together, 0.8 a long wave), `swirl` (its sign turns the other way), `flow`, `threads` (0-1, default 0.94: the points travel gathered in threads, like a river; 0 = loose dust), `path` (the shape of the river: `vortex`, `river`, `column`; without it they alternate), `before` (0.5 = its middle falls on the beat). `"cut":true` is a camera cut: at most one or two in a song, on a strong hit.
- **Worlds together**: up to three, `share` divides the points. One leads (0.8 or more), the others are air: stars, dust, a beam.
- `worlds` lists the library; guide `worlds` explains how to write a new one.

## Worlds that work, with numbers already tried

| World | Good for | Numbers |
|---|---|---|
| `nebula` | calm verses, sky, colour | `form` 8, or `form` 5 `stretch` 0.1 `size` 1600, or `form` 12 `stretch` 1. The first time a form takes 3 seconds |
| `galaxy` | climax, hook | camera `tilt` 52; explosion that becomes arms: `"open":"smooth(0,2.6,t)"`; `lift` under 300 |
| `comet` | intro, one thing alive in the dark | `swirl` 1, `travel` `{"speed":"800+300*kick"}`, camera `turn` -88 `tilt` 4; dust that rises: `"rise":"smooth(0,6,t)"` |
| `burst` | the frame of the strongest hit | starts on the hit; fan: `rays` 160 `loose` 0.6 `flat` 1 `bend` 1.5 |
| `vortex` | verse that pulls forward | tunnel: `funnel` 1.6 `throat` 170 `turns` 2.2, camera `tilt` 88 `y` 0 `distance` 1000 `lens` 900 |
| `ring` | pre-hook, chase | `masses` 3 `size` 620 `radius` 520 `tail` 0.9 |
| `planet` | first verse, a body with a voice | ring that detaches: `"ring":"smooth(4,9,t)"`, camera `"distance":"1560+800*smooth(3,9,t)"` |
| `orbits` | groove | alone, or behind `planet` with `inner` 470 `outer` 1400 `roll` -28 |
| `blackhole` | the star of the video | `"born":"smooth(0,2.5,t)"`, camera `"tilt":"3+30*smooth(2,6,t)+52*smooth(7,12,t)"`; `swell` 0-2.5 is how much it beats; `oneside` 0.7 if the bright side burns |
| `collapse` | the bar before the climax | default: it falls to true black by the end of the act, then `"cut":true` |
| `bloom` | restart after black | default, for 4-5 seconds; longer it needs `twist` or a moving camera |
| `terrain` | fast verse | toward a tunnel: `"fold":"0.6*p"` `valley` 180 `height` 900 |
| `tunnel` | speed, double time | cloud of threads: `loose` 0.6 `gap` 0.7 |
| `shards` | something breaks | `"open":".25+.75*p"`; whole and beating: `".05+.06*kick"`; coming together: `".67-.62*smooth(.05,.95,p)"` |
| `beam` | thin layer over a body, never alone | `share` 0.12, `"charge":"smooth(0,6.8,t)"`, `"shot":"step(7.5,t)*exp(-(t-7.5)/.16)"` |
| `stream`, `stars` | road between two ideas, air | `stars` at `share` 0.03-0.08 |

A sequence that never fails: `collapse` to black, `cut` on the hit, `blackhole` that opens, closes again (`born` times `(1-smooth(11.4,12.4,t))`), `cut`, `bloom` or `burst`, `galaxy`.
In 9:16 bring the camera closer or raise `size`: the worlds are wider than tall. Without a timing file everything is darker: raise `exposure`.

## What makes it state of the art

- **The mass moves, not the drawing.** People remember how a million points breathe with the song. No line figures, no outlines, no icons, no explained symbols. Geometric, never rigid.
- **Every sound has one job, and keeps it.** Kick: pushes outward, opens, swells. Snare: twists, lights a rim. Voice: relief, waves that run through the matter. Bass: weight, camera. Bells or melody: single stars that light up. Effects: the big events.
- **Waves, not flashes.** A hit travels through the matter from a centre. Full-screen flashes tire the eye and can harm: three a second at most.
- **Something happens in the first second**, and a real change within three: on social video that is when people leave.
- **Something big every 4 bars**: new act, new side of the camera, a number that turns over. Never three seconds without readable movement.
- **Empty before full.** One or two bars almost black, one thing alive, then the climax on the exact frame of the hit. The darkness is what makes it big.
- **One subject, same axis, same light.** The rings are born from the sphere, the disc from the rings, the black hole from the disc.
- **The camera has weight**: it starts and stops slowly, one idea per act.
- **Two colours and white**, and a lot of true black (on paper: two inks, and a lot of empty paper).
- **The end is quiet.** Titles need a dark, still background; the words are made of the same points; last still 0.8 s.
- **Words on screen: none**, except a name or an address at the end. Lower case reads better than mixed case.

## A shape that works for a rap or reggaeton song (2 to 3 minutes)

| Song | Picture |
|---|---|
| Intro, before the voice | the photograph wakes up: one thing moves in the first second |
| First verse | the first change of state, the voice draws relief |
| Hook | the mass opens, camera wider, kick at its strongest |
| Second verse | travel: terrain, tunnel, stream; forward speed grows |
| Second hook | the star of the video (black hole, galaxy), the longest held image |
| Breakdown | everything slows down and goes out, one light follows the voice |
| Climax | burst on the frame of the hit, then the richest world |
| Outro | the points go home, title, the photograph |

Complete works to read before writing yours: `examples/videoclips/` (`stili.json` shows one subject in nine looks).

## Before you say it is finished

Name three defects. Look at the darkest and the brightest act side by side: do they belong to the same film? Watch where kick and snare are dense: does it pulse or does it tremble? `check` says photo 0 different pixels at start and end; the finished `render` says `flashes` under 3 and `sound.clean` true. You cannot hear: say it, and ask the person to listen before publishing.
