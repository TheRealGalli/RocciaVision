# Start here

For complex 3D, mechanical or hybrid visuals, start with `vision_studio` op `plan` and [Studio 1.1](studio11.md). Study the references by time, identify repeated components, contacts, materials and camera. Keep observations and assumptions distinct. Reuse local revisions. Choose solid_studio for transmission, particles and particle_video for large point-cloud shots, vision_studio for opaque parts with light strands and common depth. Preview key poses, save, preflight the pinned revision and verify the actual output. Studio 1.1 films are silent.

For edits and effects on existing footage, use the same plan with input.source video or photo. Preserve the source and verify audio handling. For Studio scenes use [compare](studio11-comparisons.md) before export, check memory pressure and preflight the pinned revision. Design effects to fit the brief. Save reusable numeric components as [project recipes](studio11-recipes.md). Copy only explicitly selected parameters and keep private media in its original project.

[Percorso 1.0 e limiti del motore](vision-one.md)

Per pianificare e controllare il lavoro usa [vision_toolkit](toolkit.md). Per fotografie di prodotto, superfici animate e modelli RVP ricavati dalla stessa scena usa [solid_studio](solids.md). Nel profilo compatto chiama `vision_run` con il nome dello strumento in `tool` e la richiesta in `args`.

Su Mac con Apple Silicon, se la CLI segnala `Cannot find native binding`, confronta `node -p "process.arch"` con l’architettura delle dipendenze in `node_modules/@napi-rs/`. Se il terminale restituisce `x64` e il progetto usa `canvas-darwin-arm64`, prova il Node nativo già installato. Con Homebrew nella posizione standard verifica `/opt/homebrew/bin/node -p "process.arch"` e, se restituisce `arm64`, usa `/opt/homebrew/bin/node visions.js` dalla cartella del motore. Mantieni i client e i percorsi funzionanti.

**[Monitor locale](monitor.md)**. Per esplorare un oggetto, ascoltare un mix e provare tagli senza render avvia `node live/monitor-cli.js --open`. Con il server MCP usa `monitor` per aprire un progetto, verificare una bozza o salvarne una revisione.

**[Roccia Vision 0.7 · Regia MCP](regia-mcp.md)**. Per la regia senza interfaccia usa `node mcp/director.js` o il server completo `node mcp/server.js`. Parti da `particle_catalog`, prepara i motivi con `visual_score` e controlla `vision_preview` prima di salvare con `particle_video`. Per fisica, volume e formato RVP2 consulta [Materia](materia.md).

**[Roccia Vision 0.6 · Regia](regia.md)**. Apri `Apri Roccia Vision.command` sul Mac o esegui `node visions.js studio --open`. Con il server privato `node mcp/server.js` usa `studio_take` per una presa completa, `motion_rig` per i vincoli, `scene_set` per Blender e i riferimenti, `av_score` per coordinare gli agenti e `av_edit` per il montaggio. Scegli una versione musicale esplicita, conserva le sorgenti e controlla i provini.

**[Roccia Vision 0.5 · Banco](banco.md)**. Per volumi e scorci usa prospettiva. Per rifare un tratto usa pennino_edit con nome nuovo. Per le anteprime video ridotte usa vision_bozza. Per copie RVP indipendenti usa vision_lod. Conserva gli originali e verifica il master prima della consegna.

For drawing by hand in code or animating original 2D cels, use [Pennino](pennino.md). An unaided drawing starts with a blank recipe and no reference.

**[Studio 3D e VFX](studio.md)**. Usa prima il Mac. Atlas è la prima scelta per i modelli e le foto mancanti. Valuta il servizio specialistico solo per una necessità verificata con `studio_plan`. Usa `rig_pair` per legare le particelle a due pose, `face_curves` per le espressioni e `impact` per le fratture. Controlla `quality` e `delivery` prima della consegna.

**Roccia Vision 0.4 · [Cinema](cinema.md)**. New particle_video and CLI direct recipes default to independent subject and camera motion. Choose direction manual for previously authored recipes. Specialist tools below require ROCCIA_VISION_TOOLS=full for discovery.

**Roccia Vision · particle workflow.** For new 3D models, generative environments and music videos, start with [particles](particles.md). Import with `asset` for automatic RVP conversion or create a cloud from formulas with `particles`. Find recipes and inspect parts with `particle_catalog`. Use `particle_video` to direct shots, musical controls and cameras. Keep the model in 3D throughout. Use `render` with `as:"model"` for a native RVP from a scene. Reserve `as:"mesh"` for explicit triangle exports. A legacy `pictures.scene` flattens the model.

Use [geometry](geometry.md) for reusable geometric acts, rigid outlines and cue_sheet timing checks.

The geometry guide also covers trace_outline, terrain_mesh, branch_growth and solve_chain. Search references with kind geometry before compiling a new asset.

For music and framing see [direction](direction.md). Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

For depth, stereo or a 3D orbit read [volume](volume.md) and check which surfaces have been observed.

For a visual subject, call `references` first with short keywords. Reuse matching local measurements. On a miss read [references](references.md) for public catalogues or a requested host-generated study.

For a particular person performing a song, speaking, smiling or recording a podcast, use their actual video. Ask for the exact passage if missing. Read [performance](performance.md) and use the `performance` tool before attempting any synthetic pose study.

Draw living subjects including people, animals and fantasy creatures in 2D by default. Read guide "drawing". Break a sequence into shots, look up pose-specific references, draw the moving line pass for every frame and inspect the cut before shading. For complex subjects call study after the line sketch. Use an authorised host image tool to generate the missing pose, trace it locally and verify the anchors. If generation is unavailable say so and offer a connected image MCP or existing references. Distinguish observed features from design choices. Use 3D for rigid geometry if useful, or for characters only on explicit request. 

You draw by writing data and formulas. You reason about shape, light and movement, the engine calculates, and you look at the result.

**What does the person want?** Choose the road first, and ask at most two questions (which song, which picture, where it will be published).

| They say | Road | Guide |
|---|---|---|
| a video for my song, a music video, a visual for the profile | **particle_video** with timed shots and reactive surfaces | `particles`, `videoclip` |
| a 3D model, fractal room, moving floor, point fog or a transformation into type | **asset** or **particles** then **particle_video** | `particles`, `geometry` |
| make me a song and then its video | the two servers together: song first, then `song`, then the videoclip | `roccia-music` |
| the same, but another look: white background, black letters, dots, triangles, an animated background, a React element | **the same video file**, with `background`, `marks`, `pictures` | `marks`, `elements`, `models` |
| a singing mask, expressive face or a character that keeps its expression across shots | **2D drawing** with a shared performance track and shot references | `drawing`, `performance`, `parts` |
| something that draws and talks with me now, rhymes on a beat | **live**: the engine runs in a page and you guide it | `live` |
| cut my clips, a fast reel, a trailer | **editing** of their footage on the beat | `editing`, `styles` |
| a story, a product, things that turn into other things, a voice that explains | **film** of drawn scenes | `film`, `coherence` |
| an alter ego from a photo, or extending a profile grid | measure the approved boundaries and rebuild one continuous scene before splitting it | `continuity`, `coherence` |
| a poster, a cover, a picture | **scene** | `scene`, `light`, `subjects` |
| something alive in my site, a 3D model for a game or a 3D printer | **scene**, exported | `web`, `models` |
| make it with an AI image or video service | only if they ask and it is connected | `generative` |

When in doubt about a song: videoclip. It is what this engine does best. Before publishing anything: `publish`.

**The order that works for a picture or a film** (a videoclip has its own, in its guide)

1. **Say the idea in one line.** What is the subject, what is the one thing people will remember, which world does it live in?
2. **`write` a rough scene** with named objects (3 to 8 are enough).
3. **`sketch`**: angular lines only. Fix size, place and silhouette here. If a person is following the work, show them this first. Do not touch light before the lines are right.
4. **`look`** at the light. Change one or two things at a time with `patch`, never rewrite everything.
5. **`look` closer** with `region` on faces, edges, contacts; with `near:true` to see the real letters.
6. **`check`** gives numbers: what is cut, burnt, hidden, off the beat, unreadable. Fix every "warn" or explain why it stays.
7. **`compare`** with the previous version (`name@version`). Keep the best one, not the last one: `versions` restores it.
8. **`render`** and then `job` until it is done.

The words in code are tools. From a command line the same steps are `node visions.js sketch|look|check|compare|render`; `write` and `patch` are simply editing `projects/<project>/<name>.json`, and `near:true` is `--near`. Every `look` keeps a version, so nothing you have seen is lost.

**Rules for judging your own picture**
- Look for what is wrong, not for what is right. Name three defects before saying it is good.
- Is the subject recognisable in one second, at the size of a stamp?
- Does light come from one clear side? Is there a rim that separates the subject from the background?
- Do objects touch the ground with a dark contact shadow?
- Two or three colours. One accent.
- If two attempts at the same fix fail, go back to the last good version and change approach.

**A photograph the person already has**: to write it with letters use `letters` (plain calculation, seconds, nothing is invented). To make it move with depth in a video, or turn into something else, use it as a `photo` shot in a film: read guide `photo` (one line of work). Only if it must turn all the way round, look at it and redraw its subject as a scene: `compare` puts your scene next to the photograph. Say clearly that this is a reconstruction, not the photograph.

**Clips the person already has** (their videos, a recording of their game): import them with `asset`, look at them with `watch`, then cut them on the music. Read guide `editing`, and `styles` for a rhythm that already works.

**One engine.** A video is always the same thing: a background, worlds made of a million points, the marks those points become, pictures that live inside. Black and light is only the first style. If an idea seems outside, look in `marks` before saying no.

**Topics**: `videoclip` (a whole song made of points), `marks` (backgrounds, letters, shapes, ink, pictures in a video), `elements` (React and web pages in a video), `models` (3D: make, animate, print, use in games and sites), `live` (draw and speak in real time), `worlds` (how points move, write new ones), `roccia-music` (song and video together), `publish` (sizes, sound, social), `generative` (outside AI services), `coherence` (read before any film), `scene` (all shapes and properties), `light` (lamps, materials, colour), `film` (shots, passages, titles, voice), `music` (beat and hits), `subjects` (recipes and honest limits), `web` (living elements for sites, 3D models).

Per una casa con seminterrato, giardino o piscina leggi [site-section](site-section.md) e usa site_section. Per un oggetto articolato leggi [profile-path](profile-path.md), [seat-check](seat-check.md), [studio-light](studio-light.md) e [motion-phrase](motion-phrase.md).

Per il controllo continuo di una punta su cerniera o guida usa [sweep_check](sweep-check.md). Per le superfici colorate in movimento leggi [profondità e alte luci](studio-light.md).

### Solo geometria e tempi

Con il pacchetto estratto, `node mcp/shapes.js` espone via stdio le cinque operazioni in sola lettura e le rispettive guide. Usa Node senza Canvas, WebGPU o Music. Non legge progetti, non salva file e non renderizza. Le stesse operazioni sono presenti nei server completo e Director. Per questi ultimi è necessario il componente nativo di Canvas corrispondente al sistema e all’architettura, anche se il gestore dei pacchetti lo elenca tra le dipendenze opzionali.
