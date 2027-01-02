import assert from 'node:assert/strict'
import fs from 'node:fs'
import {areas} from '../../engine/toolkit/index.js'
import {guideSection} from '../../mcp/guide-sections.js'
import {view} from '../../mcp/ai-view.js'

let examples=0
const broken=[]
for(const area of areas){
  const guide=fs.readFileSync(new URL('../../guides/toolkit-'+area+'.md',import.meta.url),'utf8')
  for(const heading of guideSection(guide,'index').split('\n')){
    const section=guideSection(guide,heading.slice(2))
    const pages=[]
    let offset=0
    do{
      const page=view(section,{offset})
      pages.push(page.value)
      offset=page.next
    }while(offset!==undefined)
    assert.equal(pages.join(''),section)
    for(const block of section.matchAll(/```json\n([\s\S]*?)\n```/g)){
      JSON.parse(block[1])
      if(!pages.some(page=>page.includes(block[0])))broken.push(area+' / '+heading)
      examples++
    }
  }
}
assert.deepEqual(broken,[])
assert(examples>=18)
console.log(areas.length,'toolkit guides,',examples,'complete JSON blocks in compact sections')
