# Coherence: the rules that make a film feel like one thing

1. **One world.** Every shot is born from the first picture: same place, same light, same palette, same materials. A shot that could belong to another film is out.
2. **The thing you see is the thing that moves.** If the opening shows a moon, the moon itself starts turning and the moon itself becomes the next shape. Never a new object that appears on top.
3. **Matter never fades.** No cross-fade, no cut to a new picture. Marks travel. Every mark of the first shape becomes a mark of the second one.
4. **Lines become lines.** Edge goes to edge, centre to centre. In the engine: give the two objects the same `name`, or `match: {"moon":"record"}`. Those keep a readable outline during the whole passage; the rest flows around them.
5. **Pick shapes that agree.** Circle to circle, long to long, similar place and size. Moon, record, clock, coin, lens, eye. If the shapes do not agree, move the camera until they do.
6. **It starts and ends with the same picture.** The last passage returns to the first image (`"loop":true` in the film), so the film can loop and the still can be the cover.
7. **Chance is tied to the place, never to time.** Use `noise(x,y,z)` in object space. Never `hash(t)`: it flickers.
8. **Rigid things stay rigid.** Move the camera, or turn the object. Do not bend metal, do not make figures walk. A shadow, a fog, something white moving slowly says more than a monster.
9. **Every change falls on the beat** and the sound changes with it. Small pushes on the hits, never while a passage is running.
10. **A voice starts and ends in silence.** Never cut inside a word. A tail of echo on the last word is welcome.
11. **Words on screen are few and true.** One idea per title, about 15 characters per second, no technical notes at the bottom.
12. **When in doubt, remove.** The simple effect wins: no red-faced villains, no science-fiction doors, no neon outlines around everything.

**Check a passage**: `sheet` with `passage: 1` shows six moments of it. In the middle moments you must still be able to say what is becoming what. `check` measures it: `wholeShapes` above 0.15, `tears` under 0.12, no light drop, `offBeat` under 0.045 s.
