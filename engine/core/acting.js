// Expression sketches are cue envelopes, independent of the captured performer.
// Screen left corresponds to the performer's right. Angles here are radians.
const {min,max,cos,PI,exp}=Math
const clip=(x,l=0,h=1)=>max(l,min(h,x))
const ramp=x=>.5-.5*cos(PI*clip(x))
const lobe=x=>exp(-x*x)
export function envelope(cues,t) {
 return cues.reduce((v,[a,b,c,d,k])=>v+k*ramp((t-a)/(b-a))*ramp((d-t)/(d-c)),0)
}
export function measureLips(track,frame) {
 const f=track.frames[frame],m=f?.motion
 if(!m||f.lost||!f.inner||!f.outer||!(m.scale>0))return null
 const [w,h]=track.size,c=Math.cos(m.roll),s=Math.sin(m.roll)
 const [x0,y0]=f.inner[1]
 const unroll=([x,y])=>[((x-x0)*c+(y-y0)*s*h/w)/m.scale,((y-y0)*c*h/w-(x-x0)*s)/m.scale]
 const p=f.inner.map(unroll),q=f.outer.map(unroll)
 const gap=j=>max(0,p[5-j][1]-p[j][1])
 const middle=gap(1),off=(gap(0)+gap(2))*.5
 // Calibrated to interocular distance. Account for tracker bias at lip closure.
 const aperture=clip((.74*middle+.26*off-.031)/.405)
 const width=clip((q[7][0]-q[13][0]-.925)/.29,-1,1)
 const round=clip(-width*1.6)*clip(aperture*5)
 const corner=k=>clip((middle*.30-q[k][1]+.014)/.19,-1,1)
 return {aperture,width,round,cornerL:corner(13),cornerR:corner(7),
   arch:clip((off-middle)/.066,-1,1),bias:clip((gap(2)-gap(0))/.075,-1,1)}
}
export function perform(track,script) {
 const {fps,from,frames,offset,cues,blinks,beats}=script
 if(!(fps>0&&Number.isInteger(frames)&&frames>0&&Number.isFinite(from+offset)))throw Error('invalid clock')
 for(const list of Object.values(cues))for(const v of list)
   if(v.length!==5||!v.every(Number.isFinite)||!(v[0]<v[1]&&v[1]<=v[2]&&v[2]<v[3]))throw Error('bad envelope '+v)
 const take=Array.from({length:frames},(_,n)=>measureLips(track,Math.round((from+n/fps-offset)*track.fps)))
 const channels={}
 let prev=0,last=0,lag=0,velocity=0
 for(let n=0;n<frames;n++){
   const t=n/fps,base=take[n],acting=name=>envelope(cues[name]||[],t)
   const talk=acting('talk')
   const read=k=>base?(.68*base[k]+.16*(take[n-1]??base)[k]+.16*(take[n+1]??base)[k]):0
   const gap=(base?.aperture<.019?0:read('aperture'))*talk
   const smirk=acting('smirk'),grin=acting('grin')
   const left=clip(smirk+.70*grin+.31*read('cornerL')*talk,-.17,1)
   const right=clip(.13*smirk+.75*grin+.32*read('cornerR')*talk,-.17,1)
   const blink=blinks.reduce((v,b)=>max(v,ramp((t-b+.082)/.082)*ramp((b+.139-t)/.125)),0)
   const bounce=beats.reduce((v,[b,w])=>v+w*(lobe((t-b)/.133)-.30*lobe((t-b+.192)/.132)-.19*lobe((t-b-.22)/.17)),0)
   const nod=acting('nod')+bounce,tilt=acting('tilt'),turn=acting('turn')
   // Relative angle of a damped lock excited by acceleration of its root.
   const root=nod+turn*.42+tilt*.46
   const accel=n<2?0:(root-2*prev+last)*fps*fps
   last=prev;prev=root
   const sub=Math.ceil(150/fps),dt=1/(fps*sub)
   for(let j=0;j<sub;j++){
      velocity+=dt*(-.71*accel-17*velocity-162*lag)
      lag+=dt*velocity
   }
   const pose={gap,width:talk*read('width'),round:talk*read('round'),bias:read('bias')*talk,arch:read('arch')*talk,
     left,right,blink,brow:acting('brow')+.16*left,squint:acting('squint')+.24*grin,
     gaze:acting('gaze'),down:acting('down'),turn,tilt,nod,lag,wind:acting('wind'),
     closeup:acting('closeup'),glint:acting('glint'),breath:Math.sin(2*PI*(t-.6)/3.97),pulse:clip(bounce)}
   for(const [k,v] of Object.entries(pose)){
     if(!Number.isFinite(v))throw Error(k+' at '+n)
     ;(channels[k]??={fps,values:[]}).values.push(+v.toFixed(5))
   }
 }
 return channels
}
