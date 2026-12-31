// index.js: our elements. Each .jsx exports about, props {name:[default,'what it is']}, pure (true: time only, jumps are free) and the component.
// The list is read from the files themselves: a new element is a new file.
import fs from'node:fs';import path from'node:path';import{fileURLToPath}from'node:url'
const HERE=path.dirname(fileURLToPath(import.meta.url));let list=null
export const names=()=>fs.readdirSync(HERE).filter(f=>f.endsWith('.jsx')).map(f=>f.slice(0,-4)).sort()
export async function elements(){if(list)return list;let E;try{E=await import('esbuild')}catch{throw new Error('the web elements need the package esbuild: run "npm install" in the folder of the MCP')}
  // only about and props survive: the drawing part is thrown away before reading
  const empty={name:'empty',setup(b){b.onResolve({filter:/^(visions|react)/},a=>({path:a.path,namespace:'none',sideEffects:false}));b.onLoad({filter:/.*/,namespace:'none'},()=>({contents:'module.exports={}',loader:'js'}))}}
  const N=names(),r=await E.build({stdin:{contents:N.map((n,i)=>`export{about as a${i},props as p${i}}from"./${n}.jsx"`).join(';'),resolveDir:HERE},bundle:true,write:false,format:'esm',jsx:'automatic',treeShaking:true,logLevel:'silent',plugins:[empty]}),M=await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'))
  return list=Object.fromEntries(N.map((n,i)=>[n,{name:n,about:M['a'+i],props:M['p'+i]}]))}
