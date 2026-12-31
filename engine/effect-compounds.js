// The same ID, description and family tuple are shared by the selector and
// the shot builder. Camera IDs refer to existing slow passages.
export const compounds=[
 ['ignition','electric fire','La scarica raggiunge la base e accende il fuoco','discharge'],
 ['rainToSnow','rain ice','Le gocce lasciano il posto ai fiocchi','blizzard'],
 ['snowToRain','ice rain','La nevicata lascia il posto alla pioggia','thaw'],
 ['boil','liquid vapor','Le bolle si aprono in superficie e sale il vapore','bubbles'],
 ['thunderstorm','rain electric','Un fulmine illumina la pioggia e i cerchi al suolo','downpour']
]
export const compoundDescriptions=Object.fromEntries(compounds.map(([id,,text])=>[id,text]))
export const compoundCameras=Object.fromEntries(compounds.map(([id,,,camera])=>[id,camera]))

// These take pre-separated, lower-case, unaccented clauses. Never allow a
// denied component to reappear via a compound, even as a second suggestion.
export function matchCompounds(yes,no,requested,excluded){
 const bolt=/\b(?:fulmin[ei]|lamp[io]|saett[ae]|folgor[ei]|scaric(?:a|he)|scoss[ae] elettrich?[ae]|lightning|thunderbolts?|electri(?:c|cal) (?:discharges?|sparks?|arcs?))\b/
 const hot=/\b(?:fuo(?:co|chi)|fiamm[ae]|incendi[oi]|fires?|flames?|wildfires?|blaze|ignition)\b/
 const ignite=/\b(?:innesc\w*|accend\w*|appicc\w*|incendi\w*|divamp\w*|ignit\w*|kindl\w*|sets? fire|catch(?:es)? fire)\b/
 const cold=/\b(?:neve|nevic\w*|fiocchi|gelo|gelata|brina|ghiaccio|snow\w*|ice|frost|blizzard)\b/
 const rain=/\b(?:piogg\w*|piov\w*|acquazzon[ei]|temporal[ei]|rain(?:s|y|fall|falls|ing|storms?|drops?)?|downpours?|drizzl\w*|thunderstorms?)\b/
 const gas=/\b(?:boll[ae]|bollicin[ae]|effervescenza|bubbles?|bubbling|bubbly|fizz(?:ing)?)\b/
 const steam=/\b(?:vapor[ei]|evapor\w*|steam(?:ing)?|vapou?rs?)\b/
 const boiling=/\b(?:boll(?:ono|ire|endo|ent[ei]|itura)|(?:acqua|liquido|zuppa) (?:che )?bolle|bolle (?:l acqua|il liquido)|ebollizione|boil(?:s|ing|ed)?)\b/
 // Explicitly reversed actions must not be proposed as their opposite.
 const before=(first,last)=>{
  const left=first.exec(yes),right=last.exec(yes)
  if(!left||!right||left.index>=right.index)return false
  const gap=yes.slice(left.index+left[0].length,right.index).trim()
  return gap==='to'||/\b(?:divent\w*|trasform\w*|pass\w*|si fa|si muta|poi|prima di|prima del(?:la)?|provoca|seguit[oa] da|then|turn\w*|changes?|becomes?|into|before|triggers?|followed by)\b/
   .test(gap)
 }
 const choose=(id,want,ban)=>{
  if(ban||excluded.has(id)){excluded.add(id);return}
  if(want)requested.set(id,7)
 }
 const electric=bolt.test(yes)||requested.has('discharge')
 const noBolt=bolt.test(no)||excluded.has('discharge')||/\b(?:elettricita|electricity|scariche elettriche|archi elettrici|arco elettrico|electric arc|electrical arc|electric shocks?)\b/.test(no)
 const wet=rain.test(yes)||requested.has('downpour')||requested.has('drizzle')
 const noRain=rain.test(no)||excluded.has('downpour')
 choose('ignition',electric&&(hot.test(yes)||ignite.test(yes)||requested.has('wildfire')),
   before(hot,bolt)||noBolt||hot.test(no)||ignite.test(no)||excluded.has('wildfire'))
 const reverse=before(rain,cold)||/\b(?:raintosnow|dalla pioggia alla neve|from rain to snow)\b/.test(yes)
 choose('rainToSnow',reverse,
   noRain||cold.test(no)||excluded.has('blizzard')||before(cold,rain)||simultaneousWeather(yes)||
   /\b(?:raintosnow|passaggio alla neve)\b/.test(no)||requested.has('snowToRain'))
 choose('snowToRain',/\bsnowtorain\b/.test(yes)||(wet&&(cold.test(yes)||requested.has('blizzard'))),
   noRain||cold.test(no)||excluded.has('blizzard')||reverse||/\b(?:snowtorain|disgelo|sciogli\w*|melt\w*|thaw\w*)\b/.test(no))
 const boil=boiling.test(yes)&&/\b(?:liquid[oi]?|acqua|water|soup|zuppa|ebollizione|bollitura|boil(?:ing)?)\b/.test(yes)
 choose('boil',boil||((gas.test(yes)||requested.has('bubbles'))&&steam.test(yes)),
   before(steam,gas)||gas.test(no)||steam.test(no)||boiling.test(no)||excluded.has('bubbles')||excluded.has('steam'))
 choose('thunderstorm',electric&&wet,before(bolt,rain)||noBolt||noRain)
}

// Use the ordinary recipe tag/out functions so a subject is always optional.
// Every envelope multiplies the signal response later, so a silent phase
// of one layer stays dark even under a strong hit on its preferred track.
export const simultaneousWeather=text=>/\b(?:insieme|contemporane\w*|simultane\w*|mista|misto|together|at the same time|all the way|throughout|mixed|simultaneous\w*)\b/.test(text)
export function compoundRecipe(id,{tag,out,model,lens}){
 const layer=(environment,withModel,alone,set)=>({
   environment,share:model?withModel:alone,set:{seed:tag(1),...set}
 })
 const side=tag(3)%2?1:-1
 switch(id){
  case 'ignition':{
   const span=840
   const arc='.1+.9*smooth(.17,.33,p)'
   const burn='smooth(.34,.62,p)'
   return out('discharge',{span,electrodes:0,branches:5+tag(2)%6,reach:240,
    intensity:'('+arc+')*(1-smooth(.36,.54,p))'}, {heat:'.92*smooth(.37,.73,p)'},.24,
    {colors:{main:'#48caff',second:'#a98aff'},layers:[layer('torch',.43,.59,{
      floorY:-span/2,height:660,width:365,wind:side*(18+tag(4)%46),
      intensity:burn+'*(1-.18*smooth(.78,1,p))'
    })]})
  }
  case 'rainToSnow':{
   const floorY=-415,wind=side*(20+tag(2)%66)
   return out('downpour',{floorY,wind,windZ:0,trail:.028,intensity:'.93*(1-smooth(.26,.64,p))'},
     {wet:'1-smooth(.32,.78,p)',frost:'smooth(.36,.79,p)'},.39,
     {colors:{main:'#69cfff',second:'#b1b8ff'},layers:[layer('lightSnow',.29,.46,{
       floorY,wind,fall:143,flakes:100,size:29,gust:.23,intensity:'.87*smooth(.28,.65,p)'
     })]})
  }
  case 'snowToRain':{
   const floorY=-415,wind=side*(20+tag(2)%66),ice='1-smooth(.28,.71,p)'
   if(simultaneousWeather(lens.rules.yes))
     return out('lightSnow',{floorY,wind,fall:127,flakes:100,size:25,gust:.18,intensity:.69},
       {wet:'.57*smooth(.06,.73,p)'},.29,
       {colors:{main:'#69cfff',second:'#b1b8ff'},layers:[layer('downpour',.39,.54,{
         floorY,wind,windZ:0,trail:.024,intensity:.72
       })]})
   return out('lightSnow',{floorY,wind,fall:143,flakes:100,size:29,gust:.23,
    intensity:'.87*(1-smooth(.22,.62,p))'}, {frost:ice,wet:'smooth(.36,.77,p)'},.29,
    {colors:{main:'#69cfff',second:'#b1b8ff'},layers:[layer('downpour',.39,.54,{
      floorY,wind,windZ:0,trail:.028,intensity:'.93*smooth(.29,.69,p)'
    })]})
  }
  case 'boil':{
   const surfaceY=model?80:0
   return out('effervescence',{surfaceY,height:555,groups:53,radius:36,width:445,depth:315,
     current:3*side,currentZ:0,burst:1.12,crown:.82,
     intensity:'(.19+.81*smooth(.01,.29,p))*(1-.49*smooth(.63,.98,p))'},
    {wet:'.64*smooth(.41,.84,p)'},.38,
    {colors:{main:'#54d5ff',second:'#a193ff'},layers:[layer('steam',.28,.42,{
      floorY:surfaceY,height:575,nozzle:84,spread:178,life:3.3,wind:side*(9+tag(2)%23),
      intensity:'.89*smooth(.31,.67,p)'
    })]})
  }
  case 'thunderstorm':{
   const span=890,at=.39+.025*(tag(2)%4)
   const d=Math.min(.29,Math.max(.07,.68/lens.seconds))
   const t=f=>+(at+d*f).toFixed(5)
   const strike='smooth('+t(0)+','+t(.29)+',p)*(1-smooth('+t(.46)+','+t(1)+',p))'
   return out('downpour',{floorY:-span/2,wind:side*(150+tag(4)%160),windZ:-65,
     intensity:'.33+.61*smooth(.03,.34,p)',splash:'.46+.54*'+strike,rings:'.54+.46*'+strike},
    {wet:'.2+.8*smooth(.06,.68,p)'},.47,
    {colors:{main:'#71cfff',second:'#a18cff'},layers:[layer('lightning',.18,.27,{
      span,branches:12+tag(5)%7,reach:275,width:4.1,intensity:strike
    })]})
  }
  default:throw Error('Unknown compound '+id)
 }
}
