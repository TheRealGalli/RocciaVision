import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
const run=promisify(execFile)
const root=fileURLToPath(new URL('../',import.meta.url))
const bin=path.join(root,'.cache/acting/venv',process.platform==='win32'?'Scripts/python.exe':'bin/python')
const entry=path.join(root,'engine/acting-detail.py')
const model=path.join(root,'.cache/acting/face_landmarker.task')
const stamp=file=>{const s=fs.statSync(file);return [s.size,Math.floor(s.mtimeMs)]}
const matches=(file,id)=>{const [n,t]=stamp(file);return id?.[0]===n&&Math.abs(t-id[1])<=1}
export async function actingPass(base,input,name,cuts,fps=30){
 if(!/^assets\/[\w. ()-]+\.(mp4|mov|m4v|webm|mkv)$/i.test(input)||!/^[a-zA-Z0-9][\w-]{0,59}$/.test(name))throw Error('Use an imported clip and simple track name')
 if(!Array.isArray(cuts)||cuts.length!==1||!Array.isArray(cuts[0])||cuts[0].length!==2||!cuts[0].every(Number.isFinite)||!Number.isInteger(fps)||fps<12||fps>30)throw Error('Use one source cut and 12..30 fps')
 const [[from,to]]=cuts,first=Math.round(from*fps),frames=Math.round(to*fps)-first
 if(!Number.isFinite(frames)||from<0||frames<=0||frames>fps*150)throw Error('Use one interval of up to 150 seconds')
 const folder=path.join(base,'assets'),source=path.join(base,input)
 if(!fs.lstatSync(folder).isDirectory()||!fs.lstatSync(source).isFile())throw Error('Use a regular asset in this project')
 const relative='assets/'+name+'.detail.json',file=path.join(base,relative)
 const brief=cached=>{
   if(!fs.lstatSync(file).isFile()||fs.statSync(file).size>10e6)throw Error('Invalid detail file')
   const {format,key,stats,values}=JSON.parse(fs.readFileSync(file,'utf8'))
   if(format!=='vision-acting-detail-1'||!matches(source,key[0])||!matches(entry,key[2])||
       (fs.existsSync(model)&&!matches(model,key[1]))||key[3]!==first||key[4]!==frames||key[5]!==fps||values.length!==frames)
     throw Error('Different take, model or interval. Use a new detail name.')
   return {file:relative,cached,first,fps,stats}
 }
 if(fs.existsSync(file))return brief(true)
 if(!fs.existsSync(bin)||!fs.existsSync(model))throw Error('Local face detail runtime unavailable. Existing performance capture still works.')
 const program='import sys,runpy,json,pathlib; f,v,c,o=sys.argv[1:]; runpy.run_path(f)["measure"](pathlib.Path(v),json.loads(c),pathlib.Path(o))'
 const tmp=fs.mkdtempSync(path.join(folder,'.acting-'))
 try{
  const result=path.join(tmp,'measure.json')
  try{
   await run(bin,['-I','-c',program,entry,source,JSON.stringify({from:first/fps,offset:0,frames,fps}),result],
     {env:{...process.env,MPLCONFIGDIR:path.join(root,'.cache/acting/mpl')},timeout:600000})
  }catch(e){throw Error('Face measurement failed. '+(e.stderr?.trim().split('\n').at(-1)?.slice(0,200)||'Check frame rate and duration.'))}
  fs.copyFileSync(result,file,fs.constants.COPYFILE_EXCL)
  return brief(false)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}

// Reuse the same take, cut and model as detail. No decoded images are saved.
export async function contourPass(base,input,name,cuts,fps=30){
 const detail=await actingPass(base,input,name,cuts,fps)
 const file='assets/'+name+'.contours.json',target=path.join(base,file)
 const source=path.join(base,input),track=path.join(base,detail.file),py=path.join(root,'engine/acting-contours.py')
 const summary=cached=>{
   const st=fs.lstatSync(target)
   if(!st.isFile()||st.size>12e6)throw Error('Invalid contour archive')
   const c=JSON.parse(fs.readFileSync(target))
   const d=JSON.parse(fs.readFileSync(track))
   if(c.format!=='vision-contours-1'||JSON.stringify(c.signature?.[0])!==JSON.stringify(d.key)||
     !matches(py,c.signature[1])||c.fps!==fps||c.first!==detail.first||c.rows?.length!==detail.stats.frames||
     c.channels?.length!==86||!c.rows.some(Boolean)||c.rows.some(r=>r!==null&&(!Array.isArray(r)||r.length!==86||!r.every(Number.isFinite))))
      throw Error('Different contour source, interval or program. Choose a new name.')
   return {file,detail:detail.file,first:c.first,fps,frames:c.rows.length,observed:c.rows.filter(Boolean).length,
     channels:c.channels.length,lipSections:11,cached}
 }
 if(fs.existsSync(target))return summary(true)
 if(!fs.existsSync(bin)||!fs.existsSync(model))throw Error('Local face detail runtime unavailable.')
 const tmp=fs.mkdtempSync(path.join(base,'assets','.contours-'))
 try{
   const output=path.join(tmp,'measure.json')
   try{
    await run(bin,['-I',py,source,track,output],{env:{...process.env,MPLCONFIGDIR:path.join(root,'.cache/acting/mpl')},timeout:600000})
   }catch(e){throw Error('Contour measurement failed. '+(e.stderr?.trim().split('\n').at(-1)?.slice(0,200)||'Check source.'))}
   fs.copyFileSync(output,target,fs.constants.COPYFILE_EXCL)
   return summary(false)
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
