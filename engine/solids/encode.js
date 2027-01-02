// One complete, opaque RGBA8 frame at a time. The caller chooses a fresh,
// trusted scratch path and publishes the film only after finish() succeeds.
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {closeSync, fstatSync, lstatSync, openSync, unlinkSync} from 'node:fs'
import {isAbsolute} from 'node:path'
import {verifyFilm} from './mp4-check.js'
import {ffmpegPath} from '../shared.js'

const cancelled = signal => signal?.reason instanceof Error
  ? signal.reason : new DOMException('Encoding cancelled', 'AbortError')

export async function openEncoder(file, {width, height, fps, signal}) {
  if (typeof file !== 'string' || !isAbsolute(file) || !/\.mp4$/i.test(file))
    throw new TypeError('An absolute temporary MP4 path is required')
  if (![width, height].every(x => Number.isInteger(x) && x >= 16 && x <= 4096 && x % 2 === 0))
    throw new RangeError('H.264 requires even dimensions between 16 and 4096')
  if (!Number.isFinite(fps) || fps < 1 || fps > 60) throw new RangeError('Invalid fps')
  if (signal != null && !(signal instanceof AbortSignal)) throw new TypeError('Invalid AbortSignal')
  if (signal?.aborted) throw cancelled(signal)

  const codec = ffmpegPath()
  const args = [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgba', '-video_size', width+'x'+height,
    '-framerate', String(fps), '-i', 'pipe:0', '-map', '0:v:0', '-an',
    '-filter_threads', '1', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '16',
    '-threads', '2', '-x264-params', 'rc-lookahead=12:colorprim=bt709:transfer=bt709:colormatrix=bt709', '-g', String(Math.round(fps)),
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart', '-f', 'mp4', file
  ]

  // Reject existing files (including links). An aborted render may only
  // unlink the scratch inode that this encoder reserved, never a replacement.
  const fd = openSync(file, 'wx+', 0o600)
  let original
  try { original = fstatSync(fd) } catch (error) { closeSync(fd); throw error }
  const owns = s => s?.dev === original.dev && s?.ino === original.ino
  function discard() {
    if (owns(lstatSync(file, {throwIfNoEntry:false}))) unlinkSync(file)
  }
  let ff
  try {
    ff = spawn(codec, args, {stdio:['pipe','ignore','pipe'], windowsHide:true, shell:false})
  } catch (error) {
    closeSync(fd)
    discard()
    throw error
  }

  let frames = 0, pending, failure, result, ending = false, closed = false, tail = ''
  const stop = error => {
    if (closed || failure) return
    failure = error
    ff.stdin.destroy()
    if (ff.pid && ff.exitCode === null && ff.signalCode === null) ff.kill('SIGKILL')
  }
  const cancel = () => stop(cancelled(signal))
  ff.stderr.setEncoding('utf8')
  ff.stderr.on('data', chunk => { tail = (tail + chunk).slice(-1800) })
  ff.stderr.on('error', stop)
  ff.stdin.on('error', stop)
  ff.on('error', stop)
  // Never leave an unobserved rejection when ffmpeg exits between frames.
  const done = new Promise(resolve => ff.once('close', (code, term) => {
    closed = true
    signal?.removeEventListener('abort', cancel)
    if (!failure && (code !== 0 || !ending))
      failure = new Error('ffmpeg stopped (' + (term || code) + '): ' + tail.trim())
    if (failure?.code === 'EPIPE' && tail.trim()) failure = new Error('ffmpeg: ' + tail.trim(), {cause:failure})
    try {
      const stat = lstatSync(file, {throwIfNoEntry:false})
      if (!owns(stat) || stat.nlink!==1 || !stat.size) failure ??= new Error('Missing or empty MP4 output')
      if (!failure) {
        const container=verifyFilm(fd,{frames,width,height,fps})
        result = {file,width,height,fps,frames,seconds:frames/fps,bytes:stat.size,container}
      }
    } catch (error) {
      failure ??= error
    }
    try { closeSync(fd) } catch (error) { failure ??= error }
    if (failure) {
      try { discard() } catch (error) { failure = new AggregateError([failure,error],'Failed to discard invalid MP4') }
    }
    pending?.()
    resolve()
  }))
  signal?.addEventListener('abort', cancel, {once:true})
  try { await once(ff, 'spawn') }
  catch (error) { stop(error) }
  if (failure) { await done; throw failure }

  async function write(data) {
    if (failure) { await done; throw failure }
    if (ending || closed) throw new Error('Encoder already closed')
    if (pending) throw new Error('Await the previous frame before writing another one')
    if (!(data instanceof Uint8ClampedArray || data instanceof Uint8Array) || data.byteLength !== width*height*4) {
      stop(new TypeError('Expected one complete RGBA8 frame'))
      await done
      throw failure
    }
    const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
    frames++
    // A write callback also covers backpressure. Do not wait exclusively
    // for 'drain', which may never arrive after EPIPE or cancellation.
    await new Promise(resolve => {
      pending = resolve
      try {
        ff.stdin.write(bytes, error => {
          if (error) stop(error)
          resolve()
        })
      } catch (error) { stop(error); resolve() }
    })
    pending = null
    if (failure) { await done; throw failure }
  }

  async function finish() {
    if (!ending && !closed && !failure) {
      ending = true
      if (!frames) stop(new Error('Cannot encode an empty film'))
      else ff.stdin.end()
    }
    await done
    if (failure) throw failure
    return result
  }

  async function abort() {
    cancel()
    await done
  }
  return {write,finish,abort}
}
