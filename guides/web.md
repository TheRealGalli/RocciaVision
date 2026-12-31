# Living elements for sites, and 3D models

**One shape**: `render` with `as:"web"` writes `name.visions` (the marks), `visions-player.js` (no libraries) and a ready page. Around 18,000 marks weigh 290 KB, less when the server compresses.
**Many shapes**: `morph` puts 2 to 6 scenes in one file: the same marks become each shape in turn.

```html
<script src="visions-player.js" defer></script>
<visions-shape src="record.visions" play="auto" drag spin="10" alt="A record player made of letters"></visions-shape>
```

- `play`: `auto` (assembles when seen; with many shapes it goes through them), `scroll` (the page scroll drives it), `manual` (`element.to(1, 1.5)` or `element.progress = 0.4`; -1 is a flat sheet of letters).
- `drag`, `spin` degrees per second, `size` of letters, `fit`, `hold` seconds, `paper` for light backgrounds, `ground` 0..1 how solid the surfaces are.
- Movement written with `t` in `at`, `rotate`, `scale` of top-level objects is kept (a 6 second loop: use speeds that repeat, for example `"t*60"`).
- Only closed objects travel: no infinite plane, no fog, no sky. Light is recalculated live.
- It stops when out of sight and respects "reduce motion". Always write `alt`. Keep 15-20 thousand marks for phones.

**3D model**: `as:"mesh"` writes `.glb` (materials, printed artwork, movement; for sites, games, Blender), `.stl` (3D printing), a ready page and `visions-model.js`, a viewer without libraries (WebGL2, 21 KB). How to draw one, weight, games: guide `models`.

```html
<script src="visions-model.js" defer></script>
<visions-model src="packet.glb" drag spin="15" alt="A packet of rolling papers"></visions-model>
```

- `drag` (also arrow keys), `zoom` (wheel, two fingers), `spin` degrees per second, `turn` and `tilt` starting degrees, `fit` (0.92), `exposure`, `speed` of its movement, `still` (it does not start).
- `light`: `scene` (the lamps of your scene, the default), `studio`, `soft`, `day`, `sunset`, `night`, `dramatic`. The background is transparent: the page shows behind.
- From code: `element.play()`, `pause()`, `time = 1.2` then `kick()`; events `ready` and `error`. What you write inside the tag shows if the model cannot load.
- It reads any uncompressed `.glb`, not only ours.

**React** (18, 19, Next.js): `render` leaves `visions-react.jsx` in `out/` with the two readers it calls: copy the three files in one folder of the site. Nothing runs on the server, everything is freed when the component goes away.

```jsx
import { Visions, VisionsModel } from './visions-react.jsx'
<VisionsModel src="/packet.glb" drag spin={15} alt="A packet of rolling papers" />
<VisionsModel src="/cassette.glb" time={scroll * 3} alt="A cassette" />   // you hold its time
<Visions src="/record.visions" play="manual" to={step} drag alt="A record player made of letters" />
```

**Sketch**: `as:"sketch"` writes an SVG of the angular lines, good for logos, icons, laser cutting.
**Text**: `as:"text"` for README files and terminals.
