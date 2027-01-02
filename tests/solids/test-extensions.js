import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {catalogExtensions,expandExtension} from '../../engine/solids/extensions.js'
import {sceneAt} from '../../engine/solids/motion.js'

const tmp = fs.mkdtempSync(fileURLToPath(new URL('./ext-',import.meta.url)))
const project = path.join(tmp,'project')
const dir = path.join(project,'extensions')
const file = id => path.join(dir,id+'.json')
const write = (id,doc) => fs.writeFileSync(file(id),JSON.stringify(doc))
const param = name => ({$param:name})
const template = {
  schema:'roccia.solids.extension/1',title:'Orbita',description:'Anello di prova',
  params:{
    diameter:{type:'number',min:0.1,max:4,default:1},
    tint:{type:'color',default:'#deb821'},
    position:{type:'vec3',min:-5,max:5,default:[0,0,0]},
    quality:{type:'integer',min:1,max:8,default:2},
    easing:{type:'enum',values:['linear','smooth'],default:'smooth'}
  },
  scene:{
    schema:'roccia.solids/1',samples:param('quality'),
    materials:{gold:{color:param('tint')}},
    objects:[{id:'ring',shape:'torus',center:param('position'),material:'gold',
      size:[param('diameter'),0.08,param('diameter')]}],
    tracks:[{path:'objects.ring.center',keys:[[0,param('position')],[1,[0,1,0]]],ease:param('easing')}]
  }
}

try {
  fs.mkdirSync(project)
  assert.deepEqual(catalogExtensions(project),[])
  const expand = params => expandExtension(project,'ring',params)
  assert.throws(()=>expand(),/Missing extensions/)
  assert.throws(()=>catalogExtensions('.'),/absolute/)
  fs.mkdirSync(dir)
  write('ring',template)
  const base = expand()
  assert.equal(base.schema,'roccia.solids/1')
  assert.deepEqual(base.objects[0].size,[1,0.08,1])
  assert.ok(Object.isFrozen(base.objects[0].size))
  const position = [1,2,3]
  const scene = expand({diameter:2,tint:'#CCA400',quality:6,position,easing:'linear'})
  assert.equal(scene.materials.gold.color,'#cca400')
  assert.equal(scene.samples,6)
  assert.deepEqual(scene.objects[0].size,[2,0.08,2])
  position[1]=0
  assert.deepEqual(scene.objects[0].center,[1,2,3])
  assert.deepEqual(sceneAt(scene,0.5).objects[0].center,[0.5,1.5,1.5])
  assert.deepEqual(expand(),base)
  assert.deepEqual(catalogExtensions(project),[{id:'ring',title:'Orbita',description:'Anello di prova',params:template.params}])
  for (const bad of [{unknown:2},{quality:2.5},{diameter:Infinity},{diameter:'1'},{diameter:0},
    {tint:'red'},{easing:'hold'},{position:[1,,3]},{position:[{},1,2]},{position:[0,1,99]},
    null,[],{constructor:0},JSON.parse('{"__proto__":{}}')]) assert.throws(()=>expand(bad))
  assert.throws(()=>expand({diameter:0.12}),/torus/)
  assert.throws(()=>expand({diameter:99}),/params.diameter/)
  let touched=false
  const get=()=>{touched=true;return 0}
  assert.throws(()=>expand(Object.defineProperty({},'quality',{enumerable:true,get})))
  assert.throws(()=>expand({position:Object.defineProperty([1,2,3],0,{get})}))
  assert.throws(()=>expand(new Proxy({},{ownKeys:get})))
  assert.equal(touched,false)

  const invalid = (doc,error) => {
    write('bad',doc)
    assert.throws(()=>expandExtension(project,'bad'),error)
  }
  invalid({...template,schema:'future'},/roccia.solids.extension/)
  invalid({...template,script:'return 1'},/invalid field/)
  invalid({...template,params:{...template.params,extra:{type:'number',default:1}}},/Unused/)
  invalid({...template,params:{...template.params,quality:{type:'integer'}}},/missing default/)
  invalid({...template,scene:{objects:[param('absent')]}},/Undeclared/)
  invalid({...template,scene:{objects:[{$param:'position',id:'other'}]}},/alone/)
  invalid({...template,scene:{objects:[{$ref:'https://example.invalid'}]}},/Invalid scene/)
  invalid({...template,scene:JSON.parse('{"__proto__":{"bad":1}}')},/Invalid scene/)
  invalid({...template,scene:{objects:[{id:'part',shape:'unknown'}]}},/unknown solid/)
  invalid({...template,scene:Array.from({length:34}).reduce(a=>[a],{})},/32 levels/)
  const compact = {schema:template.schema,scene:{objects:[{}]}}
  fs.writeFileSync(file('bad'),JSON.stringify(compact).padEnd(512*1024))
  assert.equal(expandExtension(project,'bad').schema,'roccia.solids/1')
  // An input can fit the byte limit but expand beyond it when the parameter
  // is repeated across a track. The output has its own independent limit.
  invalid({schema:template.schema,params:{x:{type:'vec3',default:Array(3).fill(Math.PI)}},
    scene:{duration:100,objects:[{id:'p'}],tracks:[{path:'objects.p.center',
      keys:Array.from({length:8500},(_,i)=>[i/100,param('x')])}]}},/Expanded scene exceeds/)
  fs.writeFileSync(file('bad'),Buffer.from([0xfe,0xff]))
  assert.throws(()=>expandExtension(project,'bad'),/UTF-8 JSON/)
  fs.writeFileSync(file('bad'),Buffer.alloc(512*1024+1))
  assert.throws(()=>expandExtension(project,'bad'),/512 KiB/)
  const catalog=catalogExtensions(project)
  assert.deepEqual(catalog.map(r=>r.id),['bad','ring'])
  assert.match(catalog[0].error,/512 KiB/)
  assert.ok(!('scene' in catalog[1]))
  for(const id of ['','.', '..', '../ring', 'ring.json','/a','a/b','a\\b','a\0','a:b',false,{}])
    assert.throws(()=>expandExtension(project,id),/Invalid extension id/)
  const outside=path.join(tmp,'outside.json')
  fs.writeFileSync(outside,JSON.stringify(template))
  fs.symlinkSync(outside,file('alias'))
  fs.linkSync(outside,file('another'))
  assert.throws(()=>expandExtension(project,'alias'),/without links/)
  assert.throws(()=>expandExtension(project,'another'),/without links/)
  assert.ok(!catalogExtensions(project).some(r=>r.id==='alias'))
  const linked=path.join(tmp,'linked')
  fs.symlinkSync(project,linked,'dir')
  assert.throws(()=>catalogExtensions(linked),/symlinks/)
  const sub=path.join(tmp,'second')
  fs.mkdirSync(sub)
  fs.symlinkSync(dir,path.join(sub,'extensions'),'dir')
  assert.throws(()=>catalogExtensions(sub),/symlinks/)
  assert.throws(()=>expandExtension(sub,'ring'),/symlinks/)
  for(let i=0;i<65;i++)write('entry'+i,{})
  assert.throws(()=>catalogExtensions(project),/64 local/)
  console.log('Solid extensions: catalog, substitution, scene and path checks OK')
} finally { fs.rmSync(tmp,{recursive:true,force:true}) }
