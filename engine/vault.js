// A slit ellipsoid opens into an inhabited stone arcade. Coordinates for the
// second pose are derived from the first surface sample, never resampled.
import path from 'node:path'
import {particles,inspectPack} from './particles.js'
import {readParticles,writeParticleRows} from './particle-pack.js'
import {hex} from './color.js'

export async function vault(home,root,{name,count=65536,bays=18,accent='#ff2835',power=5,storage='raw'}){
 if(!Number.isInteger(bays)||bays<5||bays>48)throw Error('bays 5..48')
 if(!Number.isFinite(power)||power<2||power>16)throw Error('power 2..16')
 if(!/^#[a-fA-F0-9]{6}$/.test(accent))throw Error('accent #rrggbb')
 const rad='(1+.025*cos(6*pi*v))'
 const parametric=Array.from({length:bays},(_,part)=>{
   const a='(tau*('+part+'+.025+.95*u)/'+bays+'+.47*cos(pi*v))'
   const r=rad+'*sin(pi*v)'
   return {part,position:[r+'*cos('+a+')','1.2*cos(pi*v)',r+'*sin('+a+')'],
    color:part%6===0?accent:'#ccd4df',metal:.8,light:.86,grid:28}
 })
 const seed=await particles(home,root,{name:name+'-seme',count,storage,source:{parametric}})
 const rows=readParticles(path.join(root,seed.file))
 const out=rows.slice(),{PI,sin,cos,abs,atan2,pow}=Math,tau=PI*2
 const ink=hex(accent)
 // Rectified arch cross-section, with grooves and toothed copper reveals.
 function section(v,u,j){
   const t=(v-.5)*PI
   const c=cos(t),s=sin(t),r=1/pow(pow(abs(c),power)+pow(abs(s),power),1/power)
   const d=1+.1*cos(tau*u)+.025*cos(10*PI*u)+.06*(j%3===0)
   const x=275*r*s*d
   const y=390*r*c*d-205-320*pow(abs(t)/(PI*.5),9)
   return [x,y,670-1340*(j+.85*u)/bays]
 }
 for(let k=0;k<rows.length;k+=12){
   const j=rows[k+11],v=Math.acos(Math.max(-1,Math.min(1,rows[k+1]/450)))/PI
   const a=(atan2(rows[k+2],rows[k])-.47*cos(PI*v))/tau*bays-j
   const u=Math.min(1,Math.max(0,((a+bays*3)%bays-.025)/.95))
   const pos=section(v,u,j),p=section(v+.0001,u,j),q=section(v,u+.0001,j)
   const x=p[0]-pos[0],y=p[1]-pos[1],z=q[2]-pos[2]
   const nx=y*z,ny=-x*z,nz=x*(q[1]-pos[1])-y*(q[0]-pos[0])
   const l=Math.hypot(nx,ny,nz)||1
   out.set(pos,k);out.set([nx/l,ny/l,nz/l],k+4)
   const seam=u<.065||u>.935||Math.abs(v-.5)<.013
   if(seam) out.set(ink,k+8)
   else out.set([.62,.68,.78],k+8)
   out[k+3]=seam?1:.52+.32*Math.pow(cos(5*PI*u),2)
 }
 const dst=writeParticleRows(root,'assets/'+name+'-volta.rvp',out,{storage})
 const subject=inspectPack(root,seed.file,{limit:48})
 return {file:seed.file,parts:subject.totalParts,count,shot:{source:seed.file,target:dst.file,count,
   effect:'still',material:'original',set:{bright:.64,paired:true,spin:0,twoSided:1,worldLight:1,shade:.65,shine:.86,
     texture:.18,textureScale:4,rim:.44,radial:1,wave:.53,waveSpeed:1240,dust:.005}},
   forms:{film:name,family:'Conci meridiani disposti in prospettiva',scenes:[{silhouette:'Semigusci a fuso con fenditure oblique',
     motion:'Ogni lembo diventa una campata a sezione superellittica',origin:'Meridiani incisi nella goccia',
     return:'Identità dei grani mantenuta tra guscio e concio, percorso reversibile',detail:'I due labbri rossi delimitano la profondità di ogni campata'}]}}
}
