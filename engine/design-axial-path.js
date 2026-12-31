// The part of an open collision window outside a closed bore window.
// A single instant of internal tangency also separates two open spans.
import {boxLine} from './core/linear-sweep.js'
import {dot} from './design-geometry.js'

const {min,max,abs,hypot,sqrt}=Math
export function excludeBore(enter,exit,left,right){
 if(left>right||right<=enter||left>=exit)return {enter,exit}
 if(left<=enter)return right<exit?{enter:right,exit}:null
 if(right>=exit)return {enter,exit:left}
 return {enter,exit:left,intervals:[[enter,left],[right,exit]]}
}

// Cylinder axis parallel to box axis j. d and travel may both be
// reversed, as both transverse shapes are centrally symmetric.
// The caller has already clipped to the axial overlap interval.
export function axialWindow(box,cylinder,j,d,k,travel,tol,enter,exit){
 const u=(j+1)%3,v=(j+2)%3,U=box.axes[u],V=box.axes[v]
 const w=box.size[u]/2,h=box.size[v]/2
 const x=dot(d,U),y=dot(d,V),vx=U[k]*travel,vy=V[k]*travel
 // Signed distance to the rectangle is the same in the middle plane
 // of a prism whose third half-width is at least max(w,h). This also
 // handles a tolerance larger than the cylinder's outside radius.
 const outer=boxLine([x,y,0],[vx,vy,0],[w,h,max(w,h)],cylinder.radius-tol,false)
 if(!outer)return null
 enter=max(enter,outer.enter)
 exit=min(exit,outer.exit)
 if(enter>=exit)return null
 if(!cylinder.innerRadius)return {enter,exit}
 const r=cylinder.innerRadius+tol,speed=hypot(vx,vy)
 if(!speed)return hypot(abs(x)+w,abs(y)+h)<=r?null:{enter,exit}

 // The whole rectangle is inside the bore exactly when all four
 // corners are inside. Intersect their closed circular chords.
 const dx=vx/speed,dy=vy/speed
 let left=enter,right=exit
 for(const a of [x-w,x+w])for(const b of [y-h,y+h]){
   const lateral=abs(a*dy-b*dx)
   if(lateral>r)return {enter,exit}
   const along=a*dx+b*dy,chord=sqrt((r-lateral)*(r+lateral))
   left=max(left,(-along-chord)/speed)
   right=min(right,(-along+chord)/speed)
   if(left>right)return {enter,exit}
 }
 return excludeBore(enter,exit,left,right)
}
