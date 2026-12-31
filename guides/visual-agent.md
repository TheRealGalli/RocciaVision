# A visual agent with an expressive mask

An AI client such as Claude supplies the words, the delivery and the drawing cues. Vision animates an original mask locally. The example uses the [gold mask](../examples/maschera.json), one set of 3D points and a single speech clock. The two eyes blink together. The brows dip, rise and return to rest while the mouth follows the words.

## Rehearse a reply

Call `face` with a short turn in seconds. In the [compact profile](ai.md), pass the same object as `args` to `vision_run` with `tool:"face"`.

```json
{
  "intent":"question",
  "track":{"words":[
    {"text":"Mi","from":0.24,"to":0.48},
    {"text":"senti?","from":0.48,"to":1.04},
    {"text":"Parliamo?","from":1.46,"to":2.55}
  ]}
}
```

- Choose `question`, `explain` or `welcome`. These are artistic choices. The engine does not infer a person's emotions.
- Give nonoverlapping words between 0 and 120 seconds or supply a timed `voice` as in [face](face.md). Each call plans one gesture. Optional `track.rig` calibrates a different mask. Add manual keys after this pass. Use `signal` separately for alignment.
- Inspect `samples` at the three suggested times or pass your own `times`. Here the brow is lowered at 0.76 s. Both lids close in the pause at 1.25 s. The brow rises as the jaw opens on the first *a* of *Parliamo* at 1.67 s. The widest pause of at least 0.26 s carries the blink. For continuous speech it comes after the last word.
- Use the returned `face` as `faces.oro.track` with `scene:"maschera.json"`. Allow `turn.duration` seconds for the return to neutral. Call `face` with `{"template":true}` separately to obtain the scene. Keep existing projects and originals intact.

The [runnable example](../examples/visual-agent.js) also changes how the points are drawn as the mask speaks. Run `node examples/visual-agent.js` to print the silent clip recipe or import `demo` and `clip`. The stage reads the mask from the project containing the clip. This rehearsal writes no files and synthesizes no voice.

## Speak and redraw locally

Use `node mcp/ai.js` with `vision_run` and `tool:"live"`, or start the full profile with `ROCCIA_VISION_TOOLS=full node mcp/server.js` for direct `live` calls. Use [the live guide](live.md) to open an authorized project containing `maschera.json`. Have the user open the local address in Chrome with WebGPU and enable audio. Wait for `ready:true`. A `say` request can carry a speaking mask and a second drawing.

```json
{
  "do":"say",
  "lang":"it",
  "text":"Mi senti? Parliamo? Ora disegno la parola luce.",
  "moments":[
    {"at":0,"draw":{"scene":"maschera.json","set":{"face":{"intent":"question"},"dust":0,"spin":0},"camera":{"tilt":0}}},
    {"at":"luce","draw":{"text":"LUCE","travel":{"seconds":0.65}}}
  ]
}
```

In a `say` moment, use `set.face` with only `intent` and optional `rig`. The whole reply drives the lips even when a mask first appears on a later word. The page prepares geometry before scheduling playback. A new line can reuse the same geometry. Existing hand-timed tracks retain their own clock. Wait for the reply, then use `listen` for typed input or `close` to end the session.

The response reports `faceTiming:"voice"` for the system voice with word estimates from pauses and word length. With browser speech, `faceTiming:"estimated"` means 0.4 seconds per word. Browser timing can drift. Lip shapes approximate Italian spelling. Precise phoneme alignment, microphone listening and autonomous conversation are outside this example. For a real person's performance use their authorized [recording](performance.md).
