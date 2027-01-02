# Tests

```bash
npm test                          # everything that needs no arguments, one file at a time
npm run test:particles            # one folder
node tests/run.js face regia      # more folders
node tests/shape/test-seat-check.js
```

Start them from the root of the repository. They write in temporary folders and in `.cache/`. Where a test uses the
graphics chip, run it with nothing heavy open. On a computer with 8 GB of memory start one run at a time.

| Folder | What it checks |
|---|---|
| `core` | Scenes, formulas, the engine of the films, songs, web pictures, 3D models, references |
| `machine` | Drives, RLC circuits, fields, particles, assemblies and native playback |
| `shape` | Parts that must fit, bends, profiles, sections and phrases of motion |
| `particles` | Point clouds, matter, worlds, cameras and import of models |
| `pennino` | Hand drawing and perspective |
| `studio` | Poses, face curves, impacts, Blender, quality and delivery |
| `face` | Expressions, voice and recorded performances |
| `regia` | Takes, rigs, sets, shared scores and editing |
| `director` | The director server, elastic fields and the RVP2 format |
| `game` | The interactive module |
| `visual` | The reduced server. Not part of `npm test`: `npm run test:visual` |
| `bench` | Measures of speed and memory, to start one by one. Some need Chrome, Playwright or a model |
| `fixtures` | Data shared by the tests |

`npm run test:ponte` tries the exchange with Roccia MCP and needs it installed. The tests of Blender run it only with
`ROCCIA_TEST_BLENDER=1`.

`npm run check:package` builds the package, installs it in an empty folder and tries its server.
`npm run check:package -- --full` also runs the whole suite inside that copy.
