import fs from 'node:fs'
import assert from 'node:assert/strict'
import {guideSection} from '../../mcp/guide-sections.js'
import {selection} from '../../mcp/ai-view.js'
import {inspectArguments} from '../../mcp/ai-validate.js'
import {registerSolids} from '../../mcp/solids.js'

let schema,examples=0,sections=0
registerSolids((name,_title,_help,properties,required)=>{
  if(name==='solid_studio')schema={type:'object',properties,required,additionalProperties:false}
},{proj:{type:'string'}})
for(const topic of ['solids','solids-motion','solids-build','toolkit']){
  const page=fs.readFileSync(new URL('../../guides/'+topic+'.md',import.meta.url),'utf8')
  for(const entry of guideSection(page,'index').split('\n')){
    const section=guideSection(page,entry.slice(2))
    assert.equal(selection(section,{}).page,undefined,'Split before compact paging cuts off '+entry)
    sections++
  }
  if(topic==='solids')for(const match of page.matchAll(/```json\n([\s\S]*?)\n```/g)){
    const result=inspectArguments(schema,JSON.parse(match[1]))
    assert(result.valid,JSON.stringify(result.errors))
    examples++
  }
}
assert(examples>=8 && sections>=21)
console.log('Complete compact guide sections',sections,'structurally valid solid requests',examples)
