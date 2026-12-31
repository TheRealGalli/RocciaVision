// Temporary assets only. No generator, browser, GPU or network.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createCanvas} from '@napi-rs/canvas'
import {lettering} from '../../engine/lettering.js'
import image from '../../engine/sources/image.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-test-lettering-'))
const project='p',base=path.join(home,project),assets=path.join(base,'assets'),size=[192,128]
const read=f=>fs.readFileSync(path.join(base,f))
const png=async f=>{
  const src=await image.open({image:f},{base,W:size[0],H:size[1]})
  return src.frame(0)
}
const pixel=(d,x,y)=>[...d.slice((y*size[0]+x)*4,(y*size[0]+x)*4+4)]
const ink=d=>d.some((v,i)=>i%4===3&&v>50)
const run=(name,args)=>lettering(base,{name,size,...args})
try{
  fs.mkdirSync(assets,{recursive:true})
  const grid=createCanvas(64,32),g=grid.getContext('2d')
  g.fillStyle='#ff0000'
  g.fillRect(4,4,24,24)
  fs.writeFileSync(path.join(assets,'grid.png'),grid.toBuffer('image/png'))
  const atlas={file:'assets/grid.png',glyphs:'AB',columns:2}
  const layers=[{text:'A',px:64,color:'#ff0000'},{text:'A',px:32,color:'#00ff00'}]
  const a=await run('stack',{atlas,layers,separate:true})
  assert.equal(a.files.length,2)
  assert.deepEqual(a.warnings,[])
  const d=await png(a.file)
  assert.deepEqual(pixel(d,96,64),[0,255,0,255])
  assert.deepEqual(pixel(d,76,64),[255,0,0,255])
  assert.deepEqual(pixel(d,0,0),[0,0,0,0])
  assert.deepEqual(pixel(await png(a.files[0]),96,64),[255,0,0,255])
  assert.equal(pixel(await png(a.files[1]),76,64)[3],0)
  assert.deepEqual(JSON.parse(read(a.recipe)).layers,layers)
  assert.equal(a.use.pictures.lettering.image,a.file)
  const again=await run('reuse',{atlas:{from:a.recipe},layers})
  assert.deepEqual(read(again.file),read(a.file))
  const original=await run('colour',{atlas:{...atlas,mode:'color'},layers:[{text:'A',px:48}]})
  assert.deepEqual(pixel(await png(original.file),96,64),[255,0,0,255])
  const missing=await run('missing',{atlas,layers:[{text:'BÈ',px:48}]})
  assert.match(missing.warnings[0],/BÈ/)
  assert.ok(ink(await png(missing.file)))
  const fallback=await run('fallback',{layers:[{text:'VIVA',font:'atlas',fallback:'mono'}]})
  assert.match(fallback.warnings[0],/no atlas/)
  assert.ok(ink(await png(fallback.file)))
  const local=await run('local',{layers:[{text:'È QUI\nLA LUCE',font:'manrope',tracking:2,px:68,width:.72,angle:5,opacity:.7}]})
  assert.equal(local.layers[0].lines,2)
  assert.ok(local.layers[0].px<68)
  assert.ok(ink(await png(local.file)))
  const black=createCanvas(32,32),bg=black.getContext('2d')
  bg.fillStyle='#000';bg.fillRect(0,0,32,32)
  bg.fillStyle='#fff';bg.fillRect(6,6,20,20)
  fs.writeFileSync(path.join(assets,'bw.png'),black.toBuffer('image/png'))
  for(const mode of ['light','dark']){
    const b=await run(mode,{atlas:{file:'assets/bw.png',columns:1,glyphs:'Z',mode},layers:[{text:'Z',px:32}]})
    assert.equal(pixel(await png(b.file),96,64)[3],mode==='light'?255:0)
  }
  await assert.rejects(run('stack',{layers}),/already exists/)
  await assert.rejects(run('../bad',{layers}),/name/)
  for(const [spec,re] of [
    [{layers:[]},/layers/],[{layers:[{text:' '} ]},/text/],[{layers:[layers[0],{text:'x',color:'pink'}],separate:true},/color/],
    [{layers,atlas:{...atlas,file:'assets/../grid.png'}},/local file/],
    [{layers,atlas:{...atlas,file:'https:\/\/example.invalid/atlas.png'}},/local file/],
    [{layers,atlas:{...atlas,columns:3}},/divide/],[{layers,atlas:{...atlas,glyphs:'AA'}},/distinct/],
    [{layers,atlas:{from:local.recipe}},/no reusable atlas/]
  ]) await assert.rejects(run('rejected',spec),re)
  assert.ok(!fs.readdirSync(assets).some(f=>f.startsWith('rejected')))
  const input=[{method:'tools/list'},{method:'tools/call',params:{name:'lettering',arguments:{project,name:'mcp',atlas,layers,size}}}]
    .map((m,id)=>JSON.stringify({jsonrpc:'2.0',id,...m})).join('\n')+'\n'
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{
    env:{...process.env,VISIONS_HOME:home},input,encoding:'utf8',timeout:30000})
  assert.equal(child.status,0,child.error?.message||child.stderr)
  const [list,saved]=child.stdout.trim().split('\n').map(l=>JSON.parse(l)).sort((x,y)=>x.id-y.id)
  assert.ok(list.result.tools.some(t=>t.name==='lettering'),'register lettering in mcp/server.js')
  assert.equal(saved.result.isError,false,saved.result.content[0].text)
  assert.deepEqual(read(JSON.parse(saved.result.content[0].text).file),read(a.file))
  console.log('✓ Lettering: real MCP, transparent video layers, font and atlas fallback, grid reuse, masks and errors')
}finally{
  fs.rmSync(home,{recursive:true,force:true})
}
