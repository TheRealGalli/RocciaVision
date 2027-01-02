// Procedural desktop orrery. Positions are in Vision units, Y up. This
// preview has no project asset, file handle or external dependencies.
const {sin,cos,sqrt,PI}=Math,turn=2*PI,deg=PI/180
const gold=['#88562b','#d98b2a','#ffbb39','#ffdc70','#fff4ba','#fffdec']
const jade=['#107052','#13a573','#29d48e','#6bffb5','#b4ffe1','#edfff6']

// An inclined circle in 3D. A planet and its orbit use the same local frame.
function orbit(center,r,roll,incline){
  const c=cos(roll*deg),s=sin(roll*deg),v=cos(incline*deg),w=sin(incline*deg)
  return (angle,dr=0)=>{
    const x=(r+dr)*cos(angle),y=(r+dr)*sin(angle)
    return [center[0]+c*x-s*v*y,center[1]+s*x+c*v*y,center[2]+w*y]
  }
}

export function exampleCloud(){
  const points=[],parts=[],partNames={},min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  const origin=[0,0,0]
  function part(name,build){
    const id=parts.length+1,start=points.length
    partNames[id]=name
    build((position,color)=>{
      for(let j=0;j<3;j++){
        min[j]=Math.min(min[j],position[j])
        max[j]=Math.max(max[j],position[j])
      }
      points.push({index:points.length,position,part:id,color})
    })
    parts.push({id,count:points.length-start})
  }

  // Contrarotating strands pass alternately over and under one another.
  // Leave the interior sparse, so the far hemisphere shows through the weave.
  part('Sole di filigrana',add=>{
    for(const direction of [1,-1]){
      for(let j=0;j<16;j++)for(let i=0;i<92;i++){
        const latitude=PI*((i+.5)/92-.5)
        const a=turn*j/16+direction*1.52*sin(latitude)
        const r=146+direction*3.4*cos(16*a)
        const x=cos(latitude)*cos(a),y=sin(latitude),z=cos(latitude)*sin(a)
        const light=.76*z+.55*y-.34*x
        const shade=light>.9?5:light>.65?4:light>.1?3:light>-.3?2:1
        add([r*(.94*x-.341*y),r*(.341*x+.94*y),r*z],gold[shade])
      }
    }
  })

  function trace(name,curve,n,colors,ticks){
    part(name,add=>{
      for(let i=0;i<n;i++){
        const a=turn*i/n
        const light=sin(a)
        add(curve(a),colors[light>.75?4:light>0?3:light>-.7?2:1])
        if(ticks && i%(n/ticks)===0){
          const length=i%(n/ticks*6)===0?6:2
          for(let k=1;k<=length;k++)add(curve(a,k*2.7),colors[3])
        }
      }
    })
  }
  // Fibonacci sampling keeps each satellite spherical from any angle.
  function body(name,center,r,n,colors){
    part(name,add=>{
      for(let i=0;i<n;i++){
        const y=2*(i+.5)/n-1,q=sqrt(1-y*y),a=i*2.399963229728653
        const x=q*cos(a),z=q*sin(a)
        const light=.76*z+.55*y-.34*x
        const shade=light>.93?5:light>.68?4:light>.4?3:light>0?2:light>-.5?1:0
        add([center[0]+r*x,center[1]+r*y,center[2]+r*z],colors[shade])
      }
    })
  }

  const inner=orbit(origin,232,76,51)
  const middle=orbit(origin,308,-35,63)
  const outer=orbit(origin,401,17,72)
  trace('Corona solare',orbit(origin,162,-18,13),384,gold,48)
  trace('Orbita polare',inner,648,jade,0)
  trace('Orbita aurea',middle,864,gold,0)
  trace('Cerchio graduato',outer,1056,jade,96)

  body('Aurora',inner(.59),23,370,jade)
  body('Luna di Aurora',inner(PI+.18),13,160,gold)
  body('Ambra',middle(PI+.25),28,420,gold)
  body('Luna di Ambra',middle(-.32),17,190,jade)
  const giant=outer(.30)
  body('Atlante',giant,39,700,jade)
  const belt=orbit(giant,63,-29,71)
  trace('Anello di Atlante',belt,276,gold,0)
  body('Luna di Atlante',belt(PI+.21),10,100,gold)
  body('Vespero',outer(PI+.23),20,250,gold)
  return {file:null,count:points.length,parts,partNames,totalParts:parts.length,
    points,bounds:{min,max},format:'procedural',storage:'memory'}
}
