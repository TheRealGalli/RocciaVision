// CPU only. Exercise the same constraints, selector, states and camera
// recipes as particle_catalog. No project, pack or audio is needed.
import assert from 'node:assert/strict'
import {effectIdeas,atmospherePresets} from '../../engine/effect-ideas.js'
const options=(brief,o)=>({brief,forModel:true,count:1,seed:0,...o})
const list=(brief,o)=>effectIdeas(options(brief,o)).ideas
const one=(brief,o)=>{
  const q=list(brief,o)[0]
  assert(q,brief)
  return q
}
const shot=(brief,o)=>one(brief,o).shot
const world=s=>atmospherePresets[s.environment]?.name

for(const forModel of [false,true]){
  const q=one('Fai piovere ma senza bagnare il modello',{forModel})
  assert.equal(q.id,'downpour')
  assert(!q.shot.set?.wet&&!q.shot.ambient.relief&&!q.shot.ambient.z)
  assert.doesNotMatch(q.why,/si bagna/)
  if(!forModel)assert.doesNotMatch(q.why,/modello|superficie/)
  for(const brief of ['Solo gelo sul modello','Wet the model, no rain','Frost on the model without snow',
                      'Bagnato sul soggetto senza pioggia','Brina senza neve','Solo ghiaccio sulla superficie']){
    const picks=list(brief,{forModel,count:6,slowMotion:{}})
    assert.equal(picks.length,+forModel,brief)
    if(!forModel)continue
    const [{id,shot:s}]=picks
    assert.equal(id,'surface')
    assert(!s.environment&&!s.layers&&!s.share&&!s.slowMotion)
    assert.equal(s.autoVeil,false)
    const target=/Wet|Bagnato/.test(brief)?'wet':'frost'
    assert(s.set[target],brief)
    assert(!s.set.snowSettle)
  }
  for(const brief of ['Snow under an umbrella','Neve sotto la tettoia']){
    const s=shot(brief,{forModel})
    assert.equal(world(s),'snow')
    assert(!s.set?.frost&&!s.set?.wet)
  }
}

for(const radius of [160,450,970])for(const brief of [
 'Rain in the background', 'Pioggia lontana dietro il modello', 'Pioggia senza toccare il modello',
 'Rain on a stationary model, no contact','Pioggia dietro il vetro','Solo neve fuori dalla finestra',
 'Neve e pioggia insieme sullo sfondo','Only weather outside the window']){
 const picks=list(brief,{radius,count:6})
 assert(picks.length)
 for(const {shot:s} of picks){
   assert(!s.set.wet&&!s.set.frost,brief)
   for(const layer of [s,...(s.layers??[])]){
     const a=layer===s?s.ambient:layer.set
     const name=world(layer)
     assert(['rain','snow'].includes(name))
     if(name==='rain')assert.equal(a.windZ,0)
     // Worst-case forward extent from the prescribed flight equations.
     const reach=name==='rain'?.5*a.depth+.46*192:.42*a.depth+36+1.35*100
     assert(a.z+reach< -radius,brief)
   }
 }
}
assert(shot('Pioggia solo fuori, il modello resta bagnato').set.wet===1)
assert(shot('Pioggia fuori fuoco').set.wet)
assert(!shot('Pioggia che colpisce la tettoia, soggetto asciutto').ambient.relief)
assert(shot('Pioggia senza vento che colpisce il modello').ambient.relief)
assert(shot('No rain touching the model, rain behind the glass').ambient.z<0)
const foreground=shot('Tessuto e pioggia sullo sfondo')
assert.equal(world(foreground),'fabric')
assert.equal(foreground.ambient.z,shot('Tessuto').ambient.z)
assert(foreground.layers[0].set.z< -1000)
for(const forModel of [false,true])for(const seed of [0,1,2]){
  for(const [brief,primary,weather] of [
    ['Pendoli a specchio con pioggia sullo sfondo','pendulums','rain'],
    ['Arpa nella neve sullo sfondo','strings','snow'],
    ['Pendulum wave, snow in the background','pendulums','snow'],
    ['Corde con pioggia sullo sfondo','strings','rain']]){
    const q=one(brief,{seed,forModel})
    const s=q.shot
    assert.equal(world(s),primary)
    assert.equal(world(s.layers[0]),weather)
    const {z,depth}=s.layers[0].set
    assert(z+depth/2+96<=(s.ambient.z??0)-(primary==='strings'?100:300))
    assert(!s.set?.wet&&!s.set?.frost)
    assert.match(q.why,/non urtano/)
  }
}
const sky=shot('Pioggia con fulmini sullo sfondo')
assert.equal(world(sky),'rain')
assert(sky.ambient.z< -1000&&!sky.set.wet)
assert.equal(world(sky.layers[0]),'arc')
assert.equal(sky.layers[0].set.z,undefined)
const mixed=shot('Pioggia che colpisce il modello e un tessuto')
assert.equal(world(mixed),'fabric')
assert(!mixed.ambient.relief)
assert(mixed.layers[0].set.relief)
assert.equal(mixed.layers[0].set.windZ,0)
assert(!shot('Pioggia sul modello').ambient.relief)
assert.equal(shot('Rain in the background',{forModel:false}).ambient.z,undefined)
assert.equal(list('Solo pioggia esterna, senza il modello').length,0)
for(const brief of ['Pioggia verticale che colpisce la geometria del modello',
                    'La nuvola viene colpita verticalmente dalle gocce di pioggia',
                    'Drizzle bouncing off the model','Pioggia che rimbalza sul modello, la camera si muove']){
  const s=shot(brief)
  assert.equal(world(s),'rain')
  assert.deepEqual(s.ambient.relief,{})
  assert.equal(s.ambient.wind,0)
  assert.equal(s.ambient.windZ,0)
  assert.equal(s.set.spin,0)
  assert.equal(s.set.dust,0)
  assert(!shot(brief,{forModel:false}).ambient.relief)
}
const mask=shot('Rain hitting the model under an umbrella')
assert(mask.ambient.relief)
assert.equal(mask.ambient.roofDepth,0)
assert(!mask.set.wet)
for(const brief of ['Vertical rain hitting a rotating model','Pioggia obliqua che colpisce il modello',
                    'Rain hitting the model in the background'])
 assert.throws(()=>one(brief),/relief/)
assert.throws(()=>one('Rain in the background',{relief:{}}),/relief/)
assert.throws(()=>one('Rain hitting the model',{assembly:{}}),/relief/)
assert.throws(()=>one('Snow settling on the moving model'),/snowSettle/)
assert.throws(()=>one('Neve che si deposita sulla superficie',{states:{assemble:'rise'}}),/snowSettle/)
for(const [brief,depth] of [
 ['Neve che si deposita sul modello sotto una pensilina',520],
 ['Snow settling on the model under an umbrella',0]
]){
  const s=shot(brief)
  assert.equal(world(s),'snow')
  assert.equal(s.set.snowSettle.roof.depth,depth)
  assert(s.set.frost&&!s.set.wet)
}
assert(shot('Brina sulle superfici rivolte verso l’alto').set.snowSettle)
assert(!shot('Snow falling, no frost on the model').set.frost)
assert(!shot('Neve senza depositarsi sul modello').set.frost)
assert.equal(shot('Snow without settling on the floor').ambient.settle,0)
for(let seed=0;seed<16;seed++){
  const picks=list('',{seed,count:6,recent:['surface']})
  assert(!picks.some(q=>q.id==='surface'))
}
for(const brief of ['Piove sullo sfondo mentre la fiamma scalda solo il lato sinistro del modello',
                    'Rain in the background while a flame heats only the left side of the model']){
  const s=shot(brief)
  assert.equal(world(s),'flame')
  assert(s.set.heatSource.flame&&s.ambient.x<0&&!s.set.wet)
  assert.equal(world(s.layers[0]),'rain')
  assert(s.layers[0].set.z<-1000)
}
for(const brief of ['Fai piovere ma senza bagnare il modello','Rain hits the model but keeps it dry']){
  const all=list(brief,{count:6})
  assert(all.length>=2)
  assert(all.every(q=>world(q.shot)==='rain'&&!q.shot.set.wet))
}
for(const brief of ['La pioggia colpisce il tetto sopra il modello','Rain on a roof, not the model',
                    'Pioggia che colpisce una tettoia, non il modello']){
  const s=shot(brief)
  assert.equal(s.environment,'shelter')
  assert(!s.ambient.relief&&!s.set.wet)
}
for(const brief of ['Pioggia senza il modello, senza schizzi','Rain in the background, no model and no wind',
                    'A flame heats only the left side, no model'])assert.equal(list(brief).length,0)
for(const brief of ['Rain hits a rotating surface','La pioggia colpisce la superficie che ruota'])
  assert.throws(()=>one(brief),/relief/)
for(const brief of ['Local heat from a flame on a moving surface','Fiamma con calore localizzato, ruota la superficie',
                    'Fiamma con calore localizzato, mantieni il modello freddo'])
  assert.throws(()=>one(brief),/flameHeat/)
for(const brief of ['Neve sul modello senza precipitazioni','Snow on the model without snowfall'])
  assert.equal(shot(brief).set.frost,1)
for(const brief of ['Disgelo della brina sul modello senza neve né vapore','Defrost the ice on the model without snow or steam']){
  const melt=shot(brief)
  assert(!melt.environment)
  assert.match(melt.set.frost,/^1-/)
}
for(const brief of ['Una bandiera già coperta di neve, niente precipitazioni','Fire stays lit while raining, no weather']){
  for(const {shot:s} of list(brief,{count:6}))for(const layer of [s,...(s.layers??[])])
    assert(!['rain','snow'].includes(world(layer)))
}
const onlyHeat=shot('Solo calore sul modello senza fiamme')
assert(onlyHeat.set.heat&&!onlyHeat.environment&&onlyHeat.autoVeil===false)
assert.match(shot('Fiamma con calore localizzato, il modello si raffredda').set.heat,/1-smooth/)
console.log('Weather intent OK. Separate drops, relief, masks, dry material and model-only states.')
