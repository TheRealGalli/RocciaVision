# From a song to its video (Roccia Audio + this server)

Two servers, one job. **Roccia Audio** makes the song and knows every hit it plays. `song` reads that score, so the picture follows the real kick, not a guess.

Vision and Audio can be installed together in the Roccia MCP workspace. In the general Vision server,
`song(project)` lists Audio projects and versions with a mix. When using the Visual profile supply the path directly.
Use `Roccia Audio/progetti/<song>` or the actual project folder in an older installation. If two libraries are present,
set `ROCCIA_MUSIC_DIR` for Vision to the chosen folder containing `motore/` and `progetti/`. Preserve existing projects.
Without Audio, use an authorised sound file.

## 1. The song (Roccia Audio tools)
`project_new` → write `arrangements/v1.json` → `arrangement_validate` → `render(arrangement_path, out_dir=".../renders/v1")` → `measure_mix`. Before the last render ask for these; they cost nothing and the video needs them:
- `sections` with a name for every part (`intro`, `verse1`, `hook1`, `drop`, `outro`), bars from the first to the last, nothing uncovered. Titles and colours in `meta.roccia_scene`.
- a `role` on every sound track: `kick`, `snare`, `hat_closed`, `crash`, `impact`, `bell`… Without it the name decides, and `notes` tells you what stayed uncertain.
- risers and reverses with `align_end: true`: they become the curve `rise`.
- `stems` on (it is the default) and `mix.wav` kept; the voice alone on a bus called `voice` (or `voce`).
- render into `renders/vN`, the same N as the arrangement. The slowed version is ignored.

## 2. The bridge
`song(project, path, version)` with the song folder and the approved arrangement version.
If its mix is missing, request the same version from Audio. With the mix available, Vision copies mix and stems and writes `assets/<name>.timing.json`. Paste the `music` it answers into the videoclip. Read, in this order:
- `sections`: seconds, bars, energy 0-1, who plays. `moments`: where the big changes are.
- `proof`: `found` is the share of kicks really visible in the low end, `byChance` the same measure away from the kicks. Far apart = trust it. Close = look at one drop first.
- `notes`: what was uncertain. `signals`: `stem` is exact, `parts of the project` is very close, `rough` is only a frequency band.

A plain audio file works too: tempo, bars and sections are then heard. Pass `bpm` and `offset` if you know them, and check the sections against `moments`.

## 3. From sections to acts
Write times as `{"section":"drop","bar":2}`, never in seconds: if the song changes, the video follows. One act per section, or two when a section is longer than 8 bars; more than ten acts is a slideshow.

| in the song | in the video |
|---|---|
| intro | few points, one slow camera, the subject not yet clear. Nothing pulses |
| verse | one world that can last; the voice moves it, the camera stays calm |
| rise before the drop | the same world tightens: `rise` on distance or scale, no new act |
| hook, drop | the new world, `"travel":{"cut":true}` or a very short one, strongest light |
| second hook | the first hook's world again, one thing changed (angle, colour, scale) |
| empty bar, `stop`, `silence` | nearly black or perfectly still. Do not fill it: it makes the next change big |
| climax | the biggest change of the whole video. Only here |
| outro | back to the first image; movements end before the sound does |

The biggest change goes on the `climax`, or on the first drop if the video is shorter than 40 s. Keep something back for it: if the first drop already uses full light and shake, the climax has nothing left.

## 4. Which sound moves what
One sound, one job, for the whole video. Hits are 1 at the attack and die quickly; curves go from 0 to 1.
- `kick`: scale or a push of the camera, small (`"1500-60*kick"`). `snare`: a wave of light on a rim, never the whole screen. `hat`: grain only, or nothing.
- `bass`: slow swelling, width. `harmony`: glow, colour, height. `voice`: the subject, if there is one.
- `effects`, `rise`: distance, blur, speed. `impact`, `bell`, `stop` and the names listed in `hits`: rare, so they can do something seen only once.
- Leave one thing still while another moves. Two effects on the kick are already too many.

## 5. Asking the music for a sound where the picture changes
Decide the picture first, then give the song an exact place: bar = (second - `offset`) / `bar`, step = the rest × 16. Ask for one small thing, below the music:
- a cut: `{"id":"video_hit","bus":"fx","role":"impact","sound":"...","gain_db":-14,"parts":[{"hits":[[42,0,1.0]]}]}`
- a travel: a whoosh or reverse with `"align_end": true` on the same bar. By default the middle of a travel falls on its `from`: sound and picture land together.
- an emptiness: `tape_stops`, or the kick removed for the last half bar.

Save it as the next `arrangements/vN.json`, `render`, then call `song` again with the same project: same names, new times, and the acts written with sections stay right. Three or four of these in a song are enough.

## A mask performing the part

For a real timed performance, request `song_context` with `word_timestamps=true`. Copy one voice with its phrases to `music.words`. A named mask with `track.words` set to `"song"` will follow it across acts and account for `music.start`. Inspect the result with `face`, `sheet` and `look`. The [mask guide](face.md) explains hand corrections and stem-driven vowel strength.

## 6. Before the render
`check`, then `look` at 0.05 s after every change and once in the middle of each act. `song_context` of Roccia Audio gives the lyrics with their times: use them for `titles`, never by ear.
