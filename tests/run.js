// node tests/run.js [folder or file...]   Runs the tests, each file in its own process, and says what failed.
// Without names it runs every folder except the ones in APART. A folder name can be followed by others: node tests/run.js face regia
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const here=fileURLToPath(new URL('.',import.meta.url)),root=path.join(here,'..')
// bench measures speed and needs arguments, fixtures are data shared by the tests, visual checks the reduced profile.
const APART=['bench','fixtures','visual']
// These also have a part on the graphics chip, off when the file is started alone.
const FLAGS={'test-string-motion.js':['--gpu'],'test-particle-macro.js':['--gpu'],'test-wet-flow.js':['--gpu'],
 'test-visual-score.js':['--gpu','--integration']}
const isTest=f=>/^test(-.+)?\.js$|\.test\.js$/.test(f)
const folders=fs.readdirSync(here,{withFileTypes:true}).filter(d=>d.isDirectory()).map(d=>d.name).sort()

const wanted=process.argv.slice(2),files=[]
for(const name of wanted.length?wanted:folders.filter(f=>!APART.includes(f))){
 if(folders.includes(name))files.push(...fs.readdirSync(path.join(here,name)).filter(isTest).sort().map(f=>path.join(here,name,f)))
 else if(fs.existsSync(path.resolve(root,name)))files.push(path.resolve(root,name))
 else{console.error(`No tests called ${name}. Folders: ${folders.join(' ')}`);process.exit(2)}
}

const failed=[],start=Date.now()
function run(name,args){
 const r=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',maxBuffer:64e6})
 console.log(`${r.status===0?'ok  ':'FAIL'} ${name}`)
 if(r.status!==0)console.log((r.stdout||'')+(r.stderr||'')+(r.signal?`\nstopped by ${r.signal}`:''))
 return r.status===0
}
// The files called *.test.js use only the processor and little memory, so a few of them can run together.
const light=files.filter(f=>f.endsWith('.test.js')),names=light.map(f=>path.relative(root,f))
if(light.length&&!run(`${light.length} light files`,['--test','--test-concurrency=3',...names]))
 for(const f of names)if(!run(f,[f]))failed.push(f)
for(const file of files.filter(f=>!light.includes(f))){
 const name=path.relative(root,file)
 if(!run(name,[file,...FLAGS[path.basename(file)]||[]]))failed.push(name)
}
console.log(`\n${files.length-failed.length} of ${files.length} test files passed in ${Math.round((Date.now()-start)/1000)} s`)
if(failed.length){console.log('Failed:\n  '+failed.join('\n  '));process.exitCode=1}
