import {goodName} from './formula.js'
import {causticPresets} from './core/worlds/caustics.js'
import {pendulumPresets} from './core/worlds/pendulums.js'
import {stringPresets} from './core/worlds/strings.js'
import {orbitalEnvelope} from './core/worlds/orbital.js'
import {heatPlan,applyHeat,wantsHeat} from './effect-heat.js'
import {weatherPairs,wantsDeposit,applyWeather,weatherNote,movingBody} from './effect-weather.js'
import {checkReliefOptions} from './core/rain-relief.js'
import {checkSlowMotion} from './core/world-time.js'
import {planAssembly} from './effect-assembly.js'
import {planCue} from './core/cue.js'
import {compoundRecipe,simultaneousWeather,compoundDescriptions,compoundCameras} from './effect-compounds.js'
import {effectConstraints,applyConstraints,stateDirections,imprint} from './effect-constraints.js'
import {effectCamera,effectBrief,checkLens} from './effect-camera.js'
import {pickEffects} from './effect-picker.js'

// Each recipe is ordinary particle_video input. No external files, session
// history, callbacks or automatic edits to a previous take are needed.
const rain='smooth(.25,.68,p)'
const cool='smooth(.36,.79,p)'
const steam='smooth(.03,.41,p)*(1-.83*smooth(.65,1,p))'
export const atmospherePresets={
 ...stringPresets,
 ...pendulumPresets,
 ...causticPresets,
 nodalCross:{name:'nodalPlate',about:'Croci e diagonali sulla piastra / nodal crosses',set:{tiles:2,harmonic:3,polarity:-1}},
 nodalLace:{name:'nodalPlate',about:'Reticolo di grani sulla piastra / alternating nodal lines',set:{tiles:4,harmonic:2,polarity:1}},
 nodalRose:{name:'nodalPlate',about:'I grani formano occhielli chiusi / nodal loops',set:{tiles:3,harmonic:3,polarity:1}},
 aqueductJet:{name:'jet',about:'Getto ad arco e ricaduta nella vasca / ballistic jet',set:{fan:52,split:.32,intensity:1.55}},
 weirSheet:{name:'jet',about:'Velo da uno sfioratore / waterfall sheet',set:{height:560,floorY:-302,speed:390,lift:0,gravity:1630,lead:355,width:602,radius:36,fan:0,split:.55,intensity:1.34}},
 fanFountain:{name:'jet',about:'Fontana a ventaglio / fan fountain',set:{height:159,floorY:-250,speed:602,lift:1000,gravity:1660,width:64,radius:26,fan:277,split:.16,intensity:2.28}},
 leapfrogRings:{name:'vortexRing',about:'Due anelli di fumo si sorpassano / leapfrogging smoke rings',set:{pair:1,period:4.8,core:47}},
 smokeHalo:{name:'vortexRing',about:'Un anello che ricircola / single smoke ring',set:{pair:0,radius:343,core:89,circulation:.65,folds:1.35,swirl:-14,strands:14,echo:1.2}},
 jetRings:{name:'vortexRing',about:'Coppia di anelli più stretti / fast narrow rings',set:{radius:246,core:30,gap:141,exchange:.57,period:3.3,circulation:1.45,swirl:0,folds:.2}},
 dustPress:{name:'dustBed',about:'Impronta circolare con bordo e recupero / circular imprint',set:{width:1100,depth:940,floorY:0,bed:.76,pressRadius:202,pressDepth:45,pressAt:.72,pressTime:.46,pressHold:.51,pressRelease:.8,pressMemory:.66,pressRim:.88}},
 dustSweep:{name:'dustBed',about:'Fronte di polvere e deposito / lifting dust',set:{sweep:1.6,flight:2.7,wind:165,settle:290,curl:.96}},
 chalkDust:{name:'dustBed',about:'Polvere fine in sospensione / chalk dust',set:{sweep:.72,flight:3.85,wind:-64,settle:222,response:.11,curl:1.31,bed:.18}},
 groundGust:{name:'dustBed',about:'Raffica radente / low dust gust',set:{sweep:2.15,flight:1.45,wind:270,settle:275,curl:.48,bed:.4}},
 keplerBelt:{name:'orbital',about:'Fasce ellittiche / Kepler belt',set:{seed:73,bodies:126,inner:246,outer:511,bands:4,fill:.43,eccentricity:.19,inclination:4,apsis:28,spread:3,gravity:365,radius:10,trail:.29,echo:.57,pulse:1.04}},
 cometPaths:{name:'orbital',about:'Scie di comete / comet trails',set:{seed:157,bodies:22,inner:205,outer:360,bands:3,fill:.68,eccentricity:.69,inclination:39,apsis:-21,spread:160,gravity:197,radius:17,trail:1.21,echo:.78,pulse:1.18}},
 polarSwarm:{name:'orbital',about:'Orbite inclinate / inclined swarm',set:{seed:318,bodies:57,inner:285,outer:463,bands:3,fill:.36,eccentricity:.27,inclination:156,apsis:33,spread:180,gravity:480,radius:12,trail:.77,echo:.61,pulse:1.1}},
 silkPanel:{name:'fabric',about:'Seta sospesa / hanging silk',set:{width:940,length:1020,barY:485,pitch:11,wind:330,bias:.21,gust:1.04,flutter:.55,damping:.38}},
 heavyCurtain:{name:'fabric',about:'Sipario pesante / heavy curtain',set:{width:1100,length:1060,barY:505,pitch:19,wind:170,gravity:2240,speed:440,frequency:.5,bias:-.29,gust:.74,flutter:.12,damping:.71,pulse:.78}},
 wovenBanner:{name:'fabric',about:'Drappo al vento / woven banner',set:{width:780,length:1150,barY:515,pitch:24,wind:530,speed:580,frequency:1.12,bias:.33,gust:1.15,flutter:.67,damping:.18}},
 crystalCrown:{name:'crystal',about:'Cristallo a rami larghi / broad crystal',set:{tiers:3,levels:1,width:.057,irregular:.16}},
 crystalFern:{name:'crystal',about:'Cristallo ramificato / branching crystal',set:{tiers:6,levels:2,width:.034,irregular:.85}},
 crystalStar:{name:'crystal',about:'Cristallo simmetrico / symmetric crystal',set:{tiers:4,levels:2,width:.05,irregular:0}},
 singleDrop:{name:'ripples',about:'Goccia e corona / returning splash',set:{sources:1,wavelength:175,amplitude:90,intensity:1}},
 wavePair:{name:'ripples',about:'Onde di due sorgenti sincrone / paired impulses',set:{sources:2,seed:29,amplitude:97,wavelength:158,waveSpeed:700,splash:1.16,intensity:1}},
 pond:{name:'ripples',about:'Bacino con più sorgenti / ripple pool',set:{sources:3,amplitude:76,wavelength:131,waveSpeed:560,intensity:1}},
 leafBreeze:{name:'wind',about:'Brezza fra le foglie / breeze',set:{seed:29,leaves:96,intensity:0.88,width:1900,height:1250,depth:850,size:115,driftTime:{speed:1},wind:125,fall:44,gust:0.44,vortex:0.55,response:0.36,flutter:0.72,pulse:0.6,bright:1}},
 leafGust:{name:'wind',about:'Raffiche di vento / wind gusts',set:{seed:53,leaves:194,intensity:0.92,width:2600,height:1430,depth:970,size:78,driftTime:{speed:1},wind:-485,fall:93,gust:1.65,vortex:1.18,response:0.18,flutter:1.17,pulse:1.1,bright:1}},
 leafVortex:{name:'wind',about:'Foglie nel vortice / leaves in a vortex',set:{seed:97,leaves:73,intensity:1,width:1810,height:1240,depth:750,size:142,driftTime:{speed:0.55},wind:170,fall:32,gust:0.83,vortex:1.84,response:0.29,flutter:1.31,pulse:0.78,bright:0.9}},
 fineSand:{name:'granular',about:'Sabbia fine, filo quasi verticale / fine sand',set:{bright:.96,seed:98,radius:345,mouth:0.076,funnel:0.9,angle:29,gap:540,floorY:-380,duration:9,gravity:1850,slide:0.64,avalanche:0.2,twist:0.07,pulse:0.32}},
 amberSurge:{name:'granular',about:'Frane a settori su cono ripido / amber surges',set:{bright:.96,seed:156,radius:345,mouth:0.18,funnel:1.04,angle:42,gap:465,floorY:-365,duration:6,gravity:1430,slide:1.91,avalanche:1,twist:-0.48,pulse:1.4}},
 spiralSand:{name:'granular',about:'Spirale di granelli / spiral sand',set:{bright:.96,seed:19,radius:391,mouth:0.132,funnel:1.13,angle:33,gap:491,floorY:-351,duration:7,gravity:1220,slide:1.42,avalanche:0.68,twist:2.27,pulse:0.95,flowTime:{speed:0.93}}},
 risingBubbles:{name:'bubbles',about:'Bolle in risalita / rising bubbles',set:{intensity:.95,groups:31,radius:58,surfaceY:345,height:850}},
 bubbleClose:{name:'bubbles',about:'Grandi bolle e scoppio / bubble close-up',set:{intensity:.95,groups:7,radius:118,height:760,surfaceY:260,width:660,depth:340,terminal:205,flatten:.46,sway:.48,burst:1.55}},
 effervescence:{name:'bubbles',about:'Bollicine in corrente / fast rising bubbles',set:{intensity:1,groups:74,radius:31,width:370,depth:300,terminal:390,buoyancy:1600,surfaceY:235,height:695,current:72,currentZ:-44,burst:2.1,gravity:1200,pulse:1.4}},
 magneticPool:{name:'ferrofluid',about:'Ferrofluido e poli orbitanti / magnetic pool',set:{intensity:1,field:1,level:-105,phase:{speed:.66}}},
 magneticPulse:{name:'ferrofluid',about:'Impulso magnetico centrale / magnetic pulse',set:{intensity:1,orbit:0,secondPole:0,pitch:180,height:335,reach:240,field:'1.24*smooth(.06,.3,p)*(1-smooth(.6,.9,p))',phase:0}},
 magneticPair:{name:'ferrofluid',about:'Due poli in movimento / magnetic pair',set:{intensity:1,field:1,pitch:96,orbit:226,reach:143,height:202,phase:{speed:1.04},secondPole:.68,pulse:1.5,track:1,speed:870,relax:.46,cardAngle:31}},
 shelter:{name:'rain',about:'Pioggia sopra una tettoia rettangolare / rain with a rectangular roof',set:{intensity:.91,drops:5800,speed:1100,gravity:1900,wind:85,windZ:-25,trail:.037,splash:.91,rings:.86,roofY:490,roofRadius:540,roofDepth:520}},
 fireRing:{name:'flame',about:'Due fronti lungo una corona inclinata / fire ring',set:{intensity:.95,ringRadius:315,width:78,ringTilt:24,floorY:-191,height:382,frontAngle:-90,frontSpeed:420,frontStart:0,burnTime:0,pulseSpeed:880,pulseLoss:.7,tongues:9,life:1.35,wind:28,turbulence:.75,beat:.68}},
 drizzle:{name:'rain',about:'Pioviggine e cerchi sottili / drizzle',set:{intensity:.31,drops:3500,speed:560,gravity:850,wind:44,trail:.017,splash:.26,rings:.65}},
 downpour:{name:'rain',about:'Acquazzone con spruzzi / heavy rain and splashes',set:{intensity:.91,drops:5700,speed:1100,gravity:1900,wind:-250,windZ:80,trail:.038,splash:.95,rings:.83}},
 squall:{name:'rain',about:'Pioggia obliqua nella burrasca / windblown rain',set:{intensity:1,drops:7200,speed:1250,gravity:2050,wind:760,windZ:-190,trail:.055,splash:.82,rings:.5}},
 embers:{name:'flame',about:'Braci e scintille / low fire',set:{intensity:.66,floorY:-260,width:560,height:270,wind:28,life:1.75,tongues:9,turbulence:.68,smoke:.7,sparks:.86,cooling:1.18}},
 torch:{name:'flame',about:'Torcia, fiamma stretta / torch flame',set:{intensity:.92,floorY:-375,width:245,height:700,wind:14,life:1.4,tongues:4,turbulence:.67,smoke:.24,sparks:.28,cooling:.93}},
 wildfire:{name:'flame',about:'Fiamme e faville piegate dal vento / windblown fire',set:{intensity:1,floorY:-355,width:430,height:585,wind:235,windAngle:23,life:1.55,tongues:7,turbulence:1.25,smoke:.58,sparks:1,cooling:1}},
 lightSnow:{name:'snow',about:'Nevicata leggera / quiet snow',set:{intensity:.42,wind:12,fall:78,gust:.23,size:36,flakes:42,sway:.48,settle:.93,pulse:.25}},
 blizzard:{name:'snow',about:'Bufera di neve / driven snow',set:{intensity:.96,wind:-228,fall:212,gust:1.55,size:16,flakes:168,sway:1.15,settle:.21,pulse:.84}},
 snowCrystals:{name:'snow',about:'Fiocchi in primo piano / snow crystals',set:{intensity:.71,wind:46,fall:105,gust:.81,size:46,flakes:32,sway:1.4,settle:.72,pulse:1.2}},
 steam:{name:'plume',about:'Vapore ascendente / steam',set:{intensity:.8,floorY:-430,wind:26,life:5,height:940,nozzle:22,spread:185,puffs:7,curl:1.35,scatter:.62,fade:.53,white:.76,tone:.24,pulse:.55}},
 inkCloud:{name:'plume',about:'Inchiostro in acqua / sinking ink',set:{intensity:.9,floorY:410,wind:-14,life:7,height:-890,nozzle:34,spread:245,puffs:5,curl:1.9,scatter:.45,fade:.72,white:.06,tone:.71,pulse:.36}},
 smoke:{name:'plume',about:'Fumo sottile / wick smoke',set:{intensity:.65,floorY:-390,wind:38,life:4,height:810,nozzle:7,spread:89,puffs:10,curl:.96,scatter:.37,fade:.43,white:.58,tone:.38,pulse:.23}},
 discharge:{name:'arc',about:'Scarica elettrica ramificata / forked electrical arc',set:{intensity:.95,span:1080,branches:9,reach:290,filaments:4,bend:.9,roughness:.85,width:3.8,corona:1.05,second:.68,electrodes:1}},
 plasma:{name:'arc',about:'Filamento elettrico / plasma thread',set:{intensity:.78,span:920,branches:0,filaments:1,bend:.45,roughness:.25,width:3,corona:.4,second:.18,electrodes:1}},
 lightning:{name:'arc',about:'Fulmine / branching lightning',set:{intensity:1,span:1040,branches:21,reach:360,filaments:7,bend:1.1,roughness:1.25,width:4.7,corona:1.4,second:.95,electrodes:0}}
}
const formation=(mode,about)=>({about,set:{assemble:'clamp(p*1.16,0,1)',spin:0,dust:0,assembly:{mode,seed:42}}})
const melt=(heat,about)=>({about,set:{frost:1,heat,spin:0,dust:0,
 heatSource:{center:[-320,0,180],radius:1160,speed:390,from:.25,rise:.36,hold:.55,cooldown:1.28,phaseChange:true}}})
export const surfaceEffects={
 drenchMacro:{about:'Gocce e scie in primo piano / wet beads and trails',set:{wet:'smooth(.04,.77,p)',coating:'macro'}},
 freezeMacro:{about:'Cristalli di brina in primo piano / frost highlights',set:{frost:'smooth(.04,.92,p)',coating:'macro'}},
 materializeCapillary:{about:'Coppie di gocce con collo liquido e assestamento / capillary merger',set:{spin:0,dust:0,assemble:'clamp(p*1.08,0,1)',assembly:{mode:'capillary',seed:42,span:.82,stagger:.26}}},
 materializeDrops:{about:'Gocce che si fondono e formano il modello / coalescing drops',set:{spin:0,dust:0,assemble:'clamp(p*1.08,0,1)',assembly:{mode:'coalesce',seed:42,span:.87,stagger:.3}}},
 meltToDrops:melt(.31,'Il gelo si trasforma in gocce / thaw to droplets'),
 surfaceSteam:{about:'Il calore libera vapore dal modello già bagnato / surface evaporation',
   set:{spin:0,dust:0,voice:0,wave:0,wet:1,heat:1,heatSource:{center:[-320,0,180],radius:1160,speed:390,
     from:.25,rise:.36,hold:.55,cooldown:1.28,attenuation:.35,phaseChange:true,vapor:.18}}},
 meltAndDry:melt(1,'La brina si scioglie e il modello si asciuga / thaw and dry'),
 materializeShards:{about:'Scaglie rigide che tornano al modello / reassemble in shards',set:{assemble:'clamp(p*1.16,0,1)',spin:0,dust:0,assembly:{mode:'shards',seed:42,span:.86}}},
 heatFront:{about:'Fronte di calore dalla sinistra, con raffreddamento locale / travelling heat',set:{heat:1,heatSource:{center:[-320,0,180],radius:1160,speed:390,from:.25,rise:.36,hold:.55,cooldown:1.28}}},
 localShower:{about:'Bagnato localizzato e asciugatura / local wetting and drying',set:{wet:1,wetSource:{center:[-135,640,0],radius:285,wind:[50,0],duration:1.5,halfLife:1.75}}},
 materializeRise:formation('rise','I punti salgono dal basso / rise from rest'),
 materializeWeave:formation('weave','La trama si apre e forma il soggetto / woven particles'),
 materializeShell:formation('shell','Il guscio si ricompone nella forma / hollow shell'),
 drench:{about:'Superficie bagnata e gocce in discesa / wet surface',set:{wet:'smooth(.04,.77,p)'}},
 freeze:{about:'Fronte di brina / frost spreading on the model',set:{frost:'smooth(.04,.92,p)'}},
 thaw:{about:'Disgelo e gocce / melting frost and beads',set:{frost:'1-smooth(.09,.79,p)',wet:'smooth(.12,.74,p)'}},
 incandescence:{about:'Incandescenza e raffreddamento / heat without fracture',set:{heat:'smooth(.01,.5,p)*(1-smooth(.65,.97,p))'}},
 materialize:{about:'Ricomposizione tridimensionale dagli stessi punti / assemble from a cloud',set:{assemble:'smooth(0,.82,p)',spin:0,dust:0}}
}
function recipe(id,n,model,lens){
 const tag=i=>(n+2357*i)%65536
 const rules=lens.rules
 // Keep a filament in an unprompted steam shot even if a fixed model
 // is waiting for its assembly cue. A requested
 // ignition or a fade from black still starts at zero. Never modify the
 // raw presets, an authored shot, or a model's thermal driver.
 const active=(!model||id==='steam'&&!lens.brief.trim())&&!/\b(?:dal (?:buio|nero)|dalla oscurita|da spent[aoie]|si accend\w*|accension\w*|inizia spent\w*|fade in|from (?:darkness|black)|starts? dark|ignit\w*)\b/.test(rules.yes)
 const variant=(first,...choices)=>{
   const allowed=[first,...choices.filter(Boolean)]
   return allowed[lens.variant%allowed.length]
 }
 const onlyScore=/\b(?:solo (?:con (?:la |il )?|sulla |sul |al |la |il )?(?:musica|suono|ritmo|colpo|beat)|(?:audio|music|score|beat) only)\b/i.test(lens.brief)
 const press=id==='dust'&&imprint.test(rules.yes)
 const sparks=/\b(?:favill[ae]|scintill[ae]|sparks?|brac[ei]|embers?)\b/.test(rules.yes)&&!rules.noSparks
 const drift=sparks&&/\b(?:vent[oi]|raffich[ae]|wind(?:s|y|blown)?|gusts?)\b/.test(rules.yes)&&!rules.calm
 const fireMotion=sparks?{emberDrag:id==='embers'?.28:.23,...(drift?{wind:170+tag(2)%111}:{})}:{}
 const base={mark:'pixel',...effectCamera(press?'pressed':id==='nodalPlate'&&model?'plateUnder':id==='surface'?'downpour':(compoundCameras[id]??id),n,lens),
  light:{exposure:1.22,glow:.26,whiteGlow:.04,pointShoulder:1}}
 const out=(environment,ambient,set,share=.4,other={})=>({...base,environment,ambient:{seed:tag(0),...ambient},
  ...(model?{effect:'still',material:'original',share,set:{spin:0,dust:0,bright:.59,...set}}:{}),...other})
 if(Object.hasOwn(compoundCameras,id))return compoundRecipe(id,{tag,out,model,lens})
 switch(id){
  case 'caustics':{
   const kind=/\b(?:bande|fasce|strisce|parallel[aei]|bands?|striped?|stripes?|parallel)\b/.test(rules.yes)?'lightBands':
     /\b(?:ampie|largh[ei]|larg[oa]|ampie onde|profond[aoe]|broad|wide|deep)\b/.test(rules.yes)?'broadLight':
     /\b(?:incrociat[ei]|crossed|crossing)\b/.test(rules.yes)?'waterLight':
     variant('waterLight','broadLight','lightBands')
   const floorOnly=/\b(?:solo (?:il )?(?:fondo|fondale)|floor only|bottom only)\b/i.test(lens.brief)
   const rays=floorOnly||/\b(?:raggi|rays?|fasci)\b/.test(rules.no)?0:1
   const skin=floorOnly||/\b(?:superficie|surface)\b/.test(rules.no)?0:1
   return out(kind,{rays,skin,...(model?{light:.58}:{})},{bright:.92},.55,
     {colors:{main:'#41ddd9',second:'#5576ef'}})
  }
  case 'pendulums':{
   const single=/\b(?:(?:un |un solo |singolo )?pendolo|(?:a|one|single) pendulum(?! wave\b))\b/.test(rules.yes)
   const kind=single?'wavePendulums':/\b(?:specular[ei]|a specchio|simmetric(?:i|he)|dal centro|mirror\w*|symmetric\w*)\b/.test(rules.yes)?'mirrorPendulums':
     /\b(?:campan[ae]|unison[oa]?|in fase|bells?|in sync)\b/.test(rules.yes)?'bellPendulums':
     /\b(?:ond[ae]|wave\w*)\b/.test(rules.yes)?'wavePendulums':variant('wavePendulums','mirrorPendulums','bellPendulums')
   return out(kind,{...(single?{lanes:1,radius:86,wire:4,sweep:0}:{}),
     ...(onlyScore&&!rules.noPulse?{idle:0}:{}),...(model?{light:.61,z:-390}:{})},
     {bright:.86},.45,{colors:{main:'#e8ab57',second:'#78cfdf'}})
  }
  case 'strings':{
   const kind=/\b(?:ventagli[oi]|fan|fanned)\b/.test(rules.yes)?'fanStrings':
     /\b(?:corda|intrecciat[ae]|singol[ao]|treccia|braid\w*|string)\b/.test(rules.yes)?'braidString':
     /\b(?:arp[ae]|harps?)\b/.test(rules.yes)?'harpStrings':
     /\b(?:corde|strings)\b/.test(rules.yes)?variant('harpStrings','fanStrings'):
     variant('harpStrings','braidString','fanStrings')
   return out(kind,{...(onlyScore&&!rules.noPulse?{idle:0}:{}),...(model?{light:.44,z:-260}:{})},
     {bright:.87},.41,{colors:{main:'#73e5fa',second:'#f6ae66'}})
  }
  case 'nodalPlate':{
   const kind=/\b(?:croci|croce|cross(?:es)?)\b/.test(rules.yes)?'nodalCross':
     /\b(?:reticolo|griglia|grid|lattice|lace)\b/.test(rules.yes)?'nodalLace':
     /\b(?:occhiell[oi]|anell[oi]|loop\w*|rings?)\b/.test(rules.yes)?'nodalRose':
     variant('nodalCross','nodalLace',!rules.noRings&&'nodalRose')
   const duration=Math.max(.5,Math.min(90,lens.seconds*.9))
   const scale=Math.max(1,lens.radius/450)
   return out(kind,{start:'T-t',duration,...(model?{scale,light:.7,floorY:-Math.ceil(lens.radius/scale+88)}:{})},{bright:.86},.51,
     {colors:{main:'#6cf4db',second:'#f0b765'}})
  }
  case 'jet':{
   const kind=/\b(?:sfiorator[ei]|lama|velo|cascat[ae]|weirs?|spillway|waterfalls?|sheet)\b/.test(rules.yes)?'weirSheet':
     /\b(?:fontan[ae]|ventaglio|fountains?|fan)\b/.test(rules.yes)?'fanFountain':
     lens.brief.trim()?'aqueductJet':variant('aqueductJet','fanFountain','weirSheet')
   const noFoam=/\b(?:schiuma|foam)\b/.test(rules.no)
   if(!rules.noRings&&/\b(?:onde|increspatur[ae]|cerchi sull acqua|waves?|ripples?)\b/.test(rules.yes)){
     if(rules.interval)throw Error('A continuous jet sets its own wave period. Remove the drop interval.')
     const floorY=atmospherePresets[kind].set.floorY??-268
     return out(kind,{floorY,...(noFoam?{foam:0}:{}),...(rules.noSplash?{splash:0}:{})},{},.38,
       {colors:{main:'#39aaf4',second:'#bee5fe'},layers:[{environment:'pond',share:model?.32:.44,
         set:{seed:tag(1),jetLink:1,sources:1,floorY,amplitude:78,wavelength:125,waveSpeed:520}}]})
   }
   return out(kind,{...(noFoam?{foam:0}:{}),...(rules.noSplash?{splash:0}:{})},{},.52,
     {colors:{main:'#39aaf4',second:'#bee5fe'}})
  }
  case 'surface':{
   if((rules.hasAssembly||rules.soloAssembly)&&!base.curves){
     Object.assign(base.motion,{turn:0,tilt:0,roll:0,target:[0,0,0]})
   }
   return {...base,effect:'still',material:'original',set:{spin:0,dust:0,bright:.59}}
  }
  case 'vortexRing':{
   const single=/\b(?:(?:un|singolo|uno) (?:solo )?anello|(?:one|single|a) (?:smoke |vortex )?ring)\b/.test(rules.yes)
   const fast=/\b(?:strett[io]|sottil[ie]|veloc[ei]|rapid[oi]|narrow|fast|thin)\b/.test(rules.yes)
   const kind=single||rules.noPair?'smokeHalo':fast?'jetRings':'leapfrogRings'
   const phase=tag(3)%2?0:180
   return out(kind,{phase},{},.52,{colors:{main:'#c0dafa',second:'#ffc599'}})
  }
  case 'dust':{
   if(press){
     const dt=Math.max(.4,Math.min(lens.seconds,9))
     const elastic=/\b(?:restare|rimanere|rimanga|resti|resta|stay|remain|lasciare traccia)\b/.test(rules.no)||/\b(?:elastic[oa]|scompar(?:e|ire)|sparisc[ae]|sparire|fades? away|cancell\w*|si riassorbe|elastic|disappears?|bounces? back)\b/.test(rules.yes)
     const fixed=/\b(?:si riassorbe|disappear|fades?|sparisc[ae]|scompaia|sparire)\b/.test(rules.no)||/\b(?:permanent[ei]?|rimane|rimanga|resta|persiste|stays|remains|plastic[oa]?)\b/.test(rules.yes)
     const slide=/\b(?:slitt\w*|scivol\w*|trascin\w*|slip\w*|slid\w*|drag\w*)\b/.test(rules.yes)
     return out('dustPress',{pressAt:'T-t+'+(.17*dt),pressTime:.21*dt,pressHold:.14*dt,pressRelease:.3*dt,
        pressMemory:elastic?0:fixed?1:.66,...(slide?{pressSlipX:n%2?25:-25,pressFriction:.62}:{}),
        ...(model?{floorY:-Math.ceil(lens.radius+58)}:{})},{},.51,
       {colors:{main:'#e2a56d',second:'#78cde5'}})
   }
   const kind=/\b(gess[oi]|farina|chalk|flour|polver[ei] fin[ei]|fine dust)\b/.test(rules.yes)?'chalkDust':
     !rules.noGust&&/\b(radent[ei]|rasoterra|low gust|ground gust)\b/.test(rules.yes)?'groundGust':
     variant('dustSweep','chalkDust',!rules.noGust&&'groundGust')
   const one=/\b(deposita\w*|si posa\w*|una volta|si ferma\w*|settles?|settling|once|single gust)\b/.test(rules.yes)
   const twice=/\b(andata e ritorno|due (?:raffiche|passaggi)|(?:ri)?torn\w* (?:al punto|al posto|alla posizione|all origine)|back and forth|two gusts|return gust)\b/.test(rules.yes)
   const preset=atmospherePresets[kind].set
   const period=preset.sweep+preset.flight
   const passes=twice?2:one?1:0
   const factor=passes?Math.min(1,(.94*lens.seconds-(passes-1)*.18)/(passes*period)):1
   const sweep=Math.max(.2,preset.sweep*factor),flight=Math.max(.6,preset.flight*factor)
   return out(kind,{passes,sweep,flight,...(passes?{gustAt:'T-t'}:{}),...(model?{floorY:-365}:{})},{},.43,
     {colors:{main:'#ecae6c',second:'#72c6e8'}})
  }
  case 'orbital':{
   const kind=/\b(comet[ae]?|comets?)\b/.test(rules.yes)?'cometPaths':
     /\b(polar[ei]?|inclinat[ei]|inclined|swarm)\b/.test(rules.yes)?'polarSwarm':
     /\b(anell[io]|fasc[ei]a?|belt|rings?)\b/.test(rules.yes)?'keplerBelt':
     variant('keplerBelt','cometPaths','polarSwarm')
   const preset=atmospherePresets[kind].set
   const ambient={}
   if(model){
     // Make room for a sphere of the requested radius around the focus.
     // Scale the entire orbit for a large model, never just the bodies.
     const e=kind==='cometPaths'?.32:kind==='polarSwarm'?.21:.12
     const reference=Math.min(520,lens.radius)
     const inner=Math.max(preset.inner,Math.ceil((reference+1.34*preset.radius+12)/(1-e)))
     Object.assign(ambient,{inner,outer:inner+131,eccentricity:e,gravity:935,scale:Math.max(1,lens.radius/520)})
   }
   if(/\b(sci[ae]|trails?|tails?|code)\b/.test(rules.no))ambient.trail=0
   if(/\b(retrograd[aoie]|al contrario|reverse|backwards)\b/.test(rules.yes))ambient.retrograde=1
   if(/\b(circolar[ei]|circular)\b/.test(rules.yes))ambient.eccentricity=0
   const bounds=orbitalEnvelope({...preset,...ambient})
   const radius=Math.max(lens.radius,(ambient.scale??1)*bounds.outerRadius)
   const view=effectCamera(id,n,{...lens,radius})
   return out(kind,ambient,{},.51,{...view,colors:{main:'#57d4ee',second:'#ffac58'}})
  }
  case 'fabric':{
   const allowed=rules.fabrics
   const kind=(allowed.find(([,style])=>style.test(rules.yes))??allowed[lens.variant%allowed.length])[0]
   // A dense sheet behind a translucent point cloud can drown out
   // the foreground in additive light. Preserve standalone fabric.
   const backdrop=model?{z:-Math.max(680,lens.radius+230),light:.23}:{z:-350}
   return out(kind,backdrop,{bright:.88},.52,{colors:{main:'#39aaf4',second:'#f78948'}})
  }
  case 'crystal':{
   const kind=/\b(simmetric\w*|symmetric\w*|star|stella)\b/.test(rules.yes)?'crystalStar':
    /\b(ramificat\w*|dendrit\w*|branching|fern)\b/.test(rules.yes)?'crystalFern':
    variant('crystalCrown','crystalFern','crystalStar')
   const duration=Math.min(90,Math.max(.5,.9*lens.seconds))
   const reverse=rules.reverseCrystal
   return out(kind,{turn:-27,tilt:16,roll:-9,z:model?-390:0,duration,
    ...(reverse?{clock:duration+'-t'}:{})},{},.55,{colors:{main:'#72d9ff',second:'#bd88ff'}})
  }
  case 'ripples':{
   const kind=rules.doubleDrop?'wavePair':rules.singleDrop?'singleDrop':
     variant('pond','singleDrop',!rules.noPair&&'wavePair')
   return out(kind,model?{floorY:-320}:{},{},.52,{colors:{main:'#4acbfd',second:'#a187fe'}})
  }
  case 'rainBasin':{
   // The surface follows four of the visible streams with identical ballistics.
   const shared={seed:tag(0),intensity:1,width:1530,depth:1340,floorY:model?-320:-180,height:1240,speed:550,gravity:1540}
   const shower={...shared,drops:48,wind:180,windZ:-35,rings:0,splash:.75}
   return out('pond',{...shared,rainLink:1,sources:4,waveSpeed:620,wavelength:112,amplitude:89},
     {wet:'smooth(.04,.77,p)'},.46,{colors:{main:'#4acbfd',second:'#a187fe'},
     layers:[{environment:'drizzle',share:model?.21:.28,set:shower}]})
  }
  case 'leaves':{
   const kind=rules.calm?'leafBreeze':
    !rules.noVortex&&/vortic|vortex|swirl/.test(rules.yes)?'leafVortex':
    !rules.noGust&&/raffica|raffiche|gusts?/.test(rules.yes)?'leafGust':
    /brezza|breeze/.test(rules.yes)?'leafBreeze':
    variant('leafBreeze',!rules.noGust&&'leafGust',!rules.noVortex&&'leafVortex')
   return out(kind,{},{},.52,{colors:{main:'#e8ab57',second:'#62ba99'}})
  }
  case 'sand':{
   const spiral=!rules.noSpiral&&!rules.noVortex
   const kind=spiral&&/spira|vortic/.test(rules.yes)?'spiralSand':
    !rules.noSurge&&/fran|surge|avalanche/.test(rules.yes)?'amberSurge':
    /fine|sottil/.test(rules.yes)?'fineSand':
    variant('fineSand',!rules.noSurge&&'amberSurge',spiral&&'spiralSand')
   const preset=atmospherePresets[kind].set
   // Leave time after the last grain exits the neck for the slope to settle.
   const flowTime={speed:Math.min(16,(preset.duration+preset.slide+1)/lens.seconds)}
   return out(kind,{flowTime,...(model?{z:-345}:{})},{},.57,{colors:{main:'#edaf49',second:'#b85836'}})
  }
  case 'smoke':return out('smoke',{wind:24+tag(3)%45,intensity:active?'(.16+.84*smooth(0,.15,p))*(1-.65*smooth(.57,.98,p))':'smooth(0,.15,p)*(1-.65*smooth(.57,.98,p))'},{},.38)
  case 'bubbles':{
   const detail=/\b(macro|grandi|enormi|big|large|close[ -]up)\b/i.test(lens.rules.yes)
   const tiny=/\b(bollicine|piccole|effervescenza|fizz|tiny|small)\b/i.test(lens.rules.yes)
   const style=detail?'bubbleClose':tiny?'effervescence':/macro|close up|large|small|piccole/.test(lens.rules.no)?
      'risingBubbles':['risingBubbles','bubbleClose','effervescence'][lens.variant]
   return out(style,{intensity:'.37+.6*smooth(.02,.31,p)'},
    {wet:'.76+.18*smooth(.13,.82,p)'},.44,{colors:{main:'#47d9fe',second:'#b487ff'}})
  }
  case 'ferrofluid':{
   const single=/\b(un polo|centrale|single pole|one pole|impulso|pulse)\b/i.test(lens.rules.yes)
   const dual=/\b(due poli|doppio|two poles|dual)\b/i.test(lens.rules.yes)
   const style=single?'magneticPulse':dual?'magneticPair':/impulso|pulse|due poli|two poles/.test(lens.rules.no)?
      'magneticPool':['magneticPool','magneticPair','magneticPulse'][lens.variant]
   return out(style,{...(model?{level:-345}:{})},
    {assemble:'clamp(p*1.35,0,1)',assembly:{mode:'rise',seed:tag(0),span:.8}},.48,
    {colors:{main:'#315cff',second:'#ee788b'}})
  }
  case 'fireRing':return out('fireRing',{...fireMotion,...(active?{frontStart:-Math.min(.48,lens.seconds*.08)}:{}),frontSpeed:Math.min(20000,Math.max(1,Math.PI*315/(.53*lens.seconds))),frontAngle:n%2?-90:90},
    {heat:'.84*smooth(.06,.68,p)'},.52)
  case 'shelter':return out('shelter',{...(rules.runoff?{runoff:900}:{}),roofDepth:/\b(ombrell[oi]|umbrellas?|disco|disk|circular|circolare)\b/i.test(lens.rules.yes)?0:520},
    {},.42)
  case 'wildfire':return out('wildfire',{intensity:active?'.12+.88*smooth(0,.27,p)':'smooth(0,.27,p)',wind:105+tag(2)%161,...fireMotion},{heat:'smooth(.08,.72,p)'},.59)
  case 'embers':
   if(rules.sparksOnly||rules.vapor)return out('embers',{...fireMotion,sparksOnly:1,sparks:1,smoke:0,
     height:905,width:765,floorY:-380,life:1.55,emission:3,light:model?1.52:2.35,intensity:1},{},.52,
     {light:{exposure:1.28,glow:.47,whiteGlow:.075,pointShoulder:1}})
   return out('embers',{...fireMotion,intensity:'.8-.55*smooth(.33,.99,p)'},{heat:'.68-.59*smooth(.21,.98,p)'},.45)
  case 'downpour':return out('downpour',{intensity:'.18+.78*smooth(.04,.4,p)'},{wet:'smooth(.1,.77,p)'},.39)
  case 'drizzle':return out('drizzle',{wind:24+tag(2)%68},{wet:'.24+.41*smooth(.14,.81,p)'},.28)
  case 'squall':return out('squall',{wind:(n%2?1:-1)*(556+tag(3)%211)},{wet:'.72+.28*smooth(.04,.68,p)'},.43)
  case 'quench':return out('torch',{intensity:(active?'(.13+.87*smooth(0,.19,p))':'smooth(0,.19,p)')+'*(1-'+cool+')',smoke:.68,width:435},
   {heat:'smooth(.01,.23,p)*(1-'+cool+')',wet:'smooth(.34,.89,p)'},.34,
   {layers:[{environment:'downpour',share:model?.34:.53,set:{seed:tag(1),intensity:rain,wind:-135}}]})
  case 'blizzard':return out('blizzard',{intensity:'.15+.85*smooth(.04,.5,p)'},{frost:'smooth(.09,.92,p)'},.48)
  case 'thaw':return out('steam',{intensity:'.74*'+steam},{...surfaceEffects.thaw.set},.27,
   {layers:[{environment:'lightSnow',share:model?.16:.38,set:{intensity:'.58*(1-smooth(.08,.51,p))',seed:tag(1)}}]})
  case 'steam':return out('steam',{intensity:active?'(.13+.87*smooth(0,.41,p))*(1-.83*smooth(.65,1,p))':steam},{wet:'smooth(.1,.84,p)'},.38)
  case 'ink':return out('inkCloud',{curl:1.3+(tag(2)%90)*.01},{assemble:'smooth(0,.84,p)'},.54,
   {colors:{main:'#5cf2de',second:'#a668ff'}})
  case 'discharge':return out('discharge',{branches:7+tag(2)%7},{heat:rules.noPulse?.33:'.33+.4*kick'},.48,
   {colors:{main:'#37bcff',second:'#b05dff'}})
  case 'aurora':return out('plasma',{electrodes:0,filaments:7,phase:{speed:.52},second:.77,bend:1.45,width:6,corona:1.46},
   {assemble:'smooth(.06,.91,p)'},.54,{colors:{main:'#18edbb',second:'#957bff'}})
  default:throw Error('Missing particle recipe '+id)
 }
}
// Only use names from this fixed list and from the supplied score.
// Modulate the envelope, so extinguished emitters stay off during a hit.
const trackOrder={
 caustics:['scoreEffects','scoreMusic','stereoWidth','scoreDrive','energy'],
 pendulums:['scoreMusic','scorePulse','midEnergy','scoreDrive','energy'],
 strings:['scoreMusic','scorePulse','highEnergy','scoreDrive','energy'],
 nodalPlate:['scoreMusic','scorePulse','highEnergy','scoreDrive','energy'],
 jet:['scoreMusic','scoreDrums','scoreEffects','scorePulse','energy'],
 vortexRing:['scoreMusic','scoreDrums','scoreVoice','midEnergy','energy'],
 dustBed:['scoreDrums','scoreEffects','midEnergy','scoreDrive','energy'],
 orbital:['scoreMusic','scorePulse','scoreEffects','stereoWidth','energy'],
 fabric:['scoreMusic','scoreVoice','midEnergy','scoreDrive','energy'],
 crystal:['scoreEffects','scoreMusic','highEnergy','scorePulse','energy'],
 ripples:['scoreEffects','scoreMusic','highEnergy','scorePulse','energy'],
 wind:['scoreMusic','stereoWidth','scorePulse','scoreDrive','energy'],
 granular:['scoreDrums','scoreBass','lowEnergy','scoreDrive','energy'],
 ferrofluid:['scoreBass','lowEnergy','scorePulse','scoreDrive','energy'],
 bubbles:['scoreEffects','highEnergy','scoreMusic','attackFlux','energy'],
 flame:['scoreDrums','scorePulse','lowEnergy','scoreDrive','energy'],
 rain:['attackFlux','scorePulse','highEnergy','scoreDrums','energy'],
 plume:['scoreVoice','scoreMusic','midEnergy','scoreDrive','energy'],
 snow:['stereoWidth','scoreMusic','highEnergy','scoreDrive','energy'],
 arc:['scoreEffects','attackFlux','scoreBass','scorePulse','energy']
}
function respond(shot,signals){
 const used=[]
 if(!shot.environment&&(shot.set?.frost||shot.set?.wet||shot.set?.heat)){
   const signal=['scoreDrive','scoreMusic','midEnergy','energy'].find(s=>signals.includes(s))
   if(signal){
     // Move the crystalline highlight, leaving the melt curve monotonic.
     shot.set.bright='.53+.11*clamp('+signal+',0,1)'
     used.push(signal)
   }
 }
 for(const layer of [shot,...(shot.layers??[])]){
   if(!layer.environment)continue
   const {name,set}=atmospherePresets[layer.environment]
   // Flight and pool share one forcing signal. Keep jet intensity fixed.
   if(shot.layers?.some(l=>l.set.jetLink))continue
   const signal=trackOrder[name].find(key=>signals.includes(key))
   if(!signal)continue
   const target=layer===shot?layer.ambient:layer.set
   // Keep the two impact gates identical. Modulate only the illumination
   // of a linked pool so a beat never invents or cancels an impact.
   const key=shot.ambient.rainLink||target.runoff?'light':name==='ferrofluid'?'field':['wind','granular','fabric'].includes(name)?'bright':'intensity'
   const base=target[key]??set[key]??1
   const mix=name==='rain'?.12:name==='snow'?.1:.24
   target[key]='('+base+')*('+(1-mix)+'+'+mix+'*clamp('+signal+',0,1))'
   if(!used.includes(signal))used.push(signal)
 }
 return used
}
// A weather request does not imply contact with a supplied surface.
// "preserve" removes all state envelopes. "dry" only withholds moisture.
function surfaceRule(brief,policy){
 if(policy!=='auto')return policy
 const text=brief.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,' ')
 const cover=/\b(al riparo|sotto (?:la )?tettoia|sotto (?:un |l )?ombrello|sheltered|under cover|indoors|dietro (?:un |il )?vetro)\b/
 const preserve=/\b(solo (?:il )?(?:meteo|ambiente)|weather only|environment only|(?:senza|non) (?:toccare|alterare|cambiare|modificare) (?:il |la |l )?(?:modello|superficie|materiale|oggetto)|keep (?:the )?(?:model|material|surface) unchanged|superficie invariata)\b/
 const dry=/\b((?:senza|non|niente|evita di) (?:che |si |far |farlo |farla |di |il |la |modello |oggetto |superficie |effetto )*(?:bagn\w*|inumid\w*|umidita|condensa)|(?:resta |rimane |rimanga |lascia |mantieni |deve restare )?asciutt[aoie]|(?:keeps?|stays?|remains?|leaves?) (?:the |it |model |object |material |surface )*dry|without (?:getting |making |the |model |object |surface )*(?:wet|wetting)|(?:do not|don t|never|no) (?:get |make |the |model |object |surface |it )*(?:wet|wetting|moisture)|dry (?:model|object|surface))\b/
 if(preserve.test(text))return 'preserve'
 if(cover.test(text))return 'sheltered'
 if(/\basciutt[aoie]\b.{0,50}\b(?:poi|quindi) (?:si )?(?:bagn\w*|inzupp\w*)\b/.test(text))return 'auto'
 return dry.test(text)?'dry':'auto'
}
const airOnly={
 caustics:'Le onde rifrangono la luce e la concentrano sul fondo',
 pendulums:'I pendoli di lunghezze diverse si separano e tornano in fase',
 strings:'Le corde vibrano e riflettono l’onda ai due estremi',
 nodalPlate:'I grani si raccolgono lungo le linee nodali della piastra vibrante',
 jet:'Un getto descrive un arco fino al piano della vasca',
 surface:'Il gesto riguarda solo la superficie',
 vortexRing:'Due anelli di fumo si sorpassano',
 dust:'La polvere si solleva e ricade sul piano',
 orbital:'Corpi in orbita passano attorno a un fuoco comune',
 fabric:'Una piega scende lungo il tessuto sospeso dal bordo superiore',
 crystal:'Un cristallo cresce dal nucleo e apre nuovi rami',
 ripples:'Le onde si allargano e si smorzano nel bacino',
 rainBasin:'Le onde seguono quattro flussi di pioggia sul piano libero',
 leaves:'Le foglie si piegano e ruotano in aria',
 sand:'La sabbia scende e si deposita sul pendio',
 ...compoundDescriptions,
 smoke:'Un filo di fumo sale e si disperde',
 bubbles:'Le bolle salgono, si appiattiscono e si aprono in superficie',
 ferrofluid:'Le punte del ferrofluido seguono il campo magnetico',
 fireRing:'Due fronti di fiamma si incontrano lungo la corona',
 shelter:'Un riparo orizzontale intercetta la pioggia',
 wildfire:'Fiamme piegate dal vento',downpour:'Pioggia battente',quench:'La pioggia smorza le fiamme',
 blizzard:'La bufera di neve si intensifica',thaw:'La neve si dirada mentre sale il vapore',
 discharge:'La scarica elettrica si ramifica',ink:'L’inchiostro scende e si diffonde',
 embers:'Le braci si raffreddano',drizzle:'Pioggia sottile e cerchi a terra',
 aurora:'Filamenti elettrici lenti e colorati',squall:'Pioggia spinta di lato dal vento',steam:'Il vapore si espande e si dirada'
}
function describe(id,shot,policy,rules){
 if(shot.set?.heatSource?.vapor)return (shot.ambient?.sparksOnly?'Le faville seguono il vento. ':'')+'Il calore attraversa la superficie già bagnata. I punti si alzano come vapore solo dove l’acqua evapora e tornano alla posa iniziale.'
 const settings=[shot.ambient??{},...(shot.layers??[]).map(l=>l.set)]
 const noRings=settings.some(s=>s.rings===0||(s.contactLight??s.splash)===0)
 const words=[id==='wildfire'&&shot.layers?'Arriva la pioggia e il fuoco rimane acceso':
  shot.ambient?.runoff?'La pioggia scorre fino al bordo del riparo e ricade a terra':
  id==='pendulums'&&shot.ambient.lanes===1?'Un pendolo oscilla attorno al perno fisso':
  shot.environment==='mirrorPendulums'?'Due onde di pendoli si allontanano dal centro':
  shot.environment==='bellPendulums'?'I pendoli oscillano in fase con una spinta a cascata':
  shot.environment==='braidString'?'Un’onda percorre i tre trefoli di una corda e ritorna':
  shot.environment==='fanStrings'?'Le corde a ventaglio entrano in vibrazione una dopo l’altra':
  id==='jet'&&shot.environment==='weirSheet'?'Un velo d’acqua scavalca il bordo dello sfioratore':
  id==='jet'&&shot.environment==='fanFountain'?'Un ventaglio d’acqua si apre e ricade nella vasca':
  id==='vortexRing'&&shot.environment==='smokeHalo'?'Il fumo ricircola attorno a un solo anello':
  id==='snowToRain'&&simultaneousWeather(rules.yes)?'Neve e pioggia cadono insieme per tutta la ripresa':
  shot.environment==='dustPress'?(shot.ambient.pressMemory===0?'L’impronta si riassorbe fino a tornare al piano':'La pressione lascia un’impronta con un bordo rialzato'):
  shot.ambient?.sparksOnly?(shot.ambient.wind>=170?'Il vento porta via le scintille che si raffreddano':'Le scintille si alzano e si spengono in volo'):
  id==='embers'&&shot.ambient.emberDrag&&shot.ambient.wind>=170?'Il vento trascina le scintille che si raffreddano':
  id==='dust'&&shot.ambient.passes===2?'Una seconda raffica riporta la polvere al punto di partenza':
  id==='orbital'&&shot.environment==='cometPaths'&&shot.ambient.trail!==0?'Comete con una scia curva passano attorno al centro':
  id==='crystal'&&shot.ambient.clock?'I rami del cristallo si ritirano verso il nucleo':
  id==='crystal'&&shot.ambient.levels===0?'Sei bracci crescono dal nucleo del cristallo':
  id==='fabric'&&shot.ambient.wind===0&&shot.ambient.pulse===0?'Il tessuto pende fermo dal bordo superiore':
  id==='fabric'&&shot.ambient.wind===0?'Il tessuto resta sospeso in aria calma e reagisce agli impulsi':
  id==='discharge'&&shot.ambient.branches===0?'Una scarica elettrica attraversa la scena':
  id==='thaw'&&shot.environment==='downpour'?'La pioggia accompagna il disgelo':
  id==='thaw'&&!shot.environment?'Il disgelo interessa solo il modello':
  id==='thaw'&&shot.environment==='lightSnow'?'La neve si dirada':
  id==='thaw'&&!shot.layers?.length?'Sale il vapore':
  id==='drizzle'&&noRings?'Pioggia sottile':
  id==='thunderstorm'&&noRings?'Un fulmine illumina la pioggia':
  id==='wildfire'&&rules.flameHeat?'La fiamma trasmette calore al modello':
  id==='wildfire'&&shot.ambient.wind===0?'Le fiamme salgono in aria calma':airOnly[id]]
 if(id!=='shelter'&&settings.some(set=>set.roofRadius>0))
   words.push('il riparo intercetta le gocce')
 if(weatherPairs.includes(id)&&shot.layers)
   words.push(shot.layers[0].environment==='lightSnow'?'la neve cade nella scena':'la pioggia cade nella scena')
 if(!shot.set)return words.join(', ')+'.'
 if(policy==='preserve')return words.join(', ')+'. Il materiale del modello resta invariato.'
 if(rules.flameHeat){
   words.push('il modello fisso si scalda vicino alla fiamma con inerzia di '+rules.flameHeat.inertia+' s')
   if((rules.explicit.heat??rules.states.heat)==='fall')words.push('il guadagno termico si attenua')
   if(rules.flameHeat.phaseChange)words.push('la dose termica può sciogliere la brina e poi far evaporare l’acqua')
 }
 if(shot.set.frost&&!rules.flameHeat?.phaseChange)words.push(shot.set.frost===1?'la brina rimane sul modello':String(shot.set.frost).startsWith('1-smooth')?'la brina si ritira':'la brina avanza')
 const fall=key=>String(shot.set[key]).startsWith('1-')
 if(shot.set.heat&&!rules.flameHeat)words.push(shot.set.heat===1?'il modello resta caldo':fall('heat')?'il modello si raffredda':
   id==='quench'&&String(shot.set.heat).includes('1-')?'il calore si spegne':
   id==='embers'&&String(shot.set.heat).startsWith('.68-')?'si attenua l’incandescenza':'il modello si scalda')
 if(shot.set.assemble)words.push(shot.set.assemble===1?'la forma resta composta':fall('assemble')?'i punti si separano':'i punti si ricompongono')
 if(shot.set.wet)words.push(shot.set.wet===1?'la superficie resta bagnata':fall('wet')?'la superficie si asciuga':'la superficie si bagna')
 if(policy==='dry')words.push('la superficie resta asciutta')
 return words.join(', ')+'.'
}
export function effectIdeas(options={}){
 if(!options||typeof options!=='object'||Array.isArray(options)||
   Object.keys(options).some(k=>!['brief','slowMotion','cue','states','assembly','relief','flameHeat','vapor','wetFlow','recent','count','seed','forModel','signals','drive','surface','camera','seconds','radius'].includes(k)))
   throw Error('ideas needs brief, slowMotion, cue, states, assembly, relief, flameHeat, vapor, wetFlow, recent, count, seed, signals, drive, surface, camera, seconds, radius or forModel')
 const {brief='',recent=[],seed=Math.floor(Math.random()*2147483648),count=3,forModel=false,signals=[],surface='auto',camera='auto',seconds=6,radius=450}=options
 if(typeof forModel!=='boolean'||typeof brief!=='string'||brief.length>1500||!Array.isArray(recent)||recent.length>64)
   throw Error('ideas: use a brief up to 1500 characters, up to 64 recent IDs and a boolean forModel')
 if(!Array.isArray(signals)||signals.length>128||!Array.from(signals).every(s=>typeof s==='string'&&s.length<=100))
   throw Error('ideas: signals must list at most 128 signal names')
 if(!['auto','dry','preserve'].includes(surface))throw Error('ideas.surface must be auto, dry or preserve')
 const rules=effectConstraints(effectBrief(brief))
 const namedDrive=options.drive
 if(namedDrive!==undefined&&(typeof namedDrive!=='string'||!namedDrive.trim()||!signals.includes(namedDrive)||
    ['attackFlux','t','T','p','beat','bar'].includes(namedDrive)||rules.noPulse))
   throw Error('ideas.drive requires an available continuous signal and an enabled pulse. Use cue and framePeaks for attackFlux.')
 if(namedDrive!==undefined)goodName(namedDrive,'ideas.drive')
 rules.forModel=forModel
 rules.hasAssembly=options.assembly!==undefined
 const avoidDry=/\b(?:asciutt[aoie]|dry)\b/.test(rules.no)
 const declared=surfaceRule(rules.noShade||avoidDry?rules.yes:brief,surface)
 const localHeat=options.flameHeat!==undefined||wantsHeat(rules)
 const hasDirection=Object.keys(rules.states).length||Object.keys(options.states??{}).length||rules.hasAssembly||wantsDeposit(rules)
 const wetDirection=options.states?.wet??rules.states.wet
 const dryingUnderCover=['hold','fall'].includes(wetDirection)&&!rules.dry&&declared!=='dry'
 const policy=surface!=='auto'?surface:
   rules.preserve||declared==='preserve'?'preserve':
   rules.roof||declared==='sheltered'?(dryingUnderCover||localHeat&&!rules.dry&&declared!=='dry'?'auto':hasDirection?'dry':'preserve'):
   rules.dry||declared==='dry'?'dry':'auto'
 rules.policy=policy
 rules.explicit=stateDirections(options.states,forModel,policy)
 // Runoff belongs to a roof. Only infer surface flow when the body and
 // the motion of water are both named in a positive request.
 const filmMotion=/\b(?:colatur[ae] (?:d |di )?acqua|(?:gocce|acqua) (?:che )?(?:colano|cola|scivolano|scorrono|scorre|scendono)|(?:col[ai]|scivol[ai]|scend(?:ere|ono)|scorrer?e) (?:le )?(?:gocce|acqua)|(?:water|drops|droplets) (?:running|sliding|flowing|run|slide|flow) down|rivulets)\b/
 rules.filmMotion=!rules.roof&&filmMotion.test(rules.yes)&&
   /\b(?:superficie|modello|corpo|oggetto|model|body|object|surface)\b/.test(rules.yes)
 if(options.wetFlow!==undefined||rules.filmMotion&&forModel&&policy==='auto'&&wetDirection!=='off'){
   const state=rules.explicit.assemble??rules.states.assemble
   if(options.wetFlow!==undefined&&options.wetFlow!=='gravity'||!forModel||policy!=='auto'||
      wetDirection==='off'||rules.hasAssembly||['rise','fall'].includes(state)||movingBody.test(rules.yes))
     throw Error('ideas.wetFlow requires gravity and a stationary wet model')
   rules.wetFlow=true
 }
 if(options.relief!==undefined){
   if(!forModel)throw Error('ideas.relief needs forModel')
   if(rules.runoff)throw Error('Roof runoff needs a floor without ideas.relief')
   checkReliefOptions(options.relief)
   if(options.assembly!==undefined||['rise','fall','off'].includes(rules.explicit.assemble??rules.states.assemble))
     throw Error('ideas.relief requires a static model without assembly')
   if(/\b(?:burrasc\w*|obliqu\w*|diagonal\w*|windblown|squall|sideways|vento forte)\b/.test(rules.yes))
     throw Error('ideas.relief requires vertical rain and a single static model')
   rules.relief=true
 }
 if(rules.sparksOnly&&options.flameHeat!==undefined)throw Error('ideas.flameHeat needs a flame. Sparks alone do not heat a surface.')
 rules.flameHeat=heatPlan(options.flameHeat,rules)
 const mist=/\b(?:evapor\w*|vapore|steam|vapou?r)\b/.test(rules.yes)
 const object=/\b(?:modell[oi]|soggett[oi]|superficie|oggett[oi]|materia(?:le)?|models?|subjects?|surfaces?|objects?|material)\b/.test(rules.yes)
 const film=/\b(?:bagnat[oaie]|umid[oaie]|inzuppat[oaie]|wet|damp|soaked|moist)\b/.test(rules.yes)
 const local=forModel&&mist&&object&&film&&!rules.noSteam&&!rules.heat&&policy==='auto'&&
   !/\b(?:sfondo|dietro|ambient\w*|background|behind|fiamm[ae]|fire|fuoco|flames?|pioggia|rain|neve|snow)\b/.test(rules.yes)
 if(options.vapor!==undefined||local){
   const share=options.vapor===undefined ? .18 : options.vapor
   if(!Number.isFinite(share)||share<=0||share>.25)throw Error('ideas.vapor must be a fraction in (0,.25]')
   if(!forModel||policy!=='auto'||rules.noSteam||rules.heat||rules.hasAssembly||rules.flameHeat||rules.relief||
      rules.explicit.wet&&rules.explicit.wet!=='fall'||rules.explicit.heat&&rules.explicit.heat!=='hold'||
      rules.explicit.assemble||rules.explicit.frost||rules.states.assemble||rules.states.heat==='off')
     throw Error('ideas.vapor needs one stationary, initially wet model with a fixed radial heat source')
   rules.vapor=share
 }
 const assembly=planAssembly(options.assembly,forModel,policy,rules,options.cue)
 const lens={brief,camera,seconds,radius,rules,varyPose:camera==='auto'&&recent.length>0}
 checkLens(lens)
 if(options.slowMotion!==undefined)checkSlowMotion(options.slowMotion,options.cue!==undefined)
 if(options.cue!==undefined)planCue({from:0,to:seconds,fps:30,cue:options.cue})
 const choices=pickEffects({rules,recent,seed,count,omitExcluded:true,withReason:true})
 // When the memory fills up, the same IDs typically have the same visit
 // count. Fold their order into the gesture as well as the camera.
 const history=recent.length===64?recent.reduce((a,id)=>{
   for(const c of id)a=Math.imul(a^c.charCodeAt(0),16777619)
   return (a^(a>>>13))>>>0
 },seed^2166136261):0
 const rotation=recent.length===64?history:recent.length?
   recent.length+(count===1?0:Math.imul(seed,0x9e3779b9)>>>8):seed
 const ideas=choices.map(({id,reason,weather,geometry},i)=>{
   const visits=recent.filter(k=>k===id).length
   // Vary the direction of rotation as well as the seed so an alternating
   // pair with consecutive seeds does not always return the same preset.
   const variant=(seed+visits*(1+(Math.floor(seed/3)%2))+(history>>>16))%3
   // In a ten-shot selection, space three moves by 3, 3 and 4 positions.
   const guided=count===10?[0,3,6].includes(((rotation>>>0)%10+i)%10):(rotation+i)%3===1
   const move=camera==='auto'&&guided&&!(id==='surface'&&(rules.hasAssembly||rules.soloAssembly))
   const shot=recipe(id,(seed+history+i*5903+visits*30203)%65536,forModel,{...lens,varyPose:lens.varyPose||i>0,variant,move})
   if(weather){
     const environment=weather==='blizzard'?'lightSnow':weather
     if(forModel)shot.share=.4
     shot.layers=[{environment,share:forModel?.21:.31,set:{seed:(shot.ambient.seed+2357)%65536}}]
   }
   if(id==='wildfire'&&rules.keepFire){
     if(forModel)shot.share=.36
     shot.layers=[{environment:'downpour',share:forModel?.34:.46,set:{seed:(shot.ambient.seed+2357)%65536,intensity:rain,wind:-135}}]
   }
   if(options.slowMotion!==undefined)shot.slowMotion={...options.slowMotion}
   if(options.cue!==undefined){
     const keys=shot.curves?.[0]?.keys
     const at=keys?(keys[1][0]+keys[2][0])/2:.5
     shot.cue={at,easing:'c2',...options.cue}
     if(keys)shot.cameraTiming={radius}
   }
   applyConstraints(shot,rules,atmospherePresets)
   if(rules.vapor){
     const surface=structuredClone(surfaceEffects.surfaceSteam.set)
     surface.heatSource.vapor=rules.vapor
     shot.sourceTiming='shot'
     shot.set={bright:.6,...surface}
   }
   applyWeather(shot,geometry,rules,radius,atmospherePresets)
   applyHeat(shot,rules,radius)
   if(!shot.environment){
     delete shot.slowMotion
     shot.autoVeil=false
   }
   assembly?.(shot,seed+i+visits,i)
   let explicitRelief
   if(rules.relief){
     const relief={...options.relief}
     // Previous moisture can dry under a roof even when new drops cannot reach the body.
     if(rules.roof&&dryingUnderCover&&relief.coat===undefined)relief.coat=false
     const layer=[shot,...(shot.layers??[])].find(l=>atmospherePresets[l.environment]?.name==='rain')
     if(!layer)throw Error('ideas.relief requires a rain layer')
     explicitRelief=relief
     Object.assign(layer===shot?shot.ambient:layer.set,{wind:0,windZ:0,relief})
   }
   if(shot.set&&policy!=='auto'){
     delete shot.set.wet
     if(policy==='preserve'){
       shot.set={spin:0,dust:0}
     }
   }
   if(rules.wetFlow){
     const body=shot.set
     // Remove optional movement from the chosen preset only. Incompatible
     // authored motion was rejected above.
     delete body.assembly
     delete body.assemble
     body.wet??=1
     Object.assign(body,{spin:0,wave:0,voice:0,dust:0,wetFlow:'gravity'})
   }
   if(shot.set&&(shot.set.wet||shot.set.frost)&&/\b(?:macro|primo piano|dettaglio|close up|closeup)\b/.test(rules.yes))
     shot.set.coating='macro'
   let why=describe(id,shot,policy,rules)+' '+reason+weatherNote(geometry,radius)
   if(rules.wetFlow)why+=' Le colature ottiche seguono la pendenza del modello fermo. L’acqua non passa fra campioni.'
   if(rules.vapor)why+=' Usa un modello fermo. Il fronte parte 0,25 s dopo l’ingresso della ripresa. L’emissione è proporzionale all’umidità iniziale e alla dose di calore ricevuta.'
   if(weather&&['pendulums','strings'].includes(id))why+=' Le precipitazioni non urtano i fili o le masse.'
   if(id==='fabric'&&forModel)why+=' La luce del tessuto è attenuata per lasciare visibile il modello. Per un soggetto opaco puoi attivare video.occlusion.'
   if(id==='caustics'&&forModel)why+=' La luce si concentra sul piano del fondo. La nuvola non è un bersaglio ottico.'
   if(id==='nodalPlate')why+=' I grani iniziano a raccogliersi all’ingresso della ripresa. Per proseguire fra più inquadrature assegna lo stesso secondo assoluto ad ambient.start. La piastra è indipendente dai modelli.'
   if(id==='jet'&&shot.layers?.some(l=>l.set.jetLink))why+=' Le onde partono dal centro di impatto del getto dopo il tempo di volo.'
   if(id==='jet'&&forModel)why+=' L’acqua raggiunge il piano della vasca. Non sono previste collisioni con la nuvola.'
   if(id==='vortexRing'&&forModel)why+=' Gli anelli possono attraversare il modello. Il moto è calcolato senza collisioni.'
   if(rules.relief){
     if(geometry?.kind!=='relief')why+=' Le gocce verticali colpiscono la prima superficie della nuvola fissa, approssimata su una griglia. Possono passare fra punti radi.'
     if(shot.set.wet)why+=explicitRelief.coat===false?' L’umidità segue una curva indipendente dagli impatti.':' Si bagnano soltanto le parti esposte.'
   }
   if(shot.environment==='dustPress'){
     why+=' Il contatto al centro è calcolato dall’inizio della ripresa. Per fissarlo sul tempo assoluto del video imposta ambient.pressAt in secondi.'
     if(forModel)why+=' Il modello è indipendente. Per simulare il contatto allinea il suo punto inferiore al piano.'
   }
   if(id==='dust'&&shot.ambient.passes){
     const {sweep,flight,passes}=shot.ambient
     why+=' La prima raffica parte all’inizio della ripresa. Per proseguirla tra più inquadrature usa lo stesso valore numerico di ambient.gustAt in secondi.'
     const needed=passes*(sweep+flight)+(passes-1)*.18
     if(needed>=seconds)why+=' La ripresa può terminare prima della ricaduta. Prevedi almeno '+(Math.ceil(10*needed)+1)/10+' s.'
   }
   const used=rules.noPulse?[]:respond(shot,signals)
   // An impulse can govern a cue without also driving brightness.
   // Preserve the same frame-bin ownership in that case.
   if(shot.cue?.prefer==='attackFlux'&&signals.includes('attackFlux')&&!used.includes('attackFlux'))used.push('attackFlux')
   // Optional envelope for the delayed impulse. The caller decides
   // whether to retain native events or route an envelope for this video.
   const bass=shot.environment==='magneticPair'
   const preferred=bass?['scoreBass','lowEnergy','scorePulse','energy']:['scoreDrums','scorePulse','lowEnergy','energy']
   const fixedBed=shot.environment==='dustPress'&&!shot.layers?.length
   const drive=shot.environment&&!fixedBed&&!rules.noPulse&&(namedDrive??preferred.find(k=>signals.includes(k)))
   if(namedDrive&&fixedBed)throw Error('ideas.drive cannot drive a dust imprint. Set ambient.pressAt to schedule pressure.')
   if(namedDrive&&!drive)throw Error('ideas.drive needs a responding environment. For a model alone, use cues or material controls.')
   // A reduced timing table must also retain the physical driver and
   // any available envelope used only to locate the camera accent.
   const required=new Set(used)
   if(drive)required.add(drive)
   // Track 1 can read the legacy bass envelope directly. Track 0 uses
   // kick events, which the caller already preserves in timing.hits.
   else if(bass&&!rules.noPulse&&signals.includes('bass'))required.add('bass')
   if(shot.cue){
     const key=shot.cue.prefer??'auto'
     for(const name of key==='auto'?['kick','rise']:[key])if(signals.includes(name))required.add(name)
   }
   return {id,why,shot,signals:used,requiredSignals:[...required],...(used.includes('attackFlux')?{framePeaks:['attackFlux']}:{}),
     ...(!fixedBed&&!rules.noPulse&&['leaves','steam','smoke','ink','blizzard','fabric','dust','vortexRing','jet','nodalPlate','strings','caustics'].includes(id)?{worldMotion:['kick']}:{}),
     ...(drive?{worldTracks:{[bass?'bass':'kick']:drive}}:{})}
 })
 return {seed,forModel,ideas,...(forModel?{surface:policy}:{}),...(forModel?{next:'Add your model as source to each chosen shot before preview.'}:{}),
   ...(ideas.length<count?{warning:'Not enough compatible ideas. Review exclusions.'}:{})}
}
