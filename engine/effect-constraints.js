import {trimThaw} from './effect-exclusions.js'

// Separate scene instructions from negative material and variant clauses.
// Keep the original negative clauses for family exclusions in pickEffects.
export function clauses(text){
 // The preposition after a modifier reopens the description of the scene.
 text=text.replace(/\b((?:senza|niente|evita|no|without) (?:il |lo |the )?(?:vento|sgocciol\w*|wind|dripping|runoff|run off|drips?)) (?=(?:sotto (?:la |il |una? |l )?(?:tettoia|tetto|ombrello)|(?:under|beneath) (?:the |a |an )?(?:umbrella|roof|canopy))\b)/g,'$1, ')
 const negative=[],positive=[]
 const words=/\b(?:senza|niente|nessun[ao]?|evita(?:re)?|togli(?:ere)?|elimina(?:re)?|rimuovi|remove|omit|non(?: voglio| usare)?|no|not|without|avoid|exclude|don t|never)\b/
 for(const clause of text.split(/\b(?:but|ma|pero|invece|preferisco|solo|only|mentre|quando|anche se|while|when|even if|as(?= (?:it|the|snow|rain)\b)|e (?=fai |metti |voglio |mostra |aggiungi )|and (?=add |show |make |use )|fai(?= (?:piov|nevic)))\b|[.,:;!?\n]/)){
   const [head,...rest]=clause.split(words)
   if(head.trim())positive.push(head.trim())
   for(const ban of rest){
     const [neg,...exceptions]=ban.split(/\b(?:con|with)\b/)
     if(neg.trim())negative.push(neg.trim())
     if(exceptions.length)positive.push(exceptions.join(' ').trim())
   }
 }
 return {positive,negative}
}

// Distinguish a held temperature from a heating or cooling gesture.
// Match the subject next to the predicate, before clauses are flattened.
// This keeps a warm light or cold rain from changing the model.
function modelHeat(positive,body){
 const nouns=new RegExp(body,'g')
 let state,change
 for(const phrase of positive)for(const noun of phrase.matchAll(nouns)){
   if(/\b(?:raffredd\w*|cools|cooling|cool down|cool(?= (?:the |my )))\b/.test(phrase))change='fall'
   else if(/\b(?:scald\w*|riscald\w*|heat(?:s|ing)?|warm(?:s|ing)|warm(?= (?:the |my |up)))\b/.test(phrase))change='rise'
   const before=phrase.slice(0,noun.index)
   const after=phrase.slice(noun.index+noun[0].length).trim()
   const predicate=/^(?:che |that )?(?:deve |must |should )?(?:resta|resti|restare|rimane|rimanga|rimanere|stays?|remains?) /.exec(after)
   const adjective=/^(?:(?:e|sono|is|are) )?(cald[ao]|fredd[ao]|hot|warm|cold|cool)\b/.exec(after.slice(predicate?.[0].length??0))??
     /\b(hot|warm|cold|cool) $/.exec(before)
   if(!adjective)continue
   state=/^(?:fredd[ao]|cold|cool)$/.test(adjective[1])?'off':'hold'
   if(predicate||/\b(?:mantieni|lascia|keep|leave) (?:il |la |l |the )?$/.test(before))return state
 }
 return change??state
}

export const imprint=/\b(?:impront[ae]|compression[ei]|comprim[ie]|schiacci\w*|imprints?|impressions?|indentations?|press(?:ed|ing)?|compress(?:ed|ing)?)\b/

export function effectConstraints(brief){
 let text=brief.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
   .replace(/[^a-z0-9.,:;!?\n]+/g,' ').trim()
 // A negated verb can govern a desired component, as in "without
 // extinguishing the fire". Scope the negation to the action.
 text=text.replace(/\b(?:do not|don t|never) let (?:the )?(?:fire|flames?) go out\b/g,' fire stays lit ')
 text=text.replace(/\b(?:non (?:voglio che |far )?(?:il fuoco |le fiamme |la fiamma )?(?:si )?(?:spegn\w*|speng\w*) (?:il fuoco |le fiamme |la fiamma )?)(?=(?:sotto|mentre|con|in|when|as|while) )/g,m=>/fuoco|fiamm|fire|flame/.test(m)?' fire stays lit ':m)
 text=text.replace(/\b(?:senza|non|without|don t|do not) (?:spegn\w*|speng\w*|smorz\w*|put(?:ting)? out|extinguish\w*) (?:il |le |la |the )?(?:fuoco|fiamm[ae]|fire|flames?)\b/g,' fire stays lit ')
 // A restriction on the area being heated belongs to the verb. Preserve
 // it through the ordinary clause split, including negated instructions.
 text=text.replace(/\b((?:ri)?scald\w*) (?:solo|soltanto)\b/g,'$1 con calore localizzato')
   .replace(/\b(heat(?:s|ing)?|warm(?:s|ing)?) only\b/g,'$1 with local heat')
 text=text.replace(/\b(raffredd\w*) (?:solo|soltanto)\b/g,'$1').replace(/\b(cool(?: down)?) only\b/g,'$1')
 const {positive,negative}=clauses(text)
 const yes=positive.join(' ').replace(/ +/g,' ').trim()
 const no=negative.join(' ').replace(/ +/g,' ').trim()
 const localSnow=/\b(?:neve sul(?:la)? (?:modello|superficie|soggetto|oggetto)|snow on (?:the )?(?:model|object|subject|surface))\b/
 const frost=localSnow.test(no)||/\b(?:brina|ghiacc\w*|gel(?:o|i|a|are)|congel\w*|ice|frost|hoarfrost|freez(?:e|ing))\b/.test(no)
 const heat=/\b(?:calore|scald\w*|riscald\w*|incandescen\w*|heat(?:ing)?|warm(?:ing)?)\b/.test(no)
 const localRain=/\b(?:pioggia (?:sul(?:la)? |(?:che )?(?:tocca|colpisce|bagna) (?:il |la )?)(?:modello|superficie|soggetto|oggetto)|rain (?:on|touching|hitting) (?:the )?(?:model|object|subject|surface))\b/
 const dry=localRain.test(no)||/\b(?:bagn\w*|inzupp\w*|inumid\w*|wet(?:ting|ness)?|soak(?:ing)?|gocce sul(?:la)?|(?:water|droplets|drops) on|(?:schizz\w*|splash\w*) (?:il |la |the )?(?:modello|soggetto|model|subject))\b/.test(no)||
   /\b(?:keeps?|stays?|leaves?|remains?) (?:it |the |subject |model |surface |object |material |hot and )*dry\b/.test(yes)
 const calm=/\b(?:vento|wind|windy|inclinat[ae]|slanted)\b/.test(no)
 const noGust=/\b(?:raffica|raffiche|gusts?)\b/.test(no)
 const noVortex=/\b(?:vortic[ei]|vortex|vortices|swirls?)\b/.test(no)
 const noSpiral=/\b(?:spiral[ei]?|spirals?|twist)\b/.test(no)
 const noSurge=/\b(?:fran[ae]|valang(?:a|he)|surges?|avalanches?)\b/.test(no)
 const noRings=/\b(?:increspatur[ae]|cerchi|onde|ripples?|rings?|waves?)\b/.test(no)
 const noSplash=/\b(?:schizz\w*|spruzz\w*|splash(?:es|ing)?|spray)\b/.test(no)
 const noPulse=/\b(?:musica|music|audio|impuls[io](?: musical[ei])?|pulsazion[ei]|pulsing|reazion[ei] (?:al suono|alla musica|all audio)|(?:audio|music|sound) (?:reaction|response)|pulses?|musical hits?|accents?)\b/.test(no)
 const noBranches=/\b(?:rami|ramificazion[ei]|ramificar(?:e|si)|ramificat[aeio]|branches|branching|branched)\b/.test(no)
 // Restrict only the component named in the clause. A local snow ban
 // concerns the material, and a vertical camera move is not a rain vector.
 const noPrecipitation=/\b(?:precipitazion[ei]|precipitation|meteo|weather)\b/.test(no)
 const noFallingSnow=noPrecipitation||/\b(?:neve|nevic\w*|nevischio|blizzards?|snow(?:s|ing|y|fall|flakes?|storms?)?)\b/.test(no.replace(localSnow,' '))
 const noSteam=/\b(?:vapor[ei]|steam(?:ing)?(?! (?:engine|deck))|vapou?rs?)\b/.test(no)
 const noThaw=/\b(?:disgelo|sghiacciamento|sciogli\w*|thaw\w*|defrost\w*|melt\w*)\b/.test(no)
 const noElectricity=/\b(?:elettricita|(?:archi|arco|scaric(?:a|he)|effett[oi]) elettric(?:[io]|h?[ae])|electricity|electric(?:al)? (?:arcs?|discharges?|effects?))\b/.test(no)
 const verticalRain=/\b(?:(?:pioggia|pioviggine|piove) (?:(?:che )?cade )?(?:in )?verticale|vertical (?:rain|drizzle)|rain (?:falls?|falling) vertically)\b/.test(yes)
 const fabrics=[['silkPanel',/\b(seta|silk)\b/],
   ['heavyCurtain',/\b(sipari[oa]?|tend[ae]|curtains?)\b/],
   ['wovenBanner',/\b(bandier[ae]|flags?|drapp[oi]|banners?)\b/]]
   .filter(([,style])=>!style.test(no))
 // Quantities qualify the sources, not an interval such as "every two seconds".
 const pair=/\b(?:doppi[aoie]|double|pair(?:ed)?|interferen\w*|(?:2|due|two) (?:gocce|sorgenti|impatti|drops?|sources?|impacts?))\b/
 const noPair=pair.test(no)
 const doubleDrop=pair.test(yes)&&!noPair
 const singleDrop=/\b(?:goccia|single|(?:one|1|a) (?:drop|source|impact))\b/.test(yes)
 const cadence=/\b(?:ogni|every) (un|uno|one|due|two|tre|three|quattro|four|cinque|five|[1-9]|[12]\d|30) (?:second[oi]?|seconds?|s)\b/.exec(yes)
 const interval=cadence?({un:1,uno:1,one:1,due:2,two:2,tre:3,three:3,quattro:4,four:4,cinque:5,five:5}[cadence[1]]??Number(cadence[1])):0
 // A ban on frost is not a ban on snow outdoors.
 let selection=frost?text.replace(/\b(?:brina|ghiacc\w*|gel(?:o|i|a|are)|congel\w*|ice|frost|hoarfrost|freez(?:e|ing))\b/g,' '):text
 if(localSnow.test(no))selection=selection.replace(localSnow,' ')
 if(localRain.test(no))selection=selection.replace(localRain,' ')
 // Surface instructions are independent of the selected weather.
 const body=/\b(?:modell[oi]|superficie|soggetto|oggetto|model|object|surface|subject)\b/
 const subject=body.test(yes)
 // Scope a change of state to the object named in its clause. In
 // particular a growing crystal may accompany melting frost and vice versa.
 const ice=/\b(?:brina|ghiaccio|frost|ice)\b/
 const crystal=/\b(?:cristall[oi]|dendrit[ei]|crystals?|dendrites?)\b/
 const melts=/\b(?:disgelo|sghiacciamento|scongela\w*|defrost\w*|si sciogl\w*|sciogli\w*|fond[ae]|si ritira\w*|dissolv\w*|shrinks?|melts?|melting|thaws?|thawing)\b/
 const iceOnBody=subject&&ice.test(yes)
 const scoped=(topic,other)=>positive.flatMap(x=>x.split(/\b(?:e|and) (?=(?:la |il |the )?(?:cristall[oi]|brina|ghiaccio|crystals?|frost|ice)\b)/))
   .filter(x=>topic.test(x)||!other.test(x)).join(' ')
 const iceText=crystal.test(yes)?scoped(ice,crystal):yes
 const reverseCrystal=melts.test(positive.filter(x=>crystal.test(x)||(!ice.test(x)&&!body.test(x))).join(' '))
 const bodyText=crystal.test(yes)?scoped(body,crystal):yes
 const states={}
 const snowCover=subject&&noFallingSnow&&localSnow.test(yes)&&!frost
 if(snowCover){
   states.frost='hold'
   selection=selection.replace(localSnow,' ')
 }
 if(iceOnBody){
   states.frost=melts.test(iceText)?'fall':/\b(?:lascia|mantieni|resta|rimane|keep|leave|stays|remains)\b/.test(iceText)?'hold':'rise'
   selection=selection.replace(/\b(?:brina|ghiaccio|frost|ice)\b/g,' ')
 }
 const temperature=modelHeat(positive,body)
 if(temperature)states.heat=temperature
 const soloAssembly=/\b(?:ricomposizion[ei]|ricompon\w*|ricompor\w*|materializz\w*|reassembl\w*|materiali[sz]\w*|outro)\b/.test(yes)
 if(soloAssembly)states.assemble='rise'
 if(subject&&/\b(?:dissolv\w*|scompon\w*|disassembl\w*|disintegr\w*)\b/.test(bodyText))states.assemble='fall'
 if(subject&&/\b(?:bagn\w*|inzupp\w*|wet|wetting|soak\w*)\b/.test(yes))states.wet='rise'
 if(states.wet&&/\b(?:mantieni|lascia|rimane|resta|keep|leave|stays|remains)\b[^.,;]{0,40}\b(?:bagnat[oa]|wet|soaked)\b/.test(bodyText))states.wet='hold'
 if(subject&&/\b(?:let (?:the )?(?:material|surface|object|model|subject) dry|asciuga\w*|si asciugh\w*|dries|drying)\b/.test(yes))states.wet='fall'
 // Preserve the family when only one size or roof profile was rejected.
 if(/\b(?:bolle|bubbles)\b/.test(yes))selection=selection.replace(/\b(?:senza|niente|no|without) (?:le )?(?:bollicine|(?:tiny|small) bubbles)\b/g,' ')
 if(/\b(?:ombrell[oi]|umbrellas?)\b/.test(yes))selection=selection.replace(/\b(?:senza|niente|no|without) (?:una |la |il |a |the )?(?:tettoia|pensilina|tetto|roof|canopy)\b/g,' ')
 if(/\b(?:tettoia|pensilina|roof|canopy)\b/.test(yes))selection=selection.replace(/\b(?:senza|niente|no|without) (?:un |an |the )?(?:ombrello|umbrella)\b/g,' ')
 selection=selection.replace(/\b(?:senza vento|no wind|without wind) (?:sotto|nella|in|under)\b/g,' ')
 const preserve=/\b(?:(?:(?:lascia|mantieni) (?:intatt[ao]|invariat[ao]) (?:il |la )?(?:materiale|modello|superficie)|materiale (?:intatto|invariato|originale))|keep (?:the )?original (?:material|surface)|without (?:changing|altering) (?:the )?(?:surface|model|material))\b/.test(text)
 const keepMaterial=/\b(?:(?:materiale|superficie|modello|soggetto)(?: del modello)? (?:resta |rimane )?(?:invariat[ao]|intatt[ao]|com e)|leave (?:the )?(?:material|surface|model|object) (?:unchanged|untouched|alone))\b/.test(yes)||/\b(?:change|alter|touch|modify|altering|changing|modifying|touching) (?:the |my )?(?:material|surface|object|model)\b/.test(no)
 const roof=/\b(?:tett[oi]|roofs?|tettoi[ae]|pensilin[ae]|ombrell[oi]|canop(?:y|ies)|umbrellas?|(?:under |beneath )(?:a |the )?roof|sotto (?:il |un )?tetto|al riparo|sheltered|under cover)\b/.test(yes)
 const noJoin=/\b(?:ricompon\w*|ricompor\w+|ricomposizion\w*|materializz\w+|reassembl\w+|materializ\w+)\b/.test(no)
 const extinguish=/\b(?:spegn\w*|speng\w*|smorz\w*|extinguish\w*|go(?:es)? out)\b/
 const staysLit=/\b(?:(?:rest\w+|rima\w+|tien\w+|mantien\w+) (?:il fuoco |le fiamme )?acces[aoe]|continu(?:a|ano) a bruciare|(?:keep (?:the )?(?:fire|flames?)|(?:fire|flames?) (?:must |should )?(?:stays?|keeps?|remains?)) (?:burning|lit))\b/
 const keepFire=!noPrecipitation&&(extinguish.test(no)||staysLit.test(yes)&&!extinguish.test(yes))&&
   /\b(?:fiamm[ae]|fuoco|fire|flames?)\b/.test(yes)&&/\b(?:pioggia|piove|acquazzone|rains?|raining|downpour)\b/.test(yes)
 const flow=/\b(?:sgocciol\w*|gocciola\w*|sgronda\w*|defluss[oi]|defluisc\w*|scol[ao]\w*|gronda(?:ia|ie)?|run ?off|dripping|drips?|drain(?:age|s|ing)?|runs? off|trickl\w*)\b/
 const edge=/\b(?:bord[oi]|grondai[ae]|orlo|lati|edge|rim|sides?)\b/
 const drop=/\b(?:scorr\w*|gocc[ei]\w*|cad[aeou]\w*|scend\w*|ricad\w*|water|drop\w*|flow\w*|falls?|falling)\b/
 const runoff=roof&&(flow.test(yes)||edge.test(yes)&&drop.test(yes))&&!flow.test(no)&&!edge.test(no)
 const spark=/\b(?:scintill[ae]|favill[ae]|sparks?)\b/
 const sparksOnly=spark.test(yes)&&!spark.test(no)&&!/\b(?:elettric\w*|electric\w*|plasma|fulmin[ei]|lightning)\b/.test(yes)&&
   (/\b(?:fuoco|fiamm[ae]|fires?|flames?)\b/.test(no)||/\b(?:(?:solo|soltanto|only|just) (?:le )?(?:scintill[ae]|favill[ae]|sparks?)|sparks only)\b/.test(text))
 return {selection,yes,no,positive,negative,runoff,sparksOnly,states,frost,heat,dry,calm,preserve:preserve||keepMaterial,noJoin,roof,keepFire,extinguish:extinguish.test(yes),
   soloAssembly,noPrecipitation,snowCover,noFallingSnow,noSteam,noThaw,bareThaw:noFallingSnow&&noSteam&&!noThaw,noElectricity,verticalRain,
   noGust,noVortex,noSpiral,noSurge,noRings,noSplash,noPair,doubleDrop,singleDrop,interval,reverseCrystal,noPulse,noBranches,fabrics,
   noSmoke:/\b(?:fumo|fumata|smoke)\b/.test(no),
   noSparks:/\b(?:scintill[ae]|favill[ae]|sparks?)\b/.test(no),
   noShade:/\b(?:tett[oi]|roofs?|tettoia|ombrello|sotto (?:la |il )?tetto|under (?:the |a )?roof|umbrella|al riparo|sheltered|under cover)\b/.test(no)}
}

// Explicit state directions override inferred states. Whole-surface
// preservation and a dry policy remain hard constraints.
export function stateDirections(spec,forModel,policy){
 if(spec===undefined)return {}
 if(!forModel||!spec||typeof spec!=='object'||Array.isArray(spec))
   throw Error('ideas.states requires forModel and a state object')
 for(const [name,value] of Object.entries(spec)){
   if(!['wet','frost','heat','assemble'].includes(name)||!['rise','fall','hold','off'].includes(value))
     throw Error('ideas.states: use wet, frost, heat or assemble with rise, fall, hold or off')
   if(value!=='off'&&(policy==='preserve'||policy==='dry'&&name==='wet'))
     throw Error('ideas.states.'+name+' conflicts with surface '+policy)
 }
 return spec
}
function directStates(set,states){
 for(const [key,mode] of Object.entries(states)){
   if(mode==='off'){
     delete set[key]
     if(key==='assemble')delete set.assembly
   }else set[key]=mode==='fall'?'1-smooth(.06,.91,p)':mode==='hold'?1:'smooth(.06,.91,p)'
 }
}

// Apply constraints to both principal and additional layers, including
// the shower in a quench. Only write controls available on that world.
export function applyConstraints(shot,rules,presets){
 if(shot.set){
   directStates(shot.set,rules.states)
   if(rules.frost)delete shot.set.frost
   if(rules.heat)delete shot.set.heat
   if(rules.noJoin){
     delete shot.set.assemble
     delete shot.set.assembly
   }
   directStates(shot.set,rules.explicit??{})
 }
 for(const layer of [shot,...(shot.layers??[])]){
   if(!layer.environment)continue
   const name=presets[layer.environment].name
   const set=layer===shot?layer.ambient:layer.set
   if(name==='rain'&&rules.roof&&layer.environment!=='shelter'){
     const {roofRadius,roofY,roofDepth}=presets.shelter.set
     Object.assign(set,{roofRadius,roofY,roofDepth:/\b(?:ombrell[oi]|umbrellas?|disco|disk|circular|circolare)\b/.test(rules.yes)?0:roofDepth})
   }
   if(rules.calm){
     if(name==='dustBed')Object.assign(set,{wind:0,curl:0})
     if(name==='fabric')Object.assign(set,{wind:0,gust:0,flutter:0})
     if(['flame','plume','snow','rain'].includes(name))set.wind=0
     if(name==='rain')set.windZ=0
     if(name==='snow')set.gust=0
     if(name==='wind')Object.assign(set,{wind:0,gust:0,vortex:0,pulse:0})
   }
   if(rules.noGust&&['wind','snow','fabric'].includes(name))set.gust=0
   if(rules.noPulse)set[name==='flame'?'beat':['rain','ripples'].includes(name)?'accent':'pulse']=0
   if(name==='crystal'&&rules.noBranches)set.levels=0
   if(name==='arc'&&rules.noBranches)set.branches=0
   if(name==='rain'&&rules.verticalRain)Object.assign(set,{wind:0,windZ:0})
   if(name==='dustBed'&&rules.noVortex)set.curl=0
   if(name==='wind'&&rules.noVortex)set.vortex=0
   if(name==='granular'){
     if(rules.noSpiral||rules.noVortex)set.twist=0
     if(rules.noSurge)set.avalanche=0
   }
   if(name==='rain'&&rules.noRings)set.rings=0
   if(name==='ripples'&&!set.rainLink&&rules.interval)set.interval=rules.interval
   if((name==='rain'||name==='ripples')&&rules.noSplash){
     const inherit=set.splash??presets[layer.environment].set.splash
     if(name==='rain')set.contactLight=inherit??.72
     else if(!set.rainLink)set.dropLight=inherit??.92
     set.splash=0
   }
   if(name==='flame'){
     if(rules.noSmoke)set.smoke=0
     if(rules.noSparks)set.sparks=0
   }
 }
 trimThaw(shot,rules)
}
