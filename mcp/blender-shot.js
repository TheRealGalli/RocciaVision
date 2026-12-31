import {withHeavyJob} from '../engine/heavy.js'
import {blenderShot} from '../engine/blender-shot.js'

export function registerBlenderShot(tool,{proj,s,n,txt,P}){
  tool('blender_shot','Inspect or stage a 3D pose',
    'Local Blender GLB rig inspection, transparent Cycles reference frame, or portable VFX package with a fixed camera over up to 240 frames. No uploads. For pose checks and VFX only. Keep particle_video as the final particle renderer. See guide blender-shot.',
    {project:proj,file:s('Self-contained GLB in assets/'),mode:s('Default inspect',{enum:['inspect','frame','package']}),
      name:s('New output name required for frame or package'),time:n('Seconds from animation and face excerpt start, default 0'),
      frames:n('Package only. Number of PNGs, default 1, maximum 240',{minimum:1,maximum:240}),
      fps:n('Integer frames per second, default 30'),width:n('32..1080 local, up to 4096 portable'),height:n('32..1350 local, up to 4096 portable'),
      samples:n('Cycles samples, 1..32 local or 1..512 portable'),yaw:n('Horizontal angle in degrees'),pitch:n('Elevation in degrees'),
      lens:n('Camera lens in mm, 16..200'),curves:s('Optional assets/<name>.face-curves.json from face_curves'),
      aliases:{type:'object',additionalProperties:{type:'string'},description:'Face channel to exact Blender shape key, for example {"jawOpen":"OpenJaw"}'}},
    ['project','file'],async a=>[txt(await withHeavyJob('blender_shot',()=>blenderShot(P.dir(a.project),a)))])
}
