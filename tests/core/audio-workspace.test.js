import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'

const put = (file, value = '') => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, value)
  return file
}

function audio(dir) {
  put(path.join(dir, 'motore/src/roccia_music/server.py'))
  return dir
}

async function setup(t) {
  const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'roccia-')))
  const root = path.join(temp, 'Spazio di prova'), vision = path.join(root, 'Roccia Vision')
  const shared = put(path.join(vision, 'engine/shared.mjs'))
  fs.copyFileSync(new URL('../../engine/shared.js', import.meta.url), shared)
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }))
  for (const key of ['ROCCIA_MUSIC_DIR', 'ROCCIA_FFMPEG', 'ROCCIA_FFPROBE', 'PATH']) {
    const value = process.env[key]
    t.after(() => { if (value === undefined) delete process.env[key]; else process.env[key] = value })
    if (key !== 'PATH') delete process.env[key]
  }
  return { root, vision, ...await import(pathToFileURL(shared)) }
}

test('Vision alone, then a sibling Audio project with one rendered version', async t => {
  const { root, musicDir, projectsOfMusic, songOf } = await setup(t)
  assert.equal(musicDir(), null)
  assert.deepEqual(projectsOfMusic(), [])
  const dir = audio(path.join(root, 'Roccia Audio'))
  assert.equal(musicDir(), dir)
  const folder = path.join(dir, 'progetti', 'prova')
  put(path.join(folder, 'project.json'), '{"title":"Prova"}')
  for (const v of ['v3', 'v11']) put(path.join(folder, 'arrangements', v + '.json'), '{}')
  const mix = put(path.join(folder, 'renders/v3/mix.wav'), 'placeholder')
  const [project] = projectsOfMusic()
  assert.deepEqual(project.versions, ['v3', 'v11'])
  assert.deepEqual(project.ready, ['v3'])
  assert.deepEqual(songOf(mix), { title: 'Prova', folder, version: 'v3', mix })
  process.env.ROCCIA_MUSIC_DIR = root
  assert.equal(musicDir(), dir)
})

for (const layout of ['.', 'MCP Music', 'Roccia MCP', 'Roccia MCP/Roccia Audio']) {
  test('compatible Audio root ' + layout, async t => {
    const { root, musicDir } = await setup(t)
    const dir = audio(path.join(root, layout))
    assert.equal(musicDir(), dir)
    if (layout === 'MCP Music') {
      process.env.ROCCIA_MUSIC_DIR = root
      assert.equal(musicDir(), dir)
    }
  })
}

test('interrupted install, duplicate libraries and overrides', async t => {
  const { root, musicDir, projectsOfMusic } = await setup(t)
  const modern = path.join(root, 'Roccia Audio')
  fs.mkdirSync(path.join(modern, 'motore/src/roccia_music'), { recursive: true })
  assert.throws(musicDir, /Incomplete Audio/)
  audio(root)
  assert.throws(projectsOfMusic, /Incomplete Audio/)
  audio(modern)
  assert.throws(projectsOfMusic, /Multiple Audio.*ROCCIA_MUSIC_DIR/)
  for (const selected of [root, modern]) {
    process.env.ROCCIA_MUSIC_DIR = selected
    assert.equal(musicDir(), selected)
  }
  process.env.ROCCIA_MUSIC_DIR = path.join(root, 'missing')
  assert.throws(musicDir, /ROCCIA_MUSIC_DIR/)
})

test('aliases of one library are unambiguous', async t => {
  const { root, musicDir } = await setup(t)
  const dir = audio(path.join(root, 'Roccia Audio'))
  fs.symlinkSync(dir, path.join(root, 'MCP Music'), process.platform === 'win32' ? 'junction' : 'dir')
  assert.equal(musicDir(), dir)
})

test('explicit and system tools take priority even during an Audio conflict', async t => {
  const { root, musicDir, ffmpegPath, ffprobePath } = await setup(t)
  audio(root)
  audio(path.join(root, 'Roccia Audio'))
  assert.throws(musicDir, /Multiple Audio/)
  const exe = process.platform === 'win32' ? '.exe' : ''
  process.env.PATH = path.join(root, 'test-bin')
  const system = put(path.join(process.env.PATH, 'ffmpeg' + exe))
  assert.equal(ffmpegPath(), system)
  process.env.ROCCIA_FFMPEG = put(path.join(root, 'preferred'))
  assert.equal(ffmpegPath(), process.env.ROCCIA_FFMPEG)
  process.env.ROCCIA_FFMPEG = process.env.ROCCIA_FFPROBE = path.join(root, 'missing')
  assert.throws(ffmpegPath, /ROCCIA_FFMPEG/)
  assert.throws(ffprobePath, /ROCCIA_FFPROBE/)
})

test('borrow ffmpeg only from an unambiguous Audio installation', async t => {
  const { root, vision, ffmpegPath } = await setup(t)
  // Hide host tools for this lookup. Files in the fixture are never executed.
  process.env.PATH = ''
  const stat = fs.statSync
  t.mock.method(fs, 'statSync', (file, ...args) => {
    if (typeof file === 'string' && /^\/(?:opt\/homebrew|usr(?:\/local)?)\/bin\/ffmpeg$/.test(file))
      throw new Error('host tool hidden')
    return stat(file, ...args)
  })
  const local = put(path.join(vision, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'))
  assert.equal(ffmpegPath(), local)
  const dir = audio(path.join(root, 'Roccia Audio'))
  const bundled = put(path.join(dir, 'motore/.venv/lib/python3.12/site-packages/imageio_ffmpeg/binaries/ffmpeg-test'))
  assert.equal(ffmpegPath(), bundled)
  audio(root)
  assert.equal(ffmpegPath(), local)
  process.env.ROCCIA_MUSIC_DIR = dir
  assert.equal(ffmpegPath(), bundled)
})

test('MCP song only lists versions with a mix in the selected Audio library', async t => {
  const { root, vision } = await setup(t)
  const dir = audio(path.join(root, 'Roccia Audio'))
  const folder = path.join(dir, 'progetti', 'demo')
  put(path.join(folder, 'project.json'), '{"title":"Demo"}')
  for (const v of ['v3', 'v4']) put(path.join(folder, 'arrangements', v + '.json'), '{}')
  put(path.join(folder, 'renders/v3/mix.wav'), 'placeholder')
  const call = { jsonrpc: '2.0', id: 1, method: 'tools/call',
    params: { name: 'song', arguments: { project: 'demo' } } }
  const response = execFileSync(process.execPath, [fileURLToPath(new URL('../../mcp/server.js', import.meta.url))], {
    cwd: vision, encoding: 'utf8', input: JSON.stringify(call) + '\n', timeout: 10000,
    env: { ...process.env, ROCCIA_VISION_TOOLS: '', ROCCIA_MUSIC_DIR: dir, VISIONS_HOME: path.join(vision, 'projects') }
  })
  const { songs } = JSON.parse(JSON.parse(response).result.content[0].text)
  assert.equal(songs.length, 1)
  assert.equal(songs[0].folder, folder)
  assert.deepEqual(songs[0].versions, ['v3'])
})
