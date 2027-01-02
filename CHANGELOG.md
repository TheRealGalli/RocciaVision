# Changelog

## 1.1.0 · 2 January 2027

- Choose editing or compositing based on source and brief. Estimate CPU work for local and simulated memory profiles.
- Save numeric recipes for reusable geometry, motion, lighting, materials, cameras and effects in a dedicated project archive.
- Study a brief, reuse opaque components, bind contact poses and composite light strands with shared camera depth.
- Save immutable revisions, inspect framing, estimate cost and export a PNG or silent MP4 on CPU.
- Read the [workflow and limits](guides/studio11.md).

## 1.0.0 · 2 January 2027

- Plan a shot with the nine areas of vision_toolkit in the main server.
- Render smooth transmissive solids on CPU. Add bounded RVP layers to analytic scenes.
- Check cost and camera before exports. Reuse pinned requests, inspect receipts, share templates locally and pair existing audio with rendered films.
- Check offline upgrades and retain rollback files. See [workflow and limitations](guides/vision-one.md).

Dates below are in 2026.

## 0.10.0 · 31 December

- [Continuous gestures](guides/realtime.md#geometria-da-palco) map position, speed and distance to named controls. Reuse the same mapping with an external point tracker or test a trajectory through MCP.
- A live example transforms 4,320 particles. Project just the geometry and keep contact zones active for sound. Save the scene configuration as JSON.

## 0.9.0 · 31 December

- [Real-time interaction](guides/realtime.md) with a camera, a local video or a pointer. A local point mask follows one face. Hand and face recognition have a separate, optional setup.
- Reusable 2D and 3D zones report entry, hit and exit between samples. Simulate gestures through MCP, assign local sounds in the browser or export timed hits for Audio.
- The room runs on loopback. Camera and audio samples stay in the tab. The microphone is never requested.

## 0.8.0 · 31 December

- [Timed trails](guides/pose-path.md) for two or three matching poses. Each point moves when the path reaches it, with an optional radius. The [guided trail](examples/guided-trail.js) connects a slope simulation in metres and seconds to a particle shot.
- [Visual agents](guides/visual-agent.md) can coordinate the eyes, eyebrows and mouth with speech or redraw a shape on a chosen word.
- Open Roccia Vision beside [Roccia Audio](https://github.com/TheRealGalli/RocciaAudio) in the same [Roccia MCP](https://rocciamcp.com/modules.html) folder. Existing standalone projects keep their paths.

- Original engine code and documentation are now licensed under [Apache 2.0](LICENSE). The full and visual packages include the license and third-party notices.

- [Parametric assemblies](guides/design-3d.md) with sections, staged assembly and disassembly, interference checks, material comparisons, shaft fits and linear beam estimates. The resting and loaded sources keep the same part IDs.
- Compare launch velocities, inspect SI contact data and fracture work, and reuse the selected trajectory across camera angles. Translating boxes and spheres support continuous contact checks for specified cases.
- [Vertical delivery](guides/delivery.md) with local point visibility diagnostics and a report tied to the encoded file.
- Two reproducible [README figures](scripts/readme-figures.js) show an exploded assembly and a rigid impact.

- Optional compact motion export with shared pose tracks and clocks, exact per-part playback and a lightweight `motionInfo` report. The default CLI export retains its original format.

- Reuse the same rigid simulation across contact marks, event previews and metric reports. A spring support no longer gains potential energy from overlap correction against a free body.

- Optional relative substep clock for free 3D bodies. Fracture simulations reuse cell vectors and report the parent group for each subsequent split.

- [Progressive fracture](guides/granular.md#distacchi-successivi) for one-axis partitions. External impacts can split surviving groups independently, including simultaneous hits on separate groups. Multiple strikes on one group share an energy budget and expose individual contributions.

- The optional [compact MCP profile](guides/ai.md) exposes three entry points for tool discovery, execution and reading selected results. Reuse earlier inputs in the same process.
- Lower temporary memory use for RVP decoding and point selection. The particle file formats stay compatible.
- [Rigid scenes](guides/granular.md) in `particle_catalog` and `particle_video`. Simulate shared camera takes, aim for a timed impact, break a box on impact or accumulated damage, and keep the original RVP when assigning fragment IDs.
- The [design tool](guides/design-3d.md) supplies constrained geometry and initial poses for box and sphere simulations.
- One-axis cuts can release contiguous groups of cells as independent boxes while preserving the original material IDs and the unaffected contacts.
- Optional damage diagnostics distribute impact work among neighbouring cell faces and report the remaining connections.
- Reuse pose matrix buffers when playing and checking rigid tracks.
- Nonuniform fracture planes with volume-based fragment masses, shared by simulation, contact marks and RVP partitioning.
- Attach a wet mark to the impacted material at the solver substep and carry it through cuts and fragment motion.
- Optional rigid track reduction with separate position and angle tolerances, a shared verification budget and protected impact samples.
- Portable motion playback and metric contact events for applications with their own clock and geometry.
- All the tests are in `tests/`, grouped by subject, and `npm test` runs them one at a time and lists what failed.
- The installed package contains only the engine, the servers, the guides and the examples.
- New README, installation guide and instructions for AI agents.
- The examples are only for learning. Whole personal films are no longer in the repository.
- Rigid boxes in the [grain solver](guides/granular.md): corners, tipping, moving and yielding supports, pushes that land
  each impact on the music, and poses turned into joints for `particle_video`.
- [Strings](guides/fili.md) take up-strokes with `drive.signed` and a palm mute with its own signal.
- `string.hold` catches a string with a tip: it follows the pick or the finger, bends in a sharp angle and rings when it slips off.
- `examples/casa.json`, a small house with a pool to start an architectural study from.

## 0.7.0 · 28 and 29 December

Direction through MCP. [Guide](guides/regia-mcp.md)

- `mcp/director.js`, a smaller server for directing films. `visual_score` prepares motifs on the music, `vision_preview`
  shows a temporary sheet without saving, `particle_pack` compares the storage formats.
- [Matter in transformation](guides/particle-states.md): rain, snow, flame, smoke, arcs, frost, heat, sand, waves and
  the transfers between them.
- [Elastic fields, volume and the RVP2 format](guides/materia.md), [strings](guides/fili.md),
  [rigid grains](guides/granular.md) and close-ups on a single point of a moving part.
- Checks for shapes that must fit: `seat_check`, `sweep_check`, `site_section`, `profile_path`, `motion_phrase`.
- The experimental [interactive module](guides/game.md).

## 0.6.0 · 28 December

The local studio. [Guide](guides/regia.md)

- `Apri Roccia Vision.command` or `node visions.js studio --open` opens it in the browser.
- `studio_take` for a complete take, `motion_rig` for joints and ropes, `scene_set` for Blender and references,
  `av_score` to share timing between agents, `av_edit` for the final cut.

## 0.5.0

Drawing bench. [Guide](guides/banco.md)

- `prospettiva` for volumes and foreshortening, `pennino_edit` to redraw a stroke, `vision_bozza` for reduced previews,
  `vision_lod` for lighter copies of a model.

## 0.4.0 · 26 December

Cinema and 3D studio. [Cinema](guides/cinema.md) · [Studio](guides/studio.md)

- New films direct the subject and the camera independently. Older recipes keep `direction: "manual"`.
- `rig_pair`, `face_curves`, `impact`, `quality` and `delivery`.
- Specialist tools appear with `ROCCIA_VISION_TOOLS=full`.
