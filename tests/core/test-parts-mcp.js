// Exercise registration, schema validation and persistence over real stdio MCP.
// Only a disposable project is touched.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {spawnSync} from 'node:child_process'
import {createCanvas} from '@napi-rs/canvas'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-test-parts-'))
const project='studio',assets=path.join(home,project,'assets'),name='landscape'
try {
  fs.mkdirSync(assets,{recursive:true})
  const source='assets/Lake.png'
  fs.writeFileSync(path.join(home,project,source),createCanvas(128,96).toBuffer('image/png'))
  const physics={gravity:.41,wind:[-1,2],surface:{roughness:.7}}
  const map={format:'vision-parts-1',source,size:[128,96],analysis:'A reflection inside the lake.',
    materials:[{id:0,name:'sky',tags:['cielo'],motion:'slow drift'},
      {id:1,name:'lake',tags:['acqua'],motion:'waves',physics},{id:63,name:'reflection'}],
    regions:[{material:1,polygon:[[8,8],[72,8],[72,56],[8,56]]},
      {material:63,polygon:[[16,16],[32,16],[32,32],[16,32]]}]}
  const bad={name:'rejected',map}
  const call=args=>({method:'tools/call',params:{name:'parts',arguments:{project,name,...args}}})
  const requests=[
    {method:'tools/list'},call({map,x:8,y:8}),call({x:16,y:16}),call({x:0,y:0}),
    call({map:{...map,analysis:'Do not overwrite'}}),
    call({...bad,x:1}),call({...bad,x:128,y:15}),call({...bad,x:1.5,y:1}),
    call({...bad,map:{...map,size:[128,95]}}),call({...bad,map:{...map,source:'assets/../Lake.png'}}),
    call({...bad,map:{...map,source:'https://example.invalid/Lake.png'}}),
    call({...bad,map:{...map,source:'assets/missing.png'}}),call({name:'../outside',map}),
    call({...bad,map:{...map,regions:[{material:3,polygon:[[0,0],[4,2],[5,4]]}]}}),
    call({...bad,map:{...map,materials:[{id:1,name:'water',physics:[]}]}}),
    call({...bad,map:{...map,regions:[{material:1,polygon:[[0,0],[4,2],[2]]}]}}),
    call({name:'missing'}),call({name:'implicit',map:{...map,materials:map.materials.slice(1)},x:127,y:95}),
    call({...bad,map:{...map,materials:[{...map.materials[1],physics:{type:"strands",guides:[]}},map.materials[2]]}})
  ]
  const input=requests.map((request,id)=>JSON.stringify({jsonrpc:'2.0',id,...request})).join('\n')+'\n'
  const child=spawnSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{
    env:{...process.env,VISIONS_HOME:home},input,encoding:'utf8',timeout:30000})
  assert.equal(child.status,0,child.error?.message||child.stderr)
  const replies=child.stdout.trim().split('\n').map(line=>JSON.parse(line)).sort((a,b)=>a.id-b.id)
  assert.equal(replies.length,requests.length)
  const tool=replies[0].result.tools.find(t=>t.name==='parts')
  assert.ok(tool,'parts must be registered')
  assert.deepEqual(tool.inputSchema.required,['project','name'])
  assert.equal(tool.annotations.openWorldHint,false)
  const text=i=>replies[i].result.content[0].text
  const get=i=>{
    assert.equal(replies[i].result.isError,false,text(i))
    assert.doesNotMatch(text(i),/polygon/)
    return JSON.parse(text(i))
  }
  const created=get(1),selected=get(2),background=get(3)
  assert.equal(created.saved,true)
  assert.equal(created.file,'assets/landscape.parts.json')
  assert.equal(created.regions,2)
  assert.deepEqual(created.materials.map(m=>m.pixels),[9216,2816,256])
  assert.deepEqual(created.selected,{...map.materials[1],x:8,y:8,pixels:2816})
  assert.deepEqual(selected.materials[1].physics,physics)
  assert.equal(selected.saved,false)
  assert.equal(selected.selected.id,63)
  assert.equal(background.selected.name,'sky')
  assert.equal(background.selected.motion,'slow drift')
  for(const [j,re] of [/already exists/,/both pixel/,/integer x/,/integer x/,/size/,/source/,/source/,/local image/,
    /name/,/material/,/physics/,/items/,/local map/].entries()){
    assert.equal(replies[j+4].result.isError,true)
    assert.match(text(j+4),re)
  }
  assert.equal(get(17).selected.id,0)
  assert.equal(replies[18].result.isError,true)
  assert.match(text(18),/guides/)
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home,project,created.file),'utf8')),map)
  assert.deepEqual(fs.readdirSync(assets).sort(),['Lake.png','implicit.parts.json','landscape.parts.json'])
  console.log('✓ MCP parts: map persistence, counts, pixel queries, physics, local source and errors')
}finally{
  fs.rmSync(home,{recursive:true,force:true})
}
