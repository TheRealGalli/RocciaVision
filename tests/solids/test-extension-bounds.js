import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {catalogExtensions,expandExtension} from '../../engine/solids/extensions.js'

const project=fs.mkdtempSync(path.join(os.tmpdir(),'vision-ext-bounds-'))
const dir=path.join(project,'extensions')
const file=id=>path.join(dir,id+'.json')
const compact=JSON.stringify({schema:'roccia.solids.extension/1',scene:{objects:[{}]}})
const limit=512*1024
try {
  fs.mkdirSync(dir)
  // All but 512 bytes of the catalog budget. A skipped 513-byte file should
  // consume none, so the exact-fit file after it can still be catalogued.
  const padded=compact.padEnd(limit)
  for (let i=0;i<7;i++) fs.writeFileSync(file('p'+i),padded)
  fs.writeFileSync(file('p7'),padded.slice(0,-512))
  fs.writeFileSync(file('p8'),compact.padEnd(513))
  fs.writeFileSync(file('p9'),compact.padEnd(512))
  fs.writeFileSync(file('z'),compact)
  const rows=catalogExtensions(project)
  assert.deepEqual(rows.slice(0,8).map(row=>row.error),Array(8).fill(undefined))
  assert.match(rows[8].error,/Catalog exceeds 4 MiB/)
  assert.equal(rows[9].error,undefined)
  assert.equal(rows[9].id,'p9')
  assert.match(rows[10].error,/Catalog exceeds 4 MiB/)
  assert.equal(expandExtension(project,'p8').schema,'roccia.solids/1')

  const strings={...JSON.parse(compact),title:'Le parentesi {['.repeat(4),
    description:'"\\{{[['.repeat(40)}
  fs.writeFileSync(file('str'),JSON.stringify(strings))
  assert.equal(expandExtension(project,'str').schema,'roccia.solids/1')
  const prefix='{"schema":"roccia.solids.extension/1","scene":'
  const deep='['.repeat(1024)+'0'+']'.repeat(1024)
  fs.writeFileSync(file('depth'),prefix+deep+'}')
  assert.throws(()=>expandExtension(project,'depth'),/32 levels/)
  // Exercise rejection before traversing parameter records as well as scenes.
  fs.writeFileSync(file('param'),'{"schema":"roccia.solids.extension/1","params":{"a":'+deep+'}}')
  assert.throws(()=>expandExtension(project,'param'),/32 levels/)
  console.log('Solid extension byte quotas, escaped labels and depth checks OK')
} finally {fs.rmSync(project,{recursive:true,force:true})}
