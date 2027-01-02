// The interval is defined in seconds. Rounding the product directly loses
// a frame for decimal half-frame cuts such as 2.05 s at 30 fps. Compare
// with the representable boundary, distinguishing even the preceding double.
export function filmFrames(scene,fps=scene.fps) {
  const k=Math.floor(scene.duration*fps)
  return Math.max(1,k+Number(scene.duration>=(k+.5)/fps))
}
