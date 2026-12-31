import assert from 'node:assert/strict'
import {inspectForms} from '../../engine/form-study.js'
import {qualityReport} from '../../engine/quality.js'
const plan={film:'19',family:'cristallo',scenes:[{silhouette:'prisma',motion:'sfaldamento',origin:'faccia',return:'reticolo',detail:'venature'}]}
assert.equal(inspectForms(plan).status,'pass')
assert.equal(inspectForms([plan,{...plan,film:'20',family:'ambra'}]).status,'fail')
assert.equal(inspectForms({...plan,family:'Arborizzazione di seta'}).status,'fail')
assert.equal(inspectForms({...plan,mechanical:true}).status,'fail')
assert.equal(inspectForms({...plan,scenes:[{...plan.scenes[0],silhouette:'onda',motion:'rotazione'}]}).status,'fail')
assert(qualityReport({duration:2,acts:[{world:'mist'}]},{direction:'sigillo',requireForms:true}).issues.some(x=>x.code==='form-study'))
console.log('Studio delle forme verificato')
