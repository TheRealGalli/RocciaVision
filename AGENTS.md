# For AI agents: install and use Roccia Vision

For complex 3D, mechanical or hybrid visuals, start with `vision_studio` op `plan` and [Studio 1.1](guides/studio11.md). Study the references by time, identify repeated components, contacts, materials and camera. Keep observations and assumptions distinct. Reuse local revisions. Choose solid_studio for transmission, particles and particle_video for large point-cloud shots, vision_studio for opaque parts with light strands and common depth. Preview key poses, save, preflight the pinned revision and verify the actual output. Studio 1.1 films are silent.

For edits and effects on existing footage, use the same plan with input.source video or photo. Preserve the source and verify audio handling. For Studio scenes use [compare](guides/studio11-comparisons.md) before export, check memory pressure and preflight the pinned revision. Design effects to fit the brief. Save reusable numeric components as [project recipes](guides/studio11-recipes.md). Copy only explicitly selected parameters and keep private media in its original project.

Read guides/vision-one.md for the 1.0 workflow. Use vision_toolkit in the existing server. Start with solid_studio inventory for existing solids, preflight before expensive exports, then use a pinned request only after reviewing warnings. Keep user projects, extensions and backups local.

The user gave you this repository so you can build shapes, 3D models, pictures, films and elements for websites with
them, and use shapes to design (architecture, jewellery, objects) and to study. Do the setup yourself, briefly, in the user's language. Ask only where marked **(ask)**.

**Continuing the work on this project instead of installing it?** If `STATO.md` is present, read it first: it says where
things stand, the next step and how the owner works.

## Install

1. Reuse the existing Roccia Vision folder. For a new installation, use `Roccia Vision/`
   inside the user's Roccia MCP workspace, or an independent folder for Vision alone. Keep existing paths.
2. Node.js 20 or later. Inside the folder run `npm install`. It also brings `webgpu`, which films made of points need. On a computer without a build for it,
   or without a graphics chip, pictures and drawn films still work, slower.
3. ffmpeg. Vision looks for it in this order: `ROCCIA_FFMPEG`, the computer's own, the one inside Roccia Audio, `bin/` in
   this folder. If there is none, install it with the package manager of the system **(ask)**. The copy in Roccia Audio has
   no `ffprobe`: songs and videos of songs work, editing video clips needs a complete ffmpeg.
4. Check with `npm test`, one run at a time on a computer with 8 GB of memory.
5. Register one server with YOUR client after the user's yes **(ask)**. Claude Code:
   `claude mcp add --scope user roccia-visions -- node "<workspace>/Roccia Vision/mcp/server.js"`.
   Codex, in `~/.codex/config.toml`: `[mcp_servers.roccia-visions]`, `command = "node"`, `args = ["<workspace>/Roccia Vision/mcp/server.js"]`.
   Other clients take the same command and argument. Keep the servers that are already there. An app opened from the Dock
   may not find `node`: then write its full path.
6. Tell the user to reload the client if it needs it.

Commands for each system, settings and optional parts are in [docs/install.md](docs/install.md). Recorded faces need a
separate environment of about 275 MB and photographs with depth a 50 MB model: ask before downloading either **(ask)**.

## Update

For a clean Git installation: `git pull --ff-only`, then `npm install`. If the tree has edits or came from an archive,
keep it and back up before merging. `projects/` and `archivio/` are the user's: never reset, move or delete them.

## Roccia MCP workspace

Vision and Audio are independent local modules. A user can open the shared folder
in Claude Code or another MCP client. Register only the installed modules. Preserve the client’s paths and servers.
Reading these instructions does not start either server.

- Keep Vision work in `Roccia Vision/projects/`. Keep personal inputs and projects out of public packages.
- Audio (`roccia-mcp`) follows its own AGENTS.md. Vision (`roccia-visions`) reads songs in
  `Roccia Audio/progetti/`. Never write there. Never move or combine existing libraries.
- Vision recognises a sibling `Roccia Audio/` with `motore/src/roccia_music/server.py` and the older layouts in
  [installation](docs/install.md). For duplicate or incomplete installations, report the paths. After choosing
  one, set `ROCCIA_MUSIC_DIR` for Vision to that exact Audio folder. Respect explicit overrides.
- For a song and video, pin the approved arrangement version. Use `song` with its project folder and version
  for the score, mix and stems. If the mix is missing, use [AV score](guides/av-score.md) for timing only.
  Share project IDs, version and revision between chats. Keep the actual data in the projects.

## First use

Call `guide(topic="start")` and follow it: it says which road fits what the user wants. The guides are in `guides/`.
The [server profiles](README.md#connect-an-ai-or-use-the-terminal) include `mcp/server.js` for general work,
`mcp/visual.js` and `mcp/director.js` for focused tasks, `mcp/shapes.js` for read-only calculations and
`mcp/ai.js` for [compact requests](guides/ai.md). The tools marked ° are hidden until the server starts with `ROCCIA_VISION_TOOLS=full`, together with `sketch`,
`morph` and `live`.

| The user wants | Read | Tools to start from |
|---|---|---|
| A 3D model, an environment, a music video | [particles](guides/particles.md) | `asset` or `particles`, `particle_catalog`, `particle_video` |
| Dimensioned parts, assembly order, clearances or beam estimates | [design](guides/design-3d.md) | `design_3d` |
| Impact, fracture and shared motion | [rigid simulation](guides/granular.md) | `particle_catalog` with `rigid`, then `particle_video` |
| Geometry to reuse: outlines, terrain, branches, joints | [geometry](guides/geometry.md) | `geometry`, `trace_outline`°, `terrain_mesh`°, `branch_growth`°, `solve_chain`° |
| A film directed shot by shot | [regia-mcp](guides/regia-mcp.md), [cinema](guides/cinema.md) | `visual_score`, `vision_preview`, then `particle_video` |
| A complete take, constraints, Blender, a final cut | [regia](guides/regia.md) | `studio_take`, `motion_rig`, `scene_set`, `av_score`, `av_edit` |
| Matter that changes state | [particle-states](guides/particle-states.md), [materia](guides/materia.md) | `particle_catalog` with `ideas` |
| Strings and ropes | [fili](guides/fili.md) | `set.motion[].string`, `motion_rig`, the environment `strings` |
| Grains that collide | [granular](guides/granular.md) | `particle_catalog` with `granular`, `node visions.js granular` |
| Original 2D drawing or animation | [pennino](guides/pennino.md), [banco](guides/banco.md) | `pennino`, `prospettiva`, `pennino_edit`, `vision_bozza` |
| People, animals, creatures | [drawing](guides/drawing.md), [parts](guides/parts.md) | `references`, `study`°, `parts` |
| A real person singing or speaking | [performance](guides/performance.md) | `performance`, with their own recording |
| Words and custom letters | [lettering](guides/lettering.md) | `lettering` |
| Depth, stereo, a camera orbit | [volume](guides/volume.md) | `depth_points`° |
| Missing models or photographs, poses, fractures | [studio](guides/studio.md) | `studio_plan`, `rig_pair`, `face_curves`, `impact` |

## Rules of work

**Shapes**

- Shapes are open-ended. When no ready shape fits the subject, write one: `formula` takes any distance function of x, y
  and z, and it combines with every other shape ([scene language](guides/scene.md)). Never tell the user something cannot
  be built because it is not in a list.
- Ready worlds and examples are starting points. Characters, songs, models and films made for the user belong in
  `projects/`, never in `engine/`, `examples/` or a commit.
- For every new film read [forme](guides/forme.md). Study parts, constraints and silhouettes before rendering. Each film
  needs a new geometry derived from its subject. Compare the trials with earlier films and attach the study to `quality`.
- Keep a model in 3D from beginning to end. Use `render` with `as:"model"` for a native RVP, and `as:"mesh"` only for an
  explicit triangle export. A legacy `pictures.scene` flattens the model.
- Search `references` first, with `kind:"geometry"` before compiling a new asset. Reuse local measurements.
- Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording. Keep
  generated studies distinct from measured views.

**Living subjects**

- Draw people, animals and fantasy creatures in 2D by default. Break the sequence into shots, look up pose references,
  draw the moving lines for every frame and inspect the cut before shading. Use 3D for characters only on explicit
  request.
- For complex subjects call `study` after the line sketch. A missing pose can be generated with an authorised image tool
  of the host, then traced and checked here. If none is available say so, and offer a connected image MCP or existing
  references. Distinguish observed features from design choices. Reuse an authorisation already given for the same work.
- For a test without references skip reference imagery and external generation.
- When hair or another material moves by itself, use or create its parts map. Check it against its neighbours.
- For a new character or a continuation of existing art read [continuity](guides/continuity.md). Use the reference for
  features and lighting, recreate the scene from the approved boundary and check the combined grid before delivery.

**Music and camera**

- Connect music to the geometry of the current image. Read [direction](guides/direction.md). Check the timing with
  `cue_sheet` and the camera with `shot_check`.
- New films direct the subject and the camera independently. Choose `direction:"manual"` for recipes written before.
- Choose an explicit version of the song. When revising, keep the approved model, score and direction.
- To move a string of a model, first check with a still camera the part ID in `particle_catalog`, the signal of each
  instrument and the travel of the nodes in `vision_preview`.
- For grains, keep the IDs of the model and compare the paths with and without contacts before synchronising the sound.

**Services and delivery**

- Use the computer first. Atlas is the first choice for missing models and photographs. Consider a specialist service
  only for a need verified with `studio_plan`.
- Give new names to redrawn strokes and reduced copies. Keep the originals.
- Check previews before saving, then `quality` and `delivery` before handing over the final file.

Never print to the server's stdout, never install anything silently, never bring in pictures, clips or music the user has
no right to use.

## Changing the engine

Put tests in `tests/`, in the folder of their subject, and run `npm test`. [tests/README.md](tests/README.md) explains the
folders. Before a delivery run `npm run check:package`: it installs the package in an empty place and tries its server.

## Real-time interactions

Use `realtime` with `do:"simulate"` to test contacts numerically, or `do:"open"` for a local room. Read [the guide](guides/realtime.md). The user starts the camera or selects a file in the page. Use `do:"check"` for tracking availability and `do:"close"` when finished. Ask before downloading the optional models. Keep session URLs and recordings private.

## Reusable local scenes

Use the standard MCP server and read guides toolkit and solids. Ask vision_toolkit for an area example before constructing a new workflow. For analytic surfaces or a product photo, inspect and preview with solid_studio, then save an explicit revision. Export model for RVP, inspect numeric part IDs with particle_catalog and compose scored particle work with particle_video. For variants, use solid_studio op extensions with compact true to discover local templates. Inspect one ID with op extensions and extension. If a useful scene needs reusable controls, use op template on the chosen revision with explicit bindings. Read guide solids-extensions for the full example. Check sampling warnings at final resolution before a long film. Keep reusable methods local. Do not start a parallel renderer for an effect the installed tools already support.
