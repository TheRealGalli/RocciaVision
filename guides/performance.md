# Recorded faces

When a person wants their own delivery, smile, visible teeth or facial gestures, start with the actual recording. Inspect the assets they have already supplied. If the take is missing, ask for it before producing a performance. Calling `performance` with only `kind` returns the recording brief and writes nothing.

For a song, ask for a take of the exact passage performed to the selected mix. Ask which version and where the passage begins if unclear. A phone at eye level, a single face, steady light, visible eyes and lips, no beauty filters and a second of rest at each end are helpful. Headphones avoid a doubled backing track. For a podcast, request the actual spoken passage with its original sound. A separate still is useful for art direction. A still or timed words alone cannot establish the performer's smile or dentition. Use `face` and `avatar` for explicitly requested synthetic studies.

## From footage to moving letters

1. Import an authorised local recording with `asset`. Use `watch` to select the performance, review framing and note source timecodes. Use one person per shot. Ensure that the performer is comfortable with any real features visible in the result.
2. On macOS call `performance` with the project, the imported file, a new track name and the chosen intervals. It uses Vision, command line tools, ffmpeg and ffprobe locally. No camera or network access is needed. A first rehearsal can be a few seconds. Here is a spoken example with two excerpts.
   
   ```json
   {"project":"pilot","name":"lines01","kind":"speech","file":"assets/take.mov",
    "cuts":[[3.5,6.5],[10,12]],"fps":30,"audio":true,"text":true}
   ```

3. Use `report.gaps`, `report.inspectSeconds` and `watch` to review the take. Opening and width are geometric measurements. Width alone cannot identify a smile. A missing, incomplete or multiple-face observation is marked in the track. The frame remains visible with fine letters. All people in the recording can still appear. There is no identity recognition, automatic anonymisation or invisible mouth reconstruction.
4. Save the returned `data` with `write` under a new work name. For a song, supply the approved music and align `music.start` on the video timeline. Keep camera audio muted unless requested. The tool defaults to silence for songs. With discontinuous song cuts, align each passage to the song separately. For speech with an audio stream the default is to trim the original sound to the same boundaries and join in edit order. Review sync at every join. `audio:false` always produces a silent plan.
5. Check eyes and mouth at full resolution with `look`. Use `sheet` across cuts and `render` for a short rehearsal. Use `pictures.take.cell` to change the character width from 4 to 16. The renderer uses finer cells over recorded facial details. Preserve the measured frame rate. `pictures.take.at` places the start on a longer timeline. The source is transparent outside the measured interval. Use ordinary acts, marks and the continuous point engine for other scenes.

## What is saved

The tool leaves the source in place and writes a new `assets/<name>.performance.json`. Its frame order is the edit order. Each section stores the source start in seconds, first output frame and frame count. Time at frame i is i divided by fps. Intervals are half open, truncated to whole frames. The default cut is the first four seconds. Up to 12 intervals with a total of 1 to 900 seconds can be selected. Long intervals are measured in blocks of 540 samples. A whole track can take several minutes. Use a short pilot to check visibility first.

Each frame stores the observed contours of the lips, eyes, brows, jaw and nose in normalised coordinates on the upright image, x right and y down. Additional pupil, midline and nose points are retained when available. `motion` measures roll in radians, eye spacing relative to frame width, opening, lip width, individual lip corner heights, eyelid gaps, brow heights and chin height. The last measurements use eye-centre distance after compensating for roll. Left and right in these pairs follow the viewer. Keep the original video with this track. Its pixels carry the teeth, shading and expression. It is the only texture source. The track is a two-dimensional observation, without inferred hidden geometry.

With `text:true` the optional `.ascii.txt.gz` stream stores printable ASCII with newline rows and a form feed between frames. It uses a fixed fine grid on a 640-pixel long edge so that text readers have a rectangular page. The rendered video uses an adaptive grid at output resolution. Both sample the recording independently. There are no artificial mouth poses in this path. Treat the video, tracks, sound and ASCII as private performance material.

## Reusing only the movement

Use the `expression` tool after `performance`. The time range is on the measured track, measured in seconds from its first output frame. Use a single continuous shot. Cuts, long losses and ambiguous faces require separate intervals. The tool writes a new file under assets without overwriting an existing gesture.

```json
{"project":"pilot","file":"assets/lines01.performance.json","name":"smile","label":"Half smile","from":0.2,"to":0.9,"select":["smileLeft","smileRight"]}
```

The file contains ordered samples independent of the target artwork, with the original frame rate and source interval. A small gap can be interpolated. The estimates for yaw and nod come from projected eye and nose positions. Use them as relative movement controls. A clip of a smile contains no recording of teeth.

In a director script call `readExpression(record).apply(basePose, localSeconds, 0.25)` from `engine/core/expression-bank.js`. Only the recorded channels change. Map the resulting controls to the target rig. Keep the primary take for visible contacts. Use `mixExpressions(a,b,{smileLeft:0.25,smileRight:0.25})` to borrow a single pose from another bank.

For custom portrait worlds, `usesPicture:true` exposes the picture index through `u.b[P].z` when `set.picture` names a source. A measured constant-frame-rate proxy matching the project fps can supply `plate:true` on its performance picture. This is the actual frame for texture lookup. Use only in a world that masks and styles it, because a plain photo act would show the recording itself. Never publish raw footage as part of a character pack without permission.

## Local facial detail pass

For a drawn portrait, call `performance` with `detail:true` on an imported constant-rate single-person take. Supply one continuous interval of up to 150 seconds in source seconds and its native integer frame rate from 12 to 30. The interval ends before the frame at the rounded end time.

```json
{"project":"pilot","name":"take01","file":"assets/actor.mp4","detail":true,"cuts":[[6.733333,20.866667]],"fps":30}
```

This optional pass returns a summary and a path to private numeric controls in `assets/<name>.detail.json`. It reuses matching data and requires a different name if the source, interval, model or extractor has changed. No sound or picture is exported. Keep the data local. For the directed portrait, combine these measurements with the main performance track and calibrated dental cues using `engine/core/acting-fusion.js`. The shape of individual teeth is an artistic estimate.

New measurements use Python 3.12 in `.cache/acting/venv` with the versions in `engine/requirements-acting.txt` and the [MediaPipe Face Landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) in `.cache/acting/face_landmarker.task`. The renderer can use previously saved curves independently of Python.

On the tested Mac, after approval for downloads, create the optional environment from the Vision root with `python3.12 -m venv .cache/acting/venv`, then run `.cache/acting/venv/bin/python -m pip install --no-cache-dir --only-binary=:all: -r engine/requirements-acting.txt`. Save the linked model in the path above. These steps are separate from npm installation. A successful measurement reports the number of frames with a detected face. Missing observations require review before using the result. The ordinary capture pass uses Apple Vision on macOS. Obtain a constant-rate proxy before requesting detail on variable-rate phone footage.

## Paired lip sections and facial performance

When the approved take has a matching detail cache, repeat the same performance call with `contours:true`. A single cut from the same constant-rate file is required. The server first reuses or measures the matching detail track and then writes `assets/<name>.contours.json` once. The result is a short report. The optional local MediaPipe runtime and model are shared with detail. This mode exports numerical measurements only. Keep both files private.

The 86 channels include 11 upper and 11 lower samples on the inside lip edges, 12 geometry measurements and 52 MediaPipe coefficients. L and R on geometry mean image left and right. The original coefficient names follow the performer. Positions are relative to the eye axis with 231 units between eye centres. Depth is an estimate. A missing observation is null.

Use `contourSignals(contours,detail)` from `engine/core/contours.js` to obtain 40 timing tracks for a directed portrait. At stations 0 through 10 from left to right, u is the height offset from the upper midpoint and v is the local opening relative to the centre. Scale by the new character's width and jaw opening. Use fit to fall back to the directed mouth at closure or during a dropout. Keep the teeth attached to the skull and jaw. Test neutral pose, closed lips, a vowel and a smile. Eye and cheek controls are separate on each side. Store only selected performances in the public-facing work.
