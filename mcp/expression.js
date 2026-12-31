import fs from 'node:fs'
import {inside} from '../engine/project.js'
import {recordExpression,readExpression,neutralExpression} from '../engine/core/expression-bank.js'

const allowed=Object.keys(neutralExpression())
export function registerExpression(tool,{proj,s,n,txt}){
  tool('expression','Save an editable gesture from a measured take',
    'Read guide performance. Extract a named interval from a performance.json track into a portable expression.json. Choose just the channels to reuse, e.g. smileLeft and smileRight to retain the next character’s articulation. Times are on the measured track clock. No pixels or audio are copied.',
    {project:proj,file:s('assets/<name>.performance.json'),name:s('Unused short name for the new clip'),
      label:s('Gesture name'),from:n('Start, inclusive, in track seconds'),to:n('End, exclusive, in track seconds'),
      select:{type:'array',minItems:1,maxItems:allowed.length,items:{type:'string',enum:allowed}}},
    ['project','file','name','from','to'],a=>{
      if(!/^assets\/[\w-]+\.performance\.json$/.test(a.file)||!/^\w[\w-]{0,59}$/.test(a.name))
        throw new Error('expression: use a project track and a simple name')
      const take=JSON.parse(fs.readFileSync(inside(a.project,a.file),'utf8'))
      if(take.format!=='roccia-performance-1')throw new Error('expression: expected a measured take')
      const record=recordExpression(take,{...a,label:a.label??a.name})
      const {duration}=readExpression(record)
      const file='assets/'+a.name+'.expression.json'
      fs.writeFileSync(inside(a.project,file),JSON.stringify(record),{flag:'wx'})
      return [txt({file,label:record.label,channels:record.channels,duration,frames:record.rows.length,
        usage:'readExpression(record).apply(basePose, localSeconds, weight) in engine/core/expression-bank.js'})]
    })
}
