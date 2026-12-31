import {restrictFire} from './effect-heat.js'
import {weatherPairs,weatherPlan} from './effect-weather.js'
import {excludePhysical} from './effect-exclusions.js'
import {clauses,effectConstraints,imprint} from './effect-constraints.js'
import {compounds,matchCompounds} from './effect-compounds.js'
// Pure idea selector. The caller supplies history, newest first. Recipes live elsewhere.
const ideas = [
  ['wildfire','fire','Fiamme che si propagano'],
  ['downpour','rain','Pioggia battente che bagna la superficie'],
  ['quench','fire rain','La pioggia smorza le fiamme e lascia il modello bagnato'],
  ['blizzard','ice','Neve che si accumula e brina che ricopre il modello'],
  ['thaw','ice','Ghiaccio che fonde sul modello e libera vapore'],
  ['discharge','electric','Scarica elettrica che si ramifica'],
  ['ink','ink','Inchiostro che si diffonde in acqua'],
  ['embers','fire','Braci incandescenti'],
  ['drizzle','rain','Pioviggine sottile'],
  ['aurora','electric','Arco elettrico lento e colorato'],
  ['squall','rain','Raffiche che inclinano la pioggia'],
  ['steam','vapor','Vapore che condensa'],
  ['fireRing','fire','Due fronti di fiamma lungo un anello'],
  ['shelter','rain','Un riparo intercetta la pioggia'],
  ['bubbles','liquid','Le bolle salgono e si aprono in superficie'],
  ['ferrofluid','magnet','Un campo magnetico solleva punte di liquido'],
  ['smoke','vapor','Un filo di fumo sale e si disperde'],
  ['leaves','air','Le foglie seguono la raffica e si avvitano'],
  ['ripples','water','Onde concentriche si incrociano sulla superficie'],
  ['rainBasin','rain water','La pioggia solleva onde nel bacino'],
  ['sand','sand','I granelli scendono e si fermano lungo il pendio'],
  ['fabric','cloth','Una piega attraversa un tessuto sospeso'],
  ['crystal','mineral','I rami di un cristallo crescono dal centro'],
  ...compounds,
  ['dust','powder','Una raffica solleva la polvere e i granelli ricadono'],
  ['vortexRing','vortex','Due anelli di fumo si sorpassano'],
  ['orbital','gravity','Corpi in orbita attorno al centro'],
  ['jet','water','Un getto d’acqua descrive un arco e ricade in schiuma'],
  ['caustics','optics','La luce rifratta si concentra sul fondo'],
  ['strings','strings','Onde trasversali su corde tese'],
  ['nodalPlate','acoustics','I grani disegnano le linee nodali della piastra vibrante'],
  ['pendulums','mechanics','Una fila di pendoli accordati torna in fase'],
  ['surface','surface','Solo il materiale del modello']
].map(([id,family,description])=>({id,families:family.split(' '),description}))
const byId = new Map(ideas.map(idea=>[idea.id,idea]))

// Whole words only. Keep weak cues such as "wind" or "melt" contextual.
function cues(text,add,negative=false){
  const has = re=>re.test(text)
  const fire = has(/\b(fuochi|fuocherelli|fuocherello|fuoco|torc(?:ia|e)|falo|torch(?:es)?|fiamm[ae]|fiammat[ae]|fiammeggia(?:re|no)?|incendi[oi]|divampa(?:re|no)?|in fiamme|prende fuoco|fires?|flames?|wildfires?|ablaze|inferno|blazing)\b/)
  const rain = has(/\b(piogg(?:ia|e)|piov(?:e|ono|ere|endo|eva|ut[oa])|piover[aie]|acqua a (?:secchiate|catinelle)|viene giu il diluvio|acquazzon[ei]|rovesci[oi]|nubifrag(?:io|i)|diluvi(?:a|o|ando|are)|temporal[ei]|rains?|raining|rainy|rainfall|raindrops?|rainstorms?|downpours?|pouring (?:down|out there)|it s pouring|cloudbursts?|it pours)\b/)
  const wind = has(/\b(vent[oi]|ventos[aoei]|raffiche|raffica|burrasca|burrasche|traverso|obliqu[aeio]|inclinat[aeio]|diagonal[ei]?|sferza(?:ta|re)?|lateral[ei]|wind(?:y|s|blown)?|gust(?:s|y)?|sideways|driving|slant(?:ed|ing)|horizontal|at an angle|blown)\b/)
  const snow = has(/\b(nev[ei]|nevic(?:a|ata|ate|are|ando)|nevischio|brin[ae]|gelat[ae]|galavern[ae]|fiocchi di neve|bufer[ae] di neve|blizzards?|snow(?:s|ing|y|fall|flakes?|storm[s]?)?|hoarfrost|frost(?:y|ed)?)\b/)
  const ice = snow||has(/\b(ghiacc(?:io|i|iato|iata|iati|iate)|gelo|gel[oa]|ice|icy|frozen|icicles?)\b/)
  const melt = has(/\b(sciolg(?:ono|a|o|ano)|sciogl(?:ie|iersi|ier[ea]|iendo|iendosi|imento)|sciolt[aeoi]|scongela(?:re|to|mento)?|fond(?:e|ere|ono|endo)|fusione|melts?|melting|melted|liquef(?:y|ies|ying))\b/)
  const vapor = has(/\b(vapor[ei]|condensa(?:zione|re|no)?|appanna(?:to|ta|mento|re)?|steam(?:y|ing)?|vapou?rs?|condens(?:e|es|ing|ation))\b/)
  const arc = has(/\b(archi|arco|arcs?|arcing)\b/)
  const electric = has(/\b(elettric[aoie]|elettriche|elettricita|electric(?:al|ity)?|plasma|voltaggio|voltage)\b/)
  const slowColor = has(/\b(lent[aoei]|lentamente|rallentat[aoie]|colorat[aoie]|multicolor[ei]?|cromatic[aoie]|slow(?:ly)?|colou?r(?:ful|ed|s)?|rainbow)\b/)
  const branches = has(/\b(rami(?:ficat[aoie]|fica(?:zion[ei]|re|no)?)|branch(?:es|ed|ing)?|fork(?:s|ed|ing)?)\b/)
  if(has(/\b(boll[ae]|bollicin[ae]|bollici[on]n[ei]|bubbles?|bubbling|bubbly|effervescenza|effervescen[tz][aei]?|effervescence|fizz(?:ing)?)\b/))add('bubbles',5)
  if(has(/\b(ferrofluid[io]?|ferrofluids?|fluid[oi] magnetic[oi]|liquid[oi] magnetic[oi]|magnetic (?:fluid|liquid|spikes?)|punt[ea] magnetich[ea]|campo magnetico|magnetic field)\b/))add('ferrofluid',5)
  if(has(/\b(?:fogli[ae]|fogliame|leaves|falling leaf|windblown leaves|leaf storm|foliage)\b/))add('leaves',5)
  else if(!rain&&!snow&&!fire&&has(/\b(?:vento|brezza|raffich[ae]|breeze|wind|gusts?)\b/))add('leaves',1)
  if(has(/\b(?:caustic(?:a|he|s)?|rifrazion[ei]|rifratt[aeio]|luce (?:sott ?acqua|sul fondale|subacquea)|raggi (?:di luce )?subacquei|underwater (?:light(?:ing)?|rays?)|refracted light|water refraction|waves? of light underwater)\b/))add('caustics',8)
  if(has(/\b(?:arp[ae]|harps?|cord[ae](?! vocal[ei]\b)|strings?(?! (?:theory|theories|literal|value|of text)\b))\b/))add('strings',8)
  if(has(/\b(?:pendol[io]|pendulums?|pendula|pendul[ae] oscillant[ei])\b/))add('pendulums',8)
  if(has(/\b(?:nodalplate|chladni|cimatic[aoe]|cymatics?|piastr[ae] vibrant[ei]|vibrating plates?|linee nodali|nodal (?:lines?|plate|patterns?))\b/))add('nodalPlate',8)
  if(has(/\b(?:clessidr[ae]|sabbi[ae]|granell[io]|sabbios[ao]|sand|sandpile|hourglass|grains of sand)\b/))add('sand',5)
  if(has(/\b(?:polver[ei]|pulviscolo|polverone|dust|powder|chalk dust)\b/))add('dust',5)
  if(has(/\b(?:detriti (?:che )?(?:ruotano |attorno|in orbita)|roteare i detriti|orbital debris|orbit[ae]|orbital[ei]?|orbiti|orbitano|orbitant[ei]|pianet[ai]|planets?|orbits?|orbiting|kepler\w*|comet[ae]?|comets?|asteroid[ei]?s?|satellit[ei]s?)\b/))add('orbital',6)
  if(has(/\b(?:tessut[oi]|stoff[ae]|tel[ao]|fabrics?|cloth|textiles?)\b/))add('fabric',5)
  else if(has(/\b(?:tend[ae]|sipari[oa]?|drapp[oi]|seta|bandier[ae]|silk|drapes?|curtains?|flags?|banners?)\b/))add('fabric',4)
  if(has(/\b(?:cristall[oi]|cristallizz\w*|dendrit[ei]|crystals?|crystalli[sz]\w*|dendrites?)\b/))add('crystal',5)
  if(has(/\b(?:increspatur[ae]|onde (?:circolari|concentriche|sull acqua)|cerchi (?:sull acqua|nel laghetto|nel bacino)|gocc(?:ia|e) (?:nel lago|sull acqua|nello stagno)|ripples?|circular waves?|water waves?|pond|puddles?|rainbasin|laghetto|stagno|bacino|pozzangher[ae])\b/))add('ripples',5)
  const annulus=has(/\b(anell[oi]|coron[ae]|cerchi[oi]|circolar[ei]|ring|crown|circle|circular|annular)\b/)
  if((fire&&annulus)||has(/\b(firering|ring of fire|fire ring|cerchio infuocato|anello infuocato)\b/))add('fireRing',6)
  if(has(/\b(tettoi[ae]|pensilin[ae]|ombrell[oi]|canop(?:y|ies)|umbrellas?|shelter|under (?:a |the )?roof)\b/)||
    (rain&&has(/\b(sotto (?:il |un )?tetto|al riparo|sheltered|under cover)\b/)))add('shelter',6)
  if(has(/\b(fumo|fumata|smoke|smoky)\b/))add('smoke',3)
  if(fire)add('wildfire',2)
  if(rain)add('downpour',2)
  if(snow)add('blizzard',3)
  if(has(/\b(?:anell[oi] (?:di |del )?(?:fumo|vortic[ei]|nebbia)|vortic[ei] toroidal[ei]|smoke rings?|vortex rings?|toroidal vort(?:ex|ices)|leapfrogging rings?|vortexring)\b/))add('vortexRing',7)
  if(has(/\b(?:fontan[ae]|cascat[ae]|sfiorator[ei]|gett[oi] (?:di |d )?acqua|(?:spruzzo|getto) ad arco|jet (?:with|in|into)|water jets?|waterfalls?|fountains?|weir|spillway|jet stream)\b/))add('jet',7)
  if(vapor)add('steam',2)
  if(has(/\b(brac[ei]|braciere|carboni ardenti|tizzon[ei]|embers?|glowing coals?|hot coals?|cinders?)\b/))add('embers',4)
  if(!negative&&!electric&&has(/\b(favill[ae]|scintill[ae]|sparks?)\b/))add('embers',fire?1:4)
  if(!negative&&has(imprint)&&
    has(/\b(?:polver[ei]|sabbia|granell[io]|dust|sand|powder|grains?)\b/))add('dust',8)
  if(has(/\b(inchiostr[oi]|chin[ae] in acqua|inks?|inky|inkdrops?)\b/))add('ink',4)
  if(has(/\b(pioviggin[ae]|pioviggina(?:re|ndo)?|pioggerell(?:in)?[ae]|piovischi(?:a|o|are)|pioggia (?:fin[ae]|leggera|sottile|lieve)|piove (?:piano|appena|poco)|due gocce di pioggia|drizzl(?:e|es|ing|y)|(?:light|soft|gentle|fine|misty) rain|raining lightly)\b/))add('drizzle',4)
  if((rain&&wind)||has(/\b(burrasc[ah]e?|squalls?|squally)\b/))add('squall',4)
  if((ice&&(melt||vapor))||has(/\b(disgelo|sghiacciamento|thaw(?:s|ed|ing)?|defrost(?:s|ed|ing)?)\b/))add('thaw',5)
  const douse=has(/\b(acqua|water)\b/)&&has(/\b(spegn(?:e|ere|endo|i)|smorz(?:a|ano|are)|estingue|extinguish(?:es|ed|ing)?|put out)\b/)
  if((fire&&(rain||douse))||has(/\b(quench(?:ed|es|ing)?|acqua sul fuoco|water on (?:the )?fire)\b/))add('quench',5)
  if(has(/\b(fulmin[ei]|saett[ae]|lamp[io]|folgor[ei]|lightning|thunderbolts?|electroshock)\b/)||
    (electric&&has(/\b(scaric(?:a|he)|scintill[ae]|scoss[ae]|discharges?|sparks?|shocks?|bolts?)\b/))||
    (branches&&has(/\b(scaric(?:a|he)|discharges?|archi|arco|arcs?)\b/)))add('discharge',4)
  if(arc&&(electric||slowColor)&&!has(/\b(trionfo|triumph|frecc[ei]a?|arcer[ei]|archery)\b/))add('aurora',branches?3:4)
}

// Segment ordinary exclusions, reserving broad bans for the entire family.
function interpret(brief,rules){
  const normalized = brief.toLowerCase()
    .replace(/\b(?:pioggia di (scintille|faville)|rain of (sparks))\b/g,(_,it,en)=>it??en)
    .normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/\b(?:messa a fuoco|metti(?:amo)? a fuoco|fuoco della camera|fuori fuoco|a fuoco|fuoco selettivo|sposta il fuoco|cambio di fuoco|fuoco di fila|fuochi d.artificio|fiamma gemella|colpo di fulmine|lampo di genio|bolla (?:di consegna|speculativa|immobiliare)|bolle di consegna|(?:housing|stock|economic) bubble|lightning[ -]fast|steam deck|steam engine|pioggia di (?:idee|soldi|soldatini|scintille|stelle|critiche|colori)|rain of (?:ideas|money|sparks|stars))\b/g,' ')
    .replace(/[^a-z0-9.,:;!?\n]+/g,' ').trim()
  const requested = new Map(), excluded = new Set()
  const allowed=[],refused=[]
  function read(s,negative){
    const words=negative?refused:allowed
    words.push(s.trim())
    function add(id,score){
      if(negative&&id==='leaves'&&score===1)return
      if(negative&&id==='fabric'&&score===4&&requested.has('fabric'))return
      if(!negative)requested.set(id,Math.max(score,requested.get(id)??0))
      else if(['wildfire','downpour','blizzard'].includes(id)){
        const family=byId.get(id).families[0]
        for(const idea of ideas)if(idea.families.includes(family))excluded.add(idea.id)
      }else excluded.add(id)
    }
    cues(s,add,negative)
    if(byId.has(s.trim()))add(s.trim(),6)
  }
  const {positive,negative}=clauses(normalized)
  for(const clause of positive)read(clause,false)
  for(const clause of negative)read(clause,true)
  // Some briefs specify the causal sequence in separate clauses.
  const extinguish=/\b(spegn(?:e|ono|ere|endo)|si spegne|extinguish(?:es|ed|ing)?|goes out)\b/.test(normalized)
  const ignite=/\b(accend(?:e|ono|ere)|si accende|ignit(?:e|es|ed|ing))\b/.test(normalized)
  if(requested.has('downpour')&&(requested.has('wildfire')||ignite&&extinguish)&&!excluded.has('quench'))
    requested.set('quench',5)
  if(/\b(?:senza (?:il )?vento|non inclinat[ae]|no wind|without wind)\b/.test(normalized))excluded.add('squall')
  const yes=allowed.join(' ')
  if((rules.singleDrop||rules.doubleDrop)&&/\b(?:gocc(?:ia|e)|drops?)\b/.test(yes)&&
      !requested.has('downpour')&&!requested.has('drizzle')&&!requested.has('ink'))
    requested.set('ripples',5)
  matchCompounds(yes,refused.join(' '),requested,excluded)
  // The link assumes an unobstructed plane. Keep a requested roof instead
  // of proposing an impact that a roof or umbrella would have stopped.
  if(rules.calm||rules.noGust)excluded.add('squall')
  if(!rules.fabrics.length)excluded.add('fabric')
  if(rules.noRings)excluded.add('ripples')
  if(rules.roof&&(requested.has('downpour')||requested.has('drizzle')))requested.set('shelter',6)
  if(rules.roof||requested.has('shelter')||excluded.has('downpour')||excluded.has('ripples'))excluded.add('rainBasin')
  else if(/\brainbasin\b/.test(yes)||(requested.has('ripples')&&(requested.has('downpour')||requested.has('drizzle'))))
    requested.set('rainBasin',7)
  const named=ideas.find(idea=>idea.id.toLowerCase()===normalized)
  if(named)requested.set(named.id,9)
  const weather=!rules.noPrecipitation&&['squall','drizzle','downpour','blizzard'].find(id=>requested.has(id)&&!excluded.has(id))
  if(weather)for(const id of weatherPairs)if(requested.has(id))requested.set(id,7)
  return {requested,excluded,weather}
}

// Integer mixer for deterministic tie breaks, independent of host RNG and time.
function tie(seed,index){
  let x=seed+Math.imul(index+1,0x9e3779b9)
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}

export function pickEffects({brief='',recent=[],seed=0,count=3,omitExcluded=false,withReason=false,keepFire=false,rules}={}){
  if(typeof brief!=='string')throw TypeError('pickEffects: brief must be a string')
  if(!Array.isArray(recent))throw TypeError('pickEffects: recent must contain effect IDs')
  if(!Number.isInteger(seed)||seed<0||seed>2147483647)throw RangeError('pickEffects: seed must be an integer in 0..2147483647')
  if(!Number.isInteger(count)||count<1||count>10)throw RangeError('pickEffects: count must be an integer in 1..10')
  rules??=effectConstraints(brief)
  const {requested,excluded,weather}=interpret(rules.selection,rules)
  if(rules.sparksOnly){
    excluded.delete('embers')
    requested.set('embers',10)
    for(const {id} of ideas)if(id!=='embers')excluded.add(id)
  }
  excludePhysical(rules,excluded,requested,ideas)
  const geometry=weatherPlan(rules,requested,excluded,ideas)
  restrictFire(rules,requested,excluded,ideas)
  if(rules.runoff){
    requested.set('shelter',10)
    for(const {id} of ideas)if(id!=='shelter')excluded.add(id)
  }
  if(rules.noShade&&!rules.roof)excluded.add('shelter')
  if(rules.noVortex||rules.noSmoke||rules.noRings)excluded.add('vortexRing')
  if(rules.relief&&!geometry?.fire){
    const rain=['downpour','drizzle','shelter']
    if(rules.noShade)excluded.add('shelter')
    const incompatible=requested.size&&![...requested.keys()].some(id=>rain.includes(id))
    if(!requested.size)requested.set('downpour',4)
    for(const {id} of ideas)if(!rain.includes(id)||incompatible||rules.roof&&id!=='shelter')excluded.add(id)
  }
  if((keepFire||rules.keepFire)&&!excluded.has('downpour')&&!excluded.has('wildfire')){
    requested.set('wildfire',8)
    excluded.add('quench')
  }
  const age=new Map(), familyAge=new Map()
  for(let i=recent.length-1;i>=0;i--){
    if(!byId.has(recent[i]))throw TypeError('pickEffects: recent must contain effect IDs')
    age.set(recent[i],i)
    for(const f of byId.get(recent[i]).families)familyAge.set(f,i)
  }
  // Preserve the first pass. For repeats, reshuffle a pool of older IDs
  // with the last six choices, so a fixed seed does not force a fixed loop.
  const size=ideas.length-excluded.size
  const oldest=Math.max(Math.min(6,size-1),size-10),due=size+3
  const visits=new Map()
  for(const id of recent)visits.set(id,(visits.get(id)??0)+1)
  const urgency=visits.size===recent.length ? .15 : .3
  let rotation=seed
  for(const id of recent.slice(0,6))rotation=tie(rotation,ideas.indexOf(byId.get(id)))
  const options=ideas.map((idea,i)=>({...idea,tie:tie(age.has(idea.id)?rotation:seed,i)}))
  const picked=[], used=new Set()
  // Four distinct motifs start with the same plume world.
  const plume=new Set(['ink','smoke','steam','thaw'])
  // Match primary worlds, including the pond, the jet and the plume variants.
  const world=id=>plume.has(id)?'plume':id==='rainBasin'?'water':id==='jet'?'jet':byId.get(id).families[0]
  const vary=count===10&&!requested.size&&excluded.size===1&&excluded.has('surface')
  // In free batches of ten, reserve places for IDs due this round.
  // Allow one pair from the same world when needed to keep the cycle moving.
  const groups=new Map(),batches=Math.ceil(size/count)
  const future=Math.max(0,Math.ceil((size-age.size)/count)-1)
  let pairedWorld=false
  function reserve(group){
    if(++group.reserved>1)pairedWorld=true
  }
  if(vary)for(const option of options){
    const key=world(option.id)
    if(!groups.has(key))groups.set(key,{key,total:0,left:0,picked:0,reserved:0})
    const group=groups.get(key)
    option.group=group
    option.planned=age.get(option.id)+count-1>=due
    group.total++
    if(!age.has(option.id))group.left++
    if(option.planned)reserve(group)
  }
  let seenPlume=recent.some(id=>plume.has(id))
  const lastFamily=new Map(familyAge)
  while(picked.length<count){
    const previous=picked.at(-1)?.id??recent[0]
    // Leave room for an effect that must return on the next pick.
    const next=recent[due-1-picked.length]
    const pending=age.get(next)===due-1-picked.length&&!excluded.has(next)&&!picked.some(p=>p.id===next)
    // If a family needs more than one place in four, give it room
    // before the end of the first cycle. Keep named briefs untouched.
    const opening=!requested.size&&excluded.size===1&&excluded.has('surface')&&age.size+picked.length<10
    const backlog=new Map()
    let left=0
    if(!requested.size&&recent.length&&excluded.size===1&&excluded.has('surface')){
      for(const item of options)if(!age.has(item.id)&&!excluded.has(item.id)){
        left++
        for(const f of item.families)backlog.set(f,(backlog.get(f)??0)+1)
      }
    }
    function rank({id,families,tie,group,planned}){
      const seen=age.get(id)
      const family=Math.min(...families.map(f=>familyAge.get(f)??Infinity))
      const fresh=+!families.some(f=>used.has(f))
      const base=[+!excluded.has(id),requested.get(id)??0,+(seen===undefined)]
      const separate=+(!vary||!previous||world(previous)!==group.key)
      const opener=+(vary&&!picked.length&&group.total<=2)
      const score=tie*(.46+.18*Math.min(3,family))/4294967296
      if(seen===undefined){
        const gap=left?Math.min(opening?10:2,...families.map(f=>(lastFamily.get(f)??Infinity)+picked.length)):0
        const crowded=families.some(f=>4*((backlog.get(f)??0)-1)>=left-1)
        // Leave the opening trio free before fitting variants that would
        // otherwise crowd the last batch of the first cycle.
        if(vary){
          const {left,picked:n}=group
          const need=left-n>future&&n<(opening?1:2)
          base.push(separate,opener,+(picked.length>=3&&need),+!n,+(picked.length>=3&&left>1))
        }
        return [...base,gap,+crowded,fresh,+(!opening||!seenPlume||!plume.has(id)),Math.min(family,3),score]
      }
      const lag=seen+picked.length
      const overlaps=other=>families.some(f=>byId.get(other)?.families.includes(f))
      // Raise the priority of overdue ideas, favoring a different predecessor.
      const preference=score+urgency*Math.max(0,lag-size+1)
        -.5*visits.get(id)-.75*+(recent[seen+1]===previous)
      base.push(lag>=due?lag:0,+(lag>=oldest))
      if(vary){
        const room=planned||!group.reserved||(!pairedWorld&&(group.total>batches||lag>size))
        base.push(separate,+(!pending||next===id||world(next)!==group.key),+room)
      }
      base.push(+!overlaps(previous),+(!pending||next===id||!overlaps(next)))
      // Promote older IDs before the deadline fixes them in the same slot.
      if(vary)base.push(opener,+(lag+1>=due),+(lag>=size-batches),+!group.picked,+planned)
      return [...base,fresh,Math.min(oldest,lag),preference]
    }
    for(const option of options)option.rank=rank(option)
    options.sort(({rank:x},{rank:y})=>{
      for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i]
      return 0
    })
    const {id,families,description,group,planned}=options.shift()
    if(vary){
      group.picked++
      if(!planned)reserve(group)
    }
    if(omitExcluded&&excluded.has(id))break
    const reason=excluded.has(id)?'Da scartare secondo il testo, le opzioni compatibili sono esaurite':
      requested.has(id)?'Proposta in base alle parole del testo':
      families.some(f=>used.has(f))?'Variante da esplorare':'Proposta per variare la materia'
    const paired=weather&&requested.has(id)&&weatherPairs.includes(id)
    picked.push(withReason?{id,reason:reason+'.',...(geometry?{geometry}:{}),...(paired?{weather}:{})}:{id,why:description+'. '+reason+'.'})
    if(plume.has(id))seenPlume=true
    for(const f of families){
      used.add(f)
      lastFamily.set(f,-picked.length)
    }
  }
  return picked
}
