import { withHeavyJob } from '../../engine/heavy.js'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { musicDir } from '../../engine/shared.js'

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-lock-'))
const env = { ...process.env }
try {
  delete process.env.ROCCIA_MUSIC_NO_LOCK
  const file = process.env.ROCCIA_MUSIC_LOCK = path.join(temp, 'lock')
  await withHeavyJob('one', async () => {
    await assert.rejects(withHeavyJob('conflict', () => assert.fail(), {timeoutMs: 40}), /occupata/)
    if (process.platform !== 'win32') {
      const probe = spawnSync('python3', ['-c', 'import sys,fcntl; fcntl.flock(open(sys.argv[1],"a+"),fcntl.LOCK_EX|fcntl.LOCK_NB)', file])
      if (!probe.error) assert.match(probe.stderr.toString(), /BlockingIOError/)
    }
  })
  await assert.rejects(withHeavyJob('failure', () => { throw new Error('abort') }), /abort/)
  assert.equal(await withHeavyJob('next', () => 42, {timeoutMs: 0}), 42)
  if (process.argv.includes('--music')) {
    const cwd=path.join(musicDir(),'motore')
    const py=process.env.ROCCIA_VISION_PYTHON||['venv','.venv'].map(v=>path.join(cwd,v,
      process.platform==='win32'?'Scripts/python.exe':'bin/python')).find(p=>fs.existsSync(p))
    const source='from roccia_music.lock import heavy_job\nwith heavy_job("fixture",timeout_s=.1,poll_s=.02):\n print("ready",flush=True)\n input()'
    const child=spawn(py,['-c',source],{cwd})
    try {
      const acquired=await Promise.race([once(child.stdout,'data'),once(child,'exit')])
      assert.match(acquired[0].toString(),/ready/)
      await assert.rejects(withHeavyJob('blocked', () => assert.fail(), {timeoutMs: 60}), /occupata/)
    } finally { child.stdin.end('\n'); if(child.exitCode===null) await once(child,'close') }
    await withHeavyJob('blocks-studio',()=>{
      const blocked=spawnSync(py,['-c',source],{cwd,encoding:'utf8',timeout:5000})
      assert.match(blocked.stderr,/TimeoutError/)
    })
    console.log('heavy · esclusione reciproca con roccia_music.lock.heavy_job')
  }
  process.env.ROCCIA_VISION_PYTHON = path.join(temp,'missing')
  await assert.rejects(withHeavyJob('bad', () => assert.fail()), /ENOENT/)
  process.env.ROCCIA_MUSIC_NO_LOCK = '1'
  assert.equal(await withHeavyJob('disabled', () => 'ok'), 'ok')
  console.log('heavy · esclusione, timeout, eccezione, rilascio, interprete e override verificati')
} finally {
  for (const key of ['ROCCIA_MUSIC_LOCK','ROCCIA_MUSIC_NO_LOCK','ROCCIA_VISION_PYTHON']) {
    if (key in env) process.env[key] = env[key]
    else delete process.env[key]
  }
  fs.rmSync(temp,{recursive:true,force:true})
}
