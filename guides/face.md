# Photo avatars and expressive masks

For videoclips use [direction](direction.md) first. Connect music to the geometry of the current image. Check camera feasibility with `shot_check`. For layered type and custom glyphs use [lettering](lettering.md). Treat synthetic organic 3D and unobserved rotations as experimental. Use drawn angles or an exact recording.

For a person or creature, start with the 2D workflow in [drawing](drawing.md). Reserve character geometry for explicit 3D requests.

For a particular person performing a song, speaking, smiling or recording a podcast, use their actual video. Ask for the exact passage if missing. Read [performance](performance.md) and use the `performance` tool before attempting any synthetic pose study.

Use original stylised masks with a visible mouth, open eye sockets and a clear front. Start with one subject and one camera. A reference image supplies measurements. The 3D surface comes from a scene or a GLB. This workflow does not reconstruct a person from pixels.

## Rehearsing a model

Call `face` with `{"template":true}`. Save the returned `maschera` scene using `write` with name `maschera`. Inspect its `sketch` first. Once approved, save `performance` with a different name. The example uses provisional word times and has no sound. Use `sheet` at 0, 0.625, 1.18, 1.65, 2.22, 2.86, 3.38 and 7.88 seconds. Inspect the lips with `look` and `region:[0.28,0.59,0.44,0.25]`. Both tools report active channels in `faces` with the act and layer. Empty channels mean neutral.

A smaller example uses one mask across two acts. The voice continues on the same clock when points become letters.

```json
{
  "size":[800,1000], "duration":4,
  "faces":{
    "oro":{"scene":"maschera.json","track":{
      "words":[{"text":"Prova","from":0.5,"to":1.4},{"text":"ora","from":1.8,"to":2.7}],
      "poses":[{"shape":"MBP","from":0.5,"to":0.61}],
      "expressions":[{"t":0,"blink":0,"smile":0},{"t":1.5,"blink":0},
        {"t":1.61,"blink":1},{"t":1.75,"blink":0},{"t":2.7,"smile":0.5},{"t":3.9,"smile":0}]
    }}
  },
  "marks":{"cell":[6,8]},
  "acts":[
    {"world":"model","set":{"face":"oro","dust":0},"camera":{"tilt":0}},
    {"world":"model","from":2,"travel":{"seconds":0.6},"set":{"face":"oro","dust":0},
      "camera":{"tilt":0},"marks":{"shape":"letters","pixels":0.35}}
  ]
}
```

A named mask owns its scene. Use only its name in the layer. For a single layer, inline `set: {scene:"maschera.json",face:{...track}}` also works. Faces default to zero spin. Use `spin:"6*sin(T)"` for one head turn across acts. Consecutive single-world acts with the same named mask keep their points together. Explicit travel settings override this. For multiple layers keep their order and shares constant. A change to another model uses the ordinary point transition. Correspondence between anatomical features of different meshes is not guaranteed.

## Timing

- All times use seconds from video start, including in later acts. A positive `track.offset` delays everything. Times may be negative for a crop.
- `face` with `{"track":{"words":[{"text":"Vola","from":0,"to":0.9}]},"times":[0.05,0.4]}` returns the editable `face`, estimated `intervals` and sampled weights. Times within a word are an Italian spelling heuristic. Check the original performance. Do not copy every estimated interval into poses or future word edits will have no effect.
- For a Music project, take one voice from `song_context` with `word_timestamps=true`. Pass it to `face` as `voice` with optional `start` in song seconds, then use the returned face directly. Alternatively put that voice or a flat word list in `music.words` and set `track.words` to `"song"`. This also reads `music.timing.words` if present. In this mode only the words shift by minus `music.start`. Corrections and expressions remain in video seconds. Apply the crop once. The normal song import does not transcribe.
- `set.articulation` scales vowels from 0 to 1. With a reliable isolated vocal signal try `"0.6+0.4*voice"`. The shape still comes from text and corrections. `set.voice` displaces the entire skin, so keep it at zero while calibrating. Tool samples precede layer modulation, whereas `sheet` reports modulated channels.
- The five mouth shapes are MBP (lip seal), A (open), EI (wide), OU (rounded), FV (lower lip tucked). REST relaxes the mouth. In `poses`, a shape overrides only its own interval. Overlapping manual intervals or overlapping words are errors. Gaps relax to neutral. FV approximates contact on a mask without teeth.
- Keyframe `blink` from 0 to 1, `brow` and `smile` from -1 to 1. Channels interpolate separately and hold the first and last values. Always surround a blink with zeros. Both eyes move together.

## Working from reference frames

1. Inspect an imported mask using `face` with `project` and `file:"assets/mask.png"`. For footage use `watch`. For manual input, mark the points yourself on frontal images. The optional capture reader below can estimate them on macOS.
2. Use image coordinates [x,y], y down, left and right from the viewer. Mark the outer eye corners, the upper and lower lid centres on each side, the two brow centres and the mouth corners followed by the upper and lower inner edges in the middle.
3. Call `face` with a neutral open-eyed view and timed samples. Each frame has its own scale, position and roll. Mark FV and REST by hand. Labels on open vowels also calibrate the suggestions. This example measures one open mouth.

```json
{
  "reference":{
    "neutral":{"eyes":[[0,0],[100,0]],"lids":[[15,-5],[15,5],[85,-5],[85,5]],"brows":[[15,-20],[85,-20]],"mouth":[[25,50],[75,50],[50,50],[50,50]]},
    "frames":[{"t":0.2,"eyes":[[0,0],[100,0]],"lids":[[15,-5],[15,5],[85,-5],[85,5]],"brows":[[15,-25],[85,-25]],"mouth":[[25,50],[75,50],[50,50],[50,76]]}],
    "end":0.7
  }
}
```

4. Use the returned `face` as the track. With a timed song, keep its words, transfer only expressions and use selected manual mouth corrections. Sample boundaries fall halfway between frames. Include the return to neutral.
5. For another target model, supply a separate `target` object containing its own `neutral` and `bounds:[left,top,width,height]` in a level, frontal, orthographic view of the entire mask. This estimates a symmetric rig for a mask taller or wider than it is deep. Check the fit visually. Perspective, turned heads, props and cropped silhouettes invalidate this estimate.
6. To compare output with the source, mark the rendered mask at those same times and add `reference.rendered:{neutral,frames}`. Inspect `comparison.errors` (rendered minus source) and `meanAbsolute`. Opening and width ratios use the neutral mouth width. These are geometric measurements, not identity scores.

The default `track.rig` is calibrated on the example. Coordinates are relative to the centre of the model's bounding box, longest side 900, y up and z towards the viewer. Mouth centre is [0,-206], the eye on the right [129,110], mouthWidth 204, eyeWidth 160 per eye, eyeTilt 9 degrees and front -100 for the soft tissue cutoff. The jaw moves as a volume. The GPU deforms a stable point sample and updates the normals. Exporting the original GLB does not bake these movements.

## Aligning a recording

Give `face` a Music `voice` or `track.words` plus `signal: {fps:100, values:[...]}`. Each level is a normalised 0–1 measurement of the isolated vocal at that instant. Trim the signal first. Sample zero belongs to video time zero. With Music, `start` subtracts seconds from the words only. Use short phrases for interactive work. Add manual poses, offsets and expression corrections after alignment. Inspect `report.uncovered` and `report.lowConfidence`. Spelling supplies the mouth shapes, while energy refines boundaries and drives approximate pulses in gaps. A coverage figure measures time rather than recognition accuracy.

For a built-in stylised rehearsal use `{"world":"model","set":{"scene":{"portrait":true},"form":1,"spin":0,"face":{"words":[{"text":"ora","from":0.1,"to":0.7}]}}}`. Animate `form` from 0 (sphere), through 0.44 (speaking sphere), 1 (mask), 2 (sculpture) to 3 (horned). `gaze` moves the eyes from −1 to 1. In this particular model `voice` drives energy and `open` supplies the rhythmic impulse. The sculpt is procedural. For art direction based on a likeness see `continuity`.

## Animating a frontal photo

Use an approved original portrait as the point source. If an image is only a study, build and approve the artwork first, including its seams. The performance and the target artwork are independent. In the example below replace the coordinates with the actual landmarks on the source file, in pixels before resizing. A centre crop follows the photo automatically.

```json
{
  "photo":"assets/portrait.png", "duration":3,
  "faces":{"lead":{
    "scene":{"landmarks":{
      "size":[320,400], "glasses":true, "nose":[160,190], "chin":[160,270],
      "neutral":{
        "eyes":[[100,145],[220,145]],
        "lids":[[120,140],[120,150],[200,140],[200,150]],
        "brows":[[120,120],[200,120]],
        "mouth":[[130,220],[190,220],[160,219],[160,221]]
      }
    }},
    "track":{"poses":[{"from":0.6,"to":1.1,"shape":"A"}],
             "expressions":[{"t":1.2,"blink":0},{"t":1.3,"blink":1},{"t":1.43,"blink":0}]}
  }},
  "acts":[{"world":"avatar","set":{"face":"lead","yaw":"3*sin(T)","browLeft":0.15}}]
}
```

Pass a landmarks object as `avatar` to the `face` tool with optional `reference` or `track` to check geometry and timing. Put the returned `scene` and `face` into `faces.lead.scene` and `faces.lead.track`. For the mask world keep a separate 3D rig. A calibrated shell approximates depth from visible features. Use small rotations on near-frontal faces. It cannot reveal hidden profiles or reproduce every expression.

The world has independent left and right controls in image order. Use `blinkLeft` and `blinkRight` to add lid closure, `browLeft` and `browRight` for lift, `grinLeft` and `grinRight` for lip corners. Start at zero. Use `drive` for track strength, `gaze` for horizontal eye motion, `yaw` and `nod` for head rotation in degrees. The glasses setting is a geometric approximation, so inspect the rims during a blink. With `cloud` between 0 and 1 the points leave the face. `phase` selects a spiral at 0 and a planet at 1. Return `cloud` to zero on a line of the song.

### Local measurement on macOS

Use the existing system Vision framework, command line tools and ffmpeg. The helper is compiled in a temporary directory on demand. Only explicitly imported assets are read. It never opens a camera. On other platforms use manual landmarks.

1. For a frontal still call `face` with `{"project":"pilot","file":"assets/portrait.png","capture":{}}`. Check the 14 estimated anchors, especially dark eyes and lip seams. Set `glasses` manually when needed. Keep this target geometry fixed.
2. For performance call `face` with `{"project":"pilot","file":"assets/take.mov","capture":{"from":0,"seconds":8,"fps":20,"neutralAt":0.4}}`. Keep one person in view. Use a frame with open eyes and closed lips for neutral. The output clock starts at zero in the selected excerpt. The rate is 5 to 30 whole samples per second, up to 600 samples per call. Split long takes at phrase boundaries and align each excerpt before merging.
3. Check `capture.missing` and the warnings. Multiple faces, excessive loss or an invisible neutral pose require another crop or segment. Missing samples are bridged. A cut to another person cannot be recognized. For an existing vocal alignment keep its poses, review contacts and bring over the measured expressions. Use a shared clock and never apply the trim twice. No phonetic distinction between silence and lip contact can be guaranteed from an image.
