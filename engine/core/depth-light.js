// Include once in a shader module. Right-handed world, +x right, +y up, +z
// towards the camera. For pixel rows increasing downwards negate dz/drow.
// These functions have no bindings, uniforms, texture reads or stage dependencies.
export const depthLightWGSL = /* wgsl */ `
fn rlNormal(gradient: vec2f) -> vec3f {
  // Slopes dz/dx, dz/dy in the same units on all axes.
  return normalize(vec3f(-gradient, 1.0));
}

// RGB multiplier in linear light. lightDir points towards the source.
// occlusion = 0 for an exposed surface, 1 in a deep cavity.
fn rlLight(normal: vec3f, lightDir: vec3f, occlusion: f32) -> vec3f {
  let n = normal * inverseSqrt(max(dot(normal, normal), 1e-12));
  let l = lightDir * inverseSqrt(max(dot(lightDir, lightDir), 1e-12));
  let cosine = clamp(dot(n, l), -1.0, 1.0);
  // A finite key light: round the terminator without flattening the lit side.
  let edge = max(0.0, 0.30 - abs(cosine));
  let diffuse = max(0.0, cosine) + edge * edge / 1.20;
  let cavity = clamp(occlusion, 0.0, 1.0);
  let warm = vec3f(1.0, 0.855, 0.69) * diffuse * (1.0 - 0.72 * cavity);
  let sky = vec3f(0.13, 0.165, 0.23) * (1.0 + 0.35 * n.y) * (1.0 - 0.9 * cavity);
  return warm + sky;
}

// Transmission. Multiply direct light by this factor or use it to mix haze
// and lit colour. Density is inverse distance in the chosen scene units.
fn rlAir(distanceToEye: f32, density: f32) -> f32 {
  return exp(-max(distanceToEye, 0.0) * max(density, 0.0));
}

// Camera at (0,0,cameraDistance), looking down -z. xy are projected onto
// z=0. The third component is point magnification, zero behind the camera.
fn rlProject(positionRL: vec3f, cameraDistance: f32) -> vec3f {
  let depth = cameraDistance - positionRL.z;
  if (cameraDistance <= 0.0 || depth <= 0.0) { return vec3f(0.0); }
  let magnification = cameraDistance / max(depth, cameraDistance / 64.0);
  return vec3f(positionRL.xy * magnification, magnification);
}
`
