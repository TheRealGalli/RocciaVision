// Portrait space: eye midpoint (0,493,0), y down. Face depths in calibrated
// interocular units. Hidden surfaces and suit dimensions are art direction.
const {sin,cos,sqrt,exp,abs,PI,max,min,pow}=Math,tau=2*PI
const clip=x=>min(1,max(0,x)),mix=(a,b,t)=>a+(b-a)*t
const ease=x=>clip(x)**2*(3-2*clip(x))
function row(table,y){
 let i=1
 while(i<table.length-1&&table[i][0]<y)i++
 const a=table[i-1],b=table[i],u=clip((y-a[0])/(b[0]-a[0]))
 return a.map((v,k)=>mix(v,b[k],u))
}
export function portraitVolume(config){
 const vertices=[],indices=[]
 function grid(n,m,kind,fn){
   const start=vertices.length/8
   for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
     const [x,y,z,u=x+540,v=y,w=0,k=0]=fn(i/n,j/m)
     vertices.push(x,y,z,kind,u,v,w,k)
     if(i*j){const a=start+j*(n+1)+i;indices.push(a-n-2,a-n-1,a,a-n-2,a,a-1)}
   }
 }
 const outline=[[133,1,0,0],[160,90,120,-158],[214,170,182,-265],[290,225,230,-338],[385,249,245,-375],[495,253,233,-381],[580,247,247,-365],[664,227,256,-317],[720,216,268,-244],[772,195,254,-135],[810,158,246,-42],[853,98,231,96],[879,52,216,156],[890,1,188,187]]
 const landmarks=config.points.map(([x,y,z])=>[abs(x+3),493+y*.846,214+z*.87])
 // Interpolate depth from the measured frontal landmarks. The temples
 // transition to a closed cross-section with an inferred occipital surface.
 function depth(x,y,fallback){
   const r=abs(x),w=16+26*ease((r-35)/135)
   let weight=.00001,value=weight*fallback
   for(let i=0;i<landmarks.length;i++){
     const p=landmarks[i],dy=y-p[1]
     if(abs(dy)>3*w)continue
     const d=((r-p[0])**2+dy*dy)/(w*w)
     if(d>9)continue
     const h=exp(-d);weight+=h;value+=p[2]*h
   }
   const blend=ease((y-335)/96)*ease((874-y)/72)*ease((248-r)/67)
   return mix(fallback,value/weight,.9*blend)
 }
 grid(200,148,1,(u,v)=>{
   const a=(u-.5)*tau,y=133+757*v,[,width,front,back]=row(outline,y)
   const x=width*sin(a),h=cos(a),cz=(front+back)*.5
   let z=cz+(front-cz)*Math.sign(h)*pow(abs(h),h>0?.77:1)
   if(h>0)z=mix(z,depth(x,y,z),ease(h/.53))
   return [x,y,z,540+x,y,h,sin(a)]
 })
 // Occipital cap and locks. Each lock has a tapered cross section and a local part.
 function hair(a,t,offset=0){
   const c=cos(a),sn=sin(a)
   const edge=1.28+1.01*ease((.81-c)/1.57)+.1*sin(6*a)+.06*cos(13*a)
   const h=t*edge
   const r=offset+7*sin(9*a+3*h)+5*sin(16*a-5*h)+5*sin(4*a+5*h)
   const x=(295+r)*sin(h)*sn-27*(1-t)
   const y=459-(369+r)*cos(h)+t*8*sin(10*a+2*h)
   const z=-54+(413+r)*sin(h)*c
   return [x,y,z]
 }
 grid(160,62,2,(u,v)=>[...hair(u*tau,v),u,v,0,0])
 for(let l=0;l<104;l++){
   const a=l*2.399963,drift=.16+.182*cos(17*l),b=.22+.69*(.5+.5*sin(l*33.8))
   grid(5,22,2,(u,v)=>{
     const t=mix(.05+.39*b,.82+.28*b,v)
     const ang=a+drift*sin(v*5+l)+(.052+.085*b)*(2*u-1)*sin(PI*v)
     const p=hair(ang,t,4+sin(PI*u)*sin(v*PI)*(17+18*b))
     return [...p,u+.73*l,v,1,b]
   })
 }
 // Recover the wispy front fringe from the hair labels, in front of the cap.
 grid(94,70,3,(u,v)=>{
   const x=(u-.5)*810,y=53+590*v
   const z=-42+416*sqrt(max(.015,1-(x/365)**2-((y-452)/423)**2))-217*ease((abs(x)-184)/94)*ease((y-270)/170)-120*ease((y-370)/175)*ease((abs(x)-148)/80)
   return [x*(1-.13*ease((y-391)/150)),y,z,x+540,y,u,v]
 })
 // Separate curved glasses. Clip at the labelled rim and eye apertures.
 grid(72,28,14,(u,v)=>{
   const x=(u-.5)*458,y=424+150*v
   return [x,y,311-.00116*x*x,x+540,y,u,v]
 })
 // A high-neck shirt, separate neck, collar and tailored outer coat.
 function lathe(profile,kind,warp=(x,y,z,u)=>[x,y,z]){
   const y0=profile[0][0],y1=profile.at(-1)[0]
   grid(96,Math.ceil((y1-y0)/13),kind,(u,v)=>{
     const a=(u-.5)*tau,y=mix(y0,y1,v),[,w,d,o]=row(profile,y)
     const x=sin(a)*w,z=o+d*cos(a)
     return [...warp(x,y,z,a),u,v,cos(a),sin(a)]
   })
 }
 lathe([[510,115,148,-80],[780,168,191,-84],[950,178,204,-56],[1140,240,240,-35]],4)
 lathe([[855,212,237,-37],[975,222,247,-35],[1100,300,256,-36]],5,(x,y,z,a)=>[x,y+max(0,cos(a))*118*clip((1100-y)/240),z])
 lathe([[955,199,225,-39],[1010,364,242,-33],[1100,656,292,-24],[1220,690,328,-16],[1540,569,318,-34],[2040,495,301,-43],[2400,544,320,-44],[3000,628,357,-54],[3160,642,346,-53]],6,(x,y,z,a)=>[x,y+67*abs(sin(a))*ease((y-2750)/400),z+sin(11*a+.0007*y)*13+sin(18*a-.002*y)*5])
 for(const sign of [-1,1]){
   function ell(kind,pos,radii){
     grid(42,26,kind,(u,v)=>{
       const x=sin(tau*u)*sin(PI*v),y=-cos(PI*v),z=cos(tau*u)*sin(PI*v)
       return [sign*(pos[0]+x*radii[0]),pos[1]+y*radii[1],pos[2]+z*radii[2],x,y,z,sign]
     })
   }
   ell(7,[248,582,-26],[35,96,55])
   // Hinges and temples go from the frame to the auricle.
   grid(12,40,8,(u,v)=>[sign*(222+40*ease(v/.46)+6*cos(tau*u)),482+22*v+39*ease((v-.81)/.19)+5*sin(tau*u),255-342*v,u,v,sign,0])
   // Legs and shoes. Neutral balanced stance, no gait is inferred.
   lathe([[2580,227,269,0],[2900,232,258,-8],[3470,158,177,19],[3650,165,183,0],[3970,150,151,-38],[4510,116,117,-55],[4610,134,148,-43]],9,
     (x,y,z,a)=>[x+sign*(235+(y-2580)*.087),y,z+9*cos(9*a+y*.006)])
   ell(10,[411,4630,59],[159,110,294])
   ell(11,[411,4704,65],[167,49,310])
   // Sleeves. Forearm and hand rotate together around the elbow.
   lathe([[1065,55,72,0],[1090,123,136,0],[1135,178,190,0],[1220,191,216,0],[1590,157,166,0],[1860,142,156,0],[2030,144,157,0],[2480,108,119,0],[2560,113,124,0]],12,
    (x,y,z,a)=>[x+sign*(599+min(1,(y-1065)/830)*189+max(0,y-1920)*.058),y,z+max(0,y-1880)*.28+sin(y*.036+a*2)*9])
   ell(13,[829,2650,207],[82,142,107])
   for(let j=0;j<4;j++){
    const len=[105,125,132,113][j]
    ell(13,[836+8*sin(j),2764+len*.6,134+j*48],[29,len,26])
   }
   ell(13,[779,2692,300],[39,94,43])
 }
 return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}
}
