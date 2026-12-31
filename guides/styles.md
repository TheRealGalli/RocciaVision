# Styles for fast editing

Rhythm, colours and movements that already work together. A style is a starting point: choose the moments again with `watch`, then change one thing at a time.

## Comic wall

Approved look. Hero cut out with a white border, comic panels running behind, full frame action between one hero shot and the next. Complete film: `examples/reel-comic-wall.json`.

**Order of the shots, in beats (96 bpm, 18 beats, 11 seconds)**

| Beats | What | Why |
|---|---|---|
| 0 to 3 | hero, slow, wall that starts slowly and then runs | the eye learns who it is about |
| 3 to 4 | action, full frame, colours turned over on the cut | first strike |
| 4 to 6 | object on the wall, then action | one beat each |
| 6 to 8 | four pictures of half a beat and one beat | the run |
| 8 to 11 | hero whole, wall that slows down | breath: three beats |
| 11 to 14 | action, action, action, object | second run |
| 14 to 16 | hero in movement | breath |
| 16 to 18 | hero as in the first picture | the reel closes on itself |

**The effects, ready to copy**

| Effect | Write |
|---|---|
| Strike into slow motion | `"speed":"1.6-1.35*smooth(0.05,0.25,t)"` with the blow 0.1 to 0.2 s after the cut |
| Punch of the camera | `"in":"0.35*exp(-t*10)+0.05*p"` |
| Shake | `"x":"0.02*exp(-t*9)*sin(t*70)"`, `"roll":"2*exp(-t*8)*sin(t*50)"` |
| Wall that starts | `"speed":"0.6+2.8*smooth(0.5,1.7,t)"` |
| Wall that brakes | `"speed":"3.2-2*smooth(0.2,1.4,t)"` |
| Colours turned over | `"enter":{"hit":"invert"}`, two frames |
| One flat colour | `"enter":{"hit":"#c1121f"}` |
| Going back in time | `"speed":"-2.2+2*smooth(0.1,0.75,t)"` |
| Sticker | `"outline":"#ffffff"` |

**Rules**
- One hero. It opens, it returns in the middle, it closes.
- Change direction and tilt of the wall at every return: `tilt` from -14 to 12, `speed` positive then negative.
- Never two walls one after the other: always a full frame picture between them.
- Paper of the panels darker than the border of the hero (`"paper":"#8d8776"`), so the border is the whitest thing.
- At most three `hit` in the whole reel. Read `flashes` after `render`: three in one second is the limit.
- The action must be understood in half a second: `zoom` 1.4 to 2.2 on the point of contact, never on an empty part of the frame.
- No soft passages between shots: straight cuts on the beat or on the half beat.
