const text=description=>({type:'string',description})
const integer=minimum=>({type:'integer',minimum})
const record=(properties,required=[])=>({type:'object',properties,required,additionalProperties:false})
const id={type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$'}
const draftName={type:'string',pattern:'^[a-z0-9][a-z0-9_-]{0,60}$'}
const modelPath=/^assets\/(?:(?!\.{1,2}\/)[^/\\:\x00-\x1f]+\/)*[^/\\:\x00-\x1f]+\.[rR][vV][pP]$/
const shot=record({
 id,work:id,first:{...integer(0),description:'First source frame, zero based.'},frames:integer(1),off:{type:'boolean'},
 camera:{type:'string',enum:['unfold','orbit','dolly','crane','dive','locked','vertigo','loop']}
},['id','work','first','frames','off'])
const sequence=record({
 schema:{type:'string',enum:['roccia.monitor/1']},fps:{...integer(12),maximum:60},
 size:{type:'array',items:{...integer(64),maximum:4096,multipleOf:2},minItems:2,maxItems:2},
 fixed:{type:'boolean',description:'Keep gaps for disabled shots. Required for music or score.'},
 cursor:record({id,local:integer(0)},['id','local']),
 shots:{type:'array',maxItems:128,items:shot},
 music:record({file:text('Project mix in assets/'),timing:text('Project timing JSON in assets/'),
  voice:text('Project voice track in assets/'),version:id,start:{type:'number',minimum:0,maximum:36000}}),
 score:record({name:id,revision:{...integer(1),maximum:1e8}},['name','revision'])
},['schema','fps','size','fixed','shots'])
const fields={
 open:['project','work','edit','model','draft','frame'],check:[],close:[],
 list:['project'],read:['project','name','revision'],plan:['project','name','draft'],
 retouch:['project','transform'],save:['project','name','revision','draft']
}
const properties={
 do:{type:'string',enum:Object.keys(fields)},
 project:{...id,description:'Existing local Vision project. Optional for an empty monitor.'},
 work:{...id,description:'Open a saved work by name.'},
 edit:{...id,description:'Select a compatible existing AV edit by name.'},
 model:{...text('Open a project point cloud, e.g. assets/part.rvp.'),pattern:modelPath.source},
 transform:record({model:text('Single assets/*.rvp file'),part:integer(0),identity:text('Use the exact model identity supplied by the user selection'),
  scale:{type:'number',minimum:.1,maximum:3},...Object.fromEntries(['dx','dy','dz'].map(k=>[k,{type:'number',minimum:-1800,maximum:1800}]))},['model','part','identity']),
 frame:{...integer(0),description:'Starting frame for open, zero based.'},
 name:{...draftName,description:'Draft ID for read and save. Use revision 0 for a new draft.'},
 revision:{...integer(0),description:'Save against the latest known revision. Read a positive revision or omit for latest.'},
 draft:{...sequence,type:['string','object'],pattern:draftName.pattern,
  description:'For open use the saved draft ID. For plan or save supply the sequence object.'}
}

function check(a){
 const fail=reason=>{throw Error('monitor: '+reason)}
 const action=a.do
 if(!Object.hasOwn(fields,action))fail('unknown action')
 for(const k of Object.keys(a))if(k!=='do'&&!fields[action].includes(k))fail(k+' does not apply to '+action)
 const {project,work,edit,model,frame,draft,name,revision}=a
 if(action==='check'||action==='close')return
 if(action==='open'){
  const selection=[work,edit,model,draft].filter(v=>v!==undefined)
  if(selection.length>1)fail('choose one of work, edit, model or draft')
  if(model!==undefined&&!modelPath.test(model))fail('model must be an assets/ point cloud (.rvp)')
  if(draft!==undefined&&(typeof draft!=='string'||!new RegExp(draftName.pattern).test(draft)))fail('open expects a saved draft name')
  if(frame!==undefined&&(!Number.isSafeInteger(frame)||frame<0))fail('frame must be a nonnegative integer')
  if(!selection.length&&project===undefined)return
 }
 if(action==='retouch'&&(!a.transform?.identity||!modelPath.test(a.transform.model)||!Number.isInteger(a.transform.part)))fail('retouch needs model, part and original identity')
 if(!project)fail(action+' needs a project')
 if(action==='read'||action==='save'||name!==undefined){
  if(typeof name!=='string'||!new RegExp(draftName.pattern).test(name))fail('use a lowercase draft name')
 }
 if(action==='save'||revision!==undefined){
  if(!Number.isSafeInteger(revision)||revision<(action==='save'?0:1))fail('save needs a base revision (0 for new), read accepts a positive revision')
 }
 if(action==='plan'||action==='save'){
  if(!draft||typeof draft!=='object'||Array.isArray(draft))fail(action+' needs a draft sequence object')
 }
}

export function registerMonitor(tool,{txt}){
 tool('monitor','Open the local monitor and edit sequences',
  'Open a local monitor with at most one project work, AV edit, RVP model or draft name. Check or close the session. List or read local drafts. Plan checks a sequence without rendering. Save appends a revision after a base revision check. Retouch only on explicit request. Scale or shift one selected RVP part into a new model copy using the identity from Monitor.',
  properties,['do'],async args=>{
   check(args)
   const {openMonitor,closeMonitor,checkMonitor,monitorRequest}=await import('../engine/monitor/server.js')
   const {do:action,...options}=args
   if(action==='open')return [txt(await openMonitor(options))]
   if(action==='check')return [txt(await checkMonitor())]
   if(action==='close')return [txt(await closeMonitor())]
   return [txt(await monitorRequest(args))]
  })
}
