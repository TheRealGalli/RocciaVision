// Shared tools and read-only song discovery. Roccia Audio and Vision can share the same
// Roccia MCP workspace or live independently. Never search the entire Desktop.
// Programs: explicit override, system, Audio's imageio-ffmpeg, then this package's bin/.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const HERE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), WIN = process.platform === 'win32'
const isFile = f => { try { return fs.statSync(f).isFile() } catch { return false } }
const isDir = d => { try { return fs.statSync(d).isDirectory() } catch { return false } }
const names = d => { try { return fs.readdirSync(d) } catch { return [] } }
const home = p => path.resolve(p.replace(/^~(?=[\\/]|$)/, process.env.HOME || process.env.USERPROFILE || '~'))
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }

/** This package's folder. */
export const visionDir = () => HERE

const isMusic = d => isFile(path.join(d, 'motore', 'src', 'roccia_music', 'server.py'))

/** Return the Audio root (parent of motore) or null. Never choose between separate libraries. */
export function musicDir() {
  const env = process.env.ROCCIA_MUSIC_DIR
  const base = env ? home(env) : path.dirname(HERE)
  // An exact override also lets the user choose a legacy root during migration.
  if (env && isMusic(base)) return base
  const hub = path.join(base, 'Roccia MCP')
  const candidates = [path.join(base, 'Roccia Audio'), path.join(base, 'MCP Music')]
  if (!env) candidates.push(path.join(hub, 'Roccia Audio'), hub, base)
  const roots = new Map(), incomplete = []
  if (env && fs.existsSync(path.join(base, 'motore'))) incomplete.push(base)
  for (const dir of candidates) {
    if (isMusic(dir)) {
      const real = fs.realpathSync(dir)
      if (!roots.has(real)) roots.set(real, dir)
    } else if (fs.existsSync(path.join(dir, 'motore')) ||
               (['Roccia Audio', 'MCP Music'].includes(path.basename(dir)) && fs.existsSync(dir))) {
      incomplete.push(dir)
    }
  }
  if (roots.size > 1)
    throw new Error('Multiple Audio folders: ' + [...roots.values()].join(', ') +
      '. Set ROCCIA_MUSIC_DIR to the one containing the intended motore and progetti.')
  if (incomplete.length)
    throw new Error('Incomplete Audio folder: ' + incomplete.join(', ') +
      '. Check motore/src/roccia_music/server.py or set ROCCIA_MUSIC_DIR to the intended Audio folder.')
  if (!roots.size && env)
    throw new Error(`ROCCIA_MUSIC_DIR is ${env}, but Roccia Audio is not there: fix or remove the variable`)
  return roots.values().next().value || null
}

// ---- programs
// imageio-ffmpeg, a library of Roccia Audio, brings an ffmpeg for each system. On a Mac it has Apple's encoder (aac_at). There is no ffprobe in it.
function musicCopy(name) {
  const dir = name === 'ffmpeg' && musicDir()
  if (!dir) return []
  return ['.venv', 'venv'].flatMap(v => {
    const lib = path.join(dir, 'motore', v, 'lib')
    return [path.join(dir, 'motore', v, 'Lib', 'site-packages'), ...names(lib).filter(n => /^python3/.test(n)).map(n => path.join(lib, n, 'site-packages'))]
      .map(s => path.join(s, 'imageio_ffmpeg', 'binaries')).flatMap(b => names(b).filter(n => /^ffmpeg-/.test(n)).map(n => path.join(b, n)))
  })
}
function program(name) {
  const key = 'ROCCIA_' + name.toUpperCase(), env = process.env[key], exe = name + (WIN ? '.exe' : '')
  if (env) {
    if (!isFile(home(env))) throw new Error(`${key} is ${env}, but there is no program there: fix or remove the variable`)
    return home(env)
  }
  const system = [
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map(d => path.join(d, exe)),
    ...(WIN ? [] : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'].map(d => path.join(d, exe)))
  ].find(isFile)
  if (system) return system
  // Optional dependencies must not make standalone Vision depend on resolving an Audio conflict.
  const local = path.join(HERE, 'bin', exe)
  try {
    return musicCopy(name).find(isFile) || (isFile(local) ? local : null)
  } catch (error) {
    if (isFile(local)) return local
    throw error
  }
}
const INSTALL = { darwin: 'brew install ffmpeg', win32: 'winget install --id Gyan.FFmpeg -e' }[process.platform] || 'install ffmpeg with your package manager'
/** Full path of ffmpeg, for spawn. */
export function ffmpegPath() {
  const p = program('ffmpeg')
  if (!p) throw new Error(`ffmpeg not found. Install it (${INSTALL}), or install Roccia Audio next to this package: it brings its own. If you have it somewhere else, set ROCCIA_FFMPEG to its full path`)
  return p
}
/** Full path of ffprobe, for spawn. It comes with a complete ffmpeg, not with the copy of Roccia Audio. */
export function ffprobePath() {
  const p = program('ffprobe')
  if (!p) throw new Error(`ffprobe not found: it is needed to read video clips and comes with a complete ffmpeg (${INSTALL}). If you have it somewhere else, set ROCCIA_FFPROBE to its full path`)
  return p
}
/** How long a sound or a clip lasts, in seconds; NaN if it cannot be read. Works with ffmpeg alone. */
export function seconds(file) {
  if (program('ffprobe')) {
    const v = parseFloat(spawnSync(program('ffprobe'), ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' }).stdout)
    if (v >= 0) return v
  }
  const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(spawnSync(ffmpegPath(), ['-hide_banner', '-nostdin', '-i', file], { encoding: 'utf8' }).stderr || '')
  return m ? m[1] * 3600 + m[2] * 60 + +m[3] : NaN
}

// ---- songs
const MIX = ['mix.wav', 'mix.flac', 'mix.mp3', 'mix.m4a'], num = v => +(/^v(\d+)/.exec(v)?.[1] ?? -1)
/** The songs of Roccia Audio, last touched first: [{name, title, folder, bpm, key, versions, ready, latest}]. "ready" are the
 *  versions with both score and render, the ones the tool "song" can read; latest is the last of them, or null. */
export function projectsOfMusic() {
  const dir = musicDir(), out = []
  const walk = (d, depth) => {
    if (isFile(path.join(d, 'project.json'))) {
      const j = json(path.join(d, 'project.json')) || {}, order = (a, b) => num(a) - num(b) || (a < b ? -1 : 1)
      const versions = names(path.join(d, 'arrangements')).filter(f => f.endsWith('.json') && !f.startsWith('.')).map(f => f.slice(0, -5)).sort(order)
      const ready = versions.filter(v => MIX.some(m => isFile(path.join(d, 'renders', v, m)))), last = versions.at(-1)
      out.push({ name: path.basename(d), title: j.title || path.basename(d), folder: d, bpm: j.bpm ?? null, key: j.key ?? null, versions, ready, latest: ready.at(-1) ?? null,
        touched: fs.statSync(last ? path.join(d, 'arrangements', last + '.json') : path.join(d, 'project.json')).mtimeMs })
    } else if (depth < 4) for (const n of names(d)) if (!n.startsWith('.') && isDir(path.join(d, n))) walk(path.join(d, n), depth + 1)
  }
  if (dir) walk(path.join(dir, 'progetti'), 1)
  return out.sort((a, b) => b.touched - a.touched).map(({ touched, ...p }) => p)
}
// same length, and same bytes at the start, in the middle and at the end: enough for two finished songs
function same(a, b) {
  const n = fs.statSync(a).size
  if (fs.statSync(b).size !== n) return false
  const read = f => { const h = fs.openSync(f, 'r'); try { return Buffer.concat([0, n >> 1, Math.max(0, n - 65536)].map(at => { const o = Buffer.alloc(Math.min(65536, n)); return o.subarray(0, fs.readSync(h, o, 0, o.length, at)) })) } finally { fs.closeSync(h) } }
  return read(a).equals(read(b))
}
/** The song a sound file belongs to: it is a mix of a Roccia Audio project, or a copy of one. {title, folder, version, mix}, or null.
 *  Then the tool "song" knows its exact hits, and listening to it again with "music" is worse and useless. */
export function songOf(file) {
  const f = home(file)
  if (!isFile(f)) return null
  for (const p of projectsOfMusic()) for (const v of p.ready) for (const m of MIX) {
    const mix = path.join(p.folder, 'renders', v, m)
    if (isFile(mix) && same(mix, f)) return { title: p.title, folder: p.folder, version: v, mix }
  }
  return null
}
