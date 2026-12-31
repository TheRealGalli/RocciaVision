import {references,kinds} from '../engine/references.js'
export function registerReferences(tool,{proj,s,n,b,txt,home}){
 tool('references','Find visual references',
  'Before creating a visual, reuse local assets and measurements. Optional public metadata on a miss. No media downloads.',
  {query:s('Short keywords, Italian or English',{minLength:1,maxLength:100}),project:proj,
   kind:s('Filter by primary kind or an additional indexed role',{enum:kinds}),limit:n('1–5, default 3',{minimum:1,maximum:5}),
   inspectTake:b('Return candidate gesture times from the first matched performance'),
   commonsCategory:s('Optional public Wikimedia category sent on a miss, e.g. Galloping horses'),
   online:s('Only if requested. Poly Haven collection on a local miss',{enum:['hdris','models','textures']})},
  ['query'],async a=>[txt(await references(home,a))],true,true)
}
