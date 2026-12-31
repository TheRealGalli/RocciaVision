import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
import {createCanvas} from '@napi-rs/canvas'
import {compilePennino,perspective,spring,nib} from '../../engine/pennino.js'
import ink from '../../engine/sources/ink.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'pennino-')),base=path.join(home,'test')
const run=(bin,args=[],input)=>execFileSync(process.execPath,[fileURLToPath(new URL(bin,import.meta.url)),...args],
 {input,encoding:'utf8',timeout:20000,env:{...process.env,VISIONS_HOME:home,ROCCIA_VISION_TOOLS:''}})
const call=(method,params={})=>JSON.parse(run('../../mcp/server.js',[],JSON.stringify({id:1,jsonrpc:'2.0',method,params})+'\n')).result
const pen=(name,recipe)=>call('tools/call',{name:'pennino',arguments:{project:'test',name,recipe}})
try{
 run('../../visions.js',['new','test'])
 assert(call('tools/list').tools.some(t=>t.name==='pennino'))
 const points=[[24,80,0],[128,80,1],[232,80,0]]
 const recipe={size:[256,256],fps:24,frames:24,anchors:{a:[10,10],b:[13,14]},measures:[['a','b',5,0]],
   layers:[{name:'a',paths:[{points,width:30,stroke:'#000000',target:points.map(([x,y,p])=>[x,y+40,p])}],
       pose:[[0,0,0,0,0],[.5,0,0,0,1]]},
     {name:'b',paths:[{d:'M24 148 H230 V185 H24Z',fill:'#ff0000'}],expose:[[12,24]]}],
   contacts:[{a:{layer:'a',at:[128,80],target:[128,120]},b:{layer:'b',at:[128,120]},from:12,end:24}]}
 const result=pen('gesto',recipe)
 assert.equal(result.isError,false,result.content[0].text)
 const info=JSON.parse(result.content[0].text)
 assert(info.tracking[0].ok&&info.distances[0].ok)
 assert.equal(info.reference,null)
 const preview=(options={})=>call('tools/call',{name:'pennino_prova',arguments:{project:'test',name:'gesto',size:128,region:[48,48,128,128],paths:[{points,width:7,stroke:'#ff0000'}],...options}})
 const trial=preview()
 assert.equal(trial.isError,false,trial.content[0].text)
 assert.equal(trial.content[0].type,'image')
 assert.deepEqual(JSON.parse(trial.content[1].text).size,[128,128])
 assert(preview({region:[180,180,120,120]}).isError)
 assert.equal(preview({saveAs:'revisione'}).isError,false)
 assert(preview({saveAs:'gesto'}).isError)
 assert.equal(JSON.parse(fs.readFileSync(path.join(base,'assets/revisione.pen.json'))).layers.length,3)
 assert(pen('gesto',recipe).isError)
 assert(pen('../bad',recipe).isError)
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(base,info.source))),recipe)
 const stage=await ink.open({ink:info.file},{W:256,H:256,base})
 const before=await stage.frame(0),after=await stage.frame(.5)
 const at=(a,x,y)=>a[4*(x+y*256)+1]
 assert(at(before,128,90)<5&&at(before,26,90)>250)
 assert(at(before,128,165)>250&&at(after,128,165)<5)
 assert(at(after,128,80)>250&&at(after,128,120)<5)
 assert.deepEqual(before,await stage.frame(0))
 await stage.close()
 assert.throws(()=>nib([[0,1,-1],[0,2,1]]))
 assert.notEqual(nib(points),nib(points,{flatness:.25}))
 assert.deepEqual(perspective([1,1],[11,7],1),[6,4])
 assert.deepEqual(spring([1,1,1],24),[1,1,1])
 const drift=structuredClone(recipe)
 drift.contacts[0].b.at[0]+=4
 assert.equal((await compilePennino(base,drift)).tracking[0].max,4)
 await assert.rejects(compilePennino(base,{...recipe,contacts:[{...recipe.contacts[0],from:0}]}),/hidden/)
 await assert.rejects(compilePennino(base,{...recipe,layers:[{paths:[{points,target:[[1,1]]}]}]}),/target/)
 const c=createCanvas(256,256),ctx=c.getContext('2d')
 ctx.fillStyle='#ffdd99';ctx.fillRect(48,55,120,143)
 const png=path.join(base,'assets/card.png')
 fs.writeFileSync(png,c.toBuffer('image/png'))
 const ref={size:recipe.size,reference:{file:'assets/card.png',levels:6,style:'warm'},layers:[recipe.layers[0]]}
 const json=path.join(home,'test.pen.json')
 fs.writeFileSync(json,JSON.stringify(ref))
 const traced=JSON.parse(run('../../visions.js',['pennino','test','copy',json]))
 assert(traced.layers>1&&traced.reference===ref.reference.file)
 assert(pen('outside',{...ref,reference:{file:'../card.png'}}).isError)
 fs.unlinkSync(png)
 const v=await ink.open({ink:traced.file},{W:256,H:256,base})
 const frame=await v.frame(0)
 assert(at(frame,80,110)<250&&at(frame,2,110)===255)
 await v.close()
 const withGrid=await compilePennino(base,{...recipe,grid:{vanishing:[[128,120]]}})
 assert.equal(withGrid.drawing.layers.at(-1).name,'guide')
 const {articulate,shapeFrame,writeCels}=await import('../../engine/pennino-sequence.js')
 const turned=articulate([[0,0],[0,30],[10,30]],[90,-90],[1,.5])
 assert(Math.abs(turned[2][0]+25)<1e-8&&Math.abs(turned[2][1])<1e-8)
 assert.throws(()=>articulate([[0,0],[0,0]]))
 assert.throws(()=>articulate([[0,0],[2,2]],[],[1.2]))
 assert.deepEqual(shapeFrame([[0,0],[4,0]],[1,2])[1](1,1),[5,2])
 const P={inside:()=>base,write:(p,n,v)=>fs.writeFileSync(path.join(base,n+'.json'),JSON.stringify(v))}
 const opts={size:[256,256],fps:12,frames:12,draw:i=>({layers:[{paths:[{d:'M0 0 H255 V255 H0Z',fill:i===5?'#ff0000':'#000000'}]}]})}
 const film=await writeCels(P,'test','flip',opts)
 const spec=film.pictures.page
 await ink.check(spec,{base})
 const seq=await ink.open(spec,{W:256,H:256,base})
 for(const i of [5,0,4,5,11,45])assert.equal((await seq.frame(i/12))[0],i===5?255:0)
 await seq.close()
 await assert.rejects(()=>writeCels(P,'test','flip',opts))
 await assert.rejects(()=>writeCels(P,'test','broken',{...opts,draw:i=>i!==6?opts.draw(i):{layers:null}}))
 assert(!fs.readdirSync(path.join(base,'assets')).some(n=>n.startsWith('broken-')))
 const seqPreview=call('tools/call',{name:'pennino_prova',arguments:{project:'test',name:'flip',frame:5,paths:[{points:[[1,1],[9,9]]}]}})
 assert.equal(seqPreview.content[0].type,'image')
 fs.unlinkSync(path.join(base,'assets/flip-0008.ink.json'))
 await assert.rejects(()=>ink.check(spec,{base}))
 console.log('Pennino sequence OK · joint lengths, seeking, MCP detail, rollback, missing cels')
 console.log('Pennino OK · MCP, CLI, pressure, exposures, contacts, perspective, local trace and independent replay')
}finally{fs.rmSync(home,{force:true,recursive:true})}
