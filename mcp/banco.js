import {projection} from '../engine/prospettiva.js'
import {revise} from '../engine/banco.js'
import {reduceCloud,proof} from '../engine/bozza.js'
export function registerBanco(tool,{P,proj,work,s,n,b,txt,img}){
 const object=description=>({type:'object',description})
 const list=(items,description,maxItems)=>({type:'array',items,description,maxItems})
 const numbers=(description,size)=>list({type:'number'},description,size)
 const side=n('Preview long side in pixels'),saveAs=s('New unused name. Omit for a dry run.')
 const guide={size:numbers('Drawing width and height',2),center:numbers('Optical centre xy',2),angles:numbers('Yaw pitch roll in degrees',3),focus:n('Focal length in page units'),distance:n('Camera distance'),points:list(numbers('xyz',3),'Local xyz. Right, down, away.',512),edges:list(numbers('i j',2),'Zero-based index pairs',1024),sections:list(numbers('i j radius',3),'Round cross-sections at point i normal to ij',256)}
 tool('prospettiva','Project a volume for Pennino','Perspective construction. Get screen positions with depth, vanishing points and true/projected lengths. Reuse inputs in pennino_edit.guide. See guide banco.',
  {...guide,side},['points'],a=>{
   const {canvas,rings,...info}=projection(a)
   return [img(canvas,{long:1200,kb:300}),txt(info)]
  },true)
 tool('pennino_edit','Redraw a stroke or layer','Start with page {size,layers:[]} or existing name. Edit paths by index, inspect a region, overlay temporary guides. Brushes grafite, china, sanguigna, pennello, gesso, guida. See guide banco.',
  {project:proj,name:work,page:object('Original Pennino recipe'),edits:list(object('Sequential {layer,at?,remove?,paths?}. Append by default. Paths also accept brush or hatch.'),'Stroke edits',256),inspect:object('Read back {layer,at,count}, up to 16 paths'),frame:n('Zero based frame'),region:numbers('x y width height in page pixels',4),guide:{type:'object',properties:guide,required:['points'],additionalProperties:false},hide:list(s('Layer name'),'Hidden only for preview',128),mirror:b('Reflect preview horizontally'),side,saveAs},['project'],async a=>{
   const {canvas,info}=await revise(P,a)
   return [img(canvas,{long:1600,kb:480}),txt(info)]
  })
 tool('vision_bozza','Preview native video at reduced resolution','Render 1–12 frames on a smaller stage for composition. Includes Pennino and particle clips. Keeps source untouched. Use sheet on films and final passes.',
 {project:proj,name:work,side,times:numbers('Sample times in seconds',12)},['project','name'],async a=>{
   const {canvas,info}=await proof(P,a)
   return [img(canvas,{long:1600,kb:520}),txt(info)]
 },true)
 const view={type:'object',additionalProperties:false,properties:{
   turn:n('Orbit, degrees'),tilt:n('Elevation, degrees'),roll:n('Camera roll, degrees'),
   distance:n('Eye to target, 1750 by default'),lens:n('Vision focal length, 1500 by default'),
   target:{...numbers('Aim at model coordinates, default [0,0,0]',3),minItems:3}}}
 tool('vision_lod','Reduce or exchange a particle cloud','Plan or save an RVP or point-only PLY. Full PLY retains indices and materials. Smaller sets reassign indices and are independent. For a fixed shot, views can favor front surfaces at rest. Omit saveAs for a dry run.',
 {project:proj,file:s('assets/name.rvp'),storage:s('RVP only',{enum:['raw','exact','compact']}),format:s('rvp by default, ply for local exchange',{enum:['rvp','ply']}),
  views:{...list(view,'Optional 1..8 static cameras, reduced count only. Guide banco.',8),minItems:1},
  size:{...numbers('Reference frame for views, default [1080,1350]',2),minItems:2},
  count:n('Exact number of particles, minimum 100. Required for RVP. Omit for a complete PLY.'),saveAs},
 ['project','file'],a=>[txt(reduceCloud(P.inside(a.project,'.'),a))])
}
