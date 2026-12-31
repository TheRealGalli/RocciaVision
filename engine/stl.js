// STL surfaces for the same particle sampler as OBJ / GLB.
// Inverse of writeStl in glb.js: millimetres, Z up -> metres, Y up.
import fs from 'node:fs'
import path from 'node:path'
import {inside} from './scenefile.js'
import {toLin} from './color.js'

const MAX_FACES=2_000_000
const linear5=Float32Array.from({length:32},(_,i)=>toLin(i/31))

// Store faces directly in typed arrays. Keep an ASCII solid as a slice of the
// shared vertex storage. Colour data is allocated only for a coloured STL.
function surface(capacity){
 if(capacity>MAX_FACES)throw Error('STL: reduce the model to 2 million triangles')
 const pos=new Float32Array(9*capacity),nor=new Float32Array(9*capacity),meshes=[]
 let col=null,used=0,start=0
 function face(v,r=1,g=1,b=1){
  for(let i=0;i<12;i++)if(!(Math.abs(v[i])<=3.402824e38))throw Error('STL: invalid normal or vertex')
  const ax=v[6]-v[3],ay=v[7]-v[4],az=v[8]-v[5]
  const bx=v[9]-v[3],by=v[10]-v[4],bz=v[11]-v[5]
  const x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx
  const length=Math.hypot(x,y,z)
  if(!length)return
  // Many writers leave the normal at zero. Recover the exact plane normal
  // from winding, using a supplied normal to resolve its outward direction.
  const scale=(x*v[0]+y*v[1]+z*v[2]<0?-1:1)/length
  if(!col&&(r!==1||g!==1||b!==1)){
   col=new Float32Array(pos.length)
   col.fill(1,0,used)
  }
  for(let i=3;i<12;i+=3){
   pos[used]=v[i]*.001;pos[used+1]=v[i+2]*.001;pos[used+2]=0-v[i+1]*.001
   nor[used]=x*scale;nor[used+1]=z*scale;nor[used+2]=0-y*scale
   if(col){col[used]=r;col[used+1]=g;col[used+2]=b}
   used+=3
  }
 }
 function close(name){
  if(used===start)return
  if(meshes.length>=65536)throw Error('STL: too many solids')
  const tri=new Uint32Array((used-start)/3)
  for(let i=0;i<tri.length;i++)tri[i]=i
  const prim={pos:pos.subarray(start,used),nor:nor.subarray(start,used),
    col:col?.subarray(start,used)??null,tri,material:0}
  meshes.push({name:name||'solid '+(meshes.length+1),prims:[prim]})
  start=used
 }
 function finish(){
  if(!meshes.length)throw Error('STL: no surface triangles')
  const nodes=meshes.map(({name},mesh)=>({name,mesh,parent:-1,t:[0,0,0],r:[0,0,0,1],s:[1,1,1]}))
  const materials=[{name:'STL',color:[1,1,1,1],metal:0,rough:.6,emit:[0,0,0],alpha:'OPAQUE'}]
  return {nodes,meshes,materials,seconds:0,images:[]}
 }
 return {face,close,finish}
}

function binary(raw,count){
 const out=surface(count),v=new Float32Array(12)
 const marker=raw.subarray(0,80).indexOf('COLOR=')
 // Magics uses the header colour when bit 15 is set. VisCAM has no
 // header colour and uses the opposite flag and opposite channel order.
 const magics=marker>=0&&marker+10<=80
 const rgb=magics?[6,7,8].map(i=>toLin(raw[marker+i]/255)):null
 for(let at=84;at<raw.length;at+=50){
  for(let i=0;i<12;i++)v[i]=raw.readFloatLE(at+i*4)
  const c=raw.readUInt16LE(at+48)
  if(magics){
   if(c&0x8000)out.face(v,rgb[0],rgb[1],rgb[2])
   else out.face(v,linear5[c&31],linear5[c>>5&31],linear5[c>>10&31])
  }else if(c&0x8000)out.face(v,linear5[c>>10&31],linear5[c>>5&31],linear5[c&31])
  else out.face(v)
 }
 out.close('STL')
 return out.finish()
}

function ascii(text){
 // One pre-count, then a token cursor. Splitting a large file into arrays of
 // lines and numbers costs considerably more memory than the surface itself.
 let count=0
 const facets=/\bfacet\b/gi
 while(facets.test(text))if(++count>MAX_FACES)throw Error('STL: reduce the model to 2 million triangles')
 const out=surface(count),v=new Float32Array(12),tokens=/\S+/g
 const next=()=>tokens.exec(text)?.[0]
 function expected(word){
  if(next()?.toLowerCase()!==word)throw Error('STL: expected '+word)
 }
 function line(){
  const start=tokens.lastIndex
  while(tokens.lastIndex<text.length&&text[tokens.lastIndex]!=='\n'&&text[tokens.lastIndex]!=='\r')tokens.lastIndex++
  return text.slice(start,tokens.lastIndex).trim()
 }
 function triple(i){
  for(let k=0;k<3;k++)v[i+k]=Number(next())
 }
 let cmd
 while((cmd=next())!==undefined){
  if(cmd.toLowerCase()!=='solid')throw Error('STL: expected solid')
  const name=line()
  while((cmd=next()?.toLowerCase())==='facet'){
   expected('normal');triple(0);expected('outer');expected('loop')
   for(let i=3;i<12;i+=3){expected('vertex');triple(i)}
   expected('endloop');expected('endfacet')
   out.face(v)
  }
  if(cmd!=='endsolid')throw Error('STL: expected endsolid')
  line()
  out.close(name)
 }
 return out.finish()
}

export function readStl(file,base){
 if(base===undefined){file=path.resolve(file);base=path.dirname(file)}
 file=inside(base,file,'STL')
 const stat=fs.statSync(file)
 if(!stat.isFile()||stat.size>128e6)throw Error('STL: expected a file up to 128 MB')
 const raw=fs.readFileSync(file)
 // Some binary files also start with "solid". Trust the record length first.
 const count=raw.length>=84?raw.readUInt32LE(80):0
 if(raw.length===84+count*50)return binary(raw,count)
 if(raw.includes(0)||!/^\s*solid\b/i.test(raw.toString('utf8',0,1024)))throw Error('STL: invalid file or binary length')
 return ascii(raw.toString('utf8'))
}
