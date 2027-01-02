// Coordinate with roccia_music.lock.heavy_job without importing or installing the music engine.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { musicDir } from './shared.js'

const helper = String.raw`
import os, sys, time, stat
name, label, owner, wait = sys.argv[1:]
fd = os.open(name, os.O_APPEND | os.O_RDWR | os.O_CREAT | getattr(os, "O_NOFOLLOW", 0), 0o600)
info = os.fstat(fd)
if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
    sys.exit("unsafe lock file")
if os.name == 'nt':
    import msvcrt
    def lock():
        os.lseek(fd, 0, 0)
        msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
else:
    import fcntl
    def lock():
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
end = time.monotonic() + int(wait) / 1000
while True:
    try:
        lock()
        break
    except (BlockingIOError, PermissionError):
        left = end - time.monotonic()
        if left <= 0:
            sys.exit(75)
        if os.getppid() != int(owner):
            sys.exit(76)
        time.sleep(min(left, .1))
os.ftruncate(fd, 0)
os.write(fd, ("vision/" + label + " pid=" + owner + " since=%.0f\n" % time.time()).encode())
print("ready", flush=True)
sys.stdin.buffer.read(1)  # EOF also releases the kernel lock if Node exits abruptly
`

function python(music) {
  if (process.env.ROCCIA_VISION_PYTHON) return process.env.ROCCIA_VISION_PYTHON
  const win = process.platform === 'win32'
  const candidates = music ? ['venv', '.venv'].map(v => path.join(music, 'motore', v, win ? 'Scripts/python.exe' : 'bin/python')) : []
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean))
    candidates.push(path.join(dir, win ? 'python.exe' : 'python3'))
  if (!win) candidates.push('/opt/homebrew/bin/python3', '/usr/local/bin/python3', '/usr/bin/python3')
  return candidates.find(p => { try { fs.accessSync(p, fs.constants.X_OK); return fs.statSync(p).isFile() } catch { return false } })
}

const busy = ms => new Error('Roccia occupata dopo ' + ms + ' ms. Riprova alla fine del lavoro pesante.')

// Only for standalone Vision on hosts without any Python. Never race a music lock.
async function standalone(file, fn, ms, signal) {
  const end = Date.now() + ms
  let fd
  while (fd === undefined) {
    signal?.throwIfAborted()
    try { fd = fs.openSync(file, 'wx', 0o600) }
    catch (e) {
      if (e.code !== 'EEXIST') throw e
      if (Date.now() >= end) throw busy(ms)
      await sleep(Math.min(100, Math.max(1, end - Date.now())))
    }
  }
  try {
    fs.writeFileSync(fd, String(process.pid))
    return await fn()
  } finally { fs.closeSync(fd); fs.unlinkSync(file) }
}

export async function withHeavyJob(label, fn, { timeoutMs = 120000, signal } = {}) {
  signal?.throwIfAborted()
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 2147483647) throw new Error('timeoutMs non valido')
  if (process.env.ROCCIA_MUSIC_NO_LOCK) return fn()
  const file = path.resolve(process.env.ROCCIA_MUSIC_LOCK || path.join(os.tmpdir(), 'roccia-music-heavy.lock'))
  fs.mkdirSync(path.dirname(file), { recursive: true })
  // A conflict between libraries must not choose a Python from either one. A system
  // interpreter can still take the same kernel lock as Audio. Never race that lock.
  let music, discoveryError
  try { music = musicDir() } catch (error) { discoveryError = error }
  const bin = python(music)
  if (!bin) {
    if (discoveryError) throw discoveryError
    if (music) throw new Error('Imposta ROCCIA_VISION_PYTHON per condividere il blocco con Roccia Audio.')
    return standalone(file + '.vision', fn, timeoutMs, signal)
  }
  const title = String(label).replace(/[^a-zA-Z0-9._ -]/g, '_').slice(0, 90)
  const child = spawn(bin, ['-I', '-S', '-c', helper, file, title, String(process.pid), String(timeoutMs)],
    { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  let why = '', released = false
  child.stderr.on('data', data => { why = (why + data).slice(-600) })
  child.stdin.on('error', () => {}) // close status below is authoritative
  const closed = new Promise(resolve => child.once('close', code => resolve({ code, released })))
  // Only cancel the helper while waiting. During the job keep the lock
  // until the renderer has closed its writers and released the device.
  const interrupt=()=>child.kill()
  signal?.addEventListener('abort',interrupt,{once:true})
  try {
    const first = await Promise.race([once(child, 'error').then(([error]) => ({ error })),
      once(child.stdout, 'data').then(([data]) => ({ ready: data.toString().trim() === 'ready' })), closed])
    signal?.removeEventListener('abort',interrupt)
    signal?.throwIfAborted()
    if (first.error) throw first.error
    if (first.code === 75) throw busy(timeoutMs)
    if (!first.ready) throw new Error('Blocco Roccia non disponibile. ' + why)
    const result = await fn()
    if (child.exitCode !== null || child.signalCode) throw new Error('Blocco Roccia perso durante il lavoro.')
    return result
  } finally {
    signal?.removeEventListener('abort',interrupt)
    released = true
    child.stdin.end()
    const exit = await closed
    if (!exit.released && exit.code === 0) throw new Error('Blocco Roccia rilasciato in anticipo.')
  }
}
