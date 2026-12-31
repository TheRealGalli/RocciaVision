// Spatial qualifiers for the existing bilingual picker. The caller has
// already separated clauses, removed camera instructions and classified
// the worlds. A request to stay dry does not imply a spatial separation.
import {stringsBounds} from './core/worlds/strings.js'
import {pendulumBounds} from './core/worlds/pendulums.js'
const body=/\b(?:modell[oi]|superfic[ie]+|soggett[oi]|oggett[oi]|geometri(?:a|c[ao]|che)|nuvola|sagoma|corpo|models?|objects?|subjects?|surfaces?|geometry|geometric|point cloud|silhouette|body|mesh)\b/
const skySnow=/\b(?:neve|nevic\w*|nevischio|fiocchi|blizzards?|snow\w*)\b/
const ice=/\b(?:brina|ghiacci[oa]|ghiacciat[oa]|gelo|gelare|congel\w*|frost|frosted|ice|icy|freeze|freezing|frozen|hoarfrost)\b/
const wet=/\b(?:bagnat[oa]|bagnare|bagna|inumid\w*|umidita|wet|wetting|moisture|soak\w*)\b/
const up=/\b(?:dall alto|in alto|verso l alto|espost[aei]|superior[ei]|sommita|upward(?:s| facing)?|exposed|upper|on top|top faces?|from above)\b/
const collect=/\b(?:deposit\w*|accumul\w*|si posa(?:no)?|settle\w*|settling|piles? up|builds? up|collect\w*|sticks?)\b/
const collision=/\b(?:colpi(?:sc|r|t)\w*|urt\w*|impatt\w*|rimbalz\w*|intercett\w*|tocca\w*|contatt\w*|collision\w*|hits?|hitting|strik(?:es?|ing)|struck|bounc\w*|contact\w*|impact\w*|collid\w*|touch\w*)\b/
const away=/\b(?:sullo sfondo|in secondo piano|dietro (?:al |il |la |alla |un |una )?(?:vetro|finestra|modello|soggetto|oggetto)|staccat[aoie] da\w*|lontan[aoie] da\w*|fuori(?! (?:fuoco|campo))|all esterno|(?:pioggia|nevicata) esterna|outdoors?|outside|(?:in (?:the )?)?background|behind (?:the |a )?(?:glass|window|model|subject|object)|away from|separated? from)\b/
const noModel=/^(?:il |la |l |the |a |any )?(?:modello|soggetto|oggetto|model|object|subject)$/
// Use the very same nouns for recognizing contact and detecting motion.
const part=body.source
export const movingBody=new RegExp([
  part+' (?:che |that )?(?:is |e )?(?:si muove|ruota|gira|in (?:movimento|rotazione|motion)|rotant[ei]|in corsa|spins?|rotates?|moves?|moving|rotating|spinning)\\b',
  '\\b(?:spinning|moving|rotating|rotante) '+part,
  '\\b(?:ruota|muovi|sposta|anima|rotate|spin|move|animate) (?:il |la |l |the )?'+part
].join('|'))
const rainIDs=['downpour','drizzle','squall']
const instruments=new Map([['strings',stringsBounds],['pendulums',pendulumBounds]])
export const weatherPairs=Object.freeze(['fabric','crystal','dust','orbital','steam','embers',...instruments.keys()])
const direction=(r,k)=>r.explicit?.[k]??r.states[k]

export function wantsDeposit(r){
  return !r.frost&&(skySnow.test(r.yes)||ice.test(r.yes))&&
    (up.test(r.yes)||collect.test(r.yes)&&body.test(r.yes))
}

// The Z margin covers both the rain spray (0.46 s * 192 units/s) and
// the closest snow crystal (.42 * depth + 36 + 1.35 * size, size <= 100).
const depth=1080,margin=96
export function weatherPlan(r,requested,excluded,ideas){
  const keep=allowed=>{
    for(const {id} of ideas)if(!allowed.includes(id))excluded.add(id)
  }
  if(r.vapor){
    const target=requested.has('embers')&&!excluded.has('embers')?'embers':'surface'
    keep([target])
    requested.set(target,8)
    return
  }
  if(r.relief&&r.flameHeat){
    if(excluded.has('downpour')||r.noPrecipitation)throw Error('ideas.relief needs rain')
    requested.set('downpour',4)
    requested.set('wildfire',5)
  }
  const rain=!r.noPrecipitation&&rainIDs.some(id=>requested.has(id))
  const snow=!r.noFallingSnow&&requested.has('blizzard')&&(skySnow.test(r.yes)||away.test(r.yes))
  const hasBody=body.test(r.yes)
  const change=['rainToSnow','snowToRain'].find(id=>requested.has(id)&&!excluded.has(id))
  // In “pioggia senza vento che colpisce…” only the wind is negated.
  const tail=/^(?:vento|wind) (?:che|that|which) (.+)$/.exec(r.no)?.[1]??''
  const positive=r.yes+' '+tail
  const sprayed=/\b(?:schizz\w*|spruzz\w*|splash\w*) (?:sul(?:la)?|sull|on|onto)\b/.test(positive)
  // A second clause can put the heat source, not rain, in contact.
  const touches=(r.positive??[positive]).some(c=>collision.test(c)&&
    (!/\b(?:fuoco|fiamm[ae]|torcia|fire|flames?|torch)\b/.test(c)||
      /\b(?:pioggia|piove|gocce|rain|rainfall|drops)\b/.test(c)))
  const hit=rain&&body.test(positive)&&(touches||collision.test(tail)||sprayed)&&
    !/\b(?:sul(?:la)? |sull |on |off |colpisce |hits? |hitting )(?:il |la |l |the |a |an |un |una )?(?:tettoia|tetto|pensilina|ombrello|suolo|terreno|pavimento|umbrella|canopy|roof|ground|floor)\b/.test(positive)
  const behind=away.test(positive)||!tail&&!r.roof&&collision.test(r.no)&&
    (body.test(r.no)||/^(?:contatt[oi]|contact|collision[ie]|collisions?|impatt[oi]|impacts?)$/.test(r.no))
  const deposit=wantsDeposit(r)&&direction(r,'frost')!=='off'
  const moving=r.hasAssembly||['rise','fall'].includes(direction(r,'assemble'))||movingBody.test(r.yes)
  const extras=[...requested.keys()].filter(id=>![...rainIDs,'blizzard','shelter'].includes(id))
  const extra=extras.length>0
  const combined=extras.filter(id=>weatherPairs.includes(id)||id==='thunderstorm'||id==='quench')
  const frost=(r.snowCover||ice.test(r.yes))&&!r.frost&&direction(r,'frost')!=='off'
  const moisture=wet.test(r.yes)||!!r.states.wet||r.wetFlow||r.filmMotion
  const water=moisture&&!r.dry&&direction(r,'wet')!=='off'
  const heat=hasBody&&!r.heat&&direction(r,'heat')!=='off'&&
    (direction(r,'heat')||/\b(?:calore|incandescen\w*|heat|heating|warmth)\b/.test(r.yes))
  const weatherOnly=!extra&&!rain&&!snow&&!r.relief&&/\b(?:meteo|weather)\b/.test(r.yes)
  const absent=(r.negative??[r.no]).some(c=>noModel.test(c.replace(/ (?:and|e|in the scene|nella scena|in scena)$/,'')))
  const roofOnly=r.roof&&/\b(?:not (?:the )?model|non (?:il )?modello)\b/.test(r.selection)
  if((rain||snow||frost||water||heat||weatherOnly||r.flameHeat)&&r.forModel&&absent&&!roofOnly){
    keep([])
    return
  }
  // A distant shower and a nearby flame occupy independent volumes.
  // Never simulate a quench just because both occur in the same brief.
  if(rain&&(requested.has('wildfire')||r.flameHeat||r.keepFire)){
    // Three layers fit exactly. Only the water is culled against a
    // height map. Thermal inertia can coexist with external moisture,
    // but phase conversion still requires a closed initial water supply.
    if(r.forModel&&(r.relief||hit)&&(r.flameHeat||r.keepFire)){
      if(behind)throw Error('ideas.relief conflicts with detached background rain')
      if(r.flameHeat?.phaseChange)throw Error('ideas.flameHeat phaseChange requires initial water, not rain contact')
      if(moving||snow||requested.has('squall')&&!r.calm||
         /\b(?:oblique|slanted|slanting|horizontal|obliqu\w*|diagonal\w*|vento forte)\b/.test(r.yes))
        throw Error('Rain with fire needs vertical rain relief and a stationary model')
      if(excluded.has('downpour')||excluded.has('wildfire')){keep([]);return}
      r.keepFire=!r.extinguish
      const id=r.keepFire?'wildfire':'quench'
      requested.set(id,8)
      keep([id])
      return {kind:'relief',roof:r.roof,fire:true}
    }
    if(behind&&hit&&r.forModel)throw Error('ideas.relief conflicts with detached background rain')
    if(behind&&r.extinguish)throw Error('Rain behind the model cannot extinguish a foreground flame')
    if(r.roof&&r.extinguish&&!hit){
      keep(['quench'])
      return
    }
    if(behind||(r.keepFire||r.roof&&!r.extinguish)&&!hit){
      r.keepFire=true
      keep(['wildfire'])
      return {kind:'composite',behind:behind&&r.forModel}
    }
  }
  if(r.flameHeat)return
  const joinOnly=r.soloAssembly||r.hasAssembly&&/\b(?:senza ambiente|solo (?:il )?modello|without (?:an )?environment|no environment|model only)\b/.test(r.selection)
  if(joinOnly&&!rain&&!snow&&!extra&&!r.relief&&!frost&&!water&&!heat){
    keep(r.forModel&&r.policy!=='preserve'&&!r.noJoin?['surface']:[])
    requested.set('surface',8)
    return {kind:'surface'}
  }
  const local=!r.runoff&&!rain&&!snow&&!extra&&!r.relief&&(ice.test(r.yes)||r.snowCover||moisture||heat)&&
    (hasBody||deposit||r.noFallingSnow||r.forModel&&!requested.size||/\b(?:sol[oa]|only|just)\b/.test(r.selection))
  if(local){
    if(!r.forModel||r.policy==='preserve'||!heat&&!frost&&(!water||r.policy==='dry')){
      keep([])
      return
    }
    if(deposit&&moving)throw Error('ideas.snowSettle requires a static model')
    requested.set('surface',8)
    keep(['surface'])
    return {kind:'surface',deposit,water,frost,heat}
  }
  excluded.add('surface')
  if(weatherOnly){
    keep([...rainIDs,'blizzard'])
    return {kind:'weather',behind:r.forModel&&behind}
  }
  // With a single wet-weather request, every alternative must keep
  // the specified material dry. Do not pad the list with other worlds.
  if(rain&&!snow&&!extra&&!hit&&!behind&&!r.roof&&!r.relief&&r.policy==='dry'){
    keep(rainIDs)
    return
  }
  if(requested.has('jet')&&!r.noRings&&/\b(?:onde|increspatur[ae]|cerchi sull acqua|waves?|ripples?)\b/.test(r.yes)){
    keep(['jet'])
    return
  }
  if(!r.forModel){
    // A snow request may contain a roof noun. The rain preset called
    // "shelter" is not a suitable substitute for a snowfall.
    if(!extra&&snow&&!rain&&(r.roof||behind||deposit))keep(['blizzard'])
    if(!extra&&rain&&!snow&&behind&&!r.roof)keep(rainIDs)
    if(rain&&snow&&behind&&change&&!r.roof)keep([change])
    if(combined.length&&behind&&rain!==snow){
      keep(combined)
      if(combined.every(id=>instruments.has(id)))return {kind:'composite',behind:true,noModel:true}
    }
    return
  }
  if(r.relief||hit){
    if(behind)throw Error('ideas.relief conflicts with detached background rain')
    if(moving)throw Error('ideas.relief requires a static model')
    if(requested.has('squall')&&!r.calm||/\b(?:oblique|slanted|slanting|horizontal)\b/.test(r.yes))
      throw Error('ideas.relief requires vertical rain')
    if(r.relief)return // The explicit path already validates all options.
    if(extra&&!combined.length||snow||r.keepFire)throw Error('Rain contact requires one model and one rain layer')
    keep(combined.length?combined:r.roof?['shelter']:['downpour','drizzle'])
    return {kind:'relief',roof:r.roof}
  }
  if(rain&&snow&&behind&&change&&!r.roof){
    keep([change])
    return {kind:'mixed',behind:true}
  }
  if(combined.length&&behind&&rain!==snow&&!r.keepFire&&!r.roof){
    keep(combined)
    return {kind:'composite',behind:true}
  }
  if(rain&&r.roof&&!extra&&!snow&&!behind){
    keep(['shelter'])
    return
  }
  if(extra&&behind&&rain!==snow&&!r.roof){
    if(rain&&requested.has('thaw')&&!excluded.has('thaw')){
      keep(['thaw'])
      return {kind:'thaw',behind:true}
    }
    // Preserve the spatial constraint even for an unrelated extra
    // without an available two-layer composition.
    keep(snow?['blizzard']:rainIDs)
    return {kind:'weather',behind:true}
  }
  if(extra||rain&&snow)return
  if(snow&&(deposit||r.roof||behind||collect.test(r.no))){
    if(deposit&&moving)throw Error('ideas.snowSettle requires a static model')
    keep(['blizzard'])
    const floor=/\b(?:suolo|terreno|pavimento|terra|ground|floor)\b/.test(r.no)
    return {kind:'snow',deposit:deposit&&r.policy!=='preserve',behind:behind||r.roof,
      noDeposit:collect.test(r.no)&&!floor,noRest:collect.test(r.no)&&floor,roof:r.roof}
  }
  if(rain&&behind){
    if(r.roof)throw Error('Choose a roof over the model or rain behind it')
    keep(rainIDs)
    return {kind:'rain',behind:true}
  }
}

// Called on a fresh shot after applyConstraints, before final material
// policy and signal routing. The supplied controls remain authoritative.
export function applyWeather(shot,geometry,r,radius,presets){
  if(!geometry)return
  const {kind,deposit,behind}=geometry
  const {set,ambient}=shot
  if(kind==='surface'){
    if(geometry.heat&&set.heat===undefined)set.heat='smooth(.06,.91,p)'
    if(geometry.water&&set.wet===undefined)set.wet='smooth(.1,.77,p)'
    if(geometry.frost&&set.frost===undefined)set.frost='smooth(.09,.92,p)'
  }
  if(kind==='thaw'){
    const shower={seed:(ambient.seed+2357)%65536}
    if(!shot.environment||presets[shot.environment].name==='snow'){
      shot.environment='downpour'
      shot.ambient=Object.assign(ambient??{},shower)
      shot.share=.4
      shot.autoVeil=false
    }else{
      shot.layers=[{environment:'downpour',share:.31,set:shower}]
    }
  }
  if(geometry.fire&&r.policy==='auto'&&!direction(r,'wet')&&!r.roof&&!r.dry){
    set.wet??='smooth(.25,.82,p)'
  }
  if(geometry.noDeposit&&!direction(r,'frost'))delete set.frost
  if(geometry.noRest)ambient.settle=0
  // For a mechanical foreground the swept volume can reach farther
  // back than the supplied model, even when both pivots stay fixed.
  let rear=geometry.noModel?0:radius
  const foreground=presets[shot.environment]
  const bounds=instruments.get(foreground?.name)
  if(behind&&bounds){
    const settings={...foreground.set,...ambient}
    rear=Math.max(rear,-bounds(settings).min[2]-(settings.z??0))
  }
  if(behind||kind==='relief')for(const layer of [shot,...(shot.layers??[])]){
    const name=presets[layer.environment].name
    if(name!=='rain'&&name!=='snow')continue
    const target=layer===shot?shot.ambient:layer.set
    if(kind==='relief'){
      const dryOff=r.roof&&['hold','fall'].includes(direction(r,'wet'))
      Object.assign(target,{wind:0,windZ:0,relief:dryOff?{coat:false}:{}})
    }else{
      Object.assign(target,{depth,z:-(rear+depth/2+margin)})
      if(name==='rain')target.windZ=0
    }
  }
  if(set&&(behind||kind==='weather')){
    if(!direction(r,'wet')&&!/\b(?:asciutt[aoie]|dry)\b/.test(r.no))delete set.wet
    if(!direction(r,'frost')&&!deposit)delete set.frost
  }
  if(deposit&&set.frost){
    const mask={}
    if(r.roof){
      const {roofRadius,roofDepth,roofY}=presets.shelter.set
      mask.roof={y:roofY,radius:roofRadius,depth:/\b(?:ombrell[oi]|umbrellas?)\b/.test(r.yes)?0:roofDepth}
    }
    set.snowSettle=mask
  }
}

export function weatherNote(g,radius){
  if(!g)return ''
  if(g.kind==='relief')return ' La pioggia verticale si ferma sul primo ostacolo'+
    (g.roof?' fra il riparo e la superficie del modello fisso.':' della nuvola fissa.')+
    ' Fra punti radi possono passare gocce.'+(g.fire?' Calore e umidità agiscono separatamente. Le gocce non spengono fisicamente la fiamma.':'')
  let note=''
  if(g.noModel&&g.behind)return ' Le precipitazioni restano dietro l’intera escursione della struttura. La proiezione può sovrapporre i due strati.'
  if(g.behind)note+=' Mantieni il modello centrato entro un raggio di '+radius+' unità. Le precipitazioni passano dietro e possono sovrapporsi nella proiezione.'
  if(g.roof)note+=' La copertura riguarda il modello. La traiettoria dei fiocchi resta indipendente dal tetto.'
  if(g.deposit)note+=' La brina segue le parti esposte dall’alto del modello fisso, indipendentemente dal volo dei fiocchi.'
  return note
}
