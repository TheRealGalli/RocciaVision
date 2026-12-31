# Worlds: how points move

Use [geometry](geometry.md) for reusable geometric acts, rigid outlines and cue_sheet timing checks.

For videoclips use [direction](direction.md) first. Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

For a person or creature, start with the 2D workflow in [drawing](drawing.md). Reserve character geometry for explicit 3D requests.

Use `avatar` with a top-level photo and calibrated `scene.landmarks` for a frontal point portrait. Use `model` for 3D masks. Both accept the same voice track via `set.face`. Guide `face` covers the five mouth shapes, blinking, brow movement, smiles and word timing. The lamp angle in `model.set.light` is measured in degrees. Use `bright` to change brightness.

A video is made of acts, an act is one to three worlds, a world is one function that says where every point is at one moment. The library is in `engine/core/worlds/`; `worlds` lists it with every number. When nothing in it fits, write your own inside the video:

```json
"worlds":{"petals":{"set":{"radius":[320,"size"],"open":[0,"0 closed, 1 open"]},"light":{"exposure":1.3},
 "wgsl":"fn w_petals(i:u32,P:u32)->R{ var o:R; ... return o; }"}}
```

It is WGSL, the language of the graphics chip: mathematics only, it cannot touch files or the network. It is compiled when you save: errors come back with the line.

**What you receive.** `i`: the number of the point (0 to NP-1; its pixel is `i%W`, `i/W`). `$name`: one of your numbers, already moved by its formula. `tt`: seconds from the start. `p(P).x` seconds inside the act, `p(P).y` 0 to 1 through the act.

**What you return.** `o.p` place (x right, y up, z toward the camera; the picture is 1080 units wide on its short side, centred on 0), `o.w` white, `o.r` main colour, `o.k` second colour, `o.o` the point's own colour in the photograph. About 0.05 to 0.6 each: light adds up where points gather. Leave a point at zero light to hide it.

`p(P+1u).w` is the share of points this world has: divide the light by it to keep the same brightness as a small layer.

**Tools already there.** `h(i,k)` chance 0-1, always the same for that point (use a different k each time) · `sfera(i,k)` a direction · `gauss(i,k)` · `no fb` noise in 2D, `nd(q)` 3D noise (`.w` value, `.xyz` slope), `fb3` · `corrente(place,1/size,force,time,steps)` smoke and water, the most useful of all · `ruota(v,axis,angle)` · `sm(x)` smooth 0-1 · `voce(time,band)` spectrum of the voice, band 0 low to 1 high · `env(time)` loudness of the voice · `musica(time,n)` 0 kick, 1 bass, 2 harmony, 3 effects, 4 snare · `G[i]` the photograph: `.x` light, `.z` soft relief · `C[...]` free data prepared by the world. A world that carries its own colours sets `o.o` (how much light), `o.c` (which colour) and `o.h` above 0.

**Rules that make it beautiful**
- Every frame depends only on time: no memory. Something that advances is a `{"speed":"..."}` number, or a function of `tt`.
- A sound becomes a wave when you read it in the past: `musica(tt-distance/speed,0)`. This is what ties picture and music, far more than a flash.
- Chance belongs to the point (`h(i,k)`), never to time: otherwise it flickers.
- Never split points with `i%n`: neighbours in the picture would leave together and draw stripes. Use `u32(h(i,190u)*n)`.
- Uneven density: a few bright grains (`pow(h(i,k),8)`) on many faint ones. Even fog looks poor.
- Structure at three sizes: the big shape, the threads or bands, the grain.
- No drawn outlines, no icons. The shape is where the points gather.
- Keep it under 40 ms a frame: at most three calls of `corrente`, loops of a few steps.

**A world of the library** is a file `engine/core/worlds/<name>.js` that exports `{name, about, set, light?, camera?, common?, calm?, wgsl, free?(ctx), sheet?(rows,numbers,ctx)}`. `set` holds up to 64 numbers as `[default, "what it does and its range"]`; a default can be a formula or `{"speed":"..."}`. `data(ctx)` receives `{set,hits,sections,seed,from,to,sec,W,H,U,canvas,Path,build}` and returns a Float32Array of vec4 prepared once: its start arrives in `p(P).z`, its length in `p(P).w`. `takes:["text","path"]` names words that are not numbers. The file must also be added to `worlds/index.js`. It runs in Node and in the browser: no `node:` imports. `sheet` may write the shared rows of the camera stage: 12 (centre) and 15 (`[strength,0,0,radius]`) are the lens of gravity; its context gives `T A com calm U` and `here` (0 to 1, how much the act is present while travelling).

## Depth and materials

The photo world can light relief with `set.sculpt` (0–1), `azimuth` (degrees from the upper left) and `softness` (gradient radius, default 8 scene units). The gradient uses the existing height field. Use `camera.air` for exponential attenuation per 1000 units beyond focus. Positive `camera.depthTint` (−1 to 1) warms near RGB and cools distant RGB. White points shift toward the second and main colours respectively. Defaults are neutral. A custom world can enable `depthLight:true` for `rlNormal`, `rlLight`, `rlAir` and `rlProject`. See [materials and motion](parts.md) to isolate the response of fibres to wind.
