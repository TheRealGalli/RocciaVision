# Music and image

Sound is made elsewhere (for example by a music MCP server). This side needs a finished file and its times.

**Start with `song`.** A Roccia Audio project (guide `roccia-music`) gives exact hits, curves and named sections; a plain audio file gives tempo, bars and sections by ear, better than `music`. The two steps below are the simple way, for a loop or a short sound.

1. `asset` imports the audio file.
2. `music` listens to it and writes `song.timing.json`: bpm, first beat, hits (`low`, `mid`, `high`) and a loudness curve (`energy`). If you know the bpm and the first beat, pass them: a known number beats a guess. `onGrid` under 0.5 means the guess is wrong.
3. In the film: `"music":{"file":"...","timing":"..."}`. Every hit list and curve becomes a name you can use in any formula: `"1+0.05*low"`, `"power":"8+6*high"`. A hit is 1 at the attack and dies in about a third of a second.

The bridge format is `roccia.timing/1`: `{"bpm":92,"offset":0.12,"beatsPerBar":4,"hits":{"kick":[[0.12,1],[0.77,0.8]]},"signals":{"energy":{"fps":30,"values":[...]}}}`. A music program that knows its own arrangement should write this file itself: it is always more exact than listening.

Rules: picture and sound change together; the biggest change of the film sits on the first beat of a section; leave one thing still while another moves; the voice sits on top and the music steps back by itself.
