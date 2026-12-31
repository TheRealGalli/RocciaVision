# Scene language

```json
{"size":[1080,1350],
 "camera":{"from":[0,1,6],"to":[0,0,0],"lens":50},
 "light":"studio",
 "fog":{"color":"#0b0d13","density":0.08},
 "objects":[{"name":"vase","shape":"lathe","profile":[[0,-1],[0.5,-1],[0.2,0.2],[0.3,0.9],[0,0.85]],"material":"ceramic"}]}
```

y goes up, z comes towards the viewer, x to the right. Sizes are full width/height/depth. Angles in degrees. Start with subjects about 2 units tall and the camera 5 to 7 units away.

**Any number can be a formula in quotes**: `"0.2*sin(t*2)"`. Names: `t` seconds in the shot, `T` seconds in the film, `p` 0..1 along the shot, `beat`, `bar`, the music signals (`low`, `mid`, `high`, `energy`...), your own `vars` (declared at the top of the scene: `"vars":{"open":"smooth(0,2,t)"}`), and `i` (the copy number inside `ring` and `repeat`). In colours, bumps, displacements and heights also `x y z` (object space) and `nx ny nz` (surface direction).
Functions: sin cos tan asin acos atan atan2 abs min max pow sqrt exp log floor ceil round fract mod sign, `clamp(v,a,b)`, `mix(a,b,k)`, `step(edge,v)`, `smooth(a,b,v)` (soft step), `length(...)`, `pulse(v,width)`, `tri(v)`, `noise(x,y,z)` (-1..1), `fbm(x,y,z,octaves)` clouds and stone, `ridge(x,y,z,octaves)` mountains, `cells(x,y,z)` distance from borders of cells (cracks, scales), `dots(x,y,z)` distance from scattered centres (craters, pores), `hash(x,y,z)` 0..1. Choices: `a>b?c:d`.

**Shapes**
| shape | properties |
|---|---|
| sphere | r |
| box | size [w,h,d], round |
| ellipsoid | size [w,h,d]; `square` 2 = egg, 3 to 5 = soft cushion (old microphones, cars, phones), 10 = almost a box |
| cylinder | r, h, round |
| cone | r (bottom), r2 (top), h, round |
| capsule | a [x,y,z], b [x,y,z], r, r2 |
| torus | R, r (lies flat) |
| plane | infinite ground, move it with at |
| lathe | profile [[radius,height],...] bottom to top; smooth false for hard edges; thickness makes it hollow |
| extrude | drawing, depth, bevel |
| text | text, font (anton, manrope, mono), size = height of a line, depth, bevel |
| tube | points [[x,y,z],...], r (number or one per point), closed, smooth |
| terrain | height formula of x,z; size limits it; max = highest point |
| gem | r, sides, table, crown, pavilion (degrees) |
| formula | d = distance formula of x,y,z; bound = radius that contains it. Use it for any surface that is not in this table |

`drawing` is one of `{"path":"M0 0L..."}` (SVG), `{"polygon":[[x,y],...],"smooth":true}`, `{"text":"..."}`, `{"image":"assets/logo.png","threshold":0.5}`, with `size` for the longest side (for `text` inside a drawing too).

**Combine**: `{"op":"union|subtract|intersect","items":[...],"smooth":0.1}`. `smooth` melts the joint. `carve`: objects cut out of this one.

**On every object**: `at` (moves it), `rotate`, `pivot` (the point, in the object's own space, that stays still while it turns: a pendulum hanging from y 4 is `"pivot":[0,4,0]`), `scale`, `mirror` ("x","xz"), `repeat` {axis,every,count} (copies are centred on `at`: 5 copies go from -2 to +2 times `every`), `ring` {count,radius} (around y), `twist`, `bend`, `taper`, `shell` (hollow), `offset` (grow), `displace` {"by":formula,"max":number}, `material` or `color`, `name`, `hide`, `safe` (0..1, lower it if a deformed surface shows holes).

Give a **name** to everything: names are how you patch, how objects become each other, and how `check` talks to you.

**Colours**: `"#d9a441"`; `{"mix":["#000","#fff"],"by":"formula 0..1"}`; `{"stops":[[-0.3,"#555"],[0.4,"#eee"]],"by":"fbm(x*2,y*2,z*2,5)"}`; `{"color":"#fff","gain":"formula"}`; `{"add":[...]}`.

**Parts**: describe a shape once, `"parts":{"rib":{"shape":"box","size":[0.1,1,0.1]}}`, then place it: `{"part":"rib","at":[1,0,0],"material":"gold"}`, also inside `items` and `carve`.

**Also at the top of a scene**: `exposure` (1), `glow` {amount,from}, `bounces` (2: how many times light is reflected; 1 is faster, 3 for glass and facing mirrors), `far` (80).

**Reuse**: `{"extends":"other-scene","objects":{"moon":{"material":"gold"},"fog":null}}` changes only what you name.

**Marks** (how the picture is printed): `"marks":{"marks":"letters|code|digits|dots|strokes|blocks","cell":[6,9],"paper":"#f2ead8","text":"your words written through the picture","font":"mono","viewer":"software|eye","align":false}`. Free letters are laid like bricks, so rows do not show as lines from far; `"align":true` keeps straight rows for a picture that must look like a page of code. The average colour of every cell is exact, so from far it is a photograph.
