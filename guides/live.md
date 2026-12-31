# Live: the engine that draws and speaks while you talk

The tool `live` opens a page of this computer where the same engine of the videos runs by itself: same worlds, same marks, same backgrounds. You are the brain: you decide what it says and what it becomes. Nothing leaves the computer, no key, no subscription: the voice is the one of the system.

## The round
1. `do:"open"` (with `project` if you need its scenes, models or sounds; `look` for the style). Give the address to the person: Chrome, this computer only. The first touch on the page turns the sound on. The very first time on a computer, a world or a 3D model never used before takes 2 to 10 seconds to get ready (the voice waits for it); afterwards it is immediate. A phrase you know you will need: `draw` its model once before.
2. `do:"state"` until `ready` is true. `fps` tells how it runs; a slow computer gets fewer points by itself.
3. `do:"listen"`: waits for what the person writes in the page. Null = nothing yet, call it again.
4. Answer with `say`, and draw while you speak. Then listen again.
5. `do:"close"` at the end.

## Draw
A drawing is an act, in its short form or whole:
- `{"text":"BOOM"}` words standing in space. `\n` for more lines.
- `{"path":"M0 0L..Z"}` **any shape you can draw**: an SVG path of closed shapes, any size, y downwards. Only for simple signs: a bolt, a heart, a key, a drop. An object that matters (a crown, a mask, a head) drawn this way looks childish: use a real model, `{"scene":"corona.glb"}`. Ready ones: `examples/models/corona.glb`, `examples/maschera.json`; copy them into the project. Few clear lines, a silhouette that reads in half a second. Holes: draw the inner shape in the same path.
- `{"scene":"ring.json"}` or a `.glb` of the project: a 3D body.
- `{"world":"galaxy","set":{...},"marks":{"shape":"triangles"},"colors":{"main":"#ff3b4e"}}` everything guide "videoclip" says about an act.
Travel: 1.1 seconds by default; `"travel":{"seconds":0.6}` for a blow, 2.5 for a breath.

## Speak and draw on the word
`{"do":"say","text":"Cade la notte e si accende una corona","moments":[{"at":"corona","draw":{"scene":"corona.glb"}}]}`: the drawing is **complete when the word is said**, so it starts travelling before. Give at least one second between two moments. The words appear on the page and light up as they are said. The place of each word is measured from the silences and the length of the words: about a tenth of a second of error. Outside a Mac the browser speaks: the voice still moves the points, the moments are approximate.

## Rhymes on a beat
`{"do":"rhyme","bpm":84,"beat":"assets/beat.wav","lines":[{"text":"...","draw":{...}},{"text":"...","at":"roccia","draw":{...}}]}`. Every line starts on its bar and is stretched to fit in it, without changing the pitch. `at` is the word of the punchline (default the last). Lines of 9 to 14 syllables at 80-95 bpm sit well in one bar; `"bars":2` for a wide one. `"file":"assets/line1.wav"` uses a real recording instead of the voice of the computer. The voice of the system speaks in time, it does not rap: say so to the person.
The drawing of a punchline is the **image** of the punchline, not its illustration word by word: pick the one object that turns the line around.

## What it is not
It does not hear the microphone and it does not think by itself: when you are not there, it rests. If the page is hidden behind another window it stops drawing.
