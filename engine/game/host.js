import {validateContactMap} from './contact-map.js'
import {createBudget} from './clock.js'
import {createSunMap} from './sun.js'
// Local, read-only transport for a single prepared game configuration.
// node engine/game/host.js <project> <file.json>  (relative to that project)
// API: const host = await serveGame(base, config); ...; await host.close()
// Client URLs are relative to host.url, including the trailing slash.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomBytes} from 'node:crypto'
import {loadClouds,fitParts,projectFile} from './clouds.js'
import {prepareVision,resolveMarkers,rowAnchor} from './vision.js'
import {createDrawPlan,validateSky} from './draw.js'
import {METRIC_KEY,isMetricInstance} from './map.js'
import {createChannel,stdinCommands} from './channel.js'
import {capturePages,unpackCapture} from './capture.js'
import {createWorld,checkSphereBudget} from './world.js'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))
const MODULES = new Set([
  ...'page session commands capture pick pick-actors contacts recovery routes walk timing units sun lamp contact-map transform map clock movement spatial aim brain stairs-nav animation collision-box cylinder oriented-box precision arc pin-seat hinge combat muzzle input rhythm draw world'.split(' ').map(s=>'engine/game/'+s+'.js'),
  ...'particle-motion string-motion line-figure gpu motion-rig motion-rig-physics elastic-drive fracture'.split(' ').map(s=>'engine/core/'+s+'.js'),
  'engine/formula.js'
])
const HTML = `<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Roccia Vision · Game</title>
<style>
html,body,#screen{display:block;width:100%;height:100%;margin:0;overflow:hidden;background:#090a0d;color:#fafafa}
#status{position:fixed;top:1rem;left:1rem;right:1rem;font:14px/1.5 system-ui;white-space:pre-wrap;pointer-events:none;text-shadow:0 1px 3px #000}
</style></head>
<body><canvas id="screen" tabindex="0"></canvas><output id="status"></output>
<script type="module" src="./engine/game/page.js"></script></body></html>`
const HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Cross-Origin-Resource-Policy':'same-origin',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'Cache-Control':'no-store'
}

function jsonIn(base, file) {
  const segments = file.split('/')
  if (!/\.json$/i.test(file) || segments.some(s=>!s || s==='.' || s==='..' || /[\\:\x00-\x1f]/.test(s)))
    throw Error('game: expected a project-relative JSON file')
  let name = fs.realpathSync(base)
  for (const [i,segment] of segments.entries()) {
    name = path.join(name,segment)
    const stat = fs.lstatSync(name)
    if (i===segments.length-1 ? !stat.isFile() || stat.size>16*1024*1024 : !stat.isDirectory())
      throw Error('game: regular JSON files only, max 16 MiB')
  }
  return JSON.parse(fs.readFileSync(name,'utf8'))
}

const select = (value,keys) => Object.fromEntries(keys.filter(k=>Object.hasOwn(value,k)).map(k=>[k,value[k]]))
function browserMusic(base,music) {
  if (!music || typeof music!=='object' || Array.isArray(music)) throw Error('game: invalid music')
  const fields = ['bpm','offset','beatsPerBar']
  const result = select(music,[...fields,'start'])
  let {timing} = music
  if (typeof timing==='string') {
    if (!timing.startsWith('assets/')) throw Error('game: timing must be inside assets')
    timing = jsonIn(base,timing)
  }
  if (timing!==undefined) {
    if (!timing || typeof timing!=='object' || Array.isArray(timing)) throw Error('game: invalid timing')
    result.timing = select(timing,[...fields,'hits','signals','sections'])
  }
  return result
}

// Reuse in Node tools that simulate the exact same preloaded data as a page.
export function resolveHitRegions(config,clouds){
  const data={...config}
  // Repeated actors with the same hit regions share the preload scan.
  const fits=new Map()
  function prepare(actor){
    if(actor.shot?.muzzle?.index!==undefined){
      const {index,...muzzle}=actor.shot.muzzle
      if(muzzle.anchor!==undefined)throw Error('game: choose muzzle.index or muzzle.anchor')
      muzzle.anchor=rowAnchor(clouds.get(actor.key),index,muzzle.part)
      actor={...actor,shot:{...actor.shot,muzzle}}
    }
    if(!actor.fitParts)return actor
    if(!clouds.has(actor.key)||actor.parts)throw Error('game: fitParts needs one model and no explicit parts')
    const key=JSON.stringify([actor.key,actor.fitParts])
    if(!fits.has(key))fits.set(key,fitParts(clouds.get(actor.key),actor.fitParts))
    const {fitParts:unused,...rest}=actor
    return {...rest,parts:fits.get(key)}
  }
  if(config.actors)data.actors=config.actors.map(prepare)
  if(config.player)data.player=prepare(config.player)
  checkSphereBudget(data)
  return data
}

export async function prepareGame(base,config){
  if (!config || typeof config!=='object' || Array.isArray(config)) throw Error('game: expected a configuration object')
  const recipes=new Map()
  config=prepareVision(config,{read(file){
    if(!recipes.has(file)){
      if(recipes.size>=8)throw Error('game: up to eight separate shot lists')
      recipes.set(file,jsonIn(base,file))
    }
    return recipes.get(file)
  },readTiming:music=>browserMusic(base,music)})
  if(config.music!==undefined)config={...config,music:browserMusic(base,config.music)}
  const clouds = await loadClouds(base,config.models??{})
  if(clouds.has(METRIC_KEY))throw Error("game: reserved key")
  for(const [key,{index,part}] of Object.entries(config.modelMarkers??{}))
    rowAnchor(clouds.get(key),index,part)
  // Recognition uses the complete, verified RVP once per recipe, never
  // a render LOD or the browser. fitParts then checks all retained IDs.
  const recognition=[]
  if([config.player,...(config.actors??[])].some(a=>a?.recognizeParts!==undefined)){
    const {recognizeParts}=await import('../particle-recognition.js')
    const cache=new Map()
    function recognize(a){
      if(a.recognizeParts===undefined)return a
      const {recognizeParts:options,...rest}=a,source=config.models?.[a.key]?.source
      if(!options||typeof options!=='object'||Array.isArray(options)||typeof source!=='string'||
        a.parts!==undefined||a.fitParts!==undefined||options.metresPerUnit!==undefined||
        !(Number.isFinite(a.scale)&&a.scale>0))
        throw Error('game: recognizeParts needs an RVP, model scale and no other parts')
      // Object field order is irrelevant, but ID lists, manual axes,
      // source files and metric scales are part of the request identity.
      const key=JSON.stringify([source,options,a.scale],(_,v)=>{
        if(!v||typeof v!=='object'||Array.isArray(v))return v
        return Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]]))
      })
      if(!cache.has(key)){
        const report=recognizeParts(projectFile(base,source),{...options,metresPerUnit:a.scale})
        const failures=report.parts.filter(p=>!['accepted','manual'].includes(p.status))
        if(!report.complete||!report.fitParts.length||failures.length)
          throw Error('game: uncertain geometry, declare dimensions for '+failures.map(p=>p.id+' '+p.status).join(', '))
        cache.set(key,report.fitParts)
        recognition.push({model:a.key,report})
      }
      return {...rest,fitParts:cache.get(key)}
    }
    config={...config}
    if(config.player)config.player=recognize(config.player)
    if(config.actors)config.actors=config.actors.map(recognize)
  }
  const data = resolveHitRegions(config,clouds)
  data.models=[...clouds.keys()]
  return {config:data,clouds,...(recognition.length?{recognition}:{})}
}

export async function serveGame(base, config, {live=false}={}) {
  const {config:data,clouds}=await prepareGame(base,config)
  delete data.liveStart
  if(live)data.liveControl=true
  else delete data.liveControl
  const control=live?createChannel():null
  // The client receives logical names and numeric rows, never raw project
  // files. Keep paths out of optional metadata too.
  const encode = value=>JSON.stringify(value,(k,v)=>{
    if (['file','path','baseDir','projectDir'].includes(k)) return undefined
    if (typeof v==='string' && /^(?:[a-z]+:|[/\\]|~[/\\]|\.\.?[/\\]|assets[/\\])/i.test(v))
      throw Error('game: configuration contains a path or URL')
    return v
  })
  // Only the metric fields change at a checkpoint. Do not copy large
  // timing tables or resolved actors on every edit. Both JSON fragments
  // pass through the same filter. "models" is always in the fixed object.
  const fixed=encode(live?{...data,elements:undefined}:data)
  let geometry=live?encode({elements:data.elements}):'{}'
  const bootText=()=>geometry==='{}'?fixed:fixed.slice(0,-1)+','+geometry.slice(1)
  // Check the exact data the page will receive, including timing and
  // rig controls, before binding the loopback socket.
  const snapshot = JSON.parse(bootText())
  const bootChecks=live?{...snapshot,elements:undefined,music:undefined}:null
  const {instances,camera} = createWorld(snapshot,{deferRigs:true}).frame()
  if(snapshot.timings!==undefined&&typeof snapshot.timings!=='boolean')throw Error('game: timings must be boolean')
  createBudget(snapshot.budget)
  if(snapshot.maxPixels!=null&&(!Number.isSafeInteger(snapshot.maxPixels)||snapshot.maxPixels<4096||snapshot.maxPixels>8294400))
    throw Error('game: invalid maxPixels')
  validateSky(snapshot.sky)
  validateContactMap(snapshot.contactShadows)
  createSunMap(snapshot.shadows,snapshot.lighting)
  createDrawPlan()(new Map(),640,360,camera,[],{lighting:snapshot.lighting})
  if(snapshot.elementPoints!==undefined&&(!Number.isSafeInteger(snapshot.elementPoints)||snapshot.elementPoints<24||snapshot.elementPoints>262144))
    throw Error('game: invalid elementPoints')
  if(snapshot.elementGrain!==undefined&&(!Number.isFinite(snapshot.elementGrain)||snapshot.elementGrain<0||snapshot.elementGrain>1))
    throw Error('game: invalid elementGrain')
  for (const item of [...instances,...(snapshot.projectile ? [snapshot.projectile] : [])]){
    if(item.emission!==undefined&&(!Number.isFinite(item.emission)||item.emission<0||item.emission>4))
      throw Error('game: emission outside 0..4')
    if (!isMetricInstance(item)&&!clouds.has(item.key)) throw Error('game: unknown model key '+item.key)
  }
  // Budget the same buffers as the browser, including the shared box cloud.
  let cloudBytes=0
  for(const rows of clouds.values())cloudBytes+=rows.byteLength
  function budget(config){
    const metricBytes=config.elements?.length?(config.elementPoints??32768)*48:0
    if(cloudBytes+metricBytes>48*1024*1024)throw Error('game: RVP memory budget')
  }
  budget(snapshot)
  const binaries = new Map()
  for (const [key,rows] of clouds) {
    if (key==='.' || key==='..') throw Error('game: invalid model key')
    binaries.set('cloud/'+encodeURIComponent(key),Buffer.from(rows.buffer,rows.byteOffset,rows.byteLength))
  }

  const prefix = '/' + randomBytes(24).toString('hex') + '/'
  let host
  const server = http.createServer((req,res)=>{
    const send=(status, type='text/plain', value='')=>{
      res.writeHead(status,{...HEADERS,'Content-Type':type,'Content-Length':Buffer.byteLength(value)})
      res.end(value)
    }
    const {headers,method,url} = req
    if (headers.host!==host || (headers.origin!==undefined && headers.origin!=='http://'+host)) return send(403)
    if(control&&url===prefix+'ack'&&method==='POST'){
      if(headers.origin!=='http://'+host)return send(403)
      return control.ack(req,send)
    }
    if (method!=='GET') return send(405)
    if (!url.startsWith(prefix)) return send(404)
    const route = url.slice(prefix.length)
    if(control&&route==='control')return control.connect(res,HEADERS,send)
    if (route==='') return send(200,'text/html; charset=utf-8',HTML)
    if (route==='config') return send(200,'application/json; charset=utf-8',bootText())
    if (binaries.has(route)) return send(200,'application/octet-stream',binaries.get(route))
    if (MODULES.has(route)) {
      let code
      try { code = fs.readFileSync(path.join(ROOT,route)) }
      catch { return send(404) }
      return send(200,'text/javascript; charset=utf-8',code)
    }
    return send(404)
  })
  await new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',()=>{
      host='127.0.0.1:'+server.address().port
      resolve()
    })
  })
  let closing
  // Only a command from the local process can replace the next boot. Never
  // accept a whole configuration, paths, models or actor state from the page.
  // Validate a fresh world at the original spawn points before publishing.
  let reading=false
  async function collect(expectedVersion,retain=false){
    if(reading)throw Error('command in progress')
    reading=true
    try{
      const pages=await capturePages(control.command,expectedVersion)
      if(!retain)return pages
      const {elements,turns}=unpackCapture(pages,expectedVersion,bootChecks.dimension??3)
      const liveStart={version:expectedVersion,turns:elements.map(item=>turns.get(item.id)??0)}
      const baseline={...bootChecks,elements}
      budget(baseline)
      const world=createWorld(baseline,{mapStart:liveStart,deferRigs:true})
      geometry=encode({elements:world.map.elements,liveStart})
      return {version:expectedVersion,checkpoint:true,count:elements.length}
    }finally{reading=false}
  }
  async function command(request){
    if(reading)throw Error('command in progress')
    if(request?.markers!==undefined){
      if(request.op!=='state')throw Error('markers require state')
      return control.command({...request,markers:resolveMarkers(snapshot,clouds,request.markers)})
    }
    if(request?.op!=='checkpoint')return control.command(request)
    if(Object.keys(request).some(k=>k!=='op'&&k!=='expectedVersion'))
      throw Error('checkpoint: unexpected command field')
    return collect(request.expectedVersion,true)
  }
  function close() {
    return closing ??= new Promise(resolve=>{
      control?.close()
      server.close(resolve)
      server.closeAllConnections()
      binaries.clear()
      clouds.clear()
    })
  }
  return {url:'http://'+host+prefix,close,command:live?command:undefined,
    ...(live?{capture:version=>collect(version)}:{}),
    get connected(){return control?.connected??false}}
}

if (process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try {
    const [project,file,flag] = process.argv.slice(2)
    if (process.argv.length!==4&&!(process.argv.length===5&&flag==='--live')) throw Error('node engine/game/host.js <project> <file.json> [--live]')
    const {dir} = await import('../project.js')
    const base = dir(project)
    if (!fs.lstatSync(base).isDirectory()) throw Error('game: invalid project directory')
    const host = await serveGame(base,jsonIn(base,file),{live:flag==='--live'})
    const controller=new AbortController()
    const stop=async()=>{controller.abort();await host.close()}
    process.once('SIGINT',stop)
    process.once('SIGTERM',stop)
    console.log(host.url)
    if(flag)await stdinCommands(host,process.stdin,process.stdout,controller.signal)
  } catch (e) {
    console.error(e.message)
    process.exitCode = 1
  }
}
