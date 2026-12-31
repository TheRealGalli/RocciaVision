import {Path2D} from '@napi-rs/canvas'
// Bind contour points once. Each joint acts inside a tapered strip in drawing units.
export function bindStroke(p,joints){
 if(p.to||!/^([ML]\d+ \d+|Z)+$/.test(p.d))throw Error('ink: joints require traced M/L/Z contours')
 const points=[]
 for(const m of p.d.matchAll(/([ML])(\d+) (\d+)|Z/g)){
  if(!m[1]){points.push(null);continue}
  const x=+m[2],y=+m[3],pins=[]
  for(const [index,{x:a,y:b,vx,vy,radius,length}] of joints.entries()){
   const along=(x-a)*vx+(y-b)*vy,side=Math.abs((y-b)*vx-(x-a)*vy)
   if(along<=0||along>length+radius||side>=radius)continue
   const smooth=z=>{z=Math.min(1,Math.max(0,z));return z*z*(3-2*z)}
   const k=smooth(along/radius)*smooth((length+radius-along)/radius)*smooth((radius-side)/(.41*radius))
   pins.push({index,k,dx:x-a,dy:y-b})
  }
  points.push({x,y,move:m[1]==='M',pins})
 }
 return (_,keys)=>{
  const shape=new Path2D()
  for(const p of points){
   if(!p){shape.closePath();continue}
   let x=p.x,y=p.y
   for(const {index,k,dx,dy} of p.pins){
    const {c,s}=keys[index]
    x+=k*(c*dx-s*dy);y+=k*(s*dx+c*dy)
   }
   if(p.move)shape.moveTo(x,y);else shape.lineTo(x,y)
  }
  return shape
 }
}
