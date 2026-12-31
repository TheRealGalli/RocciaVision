// Advisory routing for one shot. All evidence is supplied by the caller.
// "full" means overlapping calibrated views all the way around. It is not a
// finished model. "rigReady" includes a verified model for this particular move.
export const shotOptions=Object.freeze({
  subject:Object.freeze(['person','animal','creature','rigid','environment','graphics','react']),
  motion:Object.freeze(['still','rigid','performance','body']),
  camera:Object.freeze(['fixed','parallax','orbit','360']),
  mode:Object.freeze(['auto','2d','3d']),
  views:Object.freeze(['none','single','stereo','partial','full'])
})

export function shotPolicy(input) {
  const fail=msg=>{throw new Error('shot policy: '+msg)}
  if(!input||typeof input!=='object'||Array.isArray(input))fail('expected a shot description')
  const {subject,motion='still',camera='fixed',mode='auto',views='none',
    modelReady=false,rigReady=false,recording=false}=input
  for(const [key,value] of Object.entries({subject,motion,camera,mode,views})) {
    if(!shotOptions[key].includes(value))fail(key+' must be one of '+shotOptions[key].join(', '))
  }
  for(const [key,value] of Object.entries({modelReady,rigReady,recording})) {
    if(typeof value!=='boolean')fail(key+' must be true or false')
  }
  const organic=['person','animal','creature'].includes(subject)
  const deform=motion==='performance'||motion==='body'
  const turn=camera==='orbit'||camera==='360'
  const model=modelReady||rigReady
  // Capabilities describe current spatial evidence, independently of whether
  // a drawn sequence or a recorded take can depict the requested motion.
  const capabilities={fullOrbit:model,visibleDepth:model||views!=='none',articulation:rigReady}
  const warnings=[],next=[]
  const result=(status,method,...guides)=>{
    if(['geometry','model','rig'].includes(method)&&status==='ready'){
      guides.unshift('particles')
      next.unshift('Use particles to sample the source into world model. For procedural environments choose a particle world such as fractal.')
    }
    return {status,method,capabilities,warnings,next,guides}
  }

  if(subject==='react'||subject==='graphics') {
    next.push('Check the element at the intended size and camera settings.')
    return subject==='react'?result('ready','react','elements','web'):result('ready','graphics','marks','worlds')
  }

  if(turn&&!model&&views!=='none'&&views!=='full') {
    if(views==='single')warnings.push('One image only shows the facing surfaces. A depth map cannot recover the back.')
    if(views==='stereo')warnings.push('A stereo pair only measures matching visible surfaces. The reverse side remains unknown.')
    if(views==='partial')warnings.push('Only part of the subject has been observed. Check visibility along the entire camera path.')
  }
  // An exact recording can supply the finished shot, but it never creates
  // geometry for an independent camera or a rig for a different action.
  if(organic&&recording&&mode!=='3d'&&(deform||turn)) {
    if(turn)warnings.push('Use the recorded camera path. Changing it needs separate coverage.')
    next.push('Check the exact take against the shot and preserve its timing.')
    return subject==='person'&&deform
      ?result('ready','performance','performance','editing')
      :result('ready','footage','editing')
  }
  if(organic&&turn&&!model&&(mode==='2d'||mode==='auto')) {
    warnings.push('A faithful turn needs verified angles. Plan a 2D sequence of silhouettes and check every intermediate view before extending the shot.')
    next.push('Keep the subject in frame, animate local features, and draw missing angles as interpretations. Test occlusions, silhouette and identity across the cut.')
    if(deform&&!recording)next.push('Use a matching take for a specific performance.')
    return result('limited','drawing','drawing','coherence','performance')
  }
  if(mode==='2d') {
    if(turn)next.push('Draw and review the silhouettes at each angle. Mark invented surfaces as design choices.')
    else next.push('Use pose-specific references and check the moving line pass before shading.')
    if(subject==='person'&&motion==='performance'&&!recording)
      warnings.push('An exact personal performance needs the corresponding take. A drawing is an interpretation.')
    return result('ready','drawing','drawing','coherence')
  }

  if(model) {
    if((organic||motion==='body')&&deform&&!rigReady) {
      warnings.push('The model supports a camera move. Expressions and joint motion need controls for this action.')
      next.push('Verify a compatible rig in the target renderer or use a drawn sequence.')
      return result(mode==='3d'?'needs_input':'limited',mode==='3d'?'rig':'drawing','models','drawing','face')
    }
    next.push(turn?'Check the silhouette and hidden surfaces throughout the turn.':'Inspect the model in the target renderer.')
    if(deform&&rigReady)next.push('Test the extreme poses and contacts before rendering the full take.')
    return deform&&rigReady?result('ready','rig','models','face'):result('ready','model','models')
  }

  if(camera==='parallax'&&views!=='none'&&!deform) {
    warnings.push(views==='stereo'
      ?'Use a rectified stereo pair and leave unmatched regions empty.'
      :'Monocular depth is relative. Keep moves small enough to hide gaps.')
    next.push('Check the silhouette and disocclusions at both endpoints.')
    return result(mode==='3d'?'limited':'ready','depth_points','volume','photo')
  }

  if(organic&&mode!=='3d'&&!turn) {
    if(subject==='person'&&motion==='performance') {
      next.push('Obtain the exact passage for the performance. For a stylized character, choose a drawn interpretation explicitly.')
      return result('needs_input','performance','performance','drawing')
    }
    next.push('Stage the poses in 2D and inspect a moving line pass before shading.')
    return result('ready','drawing','drawing','coherence')
  }

  if((turn||mode==='3d')&&views==='full') {
    warnings.push('Calibrated views still need registration, reconstruction and a held-out camera check.')
    next.push('Build or import the volume and validate the angles against the source.')
    if(organic&&deform) {
      next.push('Prepare and test the rig for this motion after the volume is verified.')
      return result('needs_input','multiview','volume','models','drawing')
    }
    return result('limited','multiview','volume','models')
  }
  if(organic) {
    if(!turn)warnings.push(deform
      ?'This 3D motion needs a character rig tested for the requested action.'
      :'A 3D character needs verified geometry for the requested view.')
    if(deform)next.push('Provide a verified 3D character with controls for the requested motion.')
    else next.push('Provide a verified model or overlapping calibrated views of the required surfaces.')
    next.push('For a drawn interpretation, plan each angle and label new details as design choices.')
    return result('needs_input',deform?'rig':'model','volume','drawing','models')
  }

  // Authored solids and environments can be designed from dimensions or
  // from scratch. Only a claim of measured hidden shape needs more evidence.
  const inferred=turn&&views!=='none'
  if(inferred)next.push('Use dimensions or additional views for the hidden geometry. Label any guessed surfaces.')
  else next.push('Build the scene and inspect the planned camera path.')
  return result(inferred?'limited':'ready','geometry','scene','models','volume')
}

// Concrete warnings also reach callers that skip shot_check. Never guess a
// subject from a project name. Preserve loading of previously authored works.
export function clipWarnings(d){
 const warnings=[]
 const flat=flatSources(d)
 if(flat.length)warnings.push(flat.join(', ')+' uses flat 3D pictures. Use particles and world model for point motion.')
 if(d?.bust!=null)warnings.push('Legacy bust preview. Side, back, body and contacts are invented. For a character videoclip use a drawn performance or a camera-verified asset.')
 for(const [i,a] of (Array.isArray(d?.acts)?d.acts:[]).entries()){
  const layers=Array.isArray(a.world)?a.world:[{name:a.world,set:a.set}]
  if(layers.some(l=>l?.name==='model'&&l.set?.face!==undefined))
   warnings.push('Act '+i+' uses a synthetic face on a model. Check the rig, mouth and silhouette before a long render.')
  if(layers.some(l=>(l?.name||l)==='avatar')&&[a.camera?.turn,a.camera?.tilt,a.set?.turn,a.set?.tilt].some(v=>typeof v==='string'||typeof v==='object'&&v!==null||Math.abs(v)>8))
   warnings.push('Act '+i+' uses a frontal avatar. Camera rotation moves the plane. Review separate drawn angles for a turn.')
 }
 return warnings.length?{shotWarnings:warnings}:{}
}

// A picture of a mesh has lost its positions, normals and part IDs.
// Keep old projects playable. New MCP writes require an intentional choice.
export function flatSources(d){
 if(!d?.acts)return []
 const flat=Object.entries(d.pictures||{}).filter(([,v])=>v?.scene!==undefined||
    (typeof v==='string'&&/\.(glb|obj|rvp|json)$/i.test(v))).map(([k])=>'pictures.'+k)
 if(d.photo?.scene!==undefined)flat.push('photo.scene')
 return flat
}
export function checkParticleRoute(d,allowFlat3D=false){
 const flat=flatSources(d)
 if(flat.length&&!allowFlat3D)throw Error(flat.join(', ')+' would flatten 3D into an image. Use particles or {"world":"model","set":{"scene":"assets/name.rvp"}}. For an intentional flat reference use allowFlat3D:true.')
}
