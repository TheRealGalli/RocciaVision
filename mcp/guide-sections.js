// Read the page after the server's own topic selection and curation.
// Omitting section preserves the full resource, including original line endings.
export const sectionSpec={
 type:'string',minLength:1,maxLength:240,
 description:'Optional. Use index for section titles or a title from that list. A unique phrase such as pendoli also works in particle-states.'
}
const key=s=>s.normalize('NFD').toLowerCase().replace(/\p{M}/gu,'')
 .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function guideSection(page,section){
 if(section===undefined)return page
 if(typeof section!=='string'||section.length>sectionSpec.maxLength||!key(section))
   throw Error('Use a section heading or index')
 const lines=page.split(/\r?\n/),rows=[]
 let fence=null
 for(const [i,s] of lines.entries()){
   if(fence){
     if(fence.test(s))fence=null
     continue
   }
   const code=/^ {0,3}(`{3,}|~{3,})/.exec(s)
   if(code){
     fence=new RegExp('^ {0,3}'+code[1][0]+'{'+code[1].length+',}\\s*$')
     continue
   }
   const heading=/^ {0,3}##\s+(.+?)\s*$/.exec(s)
   if(!heading)continue
   if(rows.length)rows.at(-1).end=i
   rows.push({title:heading[1],name:key(heading[1]),start:i})
 }
 if(!rows.length)throw Error('This guide has no sections. Omit section to read the page.')
 const q=key(section)
 if(q==='index')return rows.map(r=>'- '+r.title).join('\n')
 const exact=rows.filter(r=>r.name===q)
 const matches=exact.length?exact:rows.filter(r=>(' '+r.name+' ').includes(' '+q+' '))
 if(!matches.length)throw Error('Section not found. Use section="index" to list headings.')
 if(matches.length>1)throw Error('More than one section matches. Choose a full heading or omit section.\n'+
   matches.map(r=>'- '+r.title).join('\n'))
 const [{start,end}]=matches
 return lines.slice(start,end).join('\n').trimEnd()
}
