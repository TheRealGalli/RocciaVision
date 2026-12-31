// marks.wgsl: every mark is a small sheet with a sign on it (a letter, a triangle, any drawing). base.wgsl (segna) has written where, how big, how turned, which colour and which sign
@group(0) @binding(0) var<storage,read> M:array<vec4f>; @group(0) @binding(1) var T:texture_2d_array<f32>; @group(0) @binding(2) var sm:sampler;
struct O{@builtin(position) p:vec4f,@location(0) q:vec2f,@location(1) c:vec4f,@location(2) @interpolate(flat) g:u32};
@vertex fn vs(@builtin(vertex_index) k:u32,@builtin(instance_index) j:u32)->O{let a=M[j*3u];let b=M[j*3u+2u];var o:O;if(a.z<.35){o.p=vec4f(2,2,2,1);return o;}var P=array<vec2f,6>(vec2f(-.5,-.5),vec2f(.5,-.5),vec2f(-.5,.5),vec2f(-.5,.5),vec2f(.5,-.5),vec2f(.5,.5));let q=P[k];let c=cos(a.w);let s=sin(a.w);let z=max(a.z,1.0)*1.25;let d=vec2f(q.x*c-q.y*s,q.x*s+q.y*c)*z;o.p=vec4f((a.x+d.x)/MX-1,1-(a.y+d.y)/MY,clamp(1-40/max(b.y,41.0),0,1),1);o.q=q+.5;o.c=M[j*3u+1u];o.g=u32(b.x);return o;}
@fragment fn somma(o:O)->@location(0) vec4f{let a=textureSample(T,sm,o.q,o.g).r*o.c.a;return vec4f(o.c.rgb*a,a);}
@fragment fn copri(o:O)->@location(0) vec4f{let m=textureSample(T,sm,o.q,o.g).r;if(m<.28){discard;}let a=min(1.0,m*1.15)*o.c.a;return vec4f(o.c.rgb*a,a);}
@group(0) @binding(0) var<storage,read> Q:array<u32>;
@vertex fn tutto(@builtin(vertex_index) k:u32)->@builtin(position) vec4f{return vec4f(f32(k&1u)*4-1,f32(k>>1u)*4-1,0,1);}
@fragment fn mostra(@builtin(position) p:vec4f)->@location(0) vec4f{return vec4f(unpack4x8unorm(Q[min(H-1u,u32(p.y))*W+min(W-1u,u32(p.x))]).rgb,1);}
