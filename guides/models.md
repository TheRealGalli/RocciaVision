# 3D models: draw, print artwork, move, make light, use

**Roccia Vision · particle workflow.** For new 3D models, generative environments and music videos, start with [particles](particles.md). Import with `asset` for automatic RVP conversion or create a cloud from formulas with `particles`. Find recipes and inspect parts with `particle_catalog`. Use `particle_video` to direct shots, musical controls and cameras. Keep the model in 3D throughout. Use `render` with `as:"model"` for a native RVP from a scene. Reserve `as:"mesh"` for explicit triangle exports. A legacy `pictures.scene` flattens the model.

For music and framing see [direction](direction.md). Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

`render` with `as:"mesh"` turns a scene into files for games, sites, videos, Blender, 3D printing. No AI: the shapes you wrote become triangles, and colours, relief and shade are read again from your formulas. Two ready examples: `examples/models/packet.json` (artwork on a packet) and `cassette.json` (moving parts).

**Ready to use**: `examples/models/corona.glb` (the Roccia crown, gold with red stones; `corona.js` next to it writes it from formulas and shows how to build your own), `packet.json`, `cassette.json`, `examples/maschera.json`.

## Draw a good model
1. **Measure the real thing.** Write width, height, depth in millimetres, then scale so the longest side is about 2 units. Wrong proportions are the first thing people notice.
2. **One object for every piece that exists**, each with a `name`: body, lid, label, screw. Never one lump. Names become the names of the nodes in the file.
3. **Big shapes first**, then `sketch` and look at the lines from three sides (change `camera.from`). Correct proportions now.
4. **Then what makes it real**: small rounded edges (`round` 0.01-0.05: nothing real is perfectly sharp), thickness (`shell`, `thickness`), holes (`carve`), joints, screws, a gap between a lid and its box.
5. Materials last. Metal needs something to reflect: a lamp in front.
6. Look close with `look` on each piece before exporting.

- Pieces that touch must go a little into each other (0.01) or stay a little apart. Two surfaces in exactly the same place flicker. The same hole through two pieces: make one a little wider.
- Only closed objects are exported. A `plane` or an endless `terrain` is left out, and the answer says so.

## Artwork on an object: `print`
On any object, one drawing or a list (the last is on top):

```json
{"name":"packet","shape":"box","size":[2.2,1.06,0.17],"round":0.014,"material":{"color":"#0e2e2f","rough":0.42},
 "print":[{"image":"assets/cover.png","on":"front","size":"stretch"},
          {"drawing":{"text":"NOTTILUCA","font":"anton"},"on":"front","at":[-0.5,0.24],"size":0.98,"color":"#f2c14e","metal":1,"rough":0.16},
          {"color":"#f3e7cf","on":"back","size":[2,0.86],"round":0.05}]}
```

- **What**: `image` (a file of the project), `svg` (written here, without text or links inside), `drawing` (path, polygon, text) with `color`, or only `color` = a flat rectangle.
- **Where**: `on` front, back, left, right, top, bottom, `"around"` (cylinders, cans, bottles), `"all"`, or a list. `at` [right, up] from the middle of that side, `turn` in degrees.
- **How big**: `size` = width, `[w,h]`, `"cover"`, `"stretch"`; without it, as large as fits. `tile` repeats it. `round` corners.
- **Ink**: `metal` and `rough` of its own (foil: metal 1, rough 0.15), `opacity`.
- The front is what looks at +z before the object turns. The print turns and moves with its object. Around: one full turn is 2 × 3.1416 × radius wide.
- Artwork as large as 2000 pixels on its long side is enough. Real brands: only if the person owns them.

## Movement
Write `at`, `rotate`, `scale` with `t`: `"rotate":[0,0,"t*120"]`. In the `.glb` the piece gets its own node, its `pivot` as centre, and an animation.
- The shortest clean loop is found alone (0.25 to 30 s). `"t*120"` closes in 3 s, `"sin(t*2)"` in 3.14 s. Two pieces: speeds that repeat together. If it never closes, the answer says so: give `seconds`.
- An arm with a hand: a `union` with the moving hand inside. The hand becomes a child of the arm.
- Only place, turn and size travel. A shape that bends, melts or changes with time keeps its first shape; in pictures and videos it moves as written.

## Weight: `model` in the scene
```json
"model":{"metres":0.11,"origin":"base","faces":3000,"lods":2,"texture":2048}
```

| option | |
|---|---|
| `metres` | real length of the longest side. Without it 1 unit = 1 metre |
| `origin` | `scene`, `centre`, `base` (stands on the floor: right for games) |
| `faces` | at most this many triangles. Sides, holes and edges stay sharp; with it, drawn colours go in a texture |
| `lods` | 1 to 4 files, each about 40% of the one before, for objects far away |
| `merge` | true: all that stands still becomes one piece, fewer draw calls |
| `textures`, `texture`, `picture` | `"auto"`, true, false · 256 to 4096 · png or jpeg |
| `detail` | 24 to 256 (96): higher for thin or curly shapes, before the lightening |
| `tolerance`, `normals`, `seconds`, `fps` | how much the surface may move (0.0004) · relief in a texture · length and samples of the movement |

Without `faces` triangles that change nothing are removed anyway: a box is 12. Good numbers: small object in a game 500-3000, main object 5000-20000, site 5000-30000 and under 1 MB, phone game 300-1500. Under about 500 triangles, objects with many small round parts break: look at every lod.

**The answer has a `check`**: `ok` (structure, sizes, normals, no empty triangles), `closed` (needed for 3D printing), `triangles`, `drawCalls`, `kb`; then `metres`, `seconds`, `notes`. Read the notes to the person if something was left out. The export of an object with a 2048 texture takes 10 to 30 seconds.

**Files**: `name.glb`, `name-lod1.glb`..., `name.stl` (millimetres, z up), `name-model.html` (opens with a double click: turn it and look), `visions-model.js` (the viewer). The `.glb` is in metres, y up, front towards +z.

## Use it
- **Site**: `<visions-model src="packet.glb" drag spin="15" alt="...">` or `<VisionsModel>` in React: guide `web`.
- **three.js**: `new GLTFLoader().load('packet.glb', g => { scene.add(g.scene); mixer = new AnimationMixer(g.scene); g.animations.forEach(a => mixer.clipAction(a).play()) })`, with an environment map or metal stays black. React Three Fiber: `useGLTF`, `useAnimations`.
- **Unity**: package glTFast, drag the file in. **Godot** 4: drag it in; movement is in the AnimationPlayer, turn its loop on. **Unreal**: Import, Interchange. **Blender**: File, Import, glTF. All read size, names, textures, movement.
- **3D printing**: the `.stl`, only with `closed:true`; walls of at least 1 mm; pieces that cross each other are joined by the slicer.
- **Inside a video** use `{"source":"assets/packet.rvp"}` in a particle shot or `{"world":"model","set":{"scene":"assets/packet.rvp"}}` in a native act. Set the camera on the act.

## Limits
- Good for objects: packaging, products, furniture, instruments, jewels, machines, logos, letters, stylised things. Faces, hands, animals, cloth: only simple and stylised.
- No bones and no skin that bends (characters that walk): pieces that turn, like a puppet, yes.
- Glass becomes transparent colour (.35), without true refraction. Soft light under the skin, fog and sky do not travel.
- Lamps do not travel: every program lights the model in its own way. Only `visions-model` finds the lamps of the scene again (`light="scene"`).
- Compressed `.glb` files (Draco, Meshopt, KTX2) cannot be read: export them again without compression.
