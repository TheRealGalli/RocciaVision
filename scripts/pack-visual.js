// Build only the local release candidate. No publishing or project traversal.
import {build} from 'esbuild'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {curate,topics} from '../mcp/visual-guides.js'
const root=fileURLToPath(new URL('../',import.meta.url))
const base=path.join(root,'.cache')
fs.mkdirSync(base,{recursive:true})
const tmp=fs.mkdtempSync(path.join(base,'visual-'))
const app=path.join(tmp,'source')
const read=name=>fs.readFileSync(path.join(root,name),'utf8')
function put(name,data){
 const file=path.join(app,name)
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,data)
}
try{
 const {metafile}=await build({absWorkingDir:root,entryPoints:['mcp/visual.js','engine/worker.js'],metafile:true,bundle:true,write:false,platform:'node',format:'esm',packages:'external',outdir:'unused'})
 const files=new Set([...Object.keys(metafile.inputs),'engine/core/base.wgsl','engine/core/light.wgsl','engine/core/marks.wgsl','engine/fonts/OFL.md','engine/fonts/anton.woff2','engine/fonts/manrope.woff2','engine/fonts/mono.woff2','engine/vendor/fullik/LICENSE','engine/vendor/fullik/THREE-LICENSE','engine/vendor/fullik/README.md','LICENSE','LICENSES/Apache-2.0.txt','LICENSES/NOTICE-previous.txt','NOTICE','tests/visual/test-visual.js'])
 for(const name of files){
  if(!(name==='LICENSE'||name==='LICENSES/Apache-2.0.txt'||name==='LICENSES/NOTICE-previous.txt'||name==='NOTICE'||name==='tests/visual/test-visual.js'||/^(engine|mcp)\/[a-zA-Z0-9./_-]+$/.test(name))||name.includes('..')||name==='mcp/server.js')throw Error('Unexpected input '+name)
  const file=path.join(root,name)
  if(fs.realpathSync(file)!==file)throw Error('Unexpected symlink '+name)
  put(name,fs.readFileSync(file))
 }
 for(const topic of topics)put('guides/'+topic+'.md',curate(topic,read('guides/'+topic+'.md')))
 put('README.md',read('guides/visual.md'))
 put('mcp/server.js',"#!/usr/bin/env node\nimport './visual.js'\n")
 fs.chmodSync(path.join(app,'mcp/server.js'),0o755)
 put('visions.js',`import * as P from './engine/project.js'
import {close} from './engine/studio.js'
if(process.argv[2]!=='--job')throw Error('Use node mcp/server.js')
try{await P.runJob(process.argv[3])}finally{await P.closeAll();await close()}
`)
 const {version,license,engines,dependencies,optionalDependencies}=JSON.parse(read('package.json'))
 const pkg={name:'roccia-visual',version,private:true,license,type:'module',engines,dependencies,optionalDependencies:{webgpu:optionalDependencies.webgpu},bin:{'roccia-visual':'mcp/server.js'},scripts:{mcp:'node mcp/server.js',test:'node tests/visual/test-visual.js mcp/server.js'}}
 put('package.json',JSON.stringify(pkg,null,2))
 const args=['pack','--offline','--ignore-scripts','--json','--pack-destination',tmp]
 const npm=process.env.npm_execpath
 const [bundle]=JSON.parse(execFileSync(npm?process.execPath:'npm',npm?[npm,...args]:args,{cwd:app,encoding:'utf8'}))
 for(const {path:name} of bundle.files)if(/(^|\/)(?:projects|archivio|Ricerca|node_modules|models|\.cache|\.git|\.env)(?:\/|$)|\.(?:mp[34]|mov|wav|flac|rvp|glb|obj|py)$/i.test(name))throw Error('Unexpected file '+name)
 execFileSync('tar',['-xzf',bundle.filename],{cwd:tmp})
 const cwd=path.join(tmp,'package')
 if(license!=='Apache-2.0'||fs.readFileSync(path.join(cwd,'LICENSE'),'utf8')!==read('LICENSES/Apache-2.0.txt')||
    fs.readFileSync(path.join(cwd,'NOTICE'),'utf8')!==read('NOTICE'))throw Error('Incorrect license or notice in visual package')
 execFileSync(process.execPath,['tests/visual/test-visual.js','mcp/server.js'],{cwd,stdio:'inherit'})
 const target=path.join(base,bundle.filename)
 fs.renameSync(path.join(tmp,bundle.filename),target)
 console.log(JSON.stringify({target,files:bundle.files.length,bytes:bundle.size}))
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
