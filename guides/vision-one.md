# Vision 1.0 · from project to film

Work with a single local server, `node mcp/server.js`. [vision_toolkit](toolkit.md) is a tool of that same server. Call it without arguments to see its nine areas. It plans and calculates, while [solid_studio](solids.md) saves and produces. In the compact profile use `vision_run` with `tool` and `args`.

## First try

Ask “Create a test project, show me the orbit scene and check the camera. Save the scene. Prepare the photo and the film without starting the film”. Use `project` with a free name, here `studio01`. Then send these calls to `solid_studio` one at a time.

```json
{"op":"save","project":"studio01","name":"orbita","example":"orbit"}
```

For the next calls use the number returned by save.

```json
{"op":"preview","project":"studio01","name":"orbita","revision":1,"seconds":0.5}
```

```json
{"op":"preflight","project":"studio01","name":"orbita","revision":1,"seconds":0.5,"cacheMiB":64}
```

Check [camera, warnings and costs](solids-preflight.md). For a saved revision, `next` holds the complete requests for every output that has no blockers. Choose `next.photo` for the photo or `next.film` for the film. The suggested cache takes free disk space into account. Memory is an estimate and the GPU driver is only tested when you render. Check a 1:1 detail first. Use `job` with the ID returned by an MCP export. Avoid heavy exports at the same time.

## Pick up earlier work

```json
{"op":"inventory","project":"studio01"}
```

[The inventory](solids-inventory.md) reads the saved solids revisions and their receipts. It checks that files can be found and match their recorded fingerprints. To confirm quality, open the output as well. With `edit.revision` and `edit.set` change only the fields you need and save a new revision. To make an output again use the verified replay request. To reuse parameters in another project create a [template](solids-extensions.md) and use the [local library](solids-library.md). Keep private material and packages apart. To move between two distributions see [update and rollback](solids-update.md).

## Choose a path

- **Jewellery and products**. For closed, separate volumes use materials with transmission between 0 and 1, metalness 0, ior between 1 and 3 and non-negative RGB absorption. Try a crop first. Smooth glass runs on the CPU, with refraction, reflection and absorption. Rays have limits on depth and number. Avoid glass objects that intersect. Dispersion, caustics and full global illumination are missing.
- **Particles**. To add a few three-dimensional details to a surface use a [layer](solids-particle-layer.md) on a new source. The points become spheres, within 512 solids in total. For dense clouds export the RVP model, read particle_catalog and use [particle_video](particles.md).
- **Sync**. To drive the motion use [build.sync](solids-build.md) and a verified map. The solids film is produced silent. To add a track already in the project use [soundtrack](solids-soundtrack.md) with compatible FFmpeg and ffprobe. The new MP4 keeps the video stream as it is. Check length and sync. Keep the originals.
