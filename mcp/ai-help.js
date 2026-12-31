// Browse the registered tools without executing them or maintaining a second catalogue.
const branches=s=>s.oneOf||s.anyOf||[]
function typeOf(s){
 if(s.items){
  const item=typeOf(s.items)
  return item.includes('|')?'('+item+')[]':item+'[]'
 }
 if(s.type)return [s.type].flat().join('|')
 if(branches(s).length)return branches(s).map(typeOf).join('|')
 return 'any'
}

// A single level at a time. Preserve constraints and descriptions at the requested
// level. Keep alternative object shapes separate, including their required keys.
function summary(s){
 const {properties,items,oneOf,anyOf,...rest}=s
 if(properties)rest.fields=Object.fromEntries(Object.entries(properties).map(([k,v])=>[k,typeOf(v)]))
 if(items)rest.items=typeOf(items)
 if(oneOf)rest.oneOf=oneOf.map(summary)
 if(anyOf)rest.anyOf=anyOf.map(summary)
 return rest
}

// Keep links to the original nodes. An identical path may occur in multiple
// branches, so never silently choose one of several different definitions.
function paths(schema){
 const nodes=new Map()
 function visit(s,path){
  if(path){
   if(!nodes.has(path))nodes.set(path,[])
   nodes.get(path).push(s)
  }
  function children(v){
   if(v.items)visit(v.items,path+'[]')
   for(const [k,child] of Object.entries(v.properties||{}))visit(child,path?path+'.'+k:k)
   for(const branch of branches(v))children(branch)
  }
  children(s)
 }
 visit(schema,'')
 return nodes
}

// Open objects use pointers to their documentation. Keep these notes out of
// the registered JSON Schema. A declared field always overrides a note.
function fieldIndex(tool,design){
 const index=paths(tool.inputSchema)
 const hint=(field,topic,section,description)=>{
  if(!index.has(field))index.set(field,[{declared:false,guide:{topic,section},description}])
 }
 const cuts=field=>hint(field,'granular','Tagli non uniformi',
  'Use cuts instead of grid. Three XYZ lists of strictly increasing fractions between 0 and 1 (exclusive), measured from each negative face. Example [[0.2,0.65],[],[0.5]] gives 6 cells. Total 2–32 cells.')
 if(tool.name==='particles'&&index.has('partition')){
  cuts('partition.cuts')
  hint('partition.rigid','granular','Dividere un modello esistente',
   'In particles use project, new name and partition with only file, part and rigid. Reuse the full particle_catalog input /rigid including design and fracture via {"path":"/partition/rigid","from":"R","input":true,"at":"/rigid"}. Check with validateOnly:true. Execution writes a copy.')
 }
 if(tool.name==='design_3d'){
  if(index.has('motionCheck'))hint('motionCheck.sweep','ai',sweepGuide.section,
   'Use motionCheck.sweep:true for pairs of spheres or boxes in translation at fixed orientation (explode or linear joints driven by p or 1-p). Read /motionCheck/sweep separately from sampledClear. minimum gives a, b, first p and signed gap. Positive box–box gaps are Euclidean distances. Check unresolved. Only clear confirms clearance.')
  if(index.has('motionCheck'))hint('motionCheck.witness','ai','Punti del gioco minimo',
   'Set motionCheck.witness:true alongside sweep:true. Read /motionCheck/sweep/witness at minimum.p. pointA and pointB are assembly coordinates, localA and localB use part frames, partA and partB are IDs. normal separates B from A. pointB - pointA = gap × normal. One representative pair or null if unavailable.')
  if(index.has('motionCheck'))hint('motionCheck.insertion','ai','Inserire un perno nella boccola',
   'Use motionCheck.insertion:0 for the first expanded check when it is a bore with fit and parallel axes. Omit pairs to use that pair. Use explode or linear joints driven by p or 1-p. Read /motionCheck/insertion for status, radial minimum and maximum, and peakOverlap (best guaranteed engagement). Check separately from pass and sampledClear.')
  if(index.has('tune'))hint('tune.check','ai','Trovare la quota per un gioco continuo',
   'Use a zero-based check index, "insertion" for minimum radial clearance with fit, or "sweep" for continuous clearance. For "sweep" require motionCheck.sweep:true, all pairs supported, linear joints or fixed-order explode.steps (no auto). Bracket target >= 0 in range. Read /tune/value, /tune/reached and /motionCheck/sweep/minimum/gap.')
  if(index.has('design.checks[]')){
   const fit='design.checks[].fit',section='Verificare il gioco foro-perno'
   hint(fit,'ai',section,
    'For bore with parallel axes, a is shaft and b is sleeve. shaft and hole are signed diameter deviations [low,high]. radial and axial add symmetric position uncertainty. Use fit.thermal for temperature changes. With detail model, /checks/0/fit gives diametral, radial and overlap ranges. nominal includes eccentricity, value is worst radial clearance.')
   for(const name of ['shaft','hole'])hint(fit+'.'+name,'ai',section,
    'Signed [low,high] deviations on the '+name+' diameter in design units. Default [0,0].')
   hint(fit+'.radial','ai',section,'Extra radial positioning uncertainty, default 0. Check min and max against both ends of the radial clearance range.')
   hint(fit+'.axial','ai',section,'Extra axial positioning uncertainty, default 0. Guaranteed overlap must stay positive.')
   hint(fit+'.minOverlap','ai',section,'Minimum required axial overlap, default 0. Compare with the lower bound of fit.overlap.')
   const temperature='Gioco termico fra foro e perno'
   hint(fit+'.thermal','ai',temperature,
    'For bore fit supply deltaK:[low,high] shared by both parts, shaftPPM and holePPM in ppm/K. Scale diameters after deviations. Read /checks/0/fit/radial and fit.thermal.criticalK for the two extremes. reference is the diametral range at zero change. Insertion minimum and maximum include deltaK. radialWindowK clips deltaK to radial limits only.')
   hint(fit+'.thermal.deltaK','ai',temperature,'Required pair of temperature changes in K, low to high. Both parts see the same change. A tie uses the lower delta. Both diameter factors must stay positive.')
   for(const name of ['shaft','hole'])hint(fit+'.thermal.'+name+'PPM','ai',temperature,
    'Required linear expansion coefficient of the '+name+' in ppm/K. Applied to the diameter after signed deviations.')
  }
  if(index.has('bom')){
   hint('bom.revision','design-3d','Distinta tecnica per gruppi',
    'Optional check on resolved part and group IDs. While bom.nextOffset is not null, send it as bom.offset with the same bom.revision. If stale, restart at offset 0 without revision and refresh IDs. Unresolved layouts have no revision.')
   const section='Distinta per fase'
   hint('bom.stages','ai',section,
    'With explode.steps use bom:{stages:true}. Read /bom/stages/rows/0/items via vision_get for the first executed step. group is a BOM group ID even outside the page, ids are particle IDs. step is chronological, index is original. See fixed for unmoved parts and status for the path.')
   hint('bom.stages.revision','ai',section,
    'Use bom.stages:{revision:...} with the previous /bom/stages/revision to check the resolved bill and motion plan. Page, detail and loads do not affect it. Use bom.revision for the bill alone.')
  }
  for(const list of ['parts','members'])if(index.has('design.'+list+'[]'))
   hint('design.'+list+'[].density','design-3d','Massa e inerzia',
    'Positive density in kg/m³ or a design formula. Check massProperties and detail full for part mass in kg.')
 }
 if(index.has('rigid')&&['particle_catalog','particle_video'].includes(tool.name)){
  const mechanics='Dalle quote alla caduta',breaking='Rottura e danno'
  const sampling='Correggere una rotazione rapida'
  const series='Serie di velocità iniziali'
  hint('rigid.compare','ai',series,
   'Compare 2–12 signed initial velocities for a mobile body on one world axis (x, y or z). No beat. Use {body:"hammer",axis:"x",values:[12,20,-19],apply:1}. Catalog /compare/rows follows input order. first is the first global impact or null. apply is a zero-based index, default 0. Add compare.si:true for SI columns or compare.workInfo:true for fracture work.')
  hint('rigid.compare.body','ai',series,'ID of the mobile body whose initial velocity changes. The first impact in each row is global and may involve other bodies.')
  hint('rigid.compare.axis','ai',series,'World axis x, y or z. Only this component changes. The other initial velocity components stay unchanged.')
  hint('rigid.compare.values','ai',series,'2–12 signed velocities in input order. Read /compare/rows with columns /value, /first/time, /first/impulse, /peak, /breaks and /detachedAt.')
  hint('rigid.compare.apply','ai',series,
   'Zero-based index into rigid.compare.values, default 0. Edit /rigid/compare/apply via base to select the normal result, poses and source. Inspect /compare/apply and /events/0/time.')
  hint('rigid.compare.workInfo','ai','Bilanci per velocità',
   'Requires rigid.fracture. Edit /rigid/compare/workInfo to true via base. Read /compare/rows with columns /value, /workInfo/absorbed and /workInfo/dissipated. Duplicates keep their rows. SI in J with design or both exchange scales, otherwise solver units. Independent rigid.workInfo covers only the selected launch.')
  hint('rigid.compare.si','ai','Velocità e impulsi in SI',
   'Set compare.si:true with rigid.design or explicit metresPerUnit and kilogramsPerUnit in rigid.exchange. Read /compare/rows with /si/valueMps (signed), /si/firstSpeedMps and /si/firstImpulseNs (null without impact), /si/peakJ and /si/remainingJ (null without fracture). Raw fields stay unchanged. workInfo is independent.')
  hint('rigid.fps','ai',sampling,
   'Pose samples/s, 1–480, integer hz/fps. On a half-turn warning pick /sampling. If recommendedFps is present, use catalog base R and edit {"path":"/rigid/fps","from":"R","at":"/sampling/recommendedFps"}. If only reason is given, review the limits first.')
  hint('rigid.hz','ai',sampling,
   'Physics ticks/s, integer 1–10000, default 240. Changing hz can change impacts. Pose rate defaults to hz/ceil(hz/60). Keep hz/fps an integer. Inspect /diagnostics/limitedTicks.')
  hint('rigid.maxSubsteps','ai',sampling,
   'Adaptive substep cap per physics tick, integer 1–512, default 64. If /diagnostics/limitedTicks is positive, raise this cap or hz and compare impacts. /diagnostics/maxSubsteps is the observed peak. For pose sampling use rigid.fps.')
  hint('rigid.linearCCD','granular','Urti rapidi in traslazione',
   'Use rigid.linearCCD:true for sphere–sphere, sphere–box or box–box translation. Tilted boxes need fixed orientation. Rotating boxes stay discrete (skipped). Up to 32 bodies, floor:null, no tracks, springs, planar constraints or delayed release. Shared gravity requires all bodies free from the start. Any fixed:true requires gravity:[0,0,0]. Read /events/0/time and /diagnostics/linearCCD for splits (4 extra per tick max), skipped and exhausted.')
  hint('rigid.substepFrame','granular','Geometria e movimento',
   'Default "world". "relative" ignores common drift when choosing substeps. Requires floor:null and free 3D bodies released at zero. No fixed bodies, tracks or planar motion. Inspect diagnostics.maxSubsteps and limitedTicks.')
  hint('rigid.eventLimit','granular',mechanics,'Keep 0–256 impacts (default 8). Use 1 for the first contact. In catalog pick /events/0/time and /events/0/impulse. With 0 the list is empty. Counts, breaks and fracture work remain available. Check /diagnostics/impacts if missing.')
  hint('rigid.workInfo','ai','Bilancio del lavoro di frattura',
   'Requires rigid.fracture. Edit /rigid/workInfo to true via base. Read /workInfo even with eventLimit:0. normal = limited + available. available = absorbed + separation + dissipated. skipped is included in dissipated. SI in J with design or both exchange scales, otherwise solver units. For all launches see rigid.compare.workInfo.')
  hint('rigid.motionInfo','granular','Riprodurre il movimento in un altro programma',
   'Set rigid.motionInfo:true. Catalog /motionInfo/tracks lists part IDs per rigidMotion v2 track from index 0. Identical curves can share a track across groups. still lists untracked IDs. poses counts stored samples, expandedPoses counts them per moving part, clocks counts irregular time lists.')
  const groupInfo='Leggere la massa dei gruppi'
  hint('rigid.groupInfo','ai',groupInfo,
   'With fracture.mode "groups" use true for final state or {after:N} after N splits (0 initially). Add geometry:true inside groupInfo for size, localCenter and inertia. Pick /groupInfo/unit and /groupInfo/groups for parts, mass and remaining work. SI (kg, m², J) with design or both exchange scales, otherwise solver units.')
  hint('rigid.groupInfo.after','ai',groupInfo,
   'Integer 0–31, at most the observed number of splits. Use 0 for initial state, 1 for the first split. For the final state set rigid.groupInfo:true. Each group counts joined faces only. /groupInfo/opened counts separated faces once.')
  hint('rigid.properties','granular',mechanics,'Dynamic settings by part name. Choose either design density or an explicit mass per part.')
  hint('rigid.fracture','granular',breaking,'Choose a movable box by body name, either grid [x,y,z] or cuts, and exactly one of energy, energyPerArea or planeEnergyPerArea. Per-plane thresholds require bonds.radius. For the energy balance see rigid.workInfo.')
  cuts('rigid.fracture.cuts')
  hint('rigid.fracture.mode','granular','Distacco di gruppi',
   'Use "groups" with positive bonds.radius and cuts on one local axis. One physical split by default. See progressive for later splits. In catalog pick /breaks/0/groups, /events, /damage/bonds/components. Default "all" allows multiple axes.')
  hint('rigid.fracture.progressive','granular','Distacco di gruppi',
   'Optional boolean, default false. Requires mode "groups", accumulate:true, positive bonds.radius and cuts on one local axis. For a second split pick /breaks/1/tick and /breaks/1/groups. From this split sourceParts lists the parent IDs.')
  hint('rigid.fracture.accumulate','granular',breaking,
   'Optional boolean, default false. Carry damage across impacts. Required for progressive:true. Accumulation alone does not enable later splits.')
  hint('rigid.fracture.energy','granular',breaking,'Fixed positive threshold. Omit energyPerArea and planeEnergyPerArea. With rigid.design use joules.')
  hint('rigid.fracture.energyPerArea','granular',breaking,'Uniform positive threshold per unit of cut area. Omit energy and planeEnergyPerArea. With rigid.design use J/m². Inspect damage.area and damage.threshold.')
  hint('rigid.fracture.planeEnergyPerArea','ai','Resistenza per piano di taglio',
   'Use instead of energy or energyPerArea. Requires positive bonds.radius. Supply three local XYZ lists of positive values in cuts order or grid[k] - 1 per axis. Solver units, J/m² with rigid.design. Use bonds.detail:"planes" for /damage/bonds/planes alone, true for faces and groups too. Edit /rigid/fracture/planeEnergyPerArea/0/0 for the first X plane.')
  const bonds='Danno fra celle'
  hint('rigid.fracture.bonds','granular',bonds,
   'Required for planeEnergyPerArea, optional otherwise. Positive radius in solver units. detail:true adds faces and groups. distributed:true shares work across contact points. Does not change release or simulation in default mode at a fixed total threshold. With mode "groups" the first exhausted interface can split the block.')
  hint('rigid.fracture.bonds.radius','granular',bonds,'Required positive radius in solver units when bonds is enabled.')
  hint('rigid.fracture.bonds.distributed','ai','Danno distribuito su più punti',
   'Optional boolean, default false. With positive bonds.radius set distributed:true to share capped work by normal work at each contact point. One impact remains one event. Only then read /damage/bonds/distribution for hits, points, multiPointHits, maxPoints and fallbackHits. Use detail:true to compare faces.')
  hint('rigid.fracture.bonds.detail','granular',bonds,
   'Optional boolean (default false) or "planes" with planeEnergyPerArea. true adds faces and groups even with eventLimit:0. Read /damage/bonds/faces with /a, /b, /capacity, /absorbed. Remaining work per face is capacity - absorbed. With per-plane thresholds, true adds faces[].plane. "planes" keeps /damage/bonds/planes without faces or groups and reuses the simulation.')
  const reduce='Ridurre i campioni delle pose',wet='Impronta di un urto su un corpo in moto'
  hint('rigid.reduce','granular',reduce,'Require positionTolerance in scaled model units and angleTolerance in radians (0–π). Optional shared maxChecks (0–160000). Compare reduction.beforePoses with poses.')
  hint('rigid.reduce.positionTolerance','granular',reduce,'Required non-negative distance in model units after scaling. Also specify angleTolerance.')
  hint('rigid.reduce.angleTolerance','granular',reduce,'Required angle in radians from 0 to π inclusive. Also specify positionTolerance.')
  hint('rigid.reduce.maxChecks','granular',reduce,'Optional integer 0–160000, default 160000, shared across tracks. Inspect reduction.checks and reduction.budgetSkipped.')
  hint('rigid.contactWet','granular',wet,'Mark one impact on a visible body. Specify body, positive radius and depth in solver units. event is zero-based, default 0. Inspect contact.contactWet.')
  hint('rigid.contactWet.body','granular',wet,'Required visible body involved in the selected impact. Exclude the implicit floor.')
  hint('rigid.contactWet.event','granular',wet,'Zero-based index in events, default 0. Increase rigid.eventLimit to keep later impacts.')
  for(const field of ['radius','depth'])hint('rigid.contactWet.'+field,'granular',wet,
   'Required positive '+field+' in solver units (metres with rigid.design).')
  if(design)for(const [field,nodes] of design){
   if(field!=='design'&&!field.startsWith('design.'))continue
   const path='rigid.'+field
   if(index.has(path))continue
   // Only link nodes. Never make a separate schema for the embedded design.
   index.set(path,nodes)
  }
 }
 return index
}

function lookup(index,field){
 const choices=index.get(field)
 if(choices){
  const [first,...others]=choices
  if(others.every(s=>JSON.stringify(s)===JSON.stringify(first)))return first
  throw Error('Multiple variants of '+field+'. Inspect the parent with full:true.')
 }
 // Report the closest declared level, including the missing [] in shots.motion.
 const keys=[...index.keys()]
 const parent=keys.findLast(k=>field.startsWith(k+'.')||field.startsWith(k+'['))||''
 const prefix=parent?parent+'.':''
 const fields=keys.filter(k=>k===parent+'[]'||k.startsWith(prefix)&&!/[.\[]/.test(k.slice(prefix.length)))
 throw Error('Unknown field '+field+'. '+(fields.length?'Try '+fields.slice(0,24).join(', '):
  'No subfields declared. Read '+(parent||'the tool')+' with full:true.'))
}

// Match term prefixes, including camelCase segments (rain should not match terrain).
const normalize=s=>s.toLowerCase().replace(/[_\s-]+/g,' ')
// Route result names and mode values to real input options, never to
// fictitious fields in the schema. Scoped terms keep other tools searchable.
const explodeGuide={topic:'ai',section:'Misurare un esploso'}
const axialGuide={topic:'ai',section:'Scatola attraverso un tubo'}
const axialTerms=new Set(['scatola cilindro','scatola e cilindro','scatola contro cilindro','scatola e tubo',
 'scatola tubo','scatola contro tubo','scatola nel tubo','scatola attraverso un tubo','scatola e cilindro cavo',
 'scatola e cilindro pieno','percorso scatola cilindro','pareti del tubo','box cylinder','box and cylinder',
 'box vs cylinder','axial box cylinder','box cylinder path','box tube','box vs tube','box and tube',
 'box through tube','box through a tube','box and hollow cylinder','box and solid cylinder','tube walls'])
const sweepGuide={topic:'ai',section:'Gioco minimo lungo il percorso'}
const boxClearanceTerms=new Set(['gioco fra scatole','gioco tra scatole','scatola scatola','gioco euclideo','distanza euclidea',
 'distanza fra scatole','distanza tra scatole','box clearance','box box clearance','euclidean clearance','euclidean distance'])
const stagesGuide={topic:'ai',section:"Cambiare l'ordine di smontaggio"}
const autoGuide={topic:'ai',section:'Ordine automatico di smontaggio'}
const assembleGuide={topic:'ai',section:'Montare da un esploso'}
const loadsGuide={topic:'ai',section:'Carichi per fase'}
const loadTerms=new Set(['carichi per fase','carichi di montaggio','peso per fase','fase più pesante','energia potenziale',
 'stage loads','assembly loads','heaviest step','potential energy','heavieststep','deltapotentialj'])
const assembleTerms=new Set(['montaggio','montare da un esploso','riassemblaggio','ordine di montaggio','montaggio automatico',
 'sequenza di montaggio','assemble','reassembly','assembly order','automatic assembly','assembly sequence','assemblyorder'])
const autoTerms=new Set(['ordine automatico','ordine automatico di smontaggio','smontaggio automatico','grafo di precedenze',
 'automatic order','automatic disassembly','precedence graph','explode.order auto','explode.order:"auto"','order:"auto"'])
const bendingGuide={topic:'ai',section:'Confrontare massa e freccia'}
const forceGuide={topic:'ai',section:'Limite della forza puntuale'}
const materialLimit='bending.variants[].stressLimitMPa'
const compareGuide={topic:'design-3d',section:'Confrontare sezioni sotto carico'}
const compareTerms=new Set(['compare','confronto sezioni','confrontare sezioni','confrontare sezioni sotto carico',
 'sezione più leggera','trave più leggera','varianti dimensionali','compare sections','lightest section','lightest'])
const workQuery=/^workinfo(?::\s*true|\.(?:unit|mode|eligible|hits|normal|limited|available|skipped|absorbed|separation|dissipated))?$/
function rigidCompareField(q,term,tools){
 // /rigid/compare and /compare share the same report structure. Keep
 // design_3d.compare (boolean apply) distinct from the velocity index.
 const scoped=tools.length===1&&['particle_catalog','particle_video'].includes(tools[0].name)
 const key=term.replace(/^(?:rigid|report)\./,'')
 const column=key.replace(/^compare\.(?:rows(?:\[\])?\.)?/,'')
 if(/^(?:si\.)?(?:valuemps|firstspeedmps|firstimpulsens|peakj|remainingj)$/.test(column))return 'rigid.compare.si'
 if(!/^compare(?:\.|$)/.test(key))return
 if(workQuery.test(column))return 'rigid.compare.workInfo'
 if(/^si(?::\s*true)?$/.test(column))return 'rigid.compare.si'
 if(!scoped&&!/^\/?rigid[./]/.test(q)&&!/^compare\.rows(?:\[\])?\.(?:impacts|first|breaks|detachedat|peak|remaining|limitedticks|skipped|exhausted)(?:\.|$)/.test(key))return
 return /^compare\.(?:body|axis|values|apply)$/.test(key)?'rigid.'+key:'rigid.compare'
}
function compareField(term,tools,indexFor){
 if(term==='gioco sotto carico'||term==='loaded gap'||term==='minloadedgap'||
    /^(?:compare\.)?(?:rows(?:\[\])?\.)?(?:loadedgaplower|displacementboundmm)$/.test(term))
  return 'compare.minLoadedGap'
 if(compareTerms.has(term)||/^compare\.(?:lightest$|rows(?:\[\])?(?:\.|$))/.test(term))return 'compare'
 if(!term.startsWith('compare.'))return
 const tool=tools.find(t=>t.name==='design_3d')
 if(!tool)return
 // Keep the registered spelling, including unit suffixes such as MPa.
 const index=indexFor(tool)
 for(const path of index.keys())if(path.startsWith('compare.')&&normalize(path)===term)return path
}
function compareDescription(field){
 if(field==='compare.minLoadedGap')
  return 'Set minLoadedGap >= 0 in design units. Use compare.check for a beam gap or clearance, or "sweep" with the beam in every pair. Read /compare/rows with /loadedGapLower, /displacementBoundMm and /status. A missing, nonpositive or insufficient lower bound means unresolved. It cannot prove a collision.'
 if(field==='compare.check')
  return 'Select a zero-based check index or "sweep" with motionCheck.sweep:true and fixed-order linear translation. Read /compare/rows with /value, /checkValue and /status. All design checks and requested audit still apply.'
 return 'Use bending with one material and beam density. Compare 1–12 distinct values of one param without tune. Set maxMassKg, maxDeflectionMm, maxStressMPa or minLoadedGap. Inspect /compare/rows for status and failed. /compare/lightest is the lightest eligible parameter value or null. apply:true updates /source/design/params.'
}
const deformGuide={topic:'ai',section:'Dalla trave alla posa deformata'}
const bendingTerms=new Map([
 [materialLimit,['stresslimitmpa','limite di tensione per materiale','material stress limit']],
 ['bending.forceLimit',['limite della forza puntuale','limite di forza','forza limite','forza massima','forza puntuale massima',
  'carico puntuale massimo','margine di forza','margine di carico','force limit','point load limit','maximum point load',
  'maximum point force','force margin','load margin','distributedoverlimit','marginn','bystressn','bydeflectionn']],
 ['bending.deform',['deform','deformedsource','deformed source','deformed pose','posa deformata','trave deformata','deformata','deformazione elastica']],
 ['bending',['flessione','flessione trave','flessione di una trave','freccia','freccia massima','beam bending','deflection','maxdeflectionmm']],
 ['bending.variants',['varianti materiali','confronto materiali','confronto tra materiali','confronto fra materiali','confrontare materiali','material comparison','compare materials','material variants','variants']],
 ['bending.selfWeight',['peso proprio','self weight','selfweight']],
 ['bending.uniformNPerM',['carico uniforme','carico distribuito','uniform load','uniformnperm']],
 ['bending.youngGPa',['modulo di young','younggpa']]
].flatMap(([field,terms])=>[...terms,normalize(field)].map(term=>[term,field])))
function bendingField(term){
 // The calculated force limit on a variant comes from the shared option.
 if(/^(?:bending\.(?:variants\[\]\.)?)?forcelimit(?:\.(?:status|forcen|marginn|bystressn|bydeflectionn|governing))?$/.test(term))
  return 'bending.forceLimit'
 if(/^(?:bending\.)?forcelimit\.maxstressmpa$/.test(term))return 'bending.forceLimit.maxStressMPa'
 if(/^(?:bending\.)?forcelimit\.maxdeflectionmm$/.test(term))return 'bending.forceLimit.maxDeflectionMm'
 const output=/^bending(\.variants\[\])?\.(masskg|selfweightn|totaluniformnperm|totalforcen|maxmomentnm|maxstressmpa|maxdeflectionmm)$/.exec(term)
 if(output)return output[1]?'bending.variants':'bending'
 return bendingTerms.get(term)
}
const explodeTerms=new Set(['esploso','vista esplosa','esploso di montaggio','esploso 3d','exploded view',
 'exploded assembly','assembly explosion','explode','explode.groupcount','explode.movingcount',
 'explode.groups[].parts','explode.groups[].shift','explode.unit','explode.path','explode.path.status'])
function explodeField(term){
 if(explodeTerms.has(term))return 'explode'
 if(loadTerms.has(term)||/^explode\.(?:loads(?::\s*true)?|steps\[\]\.load)(?:\.|$)/.test(term))return 'explode.loads'
 if(assembleTerms.has(term)||/^explode\.(?:assemble(?::\s*true)?|assemblyorder(?:\.\d+|\[\])?)$/.test(term)||
  /^explode\.steps\[\]\.(?:ids|centers)(?:\[\]|\.|$)/.test(term))return 'explode.assemble'
 if(['ordine di smontaggio','ordine di estrazione','sequenza di smontaggio','disassembly order','explode.order'].includes(term))return 'explode.order'
 if(['esploso a fasi','smontaggio a fasi','esploso sequenziale','staged explosion','staged exploded view',
  'staged disassembly','explode.path.first.step'].includes(term))return 'explode.steps'
 if(/^explode\.steps\[\]\.(parts|axis|travel)$/.test(term))return term
 if(/^explode\.steps(?:\[\]|\.|$)/.test(term))return 'explode.steps'
 return /^explode\.(axis|gap|fixed|groups)$/.test(term)?term:null
}
const staged=path=>path==='explode.order'||path.startsWith('explode.steps')
function explodeSection(path){
 if(path==='explode.assemble')return assembleGuide
 if(path==='explode.loads')return loadsGuide
 return staged(path)?stagesGuide:explodeGuide
}
const relatedTerms=new Map([
 ['tune.check',['tune sweep','tune clearance','tune continuous clearance','quota automatica','quota per il gioco',
  'trovare la quota','regolare il gioco','dimensionamento inverso','gioco obiettivo']],
 ['motionCheck.sweep',['gioco continuo','gioco minimo continuo','gioco minimo lungo il percorso','distanza minima continua',
  'controllo continuo','sfera scatola','continuous clearance','minimum clearance','sphere box','sampledclear']],
 ['motionCheck.witness',['punti del gioco minimo','punti più vicini','normale di separazione',
  'closest points','witness points','separation normal']],
 ['motionCheck.insertion',['inserimento','inserimento perno','inserimento foro perno','inserire un perno nella boccola',
  'ingaggio garantito','bore insertion','shaft insertion','pin insertion','peakoverlap','nominalminimum',
  'insufficientoverlap','nooverlap']],
 ['rigid.fps',['fps','mezzo giro','mezzo giro per campione','rotazione rapida','campionamento','half a turn','half a turn per sample',
  'rotation may exceed half a turn per sample','fps must divide hz and be in 1..480','recommendedfps','peakradpersec']],
 ['rigid.hz',['hz','frequenza fisica']],
 ['rigid.compare',['serie di velocità iniziali','confrontare velocità','confronto velocità','velocità di impatto',
  'velocity sweep','compare velocities','compare speeds','impact speeds']],
 ['rigid.compare.si',['velocità e impulsi in si','velocità in si','impulso in si','confronto in si','compare in si',
  'si velocities','si impulse','si units','unità si']],
 ['rigid.compare.workInfo',['bilanci per velocità','bilancio per velocità','energia per velocità','bilancio per lancio',
  'bilanci per lancio','confronto energetico','confrontare i bilanci','energy by speed','work by speed',
  'energy per launch','compare energy','compare work']],
 ['rigid.linearCCD',['ccd','linear ccd','urto mancato','urti rapidi','urti rapidi in traslazione','sfera veloce',
  'urto tra scatole','urto fra scatole','scatole in traslazione','scatole inclinate','scatole veloci',
  'box box','box box ccd','box box collision','tunneling','fast impacts','continuous collision detection']],
 ['rigid.maxSubsteps',['maxsubsteps','limitedticks','diagnostics.limitedticks','diagnostics.maxsubsteps','limite dei sottopassi',
  'substep limit reached']],
 ['bom.revision',['bom.nextoffset','bom revision']],
 ['bom.stages',['distinta per fase','distinta per fasi','distinta di montaggio','distinta di smontaggio',
  'parti per fase','stage bom','bom by stage','assembly bom','parts by stage','bill of materials by stage']],
 ['bom.stages.revision',['revisione delle fasi','revisione del piano','stage revision','assembly plan revision']],
 ['design.checks[].fit',['foro perno','gioco foro perno','tolleranze foro perno','gioco radiale','gioco diametrale',
  'bore','bore fit','shaft fit','shaft and hole','bore tolerances','radial clearance','diametral clearance',
  'checks[].fit','checks[].fit.diametral','checks[].fit.radial','checks[].fit.overlap']],
 ['design.checks[].fit.thermal',['gioco termico','gioco termico fra foro e perno','dilatazione termica','gioco a caldo',
  'gioco a freddo','gioco e temperatura','thermal fit','thermal clearance','thermal expansion','criticalk','radialwindowk','intervallo termico']],
 ['rigid.substepFrame',['relative','substep frame','sottopassi']],
 ['rigid.motionInfo',['tracce condivise','traiettorie condivise','shared tracks','rigidmotion','rigid motion','motion compact','expandedposes']],
 ['rigid.workInfo',['bilancio del lavoro','bilancio del lavoro di frattura','bilancio di frattura','bilancio energetico',
  'lavoro normale','lavoro disponibile','energia dissipata','energia di separazione','fracture work','work balance',
  'energy balance','energy budget','dissipated energy','separation energy']],
 ['rigid.groupInfo',['gruppi finali','massa dei gruppi','masse dei gruppi','massa per gruppo','danno per gruppo',
  'lavoro residuo per gruppo','inerzia dei gruppi','group inertia','group mass','group residual','remaining work per group','final groups']],
 ['rigid.fracture.mode',['groups','rigid groups','fracture groups','distacco di gruppi','breaks[].groups','breaks.groups','partial']],
 ['rigid.fracture.progressive',['secondo distacco','second split','progressive fracture','sourceparts','breaks[].sourceparts','exchange.breaks[].sourceparts']],
 ['rigid.eventLimit',['events','rigid events','urti','primo urto','first impact','events[].time','events[].impulse']],
 ['rigid.fracture.bonds',['components','damage.bonds.components','componenti']],
 ['rigid.fracture.bonds.distributed',['danno distribuito','danno distribuito su più punti','urto su più punti','contatto multiplo',
  'ripartizione del lavoro','distributed damage','multi point impact','multipoint impact','multipointhits','fallbackhits']],
 ['rigid.fracture.planeEnergyPerArea',['resistenza per piano','resistenza per piano di taglio','soglie per piano',
  'energia per piano','piani di taglio','plane energy','per plane energy','plane thresholds','fracture planes']],
 ['rigid.fracture.bonds.detail',['damage.bonds.groups','damage.bonds.faces','faces','legami danneggiati','lavoro residuo',
  'solo piani','planes only','detail:"planes"','bonds.detail:"planes"','rigid.fracture.bonds.detail:"planes"']]
].flatMap(([field,terms])=>terms.map(term=>[term,field])))
function search(tools,query,indexFor){
 const q=normalize(query.replace(/\[\d+\]/g,'[]'))
 // Preserve the occurrence number here. The first break can be classical.
 const later=/^(?:\/(?:rigid\/)?breaks\/[1-9]\d*(?:\/|$)|(?:rigid\.)?breaks\[[1-9]\d*\](?:\.|$))/i.test(query)
 const term=q.startsWith('/')?q.replace(/^\/(rigid\/)?/,'').replace(/\/\d+(?=\/)/g,'[]').replaceAll('/','.'):q
 const contributors=/^(?:(?:rigid\.)?(?:exchange\.)?breaks(?:\[\])?\.)?contributors(?:\[\]\.(?:body|on|energyj?))?$/.test(term)||
  term==='urti simultanei'||term==='urti simultanei sulla stessa parte'
 const motion=/^(?:rigid\.)?motioninfo(?:\.|$)/.test(term)
 // The first sentence identifies a warning even if the remedy changes.
 const lookup=term.trim().split(/\.(?:\s|$)/,1)[0]
 const sampling=/^(?:(?:report|rigid)\.)?sampling(?:\.(?:recommendedfps|peakradpersec|poses|reason))?$/.test(lookup)
 const assembly=lookup.replace(/^design 3d\./,'')
 const fitInput=assembly.replace(/^bore\.fit\b/,'design.checks[].fit')
 const bending=bendingField(assembly)
 const speedField=rigidCompareField(q,lookup,tools)
 const compare=speedField?undefined:compareField(assembly,tools,indexFor)
 const autoOrder=autoTerms.has(assembly)||/^explode\.ordering(?:\.|$)/.test(assembly)||
  (assembly==='auto'&&tools.length===1&&tools[0].name==='design_3d')
 const windowQuery=/^explode\.path\.first(?:\.(?:enter|exit))?$/.test(assembly)
 const axialQuery=axialTerms.has(assembly)||
  /^(?:(?:explode\.(?:steps\[\]\.)?)?path\.)?first\.intervals(?:\[\]|\.\d+)*$/.test(assembly)
 const explode=windowQuery||axialQuery?'explode':autoOrder?'explode.order':explodeField(assembly)
 let related=speedField??relatedTerms.get(lookup)
 const boxClearance=boxClearanceTerms.has(assembly)||
  (tools.length===1&&tools[0].name==='design_3d'&&['scatole in traslazione','box box'].includes(assembly))
 const tuneInsertion=/^tune\.check:\s*"?insertion"?$/.test(assembly)||
  ['tune insertion','tune bore insertion','regolare il gioco di inserimento','quota di inserimento'].includes(assembly)
 if(tuneInsertion||/^tune\.(?:check(?::\s*"?sweep"?)?|value|reached)$/.test(assembly))related='tune.check'
 else if(assembly==='bom.stages.revision')related='bom.stages.revision'
 else if(/^bom\.stages(?::\s*true|\.(?:direction|status|fixed|rows)(?:\[\]|\.|$).*)?$/.test(assembly))related='bom.stages'
 else if(/^(?:(?:checks|measurements)\[\]\.)?(?:fit\.)?thermal(?:\.(?:criticalk|reference|radialwindowk)(?:\[\]|\.\d+)?)?$/.test(assembly)||
         /^(?:motioncheck\.)?insertion\.(?:(?:minimum|maximum)\.deltak|radialwindowk(?:\[\]|\.\d+)?)$/.test(assembly))
  related='design.checks[].fit.thermal'
 else if(/^(?:motioncheck\.)?insertion(?:\.|: ?\d+$|$)/.test(assembly))related='motionCheck.insertion'
 else if(/^(?:motioncheck\.)?(?:sweep\.)?witness(?:\.|:true$|$)/.test(assembly))related='motionCheck.witness'
 else if(boxClearance||/^motioncheck\.sweep(?:\.|:true$|$)/.test(assembly))related='motionCheck.sweep'
 else if(sampling)related='rigid.fps'
 else if(/^(?:rigid\.)?(?:diagnostics\.)?linearccd(?:\.(?:splits|skipped|exhausted)|:true)?$/.test(lookup))
  related='rigid.linearCCD'
 else if(motion)related='rigid.motionInfo'
 else if(workQuery.test(term.replace(/^(?:report|rigid)\./,'')))
  related='rigid.workInfo'
 else if(/^(?:rigid\.)?(?:(?:fracture\.)?(?:bonds\.)?distributed(?::\s*true)?|(?:damage\.)?bonds\.distribution(?:\.(?:hits|points|multipointhits|maxpoints|fallbackhits))?)$/.test(term))
  related='rigid.fracture.bonds.distributed'
 else if(/^(?:rigid\.)?(?:(?:fracture\.|damage\.)?planeenergyperarea|damage\.bonds\.(?:planes|faces(?:\[\])?\.plane))(?:\[\]|\.|$)/.test(term))
  related='rigid.fracture.planeEnergyPerArea'
 else if(/^(?:(?:report|rigid)\.)?groupinfo(?:\.|$)/.test(term))
  related=term.endsWith('.after')?'rigid.groupInfo.after':'rigid.groupInfo'
 else if(later||contributors)related='rigid.fracture.progressive'
 const matches=(s='')=>(' '+normalize(s).replace(/[^\p{L}\p{N}]+/gu,' ')).includes(' '+q)||
  (' '+normalize(s.replace(/([a-z])([A-Z])/g,'$1 $2'))).includes(' '+q)
 const found=[],notes=new Map()
 let declaredMatch=false
 for(const t of tools){
  const design=t.name==='design_3d'
  const name=normalize(t.name)
  const score=name===q?6:matches(t.name)?4:matches(t.title)?3:matches(t.description)?1:0
  const hits=[]
  for(const [path,nodes] of indexFor(t)){
   const key=normalize(path)
   // checks[i].fit.radial is a result interval. Only the longer input
   // path design.checks[i].fit.radial denotes a scalar uncertainty.
   if(lookup==='checks[].fit.radial'&&path.endsWith('.checks[].fit.radial'))continue
   const designMatch=design&&(path===explode||path===bending||path===compare||fitInput.startsWith('design.checks[].fit')&&key===fitInput)
   // Keep the original groups, bill revision and density hints for broad queries.
   // A qualified assembly or variant field still gets an exact match.
   const secondary=compare&&path.startsWith('rigid.compare')||q==='workinfo'&&path==='rigid.compare.workInfo'||
    design&&(q==='groups'&&path.startsWith('explode.groups')||
    q==='revision'&&path==='bom.stages.revision'||q==='density'&&path==='bending.variants[].density'||
    q==='maxdeflectionmm'&&path==='compare.maxDeflectionMm'||
    (q==='maxdeflectionmm'||q==='maxstressmpa')&&path.startsWith('bending.forceLimit.'))
   const rank=secondary?2:
    key===q||key.endsWith('.'+q)||path===related||designMatch?5:matches(path.split('.').at(-1))?3:
    nodes.some(s=>matches(s.description)||s.enum?.some(v=>normalize(String(v))===q))?2:0
   if(rank)hits.push({path,rank})
   // A precise query often finds the same open option in several tools.
   // Return one explanation immediately, without a second field request.
   if(rank===5){
    if(nodes[0].declared===false)notes.set(JSON.stringify(nodes[0]),nodes[0])
    else declaredMatch=true
   }
  }
  hits.sort((a,b)=>b.rank-a.rank)
  if(score||hits.length){
   const match={tool:t.name,title:t.title}
   if(hits.length)match.fields=hits.slice(0,6).map(h=>h.path)
   if(hits.length>6)match.more=hits.length-6
   found.push({rank:Math.max(score,hits[0]?.rank||0),match})
  }
 }
 found.sort((a,b)=>b.rank-a.rank)
 const result={total:found.length,matches:found.slice(0,10).map(f=>f.match)}
 if(compare&&result.matches.some(m=>m.tool==='design_3d'&&m.fields?.includes(compare)))
  result.hint={declared:true,guide:compareGuide,description:compareDescription(compare)}
 if(bending&&result.matches.some(m=>m.tool==='design_3d'&&m.fields?.includes(bending))){
  const load=bending==='bending.selfWeight'||bending==='bending.uniformNPerM'
  if(bending===materialLimit)result.hint={declared:true,guide:forceGuide,
   description:'With bending.forceLimit, set positive stressLimitMPa on one variant to override its stress limit. The deflection limit stays shared. Read /forceLimit/marginN on that row.'}
  else if(bending.startsWith('bending.forceLimit'))result.hint={declared:true,guide:forceGuide,
   description:'Set positive maxStressMPa, maxDeflectionMm or both in bending.forceLimit. With distributed load fixed, forceN is the total point force limit and marginN subtracts the current point force. Both are null for distributedOverLimit. Read /bending/forceLimit or /bending/variants columns /name and /forceLimit/marginN. Estimate only. pass and poses stay unchanged.'}
  else if(bending==='bending.deform')result.hint={declared:true,guide:deformGuide,
   description:'Set bending.deform:true with model or full detail. On pass, copy /source to particles source and /deformedSource to target from the same ref. Full load, base material. Set morph to p. Planning needs a project. Omit name to avoid saving a model.'}
  else result.hint={declared:true,guide:bendingGuide,description:load?
   'Use uniformNPerM >= 0. selfWeight:true needs part density (kg/m³) and local loadAxis along world ±Y. Loads add in one direction. forceN is required, zero allowed with other loads.':
   'Use bending beside design. For 1–8 variants supply name, youngGPa and density (kg/m³) each. Read /bending/variants with columns /name, /massKg, /maxDeflectionMm. Elastic estimate only, no failure prediction.'}
 }
 if(explode&&result.matches.some(m=>m.tool==='design_3d'&&m.fields?.includes(explode))){
  if(axialQuery)result.hint={declared:true,guide:axialGuide,
   description:'Automatic in explode.path for a solid or hollow cylinder with its axis parallel to a local box axis. Read /explode/path/first when gap < -design.tolerance. enter and exit delimit the first interval in global p. Only two crossings add intervals for both. Other angles may be unresolved. No cylinder support in motionCheck.sweep or change to rigid.'}
  else if(windowQuery)result.hint={declared:true,guide:sweepGuide,
   description:'Read /explode/path/first for the first range with gap < -tolerance in global progress p. For two wall crossings see first.intervals. Use motionCheck.sweep:true for the signed minimum only on supported sphere and box pairs.'}
  else if(explode==='explode.loads')result.hint={declared:true,guide:loadsGuide,
   description:'Set explode.loads:true with steps in either direction. Read /explode/steps columns /load/massKg, /load/weightN and /load/deltaPotentialJ. Missing densities appear in load.missing and make heaviestStep and energy totals null. Static gravity only, no friction or assembly force prediction.'}
  else if(explode==='explode.assemble')result.hint={declared:true,guide:assembleGuide,
   description:'Edit /explode/assemble to true via base with steps or gap. p=0 exploded, p=1 assembled. source stays at rest. Check /explode/path/status. With steps, assemblyOrder reverses extraction order (auto: ordering.order). Read parts, ids and return shift per step. detail:"full" adds centers in design units.'}
  else if(autoOrder)result.hint={declared:true,guide:autoGuide,
   description:'With explode.steps edit /explode/order to "auto" via base. Read /explode/ordering for status, disassembly order, comparisons and possible cycle. Only clear is verified. unresolved is uncertain. interference rules out a clear order within this model. For the reverse use explode.assemble.'}
  else if(staged(explode))result.hint={declared:true,guide:stagesGuide,
   description:'Use explode.steps instead of gap. 1–32 equal stages with parts, axis and signed travel. Up to 32 moving parts, each once. Edit /explode/order via base using a zero-based disassembly permutation or "auto". Reverse with assemble:true. Read /explode/path/status. first.step is chronological, steps[].index is original.'}
  else result.hint={declared:true,guide:explodeGuide,description:'Use explode beside design, without joints. Positive gap for simultaneous motion, axis defaults to y. For stages see explode.steps. Reverse with assemble:true. Check /pass and /explode/path/status. Edit /explode/gap via base. source stays assembled.'}
 }
 if(!declaredMatch&&notes.size===1){
  result.hint=notes.values().next().value
  if(tuneInsertion)result.hint={declared:false,guide:{topic:'ai',section:'Regolare il gioco di inserimento'},
   description:'Use tune.check:"insertion" with motionCheck.insertion:0 for bore check 0 with fit. Target the minimum radial clearance with tolerances, target >= 0. Every trial needs guaranteed axial engagement somewhere. Use linear joints or fixed-order explode.steps. Recheck pass, insertion.status and peakOverlap. minOverlap and max remain unchanged.'}
  if(boxClearance)result.hint={declared:false,guide:{topic:'ai',section:'Gioco fra scatole'},
   description:'Use motionCheck.sweep:true with two translating boxes at fixed orientation. Read /motionCheck/sweep/minimum. A positive gap is the Euclidean distance in design units. For a constant minimum, p is its first occurrence. Check sweep.status and unresolved.'}
  // Only for the output lookup. Preserve the general progressive help.
  if(contributors)result.hint={declared:false,guide:{topic:'ai',section:'Urti simultanei sulla stessa parte'},
   description:'With progressive:true, simultaneous hits on one group can share a break even at eventLimit:0. Catalog /breaks/1/contributors lists body, on and energy for the second split. Use /exchange/breaks/1/contributors for energyJ with mass scale.'}
 }
 return result
}

export function helpTool(tools,txt){
 const names=new Map(tools.map(t=>[t.name,t]))
 const indices=new Map()
 function indexFor(t){
  if(!indices.has(t)){
   const design=names.get('design_3d')
   const nested=design&&t!==design&&t.inputSchema.properties?.rigid?indexFor(design):undefined
   indices.set(t,fieldIndex(t,nested))
  }
  return indices.get(t)
 }
 const text={type:'string',minLength:1,maxLength:160}
 function read({tool,field,query,full}){
  for(const value of [tool,field,query])if(value!==undefined&&
   (typeof value!=='string'||!value.trim()||value.length>text.maxLength))throw Error('Use 1–160 characters for tool, field or query.')
  if(full!==undefined&&typeof full!=='boolean')throw Error('Use full:true or full:false.')
  if((field||full)&&!tool)throw Error('Specify tool for field or full.')
  if(query&&(field||full))throw Error('Use query alone or with tool. Omit field and full.')
  const t=names.get(tool)
  if(tool&&!t)throw Error('Unknown tool '+tool+'. Search with query or omit tool for names.')
  if(query)return search(t?[t]:tools,query.trim(),indexFor)
  if(!t)return {tools:[...names.keys()]}
  if(field){
   const path=field.replace(/\[\d+\]/g,'[]')
   const index=indexFor(t)
   const node=lookup(index,path)
   const result={tool,field:path}
   if(tool==='design_3d'&&(path==='explode'||path.startsWith('explode.')))
    result.guide=explodeSection(path)
   if(tool==='design_3d'&&(path==='bending'||path.startsWith('bending.')))
    result.guide=path.startsWith('bending.forceLimit')||path===materialLimit?forceGuide:path==='bending.deform'?deformGuide:bendingGuide
   if(tool==='design_3d'&&(path==='compare'||path.startsWith('compare.')))result.guide=compareGuide
   if(!full&&path==='bending')result.related=['compare','bending.forceLimit'].filter(k=>index.has(k))
   if(path.startsWith('rigid.design')&&names.has('design_3d')&&
      index.get(path)===indexFor(names.get('design_3d')).get(path.slice(6))){
    result.via='design_3d'
    if(path==='rigid.design'){
     result.guide={topic:'granular',section:'Dalle quote alla caduta'}
     result.note='Use a passing design with boxes or spheres. Omit bodies, units and origin.'
    }
   }
   if(!full&&index.has(path+'.density'))result.related=[path+'.density']
   if(!full&&path==='bom'&&index.has('bom.revision'))result.related=['bom.revision','bom.stages']
   if(!full&&path==='bom.stages')result.related=['bom.stages.revision','explode.steps'].filter(k=>index.has(k))
   if(!full&&path==='motionCheck'&&index.has('motionCheck.sweep'))result.related=['motionCheck.sweep','motionCheck.witness','motionCheck.insertion']
   if(!full&&path==='motionCheck.insertion')result.related=['design.checks[].fit','design.checks[].fit.minOverlap','tune.check'].filter(k=>index.has(k))
   if(!full&&path==='tune'&&index.has('tune.check'))result.related=['tune.check']
   if(!full&&path==='motionCheck.sweep')result.related=['motionCheck.witness','tune.check'].filter(k=>index.has(k))
   if(!full&&/^(rigid\.)?design\.checks$/.test(path)&&index.has(path+'[].fit'))result.related=[path+'[].fit']
   if(!full&&path.endsWith('checks[].fit'))result.related=['shaft','hole','radial','axial','minOverlap'].map(k=>path+'.'+k).filter(k=>index.has(k))
   if(!full&&path.endsWith('checks[].fit.thermal'))result.related=['deltaK','shaftPPM','holePPM'].map(k=>path+'.'+k).filter(k=>index.has(k))
   if(!full&&path==='rigid.fracture'&&index.has(path+'.cuts'))
    result.related=['cuts','energy','energyPerArea','planeEnergyPerArea','bonds','mode','progressive','accumulate'].map(k=>path+'.'+k)
   if(!full&&path==='rigid.compare'&&index.has(path+'.apply'))result.related=['body','axis','values','apply','workInfo','si'].map(k=>path+'.'+k)
   if(!full&&path==='partition'&&t.name==='particles')result.related=['partition.rigid','partition.cuts']
   if(node.declared===false)return {...result,...node}
   if(!full&&path==='rigid')result.related=['rigid.design','rigid.properties','rigid.fracture','rigid.eventLimit','rigid.workInfo','rigid.groupInfo','rigid.motionInfo','rigid.reduce','rigid.contactWet','rigid.fps','rigid.hz','rigid.maxSubsteps','rigid.substepFrame','rigid.linearCCD','rigid.compare'].filter(k=>index.has(k))
   return {...result,...(full?{inputSchema:node}:summary(node))}
  }
  const {title,description,annotations,inputSchema}=t
  return {tool,title,description,annotations,...(full?{inputSchema}:summary(inputSchema))}
 }
 return {
  name:'vision_help',
  description:'List tools, search by query or inspect tool and field (e.g. shots[].motion). full gives exact schema.',
  inputSchema:{type:'object',properties:{tool:text,field:text,query:text,full:{type:'boolean'}},additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
  run:a=>[txt(read(a))]
 }
}
