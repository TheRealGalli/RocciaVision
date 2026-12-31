// A reversible optical coating. Growth is indexed by the rest position,
// independently of camera, normals, particle order and playback time.
// Apply as linearRGB * result.w + result.xyz before exposure.
export const frostSurfaceWGSL = `
fn rv_frost(rest:vec3f,normal:vec3f,viewDir:vec3f,lampDir:vec3f,amount:f32,time:f32,detail:bool)->vec4f {
  if (amount <= 0.) { return vec4f(0.,0.,0.,1.); }
  // An oblique front. Skip the costly fine structure ahead of all needles.
  let progress = min(1.,amount);
  let basePhase = .5 + dot(rest,vec3f(.00048,.00078,-.00039));
  if (progress < .921 && basePhase > progress + .31) { return vec4f(0.,0.,0.,1.); }
  let drift = nd(rest*.0076 + vec3f(2.6,8.1,-13.7)).w - .5;
  let grain = nd(rest*.058 + vec3f(9.7,-4.3,1.9)).w;
  // A warped triangular lattice in rest space. Compare the nearest sites
  // of two staggered rows. Needles taper out before the cell boundaries.
  let uv = vec2f(dot(rest,vec3f(.8,0.,.6)),dot(rest,vec3f(-.36,.8,.48)))
         + vec2f(61.*drift,41.*(no(rest.z*.011,rest.x*.009+rest.y*.004)-.5));
  let period = vec2f(112.,193.98969);
  let d0 = (fract(uv/period+.5)-.5)*period;
  let d1 = (fract(uv/period)-.5)*period;
  let delta = select(d0,d1,dot(d1,d1)<dot(d0,d0));
  let site = vec2i(round((uv-delta)*2./period));
  let seed = h(u32(site.x+1024),u32(site.y+1024));
  let tilt = seed*1.04719755;
  let axes = vec2f(cos(tilt),sin(tilt));
  let xy = abs(vec2f(dot(delta,axes),dot(delta,vec2f(-axes.y,axes.x))));
  // Fold into a 30 degree sector. Side branches leave each spine at 60 degrees.
  let along = max(xy.x,dot(xy,vec2f(.5,.8660254)));
  let across = select(xy.y,abs(.8660254*xy.x-.5*xy.y),xy.y > .57735027*xy.x);
  let reach = 33. + 13.*seed + 9.*(grain-.5);
  let taper = 1.-smoothstep(reach-12.,reach,length(delta));
  let trunk = 1.-smoothstep(.48,2.85,across);
  let rung = along-.57735027*across;
  let twig = (1.-smoothstep(.32,1.92,abs(fract(rung/8.5+.5)-.5)*8.5))
           * smoothstep(4.,8.,rung)*(1.-smoothstep(5.,12.,across));
  let crystal = taper*max(trunk,.87*twig);
  let arrival = clamp(basePhase+.23*drift+.104*(grain-.5)-.097*crystal,.042,.958);
  let coat = smoothstep(arrival-.036,arrival+.036,progress);
  if (coat <= 0.) { return vec4f(0.,0.,0.,1.); }

  // Bounded diffuse scatter, grazing reflection and directional highlights.
  // Rest-space noise sets roughness only. All lighting vectors share a frame.
  let n = normal*inverseSqrt(max(1.e-8,dot(normal,normal)));
  let v = viewDir*inverseSqrt(max(1.e-8,dot(viewDir,viewDir)));
  let l = lampDir*inverseSqrt(max(1.e-8,dot(lampDir,lampDir)));
  let bisector = (l+v)*inverseSqrt(max(1.e-8,dot(l+v,l+v)));
  let diffuse = clamp(dot(n,l),0.,1.);
  let grazing = pow(1.-clamp(dot(n,v),0.,1.),5.);
  let facet = pow(clamp(dot(n,bisector),0.,1.),mix(24.,112.,grain));
  let scatter = (.25+.66*diffuse)*(.56+.42*grain+.32*crystal);
  let sheen = .21*grazing + diffuse*facet*(.085+.49*crystal+.18*smoothstep(.71,.91,grain));
  let edge = (1.-coat)*(.17+.37*crystal)*(.47+.53*diffuse);
  // Change only reflected light. The deposited amount also drives
  // melting and must stay invariant when switching lighting profiles.
  if(detail){
    let bright = vec3f(.58,.85,1.13)*scatter + vec3f(.74,.91,1.)*sheen
          + vec3f(.53,1.18,1.5)*edge + vec3f(2.4,2.95,3.55)*crystal*(.55+.81*diffuse)
          + vec3f(.24,.43,.57)*grain*.32;
    return vec4f(coat*bright,1.-coat*(.49+.18*grain+.22*crystal));
  }
  let ice = vec3f(.31,.58,.77)*scatter + vec3f(.74,.91,1.)*sheen
          + vec3f(.43,.88,1.)*edge;
  return vec4f(coat*ice,1.-coat*(.49+.18*grain+.22*crystal));
}
`
