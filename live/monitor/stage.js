// The popup contains one bitmap, no media element and no connection to audio.
// Keep updating it during blackout. Revealing the canvas also works when paused.
export class Stage{
 #status
 #output=null
 #black=false

 constructor({onStatus=()=>{}}={}){
  this.#status=onStatus
 }

 get active(){
  const o=this.#output
  if(!o)return false
  try{
   return !o.win.closed&&o.win.document===o.doc&&o.canvas.isConnected
  }catch{return false}
 }

 #notify(message){
  const active=this.active
  this.#status(message,{active,black:this.#black,fullscreen:active&&!!this.#output.doc.fullscreenElement})
 }

 #check(){
  if(this.active)return true
  if(this.#output)this.#disconnect(false)
  return false
 }

 // Call synchronously in a click handler. A blank document keeps the private
 // controller URL out of the popup, including its session query string.
 open(){
  if(this.#check()){
   this.#output.win.focus()
   return true
  }
  let win
  try{
   win=window.open('','_blank','popup=yes,width=960,height=540')
   if(!win||win.closed)throw Error()
   win.opener=null
   const doc=win.document,root=doc.documentElement
   doc.title='Roccia Vision · Palco'
   root.style.cssText='background:black;cursor:none;overflow:hidden'
   doc.body.style.cssText='margin:0;background:black;overflow:hidden'
   const canvas=doc.createElement('canvas')
   canvas.style.cssText='display:block;width:100vw;height:100vh;object-fit:contain;background:black'
   canvas.style.visibility=this.#black?'hidden':'visible'
   const ctx=canvas.getContext('2d',{alpha:false})
   if(!ctx)throw Error()
   doc.body.replaceChildren(canvas)
   const output={win,doc,canvas,ctx}
   this.#output=output
   doc.addEventListener('dblclick',async()=>{
    if(this.#output!==output)return
    try{
     if(doc.fullscreenElement)await doc.exitFullscreen()
     else await root.requestFullscreen()
    }catch{
     if(this.#output===output)this.#notify('Schermo intero non disponibile. Il palco resta in finestra.')
    }
   })
   doc.addEventListener('fullscreenchange',()=>{
    if(this.#output===output)this.#notify(doc.fullscreenElement?'Palco a schermo intero.':'Palco in finestra.')
   })
   win.addEventListener('pagehide',()=>{
    if(this.#output===output)this.#disconnect(false)
   },{once:true})
   window.addEventListener('pagehide',this.#closeOnLeave)
   // Closing a browser window does not always dispatch pagehide.
   output.timer=setInterval(()=>this.#check(),1000)
  }catch{
   if(this.#output)this.#disconnect(false)
   try{win?.close()}catch{}
   this.#notify(win?'Uscita video non disponibile.':'Consenti le finestre a comparsa e riprova.')
   return false
  }
  this.#notify(this.#black?'Palco in nero.':'Palco aperto. Doppio clic sulla proiezione per lo schermo intero.')
  return true
 }

 send(source){
  if(!this.#check()||!source)return false
  const w=source.videoWidth??source.naturalWidth??source.width
  const h=source.videoHeight??source.naturalHeight??source.height
  if(!(w>0&&h>0)||source.readyState<2||source.complete===false)return false
  const {canvas,ctx}=this.#output
  try{
   if(canvas.width!==w)canvas.width=w
   if(canvas.height!==h)canvas.height=h
   // Replace transparent pixels too, even if the previous source was opaque.
   ctx.globalCompositeOperation='copy'
   ctx.drawImage(source,0,0,w,h)
   return true
  }catch{return false}
 }

 black(value){
  this.#black=!!value
  if(this.#check()){
   this.#output.canvas.style.visibility=this.#black?'hidden':'visible'
   this.#notify(this.#black?'Palco in nero.':'Immagine sul palco.')
  }
 }

 #closeOnLeave=()=>this.close()
 #disconnect(close){
  const output=this.#output
  if(!output)return
  this.#output=null
  clearInterval(output.timer)
  window.removeEventListener('pagehide',this.#closeOnLeave)
  if(close){
   output.canvas.style.visibility='hidden'
   try{output.win.close()}catch{}
  }
  this.#notify('Palco chiuso.')
 }

 close(){
  this.#disconnect(this.active)
 }
}
