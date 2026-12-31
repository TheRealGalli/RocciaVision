# Directing music videos

**Roccia Vision · particle workflow.** For new 3D models, generative environments and music videos, start with [particles](particles.md). Import with `asset` for automatic RVP conversion or create a cloud from formulas with `particles`. Find recipes and inspect parts with `particle_catalog`. Use `particle_video` to direct shots, musical controls and cameras. Keep the model in 3D throughout. Use `render` with `as:"model"` for a native RVP from a scene. Reserve `as:"mesh"` for explicit triangle exports. A legacy `pictures.scene` flattens the model.

Use [geometry](geometry.md) for reusable geometric acts, rigid outlines and cue_sheet timing checks.

1. Read the selected song and its timing. Use the existing score with song, or import authorised audio with music. List available signals, their ranges and the gaps. A silent timing study can use music.timing alone. An empty hit list is silence.
2. Study the current image, neighbouring edges and its negative space. Identify a visible shape to keep, one to move, its cause in the song and its resting position. Build a new treatment for this picture. Ask before reusing a previous render or sequence.
3. Before an orbit, character shot or articulated movement, run shot_check. State the real available views, assets and controls. Keep the approved framing. Draw people, animals and expressive creatures in 2D. For the exact mouth motion of a performer use the matching take with performance. Separate hair and skin with parts. Missing viewpoints require new drawings or measured references. A depth map covers visible surfaces. A full 360° turn from one frontal picture remains experimental. Treat inferred angles as drawings. Never promise an automatic faithful reconstruction.
4. Use procedural geometry for waves, rigid shapes, light, environments and particles. Keep React elements, existing verified models and web exports. For 3D acting require a model already checked at the intended angles with controls for the specific motion. The legacy bust is a technical experiment. Avoid it in production. Review the shotWarnings field in write, patch, check and render.
5. For lyrics use supplied text, section timings and titles, or lettering for independently timed transparent layers and custom glyphs. Proofread characters and accents. Never embed one image per frame.
6. Review a short passage at full size and again as a small profile tile. Compare the same shot with and without the selected signal. Check that the gesture stops in silence, borders and protected details remain stable and the final frame lands back on the cover. Review transitions with sheet and check before a full export.

Example shot_check request for an illustrated turn

```json
{"subject":"person","views":"single","camera":"360","motion":"performance","mode":"auto"}
```

This returns a limited drawing path. For a filmed turn set recording only when the exact take covers the required motion and framing. For a turntable of a designed record, use subject rigid and camera 360.

## Local motion on a still

Use world photo with the following set controls. The original photograph stays available. Zero resonance switches off this effect. Positions are fractions of the frame measured from the top left. Lengths use scene units with 1080 across the short edge. No independent full-frame jitter is introduced for a shot using only this local effect. Other camera or light effects can still alter the protected areas.

| resMode | Geometry and signal |
|---|---|
| 0 | Choose 1 to 5 anchors via resCount and pairs resA/B, C/D, E/F, G/H and I/J. A kick travels along families of ellipses between consecutive foci. One focus makes circles. resWidth limits the falloff. |
| 1 | Kicks travel out from the vertical axis resA. resPin protects a strip around it. |
| 2 | Motion follows local brightness contours, alternating by tone. Drive resonance with a formula like 6*voice. |

resSpeed is the propagation speed in modes 0 and 1, default 1000 units per second. resPin protects the centres or axis. resBorder leaves an inset at the frame edges. For modes 1 and 2, set both resWidth and resHeight to limit the motion to an ellipse about resA and resB. These masks control source positions. Allow room for the excursion and verify the resulting image. Keep angles and marks unchanged when checking exact pixels.

```json
{"world":"photo","set":{"resMode":1,"resA":0.47,"resB":0.75,"resWidth":510,"resHeight":280,"resPin":16,"resBorder":92,"resSpeed":800,"resonance":"36+10*energy"}}
```

See [videoclip](videoclip.md), [lettering](lettering.md), [parts](parts.md), [drawing](drawing.md) and [performance](performance.md).

## Continuous motion for debris

Keep one identity, depth and angular phase per fragment. A kick may change light immediately. To accelerate a rotating piece, put energy in a speed expression so Vision integrates it over time. Multiplying the absolute time or radius by an instantaneous kick can reverse the path on the following frame. The default shards settings keep jolt and voice displacement at zero. Set them explicitly for a deliberate recoil. For a second explosion allocate particles before ignition and hide the original positions before changing trajectories. Let pressure and dust travel outward with time of flight.

Compare adjacent frames at the start, peak and release. A flash count alone cannot identify a moving object that jumps back to its previous position. Track the same point in both directions and check sectors where many tracks reverse together.
