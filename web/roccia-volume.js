import {unpackPoints} from '../engine/point-pack.js'
import {assembleVolume} from '../engine/volume.js'
const vert=`#version 300 es
precision highp float;
precision highp int;
layout(location=3) in float value;
out float val;
uniform int mode;
layout(location=0) in vec3 pos;
layout(location=1) in vec2 st;
layout(location=2) in vec3 norm;
uniform mat3 turn;
uniform vec3 focus;
uniform vec4 view;
uniform vec4 acting;
uniform vec4 pivots[3];
uniform float spread;
uniform int part;
out vec2 uv;
out vec3 normal;
out vec3 rest;
out float hashv;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float bell(float x){return exp(-x*x);}
void main(){
 vec3 q=pos;val=value;
 uv=st;rest=q;normal=turn*(part==12?vec3(0.,0.,1.):norm);
 if(part==1){
  float x=q.x-540., dx=abs(x);
  float near=smoothstep(95.,175.,q.z);
  float mouth=near*bell(x/108.);
  float cheek=near*bell((dx-109.)/87.);
  float lower=smoothstep(708.,730.,q.y);
  q.y+=mouth*(lower-.17)*acting.x*56.*bell((q.y-738.)/115.);
  q.y-=acting.y*cheek*20.*bell((q.y-694.)/54.);
  q.x+=sign(x)*acting.y*cheek*11.*bell((q.y-704.)/48.);
  q.z+=acting.x*lower*mouth*13.;
  q.y-=near*acting.w*12.*bell((q.y-411.)/29.)*cheek;
 }
 for(int j=2;j>=0;j--){
  vec3 b=pivots[j].xyz;float a=pivots[j].w*smoothstep(-22.,46.,pos.y-b.y);
  q.yz=b.yz+rot(a)*(q.yz-b.yz);
  q.xy=b.xy+rot(a*.18)*(q.xy-b.xy);
 }
 hashv=fract(sin(dot(floor(pos.xy),vec2(12.789,33.91)))*7836.32);
 vec3 d=turn*(q-focus);
 d+=spread*(.1+hashv)*vec3(sin(uv.y*39.+hashv*4.),cos(uv.x*33.+hashv*3.),sin(uv.x*76.));
 float z=view.z-d.z;
 gl_Position=vec4(d.x*view.x,-d.y*view.y,z*1.001-12.,z);
 gl_PointSize=clamp((part==12?norm.x:1.)*view.w*view.z/z*(mode==1?.46:mode==2?1.85:1.),1.,20.);
}`
const frag=`#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
in vec3 normal;
in vec3 rest;
in float hashv;
in float val;
uniform int part;
uniform vec4 acting;
uniform float time;
uniform int mode;
out vec4 color;
float noise(vec2 p){return fract(43758.5*sin(dot(p,vec2(12.9898,78.233))));}
float bell(float x){return exp(-x*x);}
void main(){
 vec3 N=normalize(normal);
 float rim=pow(1.-abs(N.z),3.);
 float light=max(0.,dot(N,normalize(vec3(-.72,-.5,.65))));
 float ink=val;
 if(mode!=2&&length(gl_PointCoord-.5)>.54)discard;
 float grain=noise(gl_FragCoord.xy);
 float q=ink*(.89+.24*light);
 vec3 base=vec3(.975,.983,1.);
 vec3 blue=vec3(.24,.56,1.);
 vec3 extra=blue*.14*rim;
 if(part==12){q=.15+.85*val;extra=vec3(0.);base=mix(vec3(.13,.41,.83),vec3(.99),val);}
 if(part==11){base=uv.y<.33?vec3(.31,1.,.51):vec3(.88,.93,1.);q=ink*(.76+.24*light);}
 if(part==1){
  vec2 r=rest.xy-vec2(540.,719.);
  float width=99.+acting.y*11.;
  float smile=acting.y*14.*pow(min(1.,abs(r.x)/width),2.);
  float lower=acting.x*42.*max(0.,1.-r.x*r.x/(width*width));
  float y=r.y+smile;
  if(rest.z>140.&&y>0.&&y<lower&&abs(r.x)<width){
   float enamel=1.-smoothstep(5.,8.,y+abs(fract(r.x/26.)-.5)*3.+abs(r.x)*.04);
   q=.026+.5*enamel*smoothstep(6.,21.,lower);
  }
  if(rest.z>126.){
   vec2 e=vec2(abs(rest.x-540.)-117.,rest.y-498.);
   float ring=pow(abs(e.x)/95.,3.45)+pow(abs(e.y)/66.,3.45);
   if(rest.x<540.)extra+=blue*(.25+.3*sin(time*1.7))*bell((ring-1.)/.11);
   q*=1.-.7*acting.z*bell(e.y/18.)*bell(e.x/53.);
  }
 }
 if(part==2){q*=.61;} if(part==3||part==10){base=vec3(.42,.64,.97);q+=.04*light;}
 if(part>=4&&part<=9)q*=.84+.37*light;
 if(mode==2){
  ivec2 cell=ivec2(gl_PointCoord*vec2(4.,6.));
  int glyphs[8]=int[8](1024,1488,11114,31599,23213,31725,32767,23535);int code=glyphs[clamp(int(ink*8.),0,7)];if(cell.x>2||cell.y>4||((code>>(cell.y*3+cell.x))&1)==0)discard;float mark=1.;
  q*=.32+1.24*mark;
 }
 q+=sqrt(max(q,0.))*(grain-.5)*.30;
 color=vec4(base*q+extra,1.);
}`
export async function makeVolume(canvas,data){
 if(data.format!=='roccia-points-2')throw Error('R3D v1')
 const {parts}=assembleVolume(data)
 const g=canvas.getContext('webgl2',{alpha:false,preserveDrawingBuffer:true,antialias:true})
 if(!g)throw Error('WebGL 2 non disponibile')
 const program=g.createProgram()
 for(const [type,src] of [[g.VERTEX_SHADER,vert],[g.FRAGMENT_SHADER,frag]]){
  const s=g.createShader(type);g.shaderSource(s,src);g.compileShader(s)
  if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s))
  g.attachShader(program,s);g.deleteShader(s)
 }
 g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program))
 g.useProgram(program);g.enable(g.DEPTH_TEST);g.clearColor(.003,.007,.015,1)
 const uni=name=>g.getUniformLocation(program,name)
 const segments=[]
 for(const part of parts){
  const v=unpackPoints(part)
  const vao=g.createVertexArray();g.bindVertexArray(vao)
  g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,v,g.STATIC_DRAW)
  for(const [i,n,start] of [[0,3,0],[1,2,12],[2,3,20]]){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,n,g.FLOAT,false,36,start)}
  g.enableVertexAttribArray(3);g.vertexAttribPointer(3,1,g.FLOAT,false,36,32)
  const thin=g.createVertexArray();g.bindVertexArray(thin)
  for(const [i,n,start] of [[0,3,0],[1,2,12],[2,3,20],[3,1,32]]){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,n,g.FLOAT,false,36*5,start)}
  segments.push({part,vao,thin,points:v.length/9})
 }
 const rad=Math.PI/180
 return ({disc=false,hand=false,yaw=0,pitch=0,roll=0,zoom=1,mode=0,time=0,jaw=0,smile=0,blink=0,brow=0,grip=.03,fingers=[],spread=0,x=hand?515:540,y=disc?650:hand?702:605,z=0}={})=>{
  const c=Math.cos(yaw*rad),s=Math.sin(yaw*rad),d=Math.cos(pitch*rad),b=Math.sin(pitch*rad)
  const m=[c,b*s,-d*s,0,d,b,s,-b*c,d*c]
  for(let i=0;i<9;i+=3){const q=m[i],r=m[i+1];m[i]=q*Math.cos(rad*roll)-r*Math.sin(rad*roll);m[i+1]=r*Math.cos(rad*roll)+q*Math.sin(rad*roll)}
  g.viewport(0,0,canvas.width,canvas.height);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT)
  g.uniformMatrix3fv(uni('turn'),false,m);g.uniform3f(uni('focus'),x,y,z)
  const dist=hand?2860:3200,ratio=canvas.width/canvas.height,lens=2*dist*zoom/(hand?1280:1290)
  g.uniform4f(uni('view'),lens/ratio,lens,dist,canvas.height/219*zoom)
  g.uniform4f(uni('acting'),jaw,smile,blink,brow)
  g.uniform1f(uni('time'),time);g.uniform1f(uni('spread'),spread);g.uniform1i(uni('mode'),mode)
  for(const {part,vao,thin,points} of segments){
   if(part.kind!==12&&(disc?part.kind!==11:part.kind===11||(part.kind>=4)!==hand))continue
   g.uniform1i(uni('part'),part.kind);g.bindVertexArray(mode===1?thin:vao)
   const k=part.kind-5,flex=fingers[k]??grip
   const j=part.pivots?.flatMap((q,i)=>[...q,-flex*[.41,.84,.48][i]*(k===4?.56:1)])||Array(12).fill(0)
   g.uniform4fv(uni('pivots[0]'),j)
   g.drawArrays(g.POINTS,0,mode===1?Math.ceil(points/5):points)
  }
 }
}
