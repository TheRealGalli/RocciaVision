// Buffers hold the displacement and velocity relative to each RVP particle.
// Semi-implicit integration with two alternating copies of the displacement field.
struct Config { float4 spring,flow,light,gain1,gain2; };
struct Sound {float4 low,high;};
kernel void physics(device const Grain *data [[buffer(0)]],device const uint4 *edges [[buffer(1)]],constant Cue& f [[buffer(2)]],device const Sound* audio [[buffer(3)]],device const float4 *previous [[buffer(4)]],device float4 *next [[buffer(5)]],device float4 *velocity [[buffer(6)]],constant Config &cfg [[buffer(7)]],uint id [[thread_position_in_grid]]){
 #if FILM == 20
 uint base=0,n=360000;bool field=id>=n;
 #elif FILM == 19
 uint base=uint(f.part.z<.5?f.base.x:f.base.z),n=uint(f.part.z<.5?f.base.y:f.base.w);bool field=id>=320000;
 #else
 uint base=uint(f.base.x),n=uint(f.base.y);if(n==0||id>=n)return; bool field=false;
 #endif
 uint row=base+id%n;
 Grain g=data[row];float3 p=g.p.xyz;float t=f.t;
 uint4 near=edges[row]; float4 state=previous[id];
 float4 sum=.25*(previous[near.x]+previous[near.y]+previous[near.z]+previous[near.w]);
 float3 dv=sum.xyz-state.xyz;
 float3 dice=random3(id+911);
 float phase=atan2(p.x,p.z+.001);
 int frame=int(round(30.*t));
 float r=length(p);
 float3 radial=p/max(2.,r);
 float3 normal=g.n.xyz;
 float3 tangent=float3(radial.z,0.,-radial.x);
 #if FILM == 20
 float d=.53*(p.y+235.)/500.+.37*abs(sin(phase*3.5))+.1*abs(radial.x);
 float gate=1.-.84*cut(t,109.,112.,137.,141.)*bell((p.y+198.)/53.);
 float anchor=1.-.74*step(9.,g.c.w);
 #elif FILM == 19
 float d=.49*(p.y+450.)/900.+.36*abs(p.x)/430.+.15*sin(phase*2.);
 if(n==320000&&base>0)d=length(p.xy)/455.;
 float gate=cut(t,7.06,9.58,175.,179.);
 float anchor=1.;
 #else
 float d=length(p-f.aim.xyz)/max(1.,f.aim.w);float gate=1.,anchor=1.;
 #endif
 // A travelling front remembers the attack timing at each surface location.
 float delay=saturate(d)*cfg.flow.w;
 int a=max(0,frame-int(delay)),b=max(0,a-1);
 float4 band=mix(audio[a].low,audio[b].low,fract(delay))*cfg.gain1;
 float4 air=mix(audio[a].high,audio[b].high,fract(delay))*cfg.gain2;
 float2 lane=unit(.83*t+.3*sin(1.7*t));
 float dist=dot(p.xy,lane)+.27*p.z-356.*sin(t*1.24);
 float scan=bell(dist/cfg.light.z);
 float attack=band.x+.43*air.z;
 float pulse=scan*(.19+air.x*.47+air.y*.36+band.z*.63);
 float spark=pow(dice.x,5.)*anchor;
 float ripple=sin(.019*p.y+.011*p.z+phase*3.-t*3.56);
 float3 force=cfg.spring.w*(.75*radial+.25*normal)*(.88*attack+.47*band.y*ripple);
 force+=cfg.flow.x*tangent*(.82*air.w+.45*band.w)*ripple;
 force+=cfg.flow.z*pulse*(float3(lane,0.)*.63+normal*.57+tangent*.56);
 float3 updraft=float3(.53*cos(phase*4.+t),.91,.54*sin(phase*3.-t*1.7));
 force+=cfg.flow.y*spark*(pulse+attack*.65+.37*band.z)*(updraft+normal*.52);
 force+=cfg.flow.y*.24*air.y*float3(cos(p.y*.014+t*1.7),sin(p.x*.012+t*1.7),ripple);
 if(field)force*=.19;
 float3 v=velocity[id].xyz;
 v=(1.-cfg.spring.y)*v+cfg.spring.x*(gate*cfg.light.w*force-state.xyz)+cfg.spring.z*dv;
 v*=min(1.,23./max(.01,length(v)));
 float3 pos=state.xyz+v;
 pos*=min(1.,(field?16.:118.)/max(length(pos),.01));
 float energy=saturate(.31*sum.w+.22*state.w+.47*(pulse+.27*attack+.014*length(v)));
 next[id]=float4(pos,energy);velocity[id]=float4(v,0.);
}
