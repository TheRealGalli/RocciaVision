import {rigPair} from '../engine/rig-pair.js'
export function registerRigPair(tool,{proj,s,n,txt,P}){
  tool('rig_pair','Bind particles to two poses of a GLB',
    'Sample the first animation of a local GLB. Keep each particle attached to its triangle. Auto checks rotations and changes of direction. Identical exact poses share a file. Pass the entire shot to particle_video. See guide rig.',
    {project:proj,source:s('Project GLB, e.g. assets/hand.glb. Use asset with convert:false to copy a source.'),
      name:s('New base name for assets/<name>-a.rvp and assets/<name>-b.rvp'),
      from:n('First pose in seconds, default 0',{minimum:0}),
      to:n('Second pose in seconds. Loops at the animation duration.',{minimum:0}),
      storage:{type:'string',enum:['exact','raw'],default:'exact',description:'Lossless RVP2, or raw for RVP1 readers.'},
      path:{type:'string',enum:['auto','linear','midpoint'],description:'Auto checks continuous motion. Linear samples only endpoints. Midpoint always samples a third pose.'},
      curves:s('Optional assets/<name>.face-curves.json. Seconds from start of the excerpt.'),
      aliases:{type:'object',additionalProperties:{type:'string'},description:'Channel to GLB morph target name'},
      count:n('Samples per pose, default 32768',{minimum:100,maximum:262144})},
    ['project','source','name','to'],async a=>[txt(await rigPair(P.inside(a.project,'.'),a))])
}
