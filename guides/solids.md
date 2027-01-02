# Local solids · one scene, three outputs

For product photos and shots of objects built from code, use `solid_studio`. In the compact profile call `vision_run` with `tool` set to `solid_studio` and the request in `args`. Versions are local JSON files. For particle models and music videos choose `model`, check the groups with `particle_catalog` and compose with `particle_video`. The surface path produces a photo or a silent film. The music stays in the Audio project.

## Try it in a new project

Call `project` with `{"name":"officina"}`. Send these arguments to `solid_studio` one at a time. With the CLI save each object as a file and use `node visions.js solid request.json`. The CLI waits for the export. The server returns an ID for each output. Wait for it to finish with `job` and `{"id":"RECEIVED_ID","wait":20}` before you start the next one.

```json
{"op":"preview","example":"orbit","seconds":0.5}
```

```json
{"op":"save","project":"officina","name":"orbita","example":"orbit"}
```

```json
{"op":"photo","project":"officina","name":"orbita","revision":1,"grade":{"contrast":0.1,"vignette":0.25}}
```

```json
{"op":"model","project":"officina","name":"orbita","revision":1,"points":60000}
```

```json
{"op":"film","project":"officina","name":"orbita","revision":1,"temporal":2,"shutter":0.5}
```

Use the actual number returned by save. The demo scene has 72 solids and a 2-second kinematic motion. The motion is defined with keyframes. For dynamic measurements use the dedicated physics tools.

## Titles in the archive

You can give a short title to each output of `model`, `photo` and `film` by adding `"label":{"title":"Orbit · Grazing light","description":"Second test with the edge lit"}` to the request. The label follows the actual path once the file is published locally. A new revision gets its own path. If the title cannot be recorded, the file is still available and `warnings` reports it.

To update a title or description later use `op: "label"` with the exact path returned by the engine or already in the project archive. Films delivered in `film/` and banners in `film/banner/` can have titles too. The example assumes that the model exists.

```json
{"op":"label","project":"officina","file":"assets/orbita-v000001.rvp","label":{"title":"Orbit · Complete model"}}
```

Changes only touch `studio-archive.json`. The project name, the other titles, the omitted fields and the media stay as they are. Use plain text, at most 120 characters for the title and 320 for the description. The overall limit is 512 entries and 128 KiB. If the file is incomplete, unknown or in use, read it again before retrying. Vision manages the live preview files.

## Build and edit

For `validate`, `inspect`, `preview`, `detail` and `save` choose one source.

- `example` set to `orbit`, a [scene](solids-schema.md) in `scene` or a composed project with `build`.
- `extension` with optional `params` for a [local parametric model](solids-extensions.md). With `template` choose which parameters can vary later. For the catalogue use `extensions` with `compact:true`. For the parameters add just the ID in `extension` and omit `compact`.
- `edit` to change a revision by ID. Use `list` with `project` for the scene names and add `name` for the revisions. With `read` and `revision` you get the complete `scene`, so you can add or remove objects. Keep the IDs and check the preview before saving.

```json
{"op":"preview","build":{"base":{"objects":[{"id":"pin","shape":"cylinder","size":[0.8,1.3,0.8]}]},"lighting":{"bounds":{"min":[-0.4,-0.65,-0.4],"max":[0.4,0.65,0.4]},"camera":{"eye":[3,2,5],"target":[0,0,0],"up":[0,1,0],"fov":38},"material":"metal","color":"#d6aa67","contrast":4}}}
```

Inside build pass the inputs of each area. `base` holds the properties of the scene. You can replace the objects with `assembly` (assemblies converted to metres with idMap) or `recipes` (op expand). `lighting` replaces the lights and computes them from its own bounds and reference camera. `camera` and `sync` turn samples into tracks. The vertical axis of the camera is fixed. A generic reaction signal needs a concrete target. Conflicts with existing keyframes are reported. Read [assemblies](solids-assembly.md), [timing](solids-timing.md) and [motion](solids-motion.md).

## Fix one detail of the scene

After saving Orbit, change the samples. Repeat the request with `op` set to `detail` to see a 1:1 crop, then with `save` to keep the change.

```json
{"op":"validate","project":"officina","name":"orbita","edit":{"revision":1,"set":{"samples":8}}}
```

The required base is `edit.revision`. Even if another chat saves in the meantime, the edit starts from that version. `save` returns `basedOn` and the new `revision`. If `unchanged` is true it returns the starting revision without duplicating it. To export, pass the returned number as `revision` in place of `edit`.

- In `set` use paths of static fields such as `materials.gold.color`, `lights.0.power`, `camera.eye.y` and `objects.ID.center`. You can also set `samples`, `seed`, `size`, `fps` and `duration`.
- In `edit.tracks` send all the keyframes for each `path` you change. If you omit `ease`, the earlier curve stays. [New tracks](solids-motion.md) start from `linear`. To freeze an animated value use `removeTracks` and `set` together, for example `{"revision":3,"removeTracks":["exposure"],"set":{"exposure":0.4}}` if that track exists. At most 64 entries per group.
- With `validate`, `impact` estimates what to make again with the same export settings. Choose `seconds` within the new length. In an added tail, `newTime` means there is no earlier pose at that time, so making the photo and model again is advised. For photos and films set `temporal` and `shutter`. The `regenerate` ranges start at zero and exclude their right end. `[6,7]` means only the seventh frame. After 32 ranges check `truncated`. The estimate helps you decide what to export. The resume cache stays separate for each revision.

## Edits in the compact profile

Use `vision_run` with `tool` set to `solid_studio` and the request in `args`. To try another value in the same session use `base` with the `ref` you received and `edits` with `[{"path":"/edit/set/samples","value":24}]`. This shortcut varies the temporary arguments. Only `op` set to `save` records the revision.

## Check before you spend time

`validate` sums up size, length in frames and format compatibility. Pass the same `temporal` and `shutter` you plan for the film, so it also finds camera errors between frames. The check runs again on its own before a film render. `inspect` samples 1 to 32 poses for [margins and possible interference](solids-contacts.md). The preview is limited to 384 px, 2 spatial samples and 2 temporal ones. The server returns a JPEG, the CLI a PNG as a data URL. For a photo raise samples in the scene and save a new version. The [photo adjustments](solids-photo.md) work after tone mapping. The five primitives have soft shadows and one specular bounce. Materials are opaque unless you set `transmission`, which gives [smooth glass with refraction on the CPU](solids-shade.md). Indirect diffuse light is missing.

`backend` can be auto, cpu or gpu. Auto tries [WebGPU](solids-gpu.md), falls back to the [CPU](solids-cpu.md) at start-up and gives the reason. Once a film has started the device stays the same. For photos and models choose seconds within the length. For photos and films use temporal from 1 to 8 and shutter from 0 to 1. Temporal samples are averaged in linear light after tone mapping. For a video choose even dimensions and have FFmpeg available. Cost grows with pixels × samples × temporal × frames.

## When the video follows a song

Use [build with the AV map](solids-build.md). With `build.sync.local` set to `true` and the answer of `av_score.verify` you can use a revision of the project without copying its data into the chat. Without `base.duration` the length follows the verified excerpt. The film stays silent. Check `warnings` in the answers of `validate`, `inspect`, `preview`, `detail` and `save`. An intended tail can hold the last pose. If the motion should continue, check the sampling page and the length again before you ask for the render.

## Resume and verify

`job` with stop true interrupts the process. Run the same revision again with the same settings to reuse the [intact frames](solids-checkpoints.md) within cacheMiB (256 per project by default, 0 turns it off). Completed work deletes its own cache. The local state of the film goes from preview to finished file. The [continuity check](solids-review.md) analyses small grids before compression. To see where the light changes, look for `review.regions.peaks` in the result or in `receipt`. The grid gives the first mean peak of each zone in reading order, with its frame and seconds. Check the final file with delivery as well.

If free space on the volume drops, the film takes priority over new temporary saves. In that case `checkpoints.lowSpace` counts the frames left out of the cache for this reason. Available frames can still be used when you resume.

If a process stops during publication, a scene or receipt already linked to its final name stays readable even while the internal temporary copy of the same file still exists. Unpublished files and external links stay excluded. Vision leaves the remains of a forced stop untouched.

Results appear in images, assets or out. Each output has its own numbering. `receipt` with project, name and an optional exportNumber (receipt.revision in the result) returns the receipt of a single output, with source revision, fingerprint, settings and result. If omitted, it opens the most recent one. For an [RVP](solids-cloud.md) find the part name with `result.partIds[id - 1]`, where id is the number in particle_catalog. Keep the scene for the materials, animation and settings that the point model does not carry.

## Targeted checks

With `detail` you check [details at output resolution](solids-photo.md), changing the time or the sampling on the same crop. With `compare` you compare [two revisions](solids-extensions.md) at the same point in time and get a side-by-side PNG. After a film, [review.endpoints](solids-review.md) finds the frames with the most pixels at the limits of the RGB range.

If `inspect` returns `sampling`, check the details that may vanish between one pose and the next. When present, `sampling.examples[0].detail` holds the crop to try with the same source. `trySamples` suggests a first value of `samples` to try on the scene at final resolution. Add `sweep:true` to `inspect` to find contacts between frames too, on the linear paths of spheres and of the optical centre. Check the exclusions in `sweep.excluded` and the limit in `sweep.truncated`. Use `occlusion:true` to estimate which objects are visible, which look covered and which are too small for the samples to tell. For a visual check ask for a preview at that time. In the film check, a discontinuity in the reduced grid can be part of the design itself. Look at the check on the original pixels too.

When you ask for a stop, `stopping` means the process is cancelling the work and closing its files. Wait for `stopped` before you resume. If the output was already published the process can return `done`.
