import {planStudy,traceStudy} from '../engine/study.js'
export function registerStudy(tool,{proj,s,n,txt,dir}){
 tool('study','Plan or trace a shot','After a 2D sketch, prepare a host image brief. With an imported local study, trace editable light contours to a new ink asset. No remote calls. See guide drawing.',{
  project:proj,name:s('new asset stem'),subject:s('pose, framing, material and angle'),style:s('visual direction for the brief'),generator:s('host capability',{enum:['unknown','available','unavailable']}),
  file:s('assets/name.png, JPEG or WebP isolated on black'),origin:s('credit or generator used'),levels:n('4..48 tonal bands'),palette:s('trace colours',{enum:['silver','warm']}),anchors:{type:'object',description:'named [x,y] pairs in source pixels'}
 },[],async a=>{
   if(!a.file)return [txt(planStudy(a))]
   if(!a.project||!a.name)throw Error('study: supply project and a new name')
   return [txt(await traceStudy(dir(a.project),{...a,style:a.palette||'silver'}))]
 })
}
