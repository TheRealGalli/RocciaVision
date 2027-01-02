<p align="center">
  <img src="docs/roccia-vision.jpg" alt="Roccia Vision · a gold mask dissolving into particles" width="100%">
</p>

<p align="center">
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/MCP-server-111111?style=for-the-badge" alt="MCP server"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/node-20%2B-111111?style=for-the-badge" alt="Node.js 20 or later"></a>
  <a href="#safety"><img src="https://img.shields.io/badge/runs-on%20your%20computer-b08d3c?style=for-the-badge" alt="Runs on your computer"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-b08d3c?style=for-the-badge" alt="Apache License 2.0"></a>
</p>

<p align="center">
  <a href="#watch"><b>Watch</b></a> ·
  <a href="#new-in-11"><b>New in 1.1</b></a> ·
  <a href="#new-in-10-smooth-surfaces-and-points-from-one-scene"><b>Surfaces and points</b></a> ·
  <a href="#start-in-one-sentence"><b>Start</b></a> ·
  <a href="#real-time-interaction"><b>Real time</b></a> ·
  <a href="#a-face-for-a-visual-agent"><b>Visual agents</b></a> ·
  <a href="#one-model-many-uses"><b>Uses</b></a> ·
  <a href="#from-parts-to-motion"><b>Design</b></a> ·
  <a href="#leave-a-trail"><b>Trails</b></a> ·
  <a href="#from-a-song-to-its-video"><b>Music</b></a> ·
  <a href="#change-the-engine"><b>Source</b></a> ·
  <a href="docs/install.md"><b>Install</b></a> ·
  <a href="#limits"><b>Limits</b></a>
</p>

# Roccia Vision

[**Download Vision 1.1.0**](https://github.com/TheRealGalli/RocciaVision/releases/download/v1.1.0/RocciaVision.zip) · [Roccia MCP](https://github.com/TheRealGalli/roccia-mcp) · [Choose modules](https://rocciamcp.com/modules.html) · [Roccia Audio](https://github.com/TheRealGalli/RocciaAudio) · [What’s new in 1.1.0](CHANGELOG.md)

**Describe a film to your AI. It writes the scene as files you can read, and your computer draws every frame.**

Roccia Vision is an open-source engine for particle animation, 3D design and physics. It runs locally, with or without AI.

## Watch

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="https://rocciamcp.com/reel/ruby.mp4"><img src="docs/reel/ruby.webp" alt="Ruby" width="100%"></a><br>
      <b>Ruby</b><br><sub>Thin slabs walk like a spring toy on the snare, stretch in the air and tie themselves into a ring.</sub>
    </td>
    <td width="33%" valign="top">
      <a href="https://rocciamcp.com/reel/pinball.mp4"><img src="docs/reel/pinball.webp" alt="Pinball" width="100%"></a><br>
      <b>Pinball</b><br><sub>The ball hits a target on every cowbell note. The plunger fires it back on the drop.</sub>
    </td>
    <td width="33%" valign="top">
      <a href="https://rocciamcp.com/reel/cube.mp4"><img src="docs/reel/cube.webp" alt="Cube" width="100%"></a><br>
      <b>Cube</b><br><sub>A puzzle made of light bulbs turns one move at a time, bursts open in the silence and solves itself.</sub>
    </td>
  </tr>
</table>

**Click a picture for the whole Reel with sound.** Each one lasts about 15 seconds and draws a million points at 1080×1920.
The web copies are smaller. The music comes from [Roccia Audio](https://github.com/TheRealGalli/RocciaAudio#listen) projects,
so the picture reads the exact time of each hit from the score.

The scenes of these three Reels are not in the repository. For a first film of your own, start from the
[speaking mask](examples/videoclips/README.md).

## New in 1.1

Ask your AI to plan a shot, build one component and reuse it across the scene. The new `vision_studio` tool can combine opaque 3D surfaces and glowing particles under one camera, check the framing and estimate memory before rendering. It exports a still or a silent film. For an existing clip, the planner can also suggest a cut, colour adjustment or overlay.

- [Plan and assemble a scene](guides/studio11.md)
- [Compare rendering options and memory estimates](guides/studio11-comparisons.md)
- [Reuse an effect, material or camera move in another project](guides/studio11-recipes.md)

## New in 1.0: smooth surfaces and points from one scene

<p align="center">
  <img src="docs/one-scene.webp" alt="Left, a gyroscope with smooth metal and enamel surfaces turning on its stand. Right, the same object made of points. It twists like rubber, dissolves into a cloud and rebuilds itself" width="100%">
</p>
<p align="center"><sub>Left, the <a href="examples/solid-orbit.json">example scene</a> as smooth surfaces. Right, a million points sampled from the same 72 parts, enlarged for the point engine. It twists like rubber on a fixed base, dissolves into a cloud, then every point returns to its place.</sub></p>

Version 1.0 adds a second way to draw a film: smooth surfaces, with shadows, reflections and depth of field.
Both start from the same scene file, so you can photograph an object and then make it move like soft matter.

| | Smooth surfaces | Points |
|---|---|---|
| **Use them for** | Product shots, objects, glass | Things that bend, dissolve, rebuild or follow a song |
| **Shape** | Spheres, boxes, cylinders, capsules and rings, up to 512 in a scene | Any formula, lettering, and your own GLB, OBJ, STL or PLY files |
| **Motion** | Each part follows keyframes, which can come from the score | The whole body can have mass, inertia and damping |
| **Sound** | The film comes out silent, then you add the track | The film is made with its song, hit by hit |
| **Not there yet** | Light bouncing between objects, caustics. Glass runs on the CPU only | Real refraction. Films need a graphics chip |

To twist an object, give the shot an elastic body and pin one side. `scatter` turns it into a cloud and brings it back.

```json
{"effect":"elastic","set":{
  "elastic":{"pin":"bottom","origin":[90,190,0],"radius":130,"twist":3300,"push":[1000,-650,0],"hit":"kick"},
  "scatter":"0.44*smooth(3,4,T)*(1-smooth(4.4,5.6,T))"}}
```

With `"hit":"kick"` the twist lands on every kick of your song. `T` is the time in seconds. [Elastic matter](guides/materia.md)
lists the numbers you can change.
The [1.0 workflow](guides/vision-one.md) goes from the first preview to the film.

## What makes it different

| | What happens | Strong at | Weak at |
|---|---|---|---|
| **AI video model** | A model predicts the pixels | People, faces, realism | Changing one detail means generating the clip again |
| **Blender** | A complete 3D program, by hand or driven by an AI | Realism, characters, manual control | Large and general. You build the link with the music yourself |
| **Roccia Vision** | The AI writes shape, motion and camera. The engine computes the frames | Objects that bend, break, rebuild and follow a song | Realistic faces, hands, fur, crowds and full light simulation |

Most particle systems emit dots for smoke or sparks. Here the dots *are* the object. Each one remembers its position,
its colour, the direction it faces and the part it belongs to. A cube can burst and close again with every piece in its place.

**What a Reel costs.** Across 23 Reels made with Claude Opus 5.6, the model wrote about 45,000 to 50,000 tokens per Reel,
plus the context it read again along the way. The final render takes about a minute on an M1 Mac with 8 GB.
This leaves out previews, the music and the work on the engine.

## What you can edit

Open the extracted folder in your MCP client and ask it to read [AGENTS.md](AGENTS.md). If you downloaded the complete Roccia MCP workspace, open its root folder. Follow the [setup guide](docs/install.md) to install dependencies.

Start with a mechanism. Give each piece a name and a dimension. Pull it apart to explain how it works, follow a
collision in slow motion or make the pieces fall into place on the beat. The geometry lives in a readable file.
A new shot can use the same parts, the same motion and a different camera.

You can work at three levels. Edit a number in a scene, write a new shape as a formula or
[change the engine itself](#change-the-engine). An MCP client can make those edits with you. The engine runs on
your computer, with no rendering credits or watermark. Your AI provider may charge for its own services.

<p align="center">
  <img src="docs/gallery.jpg" alt="A microphone half solid gold and half points, a rose, a record player, a cassette, a galaxy, a black hole, a tree and a fractal" width="100%">
</p>
<p align="center"><sub>The microphone shows the surface and its underlying points. The examples below use local geometry and simulations. The cover is an illustration.</sub></p>

## A shape is a file you can read

The mask starts with a face, a cut for the eyes and a metal. The [whole file](examples/maschera.json)
adds nose, brows and lips in the same way.

```json
{"name":"mask","mirror":"x","material":"gold","op":"subtract","items":[
  {"shape":"ellipsoid","size":[2.05,2.9,1.7]},
  {"shape":"ellipsoid","size":[0.52,0.2,1.2],"at":[0.42,0.36,0.75]}
]}
```

Change `0.2` to `0.36` and the eyes open wide. For a blink, keep the same geometry and move its points.

## A face for a visual agent

*“Mi senti? Parliamo?”* The mask lowers its brows, blinks in the pause and lifts its brows on the first *a* of *Parliamo*.

<p align="center">
  <img src="docs/visual-turn.jpg" alt="One gold point mask concentrating, blinking, then raising its brows and opening its mouth. Each dot on the curve marks the brow position at that instant." width="100%">
</p>

An AI client such as Claude supplies the line and chooses a question, an explanation or a greeting.
Vision times the lips, lids and brows together. As the agent speaks, the same points can turn into letters
or give way to a new drawing on a chosen word. [Try the live example](guides/visual-agent.md).

The [three poses above](scripts/visual-turn.js) use [one silent rehearsal](examples/visual-agent.js) with supplied word times.
Live speech uses local timing estimates. The browser voice can drift.

## Real-time interaction

Move a hand through a shape to trigger a sample or a visual change. Follow a face with a 3D mask on a live camera or local video. The mask tracks head pose, eyelids, brows, jaw and smile. The contact engine also accepts pointer positions and custom 3D points.

Run `node live/room-cli.js` and open its local link in Chrome. Use the pointer first. For face and hand tracking run `node scripts/setup-tracking.js` once, then reload the page. Video stays on the device. Camera access starts with a click. A single camera estimates relative motion. Metric depth requires calibration.

For a stage backdrop, ask for `{"do":"open","field":true,"zones":[]}` with `realtime`. Move the pointer up and down to transform 4,320 points from a sphere into a ring and a five-petal flower. With hand tracking, spread two hands to change the scale. **Proietta** fills the screen with the geometry and keeps the camera feed out of the picture. [Map gestures to your own scene](guides/realtime.md#geometria-da-palco)

Ask an MCP client to open `realtime` with your zones or test the same gestures numerically with `do:"simulate"`. [Setup and examples](guides/realtime.md) · [Turn contacts into editable Audio tracks](https://github.com/TheRealGalli/RocciaAudio/blob/main/docs/contacts.md)

## One model, many uses

A point can carry a position, a normal, a colour and a part ID. The ID lets the engine follow the same piece
through an exploded view, a deformation and a shot. The output depends on what you want to do with it.

| You want | You ask for |
|---|---|
| **A visual agent** | A mask that speaks, changes expression and draws on cue |
| **A music video** | Your song and an idea. Cuts, light and matter follow the beat, the voice and the sections. Vertical, square or wide |
| **A short film** | Shots, camera moves, titles, voice and music, one scene that turns into the next |
| **Particle animation and motion graphics** | Shapes that dissolve, rebuild, melt, burn or become words. Logos and lettering in motion |
| **A 3D model** | A file for Blender, a game, a website or a 3D printer |
| **A design** | A house, a ring, a pendant, an object, seen and measured before it exists |
| **A visual for your site or your live set** | An element that turns while you scroll, or a page that draws while the music plays |
| **Something to study** | How a wave, an orbit, a vibrating plate or a mechanism works, one number at a time |

## Start in one sentence

Open Claude Code, Codex or another AI client that supports local MCP servers. Try this request.

> Install [Roccia Vision](https://github.com/TheRealGalli/RocciaVision) following AGENTS.md, check that it works
> and draw my first shape.

Then try one of these.

- *"Make the video of this song with this picture, everything blue and violet."*
- *"A one-minute short film: a seed falls, becomes a forest, then the forest turns into a city."*
- *"Build an old microphone hanging from a wire, gold on black, then let it crumble into dust."*
- *"Turn this logo into a solid object and give me the file for Blender."*
- *"Take this 3D model, dissolve it into points and put it back together on the drop."*
- *"A mountain that grows, then rain that runs down its side."*
- *"A small house with a pool on a sloping site. First the lines and the levels, then the light at sunset."*
- *"A pendant with 37 stones. Check that a stone fits its seat before you draw the rest."*
- *"Show me how a plate vibrates, and let me change the number of waves."*
- *"Something alive for the top of my website, that turns when you scroll."*

## How a shape is built

| Way | What it means |
|---|---|
| **Write any formula** | A free formula of x, y and z describes any surface you can express with mathematics |
| **Assemble** | Solids, tubes, gems, terrains and lettering, joined, cut, repeated, twisted, bent, hollowed. Every piece keeps its name |
| **Draw a profile** | An outline becomes a solid by turning or by giving it depth. Logos and lettering work the same way |
| **Let it grow** | Trees, corals, forests, mountains and rivers from a seed number you can repeat |
| **Draw by hand** | Pennino: strokes with pressure, poses and frames, for original 2D drawing and animation |
| **Bring your own** | 3D files in GLB, OBJ, STL or PLY, and your photographs and clips |

**There is no closed catalogue.** The ready shapes are shortcuts. With the free formula your AI can write one that nobody
listed, and it becomes a shape like the others: it takes light, dissolves into points, moves on the music and comes out
as a 3D file. This is a ball carved by a wave that runs in three directions:

```json
{"name":"ball","shape":"formula","bound":1.3,"material":"copper",
 "d":"max(length(x,y,z)-1.2, abs(sin(x*6)*cos(y*6)+sin(y*6)*cos(z*6)+sin(z*6)*cos(x*6))/10-0.03)"}
```

Before the light, `sketch` shows the angular lines alone, so size and silhouette can be corrected first. Other tools
check whether two parts really fit, whether a tube bends too tightly and whether the camera can see what it should.

Start from [scenes](guides/scene.md), [geometry](guides/geometry.md), [3D models](guides/models.md) or
[hand drawing](guides/pennino.md).

## From parts to motion

<p align="center">
  <img src="docs/assembly.jpg" alt="The same 16-part bearing study assembled and exploded along its axis, with two covers, two rings and twelve gold balls" width="100%">
</p>

Both views use the same 43,000 points. The twelve balls move as a group. The rings and covers keep their own IDs.
The [figure script](scripts/readme-figures.js) takes the offsets from `design_3d`. This is a geometric study of
the parts, without bearing loads or a claim that every extraction path is clear.

- **Build** a [parametric assembly](guides/design-3d.md) with named dimensions, constraints, sections and a bill of materials.
- **Check** the gap between a shaft and a bore over an insertion stroke. Include diameter tolerances and
  [thermal expansion](guides/design-3d.md#gioco-e-temperatura) when the inputs are known.
- **Move** parts in [stages](guides/design-3d.md#esploso-di-montaggio), test supported paths for interference and
  reverse the sequence to assemble them. Inspect unresolved pairs separately.
- **Compare** sections or materials under an explicit load. Keep both the resting shape and the deformed point cloud.

<details>
<summary><b>Try a calculation without graphics</b> · Which of four thicknesses meets two limits?</summary>

Pass this JSON to `design_3d`. A 300 mm cantilever carries its own weight and a 10 N tip load.
The density is in kg/m³. The stress and deflection limits are illustrative inputs.

```json
{
  "design": {
    "unit": "mm", "params": {"h": 10},
    "parts": [{"name": "rail", "size": [300, "h", 20], "at": [0, 0, 0], "density": 7800}]
  },
  "bending": {
    "part": "rail", "axis": "x", "loadAxis": "y", "support": "cantilever",
    "forceN": 10, "youngGPa": 200, "selfWeight": true, "deform": true
  },
  "compare": {
    "param": "h", "values": [10, 12, 16, 20],
    "maxDeflectionMm": 0.2, "maxStressMPa": 12, "apply": true
  }
}
```

The lightest option meeting both limits is **12 mm**. The estimated tip deflection is **0.189 mm** and
the peak bending stress is **7.97 MPa**. The result includes `source` and `deformedSource` for particle work.
Try another value for `forceN` or change the list of sections. See [the model and its assumptions](guides/design-3d.md#flessione-di-una-singola-trave).

</details>

## To design and to study

<p align="center">
  <img src="docs/design.jpg" alt="One house in lines, in points and built, then a pendant and a brooch made of points, the nodal lines of a vibrating plate and a mathematical attractor" width="100%">
</p>
<p align="center"><sub>The house is <a href="examples/casa.json">one file</a> seen from one place: lines, points, built. The pendant and the brooch are studies for Roccia Karats. The last two are the nodal figure of a vibrating plate and an attractor.</sub></p>

| Field | What you can do |
|---|---|
| **Architecture** | Plan, section and levels of a house on a slope, with warnings where volumes collide. Then walls, light and views |
| **Jewellery** | Settings, stones, chains and variants. Check whether a stone enters its seat, rests and stays in |
| **Objects and mechanisms** | Variable sections, joints that move, contacts between two parts. The model comes out in GLB or STL |
| **Mathematics and nature** | Fractals, attractors, waves, orbits, pendulums, growth. Change one number and look at what happens |

Everything stays editable: ask for three variants, compare them, go back to the first. The guides explain the method for
[houses and sites](guides/site-section.md), [seats and closures](guides/seat-check.md),
[variable sections](guides/profile-path.md) and [contacts in motion](guides/sweep-check.md).

These are studies of shape and measure. They come before the work of an architect, an engineer or a goldsmith and do
not replace it.

## What a shape can do

A shape can stay solid or become **points**. Each point remembers its position, its colour, the direction it faces and
the part it belongs to. That is why a crown can fall apart, cross a scene and come back exactly as it was. A photograph
in a film works the same way: 1.4 million points, one for every pixel.

- **Move**: joints, chains, ropes, pendulums, poses, cameras with their own path.
- **React**: rain that wets a surface and runs off, frost that melts, flames that heat, smoke, sand, waves, bubbles,
  electric arcs, fractures, vibrating strings.
- **Change into something else**: the same points travel from one shape to the next, or into words.
- **Change style**: pixels, letters, dots, triangles, dashes or a mark you draw, on black, on paper or on a moving
  background.

These are visual models written to be directed, some closer to physics than others. Each guide says what it simulates
and what it approximates: [matter in transformation](guides/particle-states.md), [elasticity and
volume](guides/materia.md), [strings](guides/fili.md), [rigid grains](guides/granular.md).

## Change the engine

Start from an [example](examples/) or write your own scene. You can read each step from the input to the motion
of a single part. For example, to change how a panel breaks, follow the path below.

| What you want to change | Where to start |
|---|---|
| Dimensions, constraints and the choice of section | [Design solver](engine/design-3d.js) and [section comparison](engine/design-compare.js) |
| The way a contact transfers motion | [Rigid body solver](engine/core/granular.js) |
| Which pieces stay together | [Bonds](engine/core/rigid-bonds.js) and [groups](engine/core/rigid-groups.js) |
| How another program replays the motion | [Portable player](engine/core/rigid-player.js) |
| What the AI can ask for | [Geometry tools](mcp/shape-tools.js) and [particle tools](mcp/particles.js) |

Work on a local branch, add a small [test](tests/README.md) for the behaviour you changed and check the same input
before and after. Keep personal footage, music, models and scene files in `projects/`, outside version control.
The [Apache 2.0 license](#license) lets you adapt the engine, build your own tools on top of it and
redistribute your changes under its terms.

## What comes out

| Output | What you get |
|---|---|
| **3D model** | GLB and STL for games, sites, Blender and 3D printing. RVP, the native cloud that keeps colour, normal and part of every point |
| **Picture** | PNG up to 8640×10800, made of letters or in plain pixels |
| **Film** | MP4 up to 15 minutes, with music, voice and titles |
| **Website element** | A WebGL element without libraries, or a React component |
| **Live page** | The same engine in a page of your computer, that draws while your AI speaks |
| **Drawing** | Angular lines in SVG, or plain text |

It also cuts your own clips on the beat, turns a photograph into letters and gives depth to a still picture.
An [interactive module](guides/game.md), still experimental, lets you walk inside a scene.

## Leave a trail

A carriage presses a groove into a ramp. Each point sinks as the carriage reaches it. The rest of the ramp stays still.
Use the same control to reveal handwriting, lift a row of pins or leave a footprint.

Run `node examples/guided-trail.js` to print a [complete shot](examples/guided-trail.js). Change the profile,
friction or starting speed to recalculate the motion. For a route you already know, supply the points and timing directly.
[Path timing and slope physics](guides/pose-path.md) explains how to pass the route between tools without sending the points through the chat.

## From a song to its video

Roccia Vision works alone with any audio file: it listens and estimates tempo, hits and sections.

In a [Roccia MCP](https://github.com/TheRealGalli/roccia-mcp) workspace, Vision can read the score from
[Roccia Audio](https://github.com/TheRealGalli/RocciaAudio). Kick, snare, voice and sections arrive with their exact times, so the picture follows the real hit.
Ask for the song first, then for its video. [How the two work together](guides/roccia-music.md).

## How it works

```text
   you: "a gold crown that breaks on the drop"
            │
            ▼
 ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
 │  1  IDEA         │──▶│  2  SHAPE        │──▶│  3  LINES        │
 │  subject · place │   │  geometry · parts│   │  size · outline  │
 └──────────────────┘   └──────────────────┘   └────────┬─────────┘
                                                        │
 ┌──────────────────┐   ┌──────────────────┐   ┌────────▼─────────┐
 │  6  DELIVER      │◀──│  5  LOOK + FIX   │◀──│  4  MATTER       │
 │  model · picture │   │  preview · check │   │  light · motion  │
 │  film · web      │   │  compare         │   │  music · camera  │
 └──────────────────┘   └──────────────────┘   └──────────────────┘
            │
            ▼
   you look and have the last word
```

Your AI writes, looks at the result, measures it and corrects it. Earlier versions are kept, so a better one can
always be restored.

## Connect an AI or use the terminal

Choose one local MCP profile. The counts below are the tools advertised at startup with the default settings.

| Command | Use it for | Tools |
|---|---|---:|
| `node mcp/server.js` | General studio work | 66 |
| `node mcp/ai.js` | Compact discovery, edits and selective reads | 3 |
| `node mcp/shapes.js` | Read-only geometry and timing with Node alone | 8 |
| `node mcp/visual.js` | Geometry, drawing and music videos | 28 |
| `node mcp/director.js` | Shot planning and direction | 29 |

With the [compact profile](guides/ai.md), use `vision_help` to find a field, `vision_run` to run a tool and
`vision_get` to read selected columns from its result. For a revision, send the reference and the changed fields.
References are temporary and belong to that server process. Save the recipe to keep it.

For a reproducible example, [this test](tests/director/test-ai-compare-si.js) reads five columns from four launch
rows. The request and response together use 602 bytes, compared with 1,519 for the full rows. This measures JSON-RPC
traffic. Token usage varies by client and model.

From the terminal, `node visions.js` lists the commands. Run `node visions.js rigid recipe.json` for a numerical
report or append `--motion --compact` for portable tracks. On macOS, `Apri Roccia Vision.command` opens the local studio.

## What is in the repository

| Folder | Contents |
|---|---|
| `engine/` | The engine. `core/` runs both in Node and in the browser, `core/worlds/` holds the simulations |
| `mcp/` | MCP profiles and tool registrations |
| `guides/` | The method. The AI reads these pages by itself through the `guide` tool |
| `examples/` | Scenes, models and films to start from |
| `web/`, `live/`, `native/` | Players for websites, the live page, helpers for macOS |
| `tests/` | [All the tests](tests/README.md), outside the installed package |
| `scripts/` | Checks and builds of the package |
| `docs/` | [Installation](docs/install.md) and the pictures of this page |

## Works with

Claude Code, Claude Desktop, Codex, Cursor, VS Code, Windsurf and any other client that speaks the
[Model Context Protocol](https://modelcontextprotocol.io) and can start a local server. Your films are made on your
computer.

## Safety

- Scenes are data. Formulas accept mathematics only: names, brackets and operators from a fixed list.
- Projects are read and written inside their own folder. The live page and the studio answer only to this computer.
- Your songs, photographs and models stay on your computer. The engine has no account and no key. It goes online only to
  search public catalogues of references, when asked. An outside image or 3D service is used only if you want it and
  connect it yourself.

## Limits

- Beam estimates assume a single slender, linear elastic member with small deflections. Fit checks cover specific
  geometries and supplied tolerances. Engineering validation, manufacturing approval and code compliance remain separate.
- The design-to-rigid path currently accepts boxes and spheres. Fast translation has continuous contact checks for
  supported pairs. Rotating boxes still depend on the simulation step. Fracture uses predefined cuts.
- Realistic faces, detailed hands, fur and crowds do not come out well from formulas alone.
- Films made of points need a graphics chip and the `webgpu` package. Pictures and drawn films also work without, slower.
- Tested on one Mac (M1, 8 GB). Windows, Linux and phones are untested.
- Some guides are in Italian and some in English.

## For AIs and developers

If you are an AI installing this for a person, read [AGENTS.md](AGENTS.md). Manual installation is in
[docs/install.md](docs/install.md), changes are in [CHANGELOG.md](CHANGELOG.md). Run `npm test` before proposing a change.

## License

Roccia Vision’s original engine code and documentation are licensed under the
[Apache License, Version 2.0](LICENSE).

The web players retain their Apache 2.0 notices. The bundled fonts and third-party components keep their
respective licenses. See [NOTICE](NOTICE) and [LICENSES](LICENSES/). Your personal projects and media
remain separate from the engine.
