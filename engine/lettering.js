// Transparent, full-frame titles. All geometry is in the video frame, so a
// separate layer can replace the combined PNG without changing registration.
import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,GlobalFonts,loadImage} from '@napi-rs/canvas'
import {FONTS} from './drawing.js'

const check=(ok,message)=>{if(!ok) throw Error('lettering: '+message)}
const number=(v,min,max,key)=>{
  check(Number.isFinite(v)&&v>=min&&v<=max,key+' must be '+min+'..'+max)
  return v
}
const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false})
function local(base,file,extension){
  check(typeof file==='string'&&/^assets\/[^/\\:\0]+$/.test(file)&&extension.test(file),'expected a local file in assets/')
  const full=path.join(base,file)
  check(stat(full)?.isFile(),'missing local file '+file)
  return full
}

async function grid(base,spec){
  if(spec===undefined) return null
  if(spec?.from!==undefined){
    check(Object.keys(spec).length===1,'atlas.from must be used alone')
    const file=local(base,spec.from,/\.lettering\.json$/i)
    const previous=JSON.parse(fs.readFileSync(file,'utf8'))
    check(previous?.format==='vision-lettering-1'&&previous.atlas,'this recipe has no reusable atlas')
    spec=previous.atlas
  }
  check(spec&&typeof spec.glyphs==='string'&&spec.glyphs.trim(),'atlas needs glyphs in row order')
  const {file,columns,mode='alpha'}=spec,glyphs=spec.glyphs.normalize('NFC'),chars=[...glyphs]
  const rows=spec.rows??Math.ceil(chars.length/columns)
  check(Number.isInteger(columns)&&columns>=1&&columns<=128&&Number.isInteger(rows)&&rows>=1&&rows<=128,
    'atlas columns and rows must be whole numbers from 1 to 128')
  check(chars.length<=columns*rows&&chars.length<=1024&&new Set(chars).size===chars.length,
    'one distinct code point per cell, at most 1024 glyphs')
  check(['alpha','light','dark','color'].includes(mode),'atlas mode must be alpha, light, dark or color')
  const bytes=fs.readFileSync(local(base,file,/\.(png|webp|jpe?g)$/i))
  const im=await loadImage(bytes)
  check(im.width*im.height<=16777216,'atlas exceeds 16 megapixels')
  check(im.width%columns===0&&im.height%rows===0,'atlas dimensions must divide evenly into its grid')
  const w=im.width/columns,h=im.height/rows
  const sheet=createCanvas(im.width,im.height),ctx=sheet.getContext('2d')
  ctx.drawImage(im,0,0)
  const pixels=ctx.getImageData(0,0,im.width,im.height),data=pixels.data
  const ink=new Set()
  let transparent=false
  for(let y=0,i=0;y<im.height;y++) for(let x=0;x<im.width;x++,i+=4){
    if(mode==='light'||mode==='dark'){
      const luma=(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])/255
      data[i+3]*=mode==='light'?luma:1-luma
    }
    if(data[i+3]<16) transparent=true
    if(data[i+3]>16) ink.add(Math.floor(y/h)*columns+Math.floor(x/w))
  }
  check(transparent||mode==='color','atlas needs transparency. For a solid background use light or dark mode')
  if(mode==='light'||mode==='dark') ctx.putImageData(pixels,0,0)
  const slots=new Map()
  chars.forEach((ch,i)=>{if(ink.has(i)) slots.set(ch,[i%columns*w,Math.floor(i/columns)*h])})
  return {sheet,w,h,slots,spec:{file,glyphs,columns,rows,mode}}
}

function drawLayer(frame,q,atlas,i,warnings){
  const key='layers['+i+']'
  check(q&&typeof q.text==='string'&&q.text.trim()&&q.text.length<=512,key+'.text needs 1..512 characters')
  const {width:W,height:H}=frame,g=frame.getContext('2d')
  const {font=atlas?'atlas':'anton',fallback='anton',color='#ffffff',align='center'}=q
  const px=number(q.px??Math.max(10,Math.round(H*.12)),4,4096,key+'.px')
  const x=number(q.x??.5,0,1,key+'.x')*W,y=number(q.y??.5,0,1,key+'.y')*H
  const width=number(q.width??.9,.01,1,key+'.width')*W
  const spacing=number(q.tracking??0,-.2*px,2*px,key+'.tracking')
  const opacity=number(q.opacity??1,.001,1,key+'.opacity')
  const angle=number(q.angle??0,-360,360,key+'.angle')
  check(['left','center','right'].includes(align),key+'.align must be left, center or right')
  check(typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color),key+'.color needs #RRGGBB')
  const sheet=font==='atlas'?atlas:null
  if(font==='atlas'&&!sheet) warnings.push(key+': no atlas supplied, using local '+fallback)
  let family=font==='atlas'?fallback:font
  check(typeof family==='string'&&family.length>0&&family.length<=100&&!/["\\\r\n]/.test(family),key+': invalid local font')
  if(!GlobalFonts.has(family)){
    warnings.push(key+': local font '+family+' unavailable, using anton')
    family='anton'
  }
  check(GlobalFonts.has(family),'cannot load '+family+'. Bundled fonts: '+FONTS.join(', '))
  const lines=q.text.normalize('NFC').replace(/\r\n?/g,'\n').split('\n')
  check(lines.length<=12,key+': at most 12 lines')
  const lineHeight=px*1.16
  const tile=sheet?px*sheet.w/sheet.h:0
  g.save()
  g.clearRect(0,0,W,H)
  g.font=px+'px "'+family+'"'
  g.textBaseline='alphabetic'
  g.imageSmoothingQuality='high'
  g.fillStyle=color
  g.globalAlpha=opacity
  if(!sheet) g.letterSpacing=spacing+'px'
  const widths=lines.map(line=>sheet?[...line].length*(tile+spacing)-spacing:g.measureText(line).width)
  if(sheet) check(tile+spacing>0,key+': tracking too negative for grid')
  const scale=Math.min(1,width/Math.max(1,...widths),H/(lines.length*lineHeight))
  g.translate(x,y)
  g.rotate(angle*Math.PI/180)
  g.scale(scale,scale)
  const missing=new Set()
  for(const [j,line] of lines.entries()){
    if(!line.trim()) continue
    const cy=(j-(lines.length-1)/2)*lineHeight
    const left=align==='left'?0:align==='right'?-widths[j]:-widths[j]/2
    if(!sheet){
      const metrics=g.measureText(line)
      g.fillText(line,left,cy+(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2)
      continue
    }
    for(const [k,ch] of [...line].entries()){
      if(!ch.trim()) continue
      const start=left+k*(tile+spacing),cell=sheet.slots.get(ch)
      if(cell){
        g.drawImage(sheet.sheet,...cell,sheet.w,sheet.h,start,cy-px/2,tile,px)
      }else{
        missing.add(ch)
        const m=g.measureText(ch)
        g.fillText(ch,start+(tile-Math.min(tile,m.width))/2,cy+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,tile)
      }
    }
  }
  g.restore()
  if(sheet&&sheet.spec.mode!=='color'){
    g.save()
    g.globalCompositeOperation='source-in'
    g.fillStyle=color
    g.fillRect(0,0,W,H)
    g.restore()
  }
  if(missing.size) warnings.push(key+': missing or blank atlas cells '+[...missing].join('')+', using '+family)
  return {font:sheet?'atlas':family,px:+(px*scale).toFixed(2),lines:lines.length}
}

export async function lettering(base,{name,size=[1080,1350],layers,atlas,separate=false}){
  check(typeof name==='string'&&/^[A-Za-z0-9][\w-]{0,60}$/.test(name),'use a new asset name without path or extension')
  check(stat(base)?.isDirectory()&&stat(path.join(base,'assets'))?.isDirectory(),'expected an existing local project with assets/')
  check(Array.isArray(size)&&size.length===2&&size.every(v=>Number.isInteger(v)&&v>=32&&v<=8192)&&size[0]*size[1]<=8388608,
    'size must be [width,height] from 32 to 8192, up to 8388608 pixels')
  check(Array.isArray(layers)&&layers.length>=1&&layers.length<=12,'supply 1..12 layers, back to front')
  check(typeof separate==='boolean','separate must be a boolean')
  const stem='assets/'+name+'.lettering',file=stem+'.png',recipe=stem+'.json'
  const files=separate?layers.map((_,i)=>stem+'-'+(i+1)+'.png'):[]
  for(const f of [file,recipe,...files]) check(!stat(path.join(base,f)),f+' already exists. Choose a new name.')
  const sheet=await grid(base,atlas)
  const frame=createCanvas(...size),combined=createCanvas(...size),ctx=combined.getContext('2d')
  const warnings=[],saved=[],summary=[]
  function save(f,bytes){
    const target=path.join(base,f)
    fs.writeFileSync(target,bytes,{flag:'wx'})
    saved.push(target)
  }
  try{
    for(const [i,q] of layers.entries()){
      summary.push(drawLayer(frame,q,sheet,i,warnings))
      ctx.drawImage(frame,0,0)
      if(separate)save(files[i],frame.toBuffer('image/png'))
    }
    save(file,combined.toBuffer('image/png'))
    save(recipe,JSON.stringify({format:'vision-lettering-1',size,atlas:sheet?.spec,layers,separate},null,2))
  }catch(error){
    for(const f of saved) fs.rmSync(f,{force:true})
    throw error
  }
  const use={pictures:{lettering:{image:file}},over:[{picture:'lettering'}]}
  return {file,recipe,size,layers:summary,files,use,warnings}
}
