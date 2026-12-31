import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import http from 'node:http'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {fileURLToPath} from 'node:url'
import {serveGame} from '../../engine/game/host.js'
import {METRIC_KEY} from '../../engine/game/map.js'
import {strokeCloud} from '../../engine/stroke-cloud.js'

function fixture(t) {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'vision-host-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  fs.mkdirSync(path.join(root,'assets'))
  return root
}
function request(url,options={}) {
  return new Promise((resolve,reject)=>{
    const req=http.request(url,{agent:false,...options},res=>{
      const list=[]
      res.on('data',chunk=>list.push(chunk))
      res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,body:Buffer.concat(list)}))
      res.on('error',reject)
    })
    req.on('error',reject)
    req.end()
  })
}

test('only compiled metric components use the reserved cloud in host validation',async t=>{
  const elements=[{id:'door',center:[0,1.5,-4],dimensions:[5,3,.1],opening:{width:1,height:2}}]
  const h=await serveGame('.',{elements})
  t.after(h.close)
  const fake={key:METRIC_KEY,elementId:'door',rig:{point:true}}
  await assert.rejects(serveGame('.',{elements,instances:[fake]}),/unknown model key/)
  await assert.rejects(serveGame('.',{elements,projectile:fake}),/unknown model key/)
})

test('loopback serves inline rows and strips private music/model data',async t=>{
  const root=fixture(t), key='perno #1/α'
  const source={strokes:[{part:7,points:[[3,5,0],[4,2,1]]}]}
  const timing={hits:{kick:[0,.5,1]},bpm:120}
  fs.writeFileSync(path.join(root,'assets/control.json'),JSON.stringify({...timing,source:'/private/take'}))
  const config={dimension:3,music:{file:'private.wav',voice:'private.wav',start:.3,timing:'assets/control.json'},
    models:{[key]:{source,count:100},full:{source,count:150}}}
  const {url,close}=await serveGame(root,config)
  t.after(close)
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{48}\/$/)
  const home=await request(url)
  assert.equal(home.code,200)
  assert.match(home.body.toString(),/<canvas id="screen"/)
  assert.match(home.body.toString(),/<output id="status"/)
  assert.match(home.headers['content-security-policy'],/connect-src 'self'/)
  assert.equal(home.headers['cache-control'],'no-store')
  assert.equal(home.headers['referrer-policy'],'no-referrer')
  const data=await request(url+'config')
  assert.deepEqual(JSON.parse(data.body),{dimension:3,models:[key,'full'],music:{start:.3,timing}})
  assert.equal(config.music.timing,'assets/control.json')
  const cloud=await request(url+'cloud/'+encodeURIComponent(key))
  assert.equal(cloud.headers['content-type'],'application/octet-stream')
  assert.deepEqual(cloud.body,Buffer.from(strokeCloud(source,100).buffer))
  const mod=await request(url+'engine/game/animation.js')
  assert.equal(mod.code,200)
  assert.match(mod.headers['content-type'],/^text\/javascript/)
  await close()
  await close()
  await assert.rejects(request(url),/ECONNREFUSED/)
})

test('isolated URL scopes, allowlisted modules and request origin',async t=>{
  const a=await serveGame('.',{}), b=await serveGame('.',{music:{bpm:90}})
  t.after(a.close)
  t.after(b.close)
  assert.notEqual(new URL(a.url).pathname,new URL(b.url).pathname)
  assert.equal((await request(a.url+'engine/core/string-motion.js')).code,200)
  for(const endpoint of ['engine/game/host.js','engine/game/clouds.js','tests/game/draw.test.js',
    'engine/project.js','assets/a.rvp','engine/game/..%2fproject.js','cloud/missing','config?x=1']) {
    assert.equal((await request(a.url+endpoint)).code,404)
  }
  assert.equal((await request(new URL(a.url).origin+new URL(b.url).pathname+'config')).code,404)
  assert.equal((await request(a.url,{method:'POST'})).code,405)
  assert.equal((await request(a.url,{headers:{Host:'not-local.invalid'}})).code,403)
  assert.equal((await request(a.url,{headers:{Origin:new URL(b.url).origin}})).code,403)
  assert.equal((await request(a.url+'engine/formula.js',{headers:{Origin:new URL(a.url).origin}})).code,200)
})

test('rejects non-project timing and configuration paths before binding',async t=>{
  const root=fixture(t)
  fs.writeFileSync(path.join(root,'config.json'),'{}')
  fs.symlinkSync(path.join(root,'config.json'),path.join(root,'assets','linked.json'))
  for (const timing of ['config.json','assets/../config.json','assets/linked.json','assets/linked.wav','/private/other.json']) {
    await assert.rejects(serveGame(root,{music:{timing}}),/game:/)
  }
  await assert.rejects(serveGame(root,{dimension:4}),/dimension/)
  await assert.rejects(serveGame(root,{instances:[{key:'absent'}]}),/unknown model/)
  await assert.rejects(serveGame(root,{extra:'/private/file'}),/path or URL/)
  await assert.rejects(serveGame(root,{music:{timing:{hits:{kick:['oops']}}}}),/rhythm/)
})

test('CLI validates project JSON and shuts down without writing', {timeout:10000},async t=>{
  const root=fixture(t), cli=fileURLToPath(new URL('../../engine/game/host.js',import.meta.url))
  fs.writeFileSync(path.join(root,'assets','config.json'),'{"dimension":2}')
  const child=spawn(process.execPath,[cli,'assets','config.json'],{
    env:{...process.env,VISIONS_HOME:root},stdio:['ignore','pipe','pipe']
  })
  t.after(()=>{ if(child.exitCode===null) child.kill() })
  const exit=once(child,'exit')
  const data=await Promise.race([once(child.stdout,'data'),exit.then(()=>{throw Error('CLI startup failed')})])
  const url=data[0].toString().trim()
  assert.deepEqual(JSON.parse((await request(url+'config')).body),{dimension:2,models:[]})
  child.kill('SIGTERM')
  const [code]=await exit
  assert.equal(code,0)
  assert.deepEqual(fs.readdirSync(path.join(root,'assets')),['config.json'])
})

test('derive local damage anchors from native particles once, before draw LOD',async t=>{
  const root=fixture(t)
  const source={strokes:[{part:7,points:[[-30,0,0],[30,0,0]],width:0}]}
  const models={cloud:{source,count:1024}}
  const actor={key:'cloud',fitParts:[{id:7}]}
  const h=await serveGame(root,{models,actors:[actor,actor]})
  t.after(h.close)
  const {actors}=JSON.parse((await request(h.url+'config')).body)
  assert.deepEqual(actors[0].parts,actors[1].parts)
  assert.ok(Math.abs(actors[0].parts[0].anchor[0])<1)
  assert.ok(actors[0].parts[0].radius>29)
  assert.ok(!actor.parts)
  await assert.rejects(serveGame(root,{models,actors:[{...actor,fitParts:[{id:8}]}]}),/missing part/)
})
