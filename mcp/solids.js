import {areas,toolkit} from '../engine/toolkit/index.js'
const obj=description=>({type:'object',description})
const number=(minimum,maximum,description,type='number')=>({type,minimum,maximum,description})
export function registerSolids(tool,{proj,txt,img}){
  tool('vision_toolkit','Plan and inspect a Vision project',
    'Local planning and calculations. Omit area for the catalog. Pass only area for a working example, then area and input to run. No project writes.',
    {area:{type:'string',enum:areas},input:obj('See guide toolkit-<area>.')},[],async a=>[txt(await toolkit(a))],true)
  tool('solid_studio','Build a scene and render local solids',
    'Use guide solids. Run preflight for hardware, camera, cost and sampling before expensive work. Use inventory for project exports and library to share or import local templates. Soundtrack pairs a verified film receipt and local audio. Validate, inspect or preview a scene before saving it. Use edit.revision and edit.set for small changes and validate to estimate affected frames. Turn a saved revision into a reusable local template with op template (guide solids-extensions). Save with project and name. Use detail for a 1:1 crop to check sampling or motion (guide solids-photo). Compare two saved poses with op compare and against. For photo PNG, silent film MP4 or model RVP pass project, name and optional saved revision. These return a background job ID. Use job for progress or stop.',
    {
      op:{type:'string',enum:['preflight','inventory','library','soundtrack','validate','inspect','preview','detail','compare','save','read','list','receipt','extensions','template','label','model','photo','film']},
      action:{type:'string',enum:['list','share','import'],description:'library only. share and import need project and extension ID. Local only.'},
      audio:{type:'string',description:'soundtrack only. Existing project-relative audio/ or assets/ file. Supply name and film exportNumber.'},
      startSeconds:number(0,86400,'Start in the audio file for soundtrack'),
      layer:obj('Insert a bounded 3D sample from a local RVP. Use with project and a new scene, example, extension or build. Read guide solids-particle-layer.'),
      file:{type:'string',description:'op label only. Exact relative path of an existing project image, model or film.'},
      label:{type:'object',additionalProperties:false,minProperties:1,properties:{
        title:{type:'string',minLength:1,maxLength:120},description:{type:'string',minLength:1,maxLength:320}},
        description:'Plain text for the local archive. Include on model, photo or film, or use op label after export.'},
      project:proj,name:{type:'string',description:'Scene slug, up to 61 characters'},
      exportNumber:number(1,999999,'Use receipt with an export number. Default latest','integer'),
      revision:number(1,999999,'Saved revision. Default latest','integer'),
      edit:{type:'object',additionalProperties:false,required:['revision'],properties:{
        revision:number(1,999999,'Pinned source revision','integer'),
        set:{type:'object',minProperties:1,maxProperties:64,description:'Static fields by path, e.g. {"samples":8,"objects.ball.center.y":1,"materials.gold.color":"#ffa040"}'},
        tracks:{type:'array',minItems:1,maxItems:64,items:{type:'object'},description:'Replace keys by path. Omitted ease keeps the previous interpolation, linear for new tracks.'},
        removeTracks:{type:'array',minItems:1,maxItems:64,items:{type:'string'},description:'Remove existing tracks by exact path before setting static values.'}},
        description:'Alternative to scene with project and name. Validate, inspect, preview, detail or save. Save appends a revision only if changed.'},
      scene:obj('roccia.solids/1. Minimum {"objects":[{"id":"ball"}]}. Smooth glass on CPU with material transmission 0..1, ior 1..3, RGB absorption and metalness 0.'),
      example:{type:'string',enum:['orbit']},
      build:obj('Compose using toolkit inputs. For local AV use project and build.sync with local:true, version, av_score verification and bindings. See guide solids-build.'),
      template:{type:'object',additionalProperties:false,required:['id','bindings'],properties:{
        id:{type:'string',pattern:'^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$'},title:{type:'string',maxLength:96},
        description:{type:'string',maxLength:240},bindings:obj('Named parameters with path or paths, optional min, max and description. See solids-extensions.')},
        description:'op template: turn a saved revision into a new local extension. Never overwrites.'},
      region:{type:'object',additionalProperties:false,required:['x','y','width','height'],properties:{
        x:number(0,4095,'Left pixel','integer'),y:number(0,4095,'Top pixel','integer'),
        width:number(1,192,'Width in pixels','integer'),height:number(1,192,'Height in pixels','integer')},
        description:'detail only. Default centered. Area times combined spatial × temporal samples must fit 294912 rays.'},
      testSamples:number(1,256,'detail only. Change spatial samples on B. Use just one test field.','integer'),
      testSeconds:number(0,300,'detail only. Move B to a different instant with the same sampling.'),
      testTemporal:number(1,8,'detail only. Change shutter samples on B, with shutter greater than zero.','integer'),
      testSeed:number(0,4294967295,'detail only. Test seed sensitivity with samples unchanged.','integer'),
      against:{type:'object',additionalProperties:false,required:['name'],properties:{
        name:{type:'string'},revision:number(1,999999,'Saved revision of B, default latest','integer'),
        grade:obj('Optional replacement for the shared grade on B only')}},
      cameraMode:{type:'string',enum:['match','original'],description:'Compare from camera A (default) or keep each camera.'},
      compact:{type:'boolean',description:'op extensions: list names and parameter counts. Pass extension to inspect one ID.'},
      extension:{type:'string',description:'ID of a local JSON template'},params:obj('Local template overrides'),
      backend:{type:'string',enum:['auto','gpu','cpu']},grade:obj('Photographic controls. See guide solids-photo.'),
      sweep:{type:'boolean',description:'inspect: check continuous contacts between fixed-radius spheres and camera on linear paths. Read sweep.excluded and sweep.truncated.'},
      occlusion:{type:'boolean',description:'inspect: sample camera rays to estimate visible parts'},
      seconds:number(0,300,'Pose within the scene'),steps:number(1,32,'Inspection samples','integer'),
      points:number(100,1000000,'Model point count','integer'),temporal:number(1,8,'Motion blur samples','integer'),
      shutter:number(0,1,'Exposure as a fraction of frame time'),cacheMiB:number(0,1024,'Checkpoint allowance. Zero disables','integer')
    },['op'],async a=>{
      const {solid}=await import('../engine/solids/index.js')
      const result=await solid(a,{background:true})
      if(a.op==='compare'||a.op==='detail'){
        const {canvas,...meta}=result
        return [txt(meta),{type:'image',mimeType:'image/png',data:canvas.toBuffer('image/png').toString('base64')}]
      }
      if(a.op==='preview'){
        const {canvas,...meta}=result
        return [txt(meta),img(canvas,{long:384})]
      }
      if(['film','photo','model'].includes(a.op))
        return [txt({job:result.id,state:result.state,revision:result.options.revision,next:'call job with this id'})]
      return [txt(result)]
    })
}
