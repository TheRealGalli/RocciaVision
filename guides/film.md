# Films

Read `coherence` first.

```json
{"size":[1080,1350],"fps":30,"duration":{"bar":8},"loop":true,
 "music":{"file":"assets/song.wav","start":0,"bpm":92,"offset":0.12,"timing":"assets/song.timing.json"},
 "shots":[
  {"scene":"moon"},
  {"scene":"record","from":{"bar":4},"enter":{"seconds":1.3,"match":{"moon":"record"},"wave":"center","swirl":1,"force":60}},
  {"scene":"moon","from":{"bar":7},"enter":{"seconds":1.3,"match":{"record":"moon"}}}],
 "titles":[{"from":{"beat":4},"to":{"beat":14},"text":"TITLE","sub":"one short line","y":0.19}],
 "voice":[{"file":"assets/voice.wav","start":1.2,"end":4.8,"at":{"bar":2},"echo":true}],
 "push":0.016,"pushOn":"low",
 "marks":{"count":46000,"glow":0.2}}
```

- Times are seconds, or `{"bar":n,"beat":n}` counted from `offset`. Prefer bars.
- One population of marks lives through the whole film. Marks are attached to the surface of objects: when the object turns, they turn.
- `"loop":true`: the last shot, same scene as the first, arrives exactly at the first picture, so the film closes on itself.
- `enter.wave`: where the passage starts: center, left, right, top, bottom, out, together. `force` and `swirl` say how much the free matter flies. Lower them for calm films.
- A shot may be a photograph the person owns: `{"photo":"assets/x.jpg"}` with depth, read guide `photo`. Flat: `{"image":"assets/x.jpg"}`.
- `"marks":{"chars":"dots","count":70000,"cell":4.8}`: round dots instead of letters. More marks and a smaller cell show finer detail.
- A shot may be footage: `{"clip":"assets/x.mp4","start":2.5}`, read guide `editing`.
- `"clean":true` at the top of the film: pure pixels, no marks. Shots follow each other with cuts (`enter` and `push` are ignored). Good for fast editing: one shot every beat or half beat.
- `vars` in a shot change the scene: `{"scene":"moon","vars":{"open":"smooth(0,2,t)"}}`.
- Titles live between y 0.15 and 0.26, the subject between y 0.28 and 0.73, nothing important under 0.85 on vertical social video.
- Movement: slow and continuous. Turning 10 to 25 degrees per second reads well; a record at 200. Move the camera with one simple formula.
- 46,000 marks suit 1080 x 1350. A frame takes about 0.1 to 0.3 seconds on a small laptop with the graphics chip, up to 2 without: check with `sheet`, then render in the background.
