// Final ten model control slots. Do not shift earlier slots or grow the sheet.
// Times are seconds. A non-positive clock is an exact bypass.
export const fractureControls={
 fracture:[0,'local time since impact, seconds. Try t-0.5 or T-1.5 across cuts'],
 breakX:[0,'impact centre X in rest coordinates'],
 breakY:[0,'impact centre Y in rest coordinates'],
 breakZ:[0,'impact centre Z in rest coordinates'],
 breakRadius:[1200,'maximum damage radius in rest units'],
 breakCell:[0,'0 for individual grains, positive for coherent cubic fragments'],
 breakImpulse:[320,'launch speed in units/s, zero for pure gravity'],
 breakGravity:[980,'downward acceleration in units/s squared'],
 breakFloor:[-360,'horizontal ground Y in local coordinates'],
 burn:[0,'0 rapid fracture, 1 slow combustion with embers']
}

export function checkFracture(v){
 if(v.breakCell>0&&v.breakCell<.001)throw Error('model: breakCell needs zero or at least .001')
 if(typeof v.fracture==='number'&&!Number.isFinite(v.fracture))throw Error('model: fracture needs finite seconds')
 for(const [name,lo,hi] of ranges){
   const value=v[name]
   if(typeof value==='number'&&!(value>=lo&&value<=hi))
     throw Error('model: '+name+' must be '+lo+'..'+hi)
 }
}
const ranges=[['breakX',-10000,10000],['breakY',-10000,10000],['breakZ',-10000,10000],
 ['breakRadius',.001,10000],['breakCell',0,2000],['breakImpulse',0,10000],
 ['breakGravity',1,100000],['breakFloor',-10000,10000],['burn',0,1]]

// All particles in a cell use one centre, seed, floor clearance and clock.
// Gravity acts along local Y, so a spin about Y preserves the contact plane.
// Solve the first impact and one inelastic bounce without storing trajectories.
export const fractureWGSL=`
struct RVBreak{pos:vec3f,angle:f32,heat:f32,ash:f32,release:f32}
fn rv_break(pos:vec3f,home:vec3f,row:u32,P:u32)->RVBreak{
 var b:RVBreak;b.pos=pos;
 let origin=vec3f($breakX,$breakY,$breakZ);
 let cell=$breakCell;
 let ground=$breakFloor;
 var anchor=home;
 var id=row;
 var clearance=home.y-ground;
 if(cell>0.){
   let grid=vec3f(0.,ground,0.);
   let index=floor((home-grid)/max(.001,cell));
   let key=bitcast<vec3u>(vec3i(index));
   id=(key.x*73856093u)^(key.y*19349663u)^(key.z*83492791u);
   anchor=grid+(index+.5)*cell;
   clearance=index.y*cell;
 }
 let fromHit=anchor-origin;
 let d=length(max(abs(fromHit)-vec3f(.5*cell),vec3f(0.)));
 if(d>$breakRadius || clearance<0.){return b;}
 let fire=clamp($burn,0.,1.);
 let grain=h(id,270u);
 let advance=d/mix(2400.,180.,fire);
 // Small irregularities break up a burning edge without detaching a cell.
 let age=min(30000.,$fracture-advance*(1.+fire*.12*(grain-.5)));
 if(age<=0.){return b;}
 b.release=smoothstep(0.,.04,age);
 let radial=fromHit/max(.001,length(fromHit));
 let jitter=sfera(id,271u);
 let force=$breakImpulse*(.52+.48*grain)*(1.-.52*d/max(.001,$breakRadius));
 let jet=radial*.71+jitter*.48+vec3f(0.,.32,0.);
 let spark=h(id,273u);
 var plume=vec3f(jitter.x*.27,.33+spark*1.12,jitter.z*.27);
 if(fire>0.){
   // Nearby grains see a common updraft at ignition. Sample only at
   // release so a camera jump cannot change a fragment's flight.
   let eddy=sin(anchor.x*.041+anchor.z*.033+advance*11.);
   plume.y*=1.+eddy*.29;
   plume.x+=.12*eddy;
 }
 let v=force*mix(jet,plume,fire);
 let g=max(1.,$breakGravity);
 let speed=sqrt(v.y*v.y+2.*g*clearance);
 let hit=select((speed+v.y)/g,2.*clearance/max(.000001,speed-v.y),v.y<0.);
 let air=min(hit,age);
 let bounce=speed*.22;
 let after=clamp(age-hit,0.,2.*bounce/g);
 let glide=air+.46*after;
 var dy=air*(v.y-.5*g*air);
 if(age>=hit){dy=after*(bounce-.5*g*after)-clearance;}
 b.pos=pos+vec3f(v.x*glide,dy,v.z*glide);
 if(cell>0. && force>0.){
   b.angle=glide*(h(id,274u)-.5)*min(9.,force/cell);
   let local=home-anchor;
   b.pos+=ruota(local,vec3f(0.,1.,0.),b.angle)-local;
 }
 let lifetime=.21+.57*spark;
 b.heat=fire*smoothstep(0.,.025,age)*(1.-smoothstep(.055,lifetime,age));
 b.ash=fire*smoothstep(.05,lifetime+.14,age);
 return b;
}
`
