# Installation

The [Roccia MCP workspace](https://github.com/TheRealGalli/roccia-mcp) includes both modules. If you have it, skip cloning and downloading Vision. Start in the extracted Roccia MCP folder.

For Vision alone, extract the [Vision ZIP](https://github.com/TheRealGalli/RocciaVision/releases/download/v1.0.0/RocciaVision.zip) into an empty location or alongside Roccia Audio. With the ZIP, skip the clone command. Run the remaining commands from the parent of the extracted folder.
For a new installation, run the commands below from your Roccia MCP workspace or another folder of your choice.
The public Audio download does not contain Vision. If you already have Vision, keep its existing location.

You need [Node.js](https://nodejs.org) 20 or later, and `ffmpeg` for films and music. Pairing an audio track with a solids film requires FFmpeg and ffprobe with the fd protocol.

```bash
git clone https://github.com/TheRealGalli/RocciaVision "Roccia Vision"
cd "Roccia Vision"
npm install
npm test
```

`npm install` also brings `webgpu`, needed by films made of points. On a computer without a build for it, or without a
graphics chip, pictures and drawn films still work, slower. `VISIONS_GPU=0` turns the graphics chip off.

`npm test` uses temporary folders. On a computer with 8 GB of memory run it once at a time, with nothing heavy open.

## Local editing monitor

After installation, run `node live/monitor-cli.js --open` from the Vision folder. Choose **Progetti → Planetario 3D** to inspect the sample. **Crea progetto esempio** writes a new editable project only when selected. To limit the Vision browser to an existing project, run `node live/monitor-cli.js my-project --open`. Keep the local URL private and press Ctrl+C to stop the server.

The [Monitor guide](../guides/monitor.md) covers scene selection, draft revisions and listening with Audio. The standard MCP server exposes `monitor`. Compatible MCP Apps clients can display a scene selector when reading a draft. The local browser works independently of chat integration.

## Optional live tracking

After installation, run `node live/room-cli.js` for a pointer-only session. To add camera or local video recognition, run `node scripts/setup-tracking.js` in the source checkout or release ZIP. This downloads MediaPipe Tasks Vision and the face and hand models from npm and Google (about 18.5 MB). The installer checks their digests and keeps them outside Git. Run `node scripts/setup-tracking.js --check` to verify them offline. Use Chrome with WebGL 2. [Interactions](../guides/realtime.md)

## One workspace, two optional modules

Open the workspace in Claude Code or another local MCP client. With both modules present, the folders are
`Roccia MCP/Roccia Audio/` and `Roccia MCP/Roccia Vision/`. Audio owns `progetti/`. Vision owns `projects/`.
Neither server requires the other. The workspace files guide the chat, and each server still needs a client entry.

Vision looks for `motore/src/roccia_music/server.py` inside the neighbouring `Roccia Audio/` folder.
It also recognises a neighbouring `MCP Music/`, an older `motore/` directly beside Vision and a neighbouring
`Roccia MCP/` with either an older `motore/` or the new Audio module. Keep these installations in place.

If more than one Audio library exists or an installation is incomplete, automatic song discovery stops.
Set `ROCCIA_MUSIC_DIR` for the Vision process to the exact folder containing the desired `motore/` and `progetti/`.
That folder takes precedence. Fix a stale override before listing songs. A fresh client process picks up changes.
Use the [song guide](../guides/roccia-music.md) to select a version or the [shared score](../guides/av-score.md)
to work on timing before a mix exists.

## ffmpeg

Vision looks for it in this order: `ROCCIA_FFMPEG`, the one installed on the computer, the one inside Roccia Audio, the
`bin/` folder of this repository.

| System | Command |
|---|---|
| macOS | `brew install ffmpeg` |
| Windows | `winget install --id Gyan.FFmpeg -e` |
| Linux | the package manager of your distribution |

The copy inside Roccia Audio has no `ffprobe`. Songs and their videos work, editing video clips needs a complete ffmpeg.

## Connect it to your AI

Use the full path of the folder. Choose [one profile](../README.md#connect-an-ai-or-use-the-terminal).
For general studio work start with `mcp/server.js`. For a small context window use `mcp/ai.js` and read the
[compact profile guide](../guides/ai.md). For read-only geometry and timing, `mcp/shapes.js` runs with Node alone.
Replace the script name in either example below to switch profiles.

Claude Code:

```bash
claude mcp add --scope user roccia-visions -- node "/full/path/Roccia MCP/Roccia Vision/mcp/server.js"
```

Codex, in `~/.codex/config.toml`:

```toml
[mcp_servers.roccia-visions]
command = "node"
args = ["/full/path/Roccia MCP/Roccia Vision/mcp/server.js"]
```

Any other client that runs local MCP servers takes the same command and argument. An app opened from the Dock may not
find `node`: write its full path. Then reload the client.

## Settings

| Variable | Use |
|---|---|
| `VISIONS_HOME` | A different folder for the projects |
| `ROCCIA_MUSIC_DIR` | Audio folder containing `motore/`, e.g. `/full/path/Roccia MCP/Roccia Audio` |
| `ROCCIA_FFMPEG`, `ROCCIA_FFPROBE` | The full path of a program |
| `ROCCIA_VISION_TOOLS=full` | Shows nine more tools, among them `sketch`, `morph`, `live` and `study` |
| `VISIONS_GPU=0` | Works without the graphics chip |

## Optional parts

**Photographs with depth, on a Mac.** macOS cuts out the subject and Depth Anything V2 Small measures the distances on
your computer (Apache-2.0, 50 MB). Put `DepthAnythingV2SmallF16.mlpackage`, from
`huggingface.co/apple/coreml-depth-anything-v2-small`, inside `models/`. It needs the Apple command line tools. Without
it photographs have two layers. See [photo](../guides/photo.md).

**Recorded faces.** Measuring a filmed performance needs a separate Python environment, about 275 MB on the reference
Mac. See [performance](../guides/performance.md).

**Blender.** Some tools can prepare or read Blender scenes if it is already installed. See
[scene_set](../guides/scene-set.md).

## Update

In a clean clone run `git pull --ff-only`, then `npm install`. If the folder has changes, save them first. `projects/`
holds your work and is never part of the repository.
