import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {helpTool} from '../../mcp/ai-help.js'

// Only list registered schemas. No project, device or tool execution.
const listed=execFileSync(process.execPath,['mcp/server.js'],{
 cwd:fileURLToPath(new URL('../../',import.meta.url)),
 env:{...process.env,ROCCIA_VISION_TOOLS:'full'},
 input:'{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n',encoding:'utf8',timeout:20000
})
const {tools}=JSON.parse(listed).result
const defs=tools.map(t=>({...t,run(){assert.fail('Tool invoked by help')},privateValue:'internal'}))
const original=JSON.stringify(defs)
const help=helpTool(defs,v=>({type:'text',text:JSON.stringify(v)}))
const ask=a=>JSON.parse(help.run(a)[0].text)
assert.equal(help.name,'vision_help')
assert.equal(help.annotations.readOnlyHint,true)
assert.deepEqual(ask({}).tools,tools.map(t=>t.name))

for(const {name:tool,inputSchema,annotations} of tools){
 const exact=ask({tool,full:true})
 assert.deepEqual(exact.inputSchema,inputSchema)
 assert.deepEqual(exact.annotations,annotations)
 assert.ok(!('run' in exact)&&!('privateValue' in exact))
 const brief=ask({tool})
 assert.deepEqual(Object.keys(brief.fields),Object.keys(inputSchema.properties))
 assert.deepEqual(brief.required,inputSchema.required)
}
const tool='particle_video',field='shots[].motion'
const schema=tools.find(t=>t.name===tool).inputSchema
const shot=schema.properties.shots.items
assert.equal(ask({tool}).fields.shots,'object[]')
assert.equal(ask({tool,field:'shots[]'}).fields.motion,'object')
assert.deepEqual(ask({tool,field,full:true}).inputSchema,shot.properties.motion)
assert.deepEqual(ask({tool,field:'shots[2].motion'}),ask({tool,field}))
assert.equal(ask({tool,field}).description,shot.properties.motion.description)
assert.equal(ask({tool,field:'shots[].layers[].source'}).oneOf[1].type,'object')
assert.equal(ask({tool:'particle_catalog',field:'recognize.ids'}).items,'integer')
assert.equal(ask({tool:'seat_check',field:'prongs.open'}).items,'number[]')
assert.throws(()=>ask({tool:'motion_rig',field:'chains[].target[]'}),/variants/)
assert.equal(ask({query:'particle video'}).matches[0].tool,tool)
const wide=ask({query:'project'})
assert.ok(wide.total>10)
assert.equal(wide.matches.length,10)
assert.ok(wide.matches.every(m=>!m.fields||m.fields.length<=6))
assert.ok(ask({tool,query:'motion'}).matches[0].fields.includes(field))
assert.ok(ask({query:'slowmotion',tool}).matches[0].fields.includes('shots[].slowMotion'))
assert.ok(ask({query:'rain'}).matches.some(m=>m.fields?.includes('rainMetres')))
assert.ok(!ask({query:'rain'}).matches.some(m=>m.tool==='terrain_mesh'))
assert.deepEqual(ask({query:'nonexistent777'}),{matches:[],total:0})
assert.throws(()=>ask({tool:'constructor'}),/Unknown tool/)
assert.throws(()=>ask({tool,field:'__proto__'}),/Unknown field/)
assert.throws(()=>ask({tool,field:'shots.motion'}),/shots\[\]/)
assert.throws(()=>ask({tool,field:'shots[].motion.fake'}),/No subfields/)
assert.throws(()=>ask({tool,field,query:'motion'}),/Omit field/)
assert.throws(()=>ask({full:true}),/Specify tool/)
assert.throws(()=>ask({tool,full:'false'}),/full:false/)
assert.throws(()=>ask({field}),/Specify tool/)
assert.throws(()=>ask({query:' '}),/characters/)
assert.throws(()=>ask({query:'a'.repeat(161)}),/characters/)
assert.equal(JSON.stringify(defs),original)
const bytes=v=>Buffer.byteLength(JSON.stringify(v))
const progressive=bytes(ask({tool}))+bytes(ask({tool,field:'shots[]'}))+bytes(ask({tool,field}))
const full=bytes(ask({tool,full:true}))
assert.ok(progressive<full/2)
console.log('vision_help UTF-8 bytes (JSON payload)',{tools:tools.length,index:bytes(ask({})),progressive,full})
