// Pure recipe generators. No project, device or filesystem access is needed.
import {studyKinds} from '../engine/machine/studies.js'
import {simulateMachine} from '../engine/machine/simulate.js'
import {design3d} from '../engine/design-3d.js'
import {seatCheck,seatCheckSchema} from '../engine/seat-check.js'
import {profilePath} from '../engine/profile-path.js'
import {motionPhrase} from '../engine/motion-phrase.js'
import {sweepCheck,sweepSchema} from '../engine/sweep-check.js'
import {siteSection} from '../engine/site-section.js'

const number={type:'number'}
const tuple=n=>({type:'array',items:number,minItems:n,maxItems:n})
const rect=tuple(4)
const optionalRect={oneOf:[rect,{type:'boolean',enum:[false]}]}
const profile={
 points:{type:'array',items:tuple(3),minItems:2,maxItems:33,description:'XYZ stations along the path'},
 radii:{type:'array',items:{oneOf:[number,tuple(2)]},minItems:2,maxItems:33,description:'One radius or elliptical radius pair per station'},
 firstPart:{type:'integer',minimum:0},unit:{type:'string'},color:{type:'string'},metal:{type:'number',minimum:0,maximum:1},
 up:tuple(3),caps:{type:'boolean'}
}
const site={
 unit:{type:'string',enum:['m']},lot:tuple(2),northDeg:number,grade:number,rise:number,
 floorOffset:number,basementDepth:number,height:number,poolDepth:number,sectionX:number,
 house:rect,basement:optionalRect,pool:optionalRect,patio:optionalRect,path:optionalRect,
 stairs:optionalRect,steps:{type:'integer',minimum:2,maximum:100},entrance:{type:'boolean'}
}
const phrase={
 easing:{type:'string',enum:['pchip','c2'],description:'Optional. Default pchip. c2 gives zero acceleration at each key. Check peak speeds.'},
 duration:number,first:number,second:number,fps:{type:'number',minimum:12,maximum:60},
 axes:{type:'object',additionalProperties:{...tuple(3),maxItems:4},
  description:'For each axis, start, hold and end or four poses. Example {"camera.turn":[-30,15,0]}.'}
}
const design={
 design:{type:'object',required:['unit','parts'],additionalProperties:false,properties:{
  unit:{type:'string',enum:['mm','cm','m']},params:{type:'object',description:'Named dimensions, numbers or formulas'},
  parts:{type:'array',minItems:1,maxItems:256,items:{type:'object'},description:'{name,at:[x,y,z],size:[w,h,d]} or radius with optional height and innerRadius. Optional part ID, rotate XYZ degrees, repeat, anchors, color, metal, density in kg/m³.'},
  members:{type:'array',maxItems:256,items:{type:'object'},description:'Dependent struts between anchors {name,a,b,section:[width,depth]} or radius. Optional side, trim, density in kg/m³.'},
  constraints:{type:'array',maxItems:512,items:{type:'object'},description:'{a:"post.bottom",b:"slab.top",axes:"y",offset:[0,0,0]}. Null coordinates in at are solved.'},
  checks:{type:'array',maxItems:512,items:{type:'object'},description:'{kind,a,b,min,max}, kind is distance, gap (add axis), clearance, inside or bore. Optional bore fit:{shaft:[lo,hi],hole:[lo,hi],radial,axial,minOverlap} uses signed diameter deviations and relative position limits. Add fit.thermal:{deltaK:[lo,hi],shaftPPM,holePPM} for a shared temperature change and linear coefficients in ppm/K. min and max apply to the radial range.'},
  audit:{type:['object','boolean'],description:'true or {min,ignore:[{a,b}]} to check all part pairs for interference'},
  frame:{type:'object',description:'Optional fixed center and span'},tolerance:{type:['number','string']},
  referenceParams:{type:'object',description:'Common rest dimensions for paired RVP samples'}
 }},
 bom:{type:['object','boolean'],description:'Bill of materials. true or {offset:0,limit:16}, max 32 groups. Send bom.revision with nextOffset as offset to reject stale pages. With explode.steps add stages:true or stages:{revision} for fixed and moving group quantities and particle IDs in execution order. Summary gives counts, member cuts in design units, m³ and kg (null if unknown). surface:true for exposed and outside-connected areas of axis-aligned boxes. contacts:true for contacts, overlaps and unresolved pairs, or contacts:{p:0.5} at a joint pose.'},
 balance:{type:['object','boolean'],description:'Optional static support diagnostic, true or {floor:0,tolerance}. Rigid assembly, gravity -Y, complete densities. Check balance.status separately from pass.'},
 motionBalance:{type:['object','boolean'],description:'With joints and complete densities. Quasi-static support at 2..17 poses, true or {samples:5,floor,tolerance}. Use progress instead of samples for a custom grid. Inspect minimumObserved, firstSampledOutside and unresolved.'},
 motionCheck:{type:'object',description:'With joints driven by p. Sample 1..16 pairs, e.g. {pairs:[{a:"door",b:"stop"}],samples:9}. Optional min, tolerance, custom progress or adaptive:{budget:17} for bounded refinement. Inspect unresolved intervals. Add sweep:true for a separate continuous signed minimum on pairs of spheres or oriented boxes in linear translation. With sweep:true add witness:true for surface points and separation normal at the minimum. Use insertion:0 for a separate continuous shaft-in-bore fit over the path, reusing an expanded bore check with fit by index. Omit pairs to use that pair.'},
 bending:{type:'object',additionalProperties:false,required:['part','axis','loadAxis','support','forceN','youngGPa'],
  description:'Single-member elastic bending estimate in SI. Local span and transverse load axes. Tip or central force plus optional full-span uniform load. Self-weight needs density and vertical load axis. Compare materials on the same shape. No failure prediction.',
  properties:{part:{type:'string'},axis:{type:'string',enum:['x','y','z']},loadAxis:{type:'string',enum:['x','y','z']},
   support:{type:'string',enum:['cantilever','simplySupported']},forceN:{type:'number',minimum:0},youngGPa:number,
   uniformNPerM:{type:'number',minimum:0},selfWeight:{type:'boolean'},
   forceLimit:{type:'object',additionalProperties:false,anyOf:[{required:['maxStressMPa']},{required:['maxDeflectionMm']}],
    description:'Estimate total point force and remaining margin in N at fixed distributed load. Supply one or both positive limits. Diagnostic only.',
    properties:{maxStressMPa:{type:'number',exclusiveMinimum:0},maxDeflectionMm:{type:'number',exclusiveMinimum:0}}},
   deform:{type:'boolean',description:'Return deformedSource for particles using the base material and full load. Use model or full detail. source stays at rest.'},
   samples:{type:'integer',minimum:3,maximum:33,description:'Odd count of centreline stations, base material only.'},
   variants:{type:'array',minItems:1,maxItems:8,items:{type:'object',additionalProperties:false,required:['name','youngGPa','density'],
    properties:{name:{type:'string'},youngGPa:number,density:{type:'number',description:'kg/m³'},
     stressLimitMPa:{type:'number',exclusiveMinimum:0,description:'With forceLimit, set a specific stress limit for this material.'}}}}}},
 explode:{type:'object',oneOf:[{required:['gap']},{required:['steps']}],
  dependentRequired:{order:['steps'],loads:['steps'],axis:['gap'],groups:['gap'],fixed:['gap']},additionalProperties:false,description:'Choose gap for simultaneous separation on one axis with optional fixed and groups, or steps for ordered disassembly. Up to 32 moving parts. Returns set.motion over p=0..1. Inspect explode.path for interference and unresolved pairs separately from pass.',properties:{
  loads:{type:'boolean',description:'With steps and densities in kg/m³, estimate group mass, weight and gravitational potential change per stage. Assumes gravity along -Y. Check explode.loads.complete.'},
  assemble:{type:'boolean',description:'Play the reverse path from separated parts to the solved design. Keep steps and order as extraction instructions. Read assemblyOrder, actual steps with ids and shift, and path. Full detail adds step centers.'},
  axis:{type:'string',enum:['x','y','z']},gap:{type:['number','string']},fixed:{type:'string'},
  groups:{type:'array',maxItems:128,items:{type:'array',minItems:2,maxItems:256,items:{type:'string'}}},
  steps:{type:'array',minItems:1,maxItems:32,description:'Equal durations. Each moving part belongs to one step. Signed nonzero travel along a global axis in design units.',items:{
   type:'object',required:['parts','axis','travel'],additionalProperties:false,properties:{
    parts:{type:'array',minItems:1,maxItems:32,uniqueItems:true,items:{type:'string'}},
    axis:{type:'string',enum:['x','y','z']},travel:{type:['number','string']}
   }
  }},
  order:{type:['array','string'],pattern:'^auto$',minItems:1,maxItems:32,uniqueItems:true,items:{type:'integer',minimum:0,maximum:31},description:'Optional permutation of all step indices starting at zero, or auto for precedence search. Check explode.ordering.status and explode.path.'}
 }},
 joints:{type:'array',minItems:1,maxItems:32,items:{type:'object'},description:'Named pivots to set.motion, e.g. {part:"door",pivot:"door.left",rotate:[0,80,0],drive:"p"}'},
 section:{type:'object',description:'Nominal cut {axis:"y",at:height} with per-part geometry and areas before sampling.'},
 compare:{type:'object',description:'With bending, compare one parameter over 1..12 distinct values. Set at least one of maxMassKg (member only), maxDeflectionMm, maxStressMPa or minLoadedGap. Optional check index or "sweep" with motionCheck.sweep:true. minLoadedGap tests a conservative lower bound in design units. apply:true uses the lightest eligible value.',required:['param','values'],additionalProperties:false,properties:{
  param:{type:'string'},values:{type:'array',minItems:1,maxItems:12,uniqueItems:true,items:{type:'number'}},
  check:{type:['integer','string'],minimum:0,pattern:'^sweep$'},apply:{type:'boolean'},
  minLoadedGap:{type:'number',minimum:0},maxMassKg:{type:'number',minimum:0},maxDeflectionMm:{type:'number',minimum:0},maxStressMPa:{type:'number',minimum:0}
 }},
 tune:{type:'object',description:'Optional {param,range:[lo,hi],check:0,target,epsilon} to solve one dimension from a measured check. Use check:"sweep" for the minimum gap with motionCheck.sweep:true and linear joints or fixed-order explode.steps. Use check:"insertion" with motionCheck.insertion for the worst radial clearance during engagement.'},
 detail:{type:'string',enum:['summary','model','full'],description:'Default model. Summary omits source and parts. Full includes anchor pivots, fitParts and per-part mass in kg for specified densities.'}
}
export function registerShapeTools(tool,{txt}){
 function pure(name,title,description,props,required,fn){
   tool(name,title,description,props,required,args=>[txt(fn(args))],true)
 }
 pure('machine_sim','Test a machine or field','SI units. Run fixed steps of a DC motor, gears, thermal load, RLC circuit, linear actuator or charged particles. Supply machine, build or study. For contact, FEM, heat, flow, fields, damage, optics use study. Use guide machine-sim. Read machine-lab for study. Optional model connects design_3d to video tracks. Estimates only.',{
  study:{type:'object',required:['kind','input'],additionalProperties:false,description:'SI specialist solver. Compact by default. See machine-lab.',properties:{
   kind:{type:'string',enum:studyKinds},input:{type:'object'},full:{type:'boolean'}}},
  build:{type:'object',description:'Standalone {design,stages:[{parts,start,end,from,turn?}],seconds?,fps?,count?} for an assembly video. Supply count with turn.'},
  machine:{type:'object',description:'{hz,motor:{resistance,inductance,k,inertia,friction?},voltage,load,transmission,thermal,crank,coil,field,probes,particles,gravity}. All optional. Provide motor, probes or particles. Alternative {hz,circuit:{elements,output?},actuator:{mass,spring,friction,k,resistance,inductance},load}.'},
  model:{type:'object',description:'{design,bindings:[{part,shaft,axis,pivot?}],reflect?}. Shaft motor, transmission ID or actuator (linear video). reflect adds part inertia.'},
  steps:{type:'integer',minimum:0,maximum:100000},every:{type:'integer',minimum:1},
  detail:{type:'string',enum:['summary','frames','pose','video']},
  linkage:{type:'object',description:'For video with crank, {rod,slider} names, motor on Z, start at dead centre.'},
  trails:{type:'object',description:'Optional {scale,maxPoints} for particle paths.'}
 },[],simulateMachine)
 pure('design_3d','Solve a 3D assembly','Parametric objects and architecture. Solve anchor constraints, inspect clearances, use source in particles or particle_video when pass is true. Read design-3d.',design,['design'],design3d)
 pure('seat_check','Check a seat in section','Compare [z,radius] profiles for axial insertion, support, closing and retention at a declared tolerance. Read seat-check. Concept only, no manufacturing certification.',seatCheckSchema.properties,seatCheckSchema.required,seatCheck)
 pure('profile_path','Sweep a variable section','Create an articulated tube from XYZ points. Use source with particles, motion as set.motion in particle_video. Read profile-path.',profile,['points'],profilePath)
 pure('motion_phrase','Time a two-accent move','Use seconds from the start of one shot. Returns curves for a manual particle_video, with hold or drift between accents, speeds and timing warnings. Read motion-phrase.',phrase,['duration','first','second','axes'],motionPhrase)
 pure('sweep_check','Find contact between frames','Continuous sphere clearance on a slide or hinge. Stops are fixed spheres. Optional progress keys support holds and reversals. Reports times in seconds and sampled frames. Read sweep-check.',sweepSchema,['unit','probe','stops','motion'],sweepCheck)
 pure('site_section','Study a house on a sloping site','Schematic plan and section in metres with collision warnings and source.strokes. Rectangles are [x,z,width,depth]. Read site-section. No structural assessment.',site,[],siteSection)
}
