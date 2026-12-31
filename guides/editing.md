# Editing footage

Clips the person owns, cut on the music. Work in this order: `asset` (import), `watch` (look, choose moments), `music` (bars and beats), `write` a film with `"clean":true`, `sheet`, `render`.

```json
{"size":[1080,1350],"fps":30,"duration":{"beat":16},"clean":true,
 "music":{"file":"assets/song.wav","timing":"assets/song.timing.json","bpm":96,"offset":0},
 "shots":[
  {"clip":"assets/knight.mp4","start":0.2,"speed":"0.4+0.6*smooth(0.8,1.6,t)","outline":"#ffffff",
   "behind":{"panels":["assets/king.png",{"file":"assets/game.mp4@695.8","at":[0.66,0.58],"zoom":2.6,"light":2}],"speed":"0.6+2.6*smooth(0.5,1.7,t)"}},
  {"clip":"assets/game.mp4","from":{"beat":3},"start":695.45,"at":[0.66,0.6],"zoom":1.4,
   "speed":"1.6-1.35*smooth(0.05,0.25,t)","enter":{"hit":"invert"},
   "move":{"x":"0.02*exp(-t*9)*sin(t*70)","in":"0.35*exp(-t*10)+0.05*p"}}]}
```

**Time.** `start` is the second of the clip where the shot begins. `speed` is a number or a formula of t: 1 normal, 0.25 slow, 2 fast, negative runs backwards. Fast into slow on the strongest moment is the classic hit: `"1.6-1.35*smooth(0.05,0.25,t)"`. Slow parts get calculated frames in between (`"fluid":false` turns this off), fast parts get motion blur. The strongest instant of the clip should fall about 0.1 to 0.2 seconds after the cut.

**Frame.** `at`: [x,y] from 0 to 1, the point of the clip to keep in the middle; formulas follow a moving subject, `["0.3+0.2*p",0.5]`. `zoom` 1 or more. `move`: `x`, `y` (parts of the frame), `in` (closer), `roll` (degrees). Punch: `"0.35*exp(-t*10)"`. Shake: `"0.02*exp(-t*9)*sin(t*70)"`.

**Subject.** `cut` separates it from its background (automatic with `behind`, `back`, `outline`); `"cut":"main"` keeps only the one nearest to the middle. `outline`: a colour, or {"colour","width"}: the look of a cut-out sticker, and it hides small errors of the border. `back`: one colour behind.

**Wall of panels.** `behind.panels`: 1 to 24 of the person's own pictures, or moments of their clips written `"file.mp4@seconds"`. They are drawn again with ink and printed dots (`"comic":false` keeps them as they are). `speed` in panel heights per second, negative the other way: 1 calm, 2.5 fast, 3.5 very fast; above that the wall flashes. Bright panels are brought down towards the dark ones (`even` 0.8, from 0 to 1), so the subject stands out. Slow it down when the eye must read. `rows` 3, `tilt` -10, `gap` 16, `light`. Small subjects need `at` and `zoom` 2 to 3. Photo shots accept `behind` too.

**Whole look.** `"look":"comic"` draws the shot itself with ink and dots. `enter.hit`: `"invert"` or a colour, for `frames` (2). At most three strikes in any second: more can harm people with photosensitive epilepsy, and `check` warns you. Cuts between dark and white pictures flash too: `render` counts them on the finished film and gives `flashes` (the most in one second) and a `warning` above three. It is an estimate, not a certificate. When it warns, correct the film before it is published.

**Sound.** `sound`: true or a gain, only with one constant speed.

**Rhythm.** Cuts on beats, or half beats in a run of 2 to 4. Alternate wide and close, wall and full frame, dark and light. After four fast shots give one that lasts two or three beats. First picture and last picture should be the same subject: the reel closes on itself.

**Ready styles.** Guide `styles`: order of the shots, effects with their numbers, rules.

**Rights.** Only footage, pictures and music the person owns or may use. Never take panels, characters or logos from someone else: take the rhythm, draw the pictures. Never change the face, the body or the actions of a real person.

Clips also work without `clean`: the film is written with letters or dots.
