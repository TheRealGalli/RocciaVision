import fs from 'node:fs'
import {faceCurves,asExpression} from '../engine/face-curves.js'

export function registerFaceCurves(tool,{proj,s,n,txt,P}) {
  tool('face_curves','Convert local facial motion to shape keys',
    'Use a single continuous recorded take. Read guide face-curves. Accepts performance, expression, detail, contours or timed MediaPipe JSON. Writes private numeric curves without audio, pictures or remote processing. The target needs matching facial shape keys.',
    {project:proj,file:s('Imported JSON file under assets/'),name:s('New short output name'),
      from:n('First track second, default 0'),to:n('End in track seconds, exclusive, default end of track'),
      fps:n('Output frames per second, integer 1..120, default 30',{minimum:1,maximum:120}),
      smooth:n('Symmetric filter in seconds, default 0.03. Zero disables smoothing.',{minimum:0,maximum:.12}),
      as:s('Default shape_keys. Use expression for the simpler local Vision expression bank.',{enum:['shape_keys','expression']})},
    ['project','file','name'],a=>{
      if(!/^assets\/[\w.()-]+\.json$/i.test(a.file)||!/^\w[\w-]{0,59}$/.test(a.name))
        throw Error('face_curves: use a project JSON asset and a simple name')
      const at=f=>P.inside(a.project,f)
      if(!fs.lstatSync(P.dir(a.project)).isDirectory()||!fs.lstatSync(at('assets')).isDirectory())
        throw Error('face_curves: use a local project directory')
      const input=at(a.file),stat=fs.lstatSync(input)
      if(!stat.isFile()||stat.size>32*1024*1024)throw Error('face_curves: expected a regular JSON file up to 32 MiB')
      let track
      try{track=JSON.parse(fs.readFileSync(input,'utf8'))}catch{throw Error('face_curves: unreadable JSON')}
      const curves=faceCurves(track,a),expression=a.as==='expression'
      const output=expression?asExpression(curves,a.name):curves
      const file='assets/'+a.name+(expression?'.expression.json':'.face-curves.json')
      const target=at(file)
      const warnings=[]
      if(curves.bridged)warnings.push('Check short tracking gaps before rendering.')
      if(/roccia-(performance|expression)/.test(curves.source))warnings.push('Approximate mapping from the Vision expression bank. Head rotation is excluded.')
      if(expression)warnings.push('Only matching Vision controls are retained. Check left/right on mirrored video.')
      fs.writeFileSync(target,JSON.stringify(output),{flag:'wx',mode:0o600})
      return [txt({file,format:output.format,fps:output.fps,frames:output.rows.length,channels:output.channels,
        from:output.from,to:output.to,bridged:curves.bridged,warnings,
        next:expression?'Use readExpression(record).apply(basePose, seconds) in engine/core/expression-bank.js':
          'Check matching shape keys with blender_shot using curves and local time in seconds.'})]
    })
}
