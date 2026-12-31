# A photograph with depth

First choose the lightest way that is enough:

1. **Still photograph written in letters**: tool `letters`. Seconds.
2. **Photograph that moves in a video**: a film shot with `photo`. The computer measures what is near and what is far, cuts out the subject and lets the camera move a little. You write one line.
3. **Object rebuilt as a scene** (guide `scene`): only when it must turn all the way round, become a web element or be printed in 3D. It is much more work.

```json
{"photo":"assets/guitar.jpg","from":{"bar":1},
 "move":{"x":"0.07*sin(t*1.5)","y":"0.01*cos(t*1.7)","in":"0.1*p"}}
```

- `move.x`, `move.y`: side step of the camera, as a part of the picture width. 0.05 to 0.09 reads as real depth; above 0.12 the borders stretch. `move.in`: getting closer, 0.1 calm, `"0.3*exp(-t*9)+0.1*p"` a punch on the beat. Formulas know t, T, p, beat, bar and the music signals.
- `focus`: `"subject"` by default (it stays in place and the rest slides behind). A number from 0 (far) to 1 (near) chooses another distance.
- `back`: a colour that replaces the background, e.g. `"#000000"`. Best for marks: light backgrounds eat the subject.
- `blur`: 0 to 30, background out of focus. `relief`: 0 to 3, how strong the depth is. `zoom`: 1 or more. `at`: [x,y] from 0 to 1, the point of the photograph to keep in the middle.
- The shot has two objects, `subject` and `back`: two photographs in a row turn into each other subject into subject. `"enter":{"match":{"subject":"moon"}}` makes a photographed subject become an object of a scene.
- What was hidden behind the subject is filled with the colours around it. Nothing is invented: with busy backgrounds keep the movement small, use `back`, or `blur`.

**It works well** with one subject, well lit, different from its background. **It fails** with subjects seen flat from above, very dark parts, glass, thin hair: look at the picture before promising. It needs a Mac; the first photograph takes a few seconds, then it is remembered.
Use only photographs the person owns. For a real person, only movement and style: never change face, body or actions.
