// Find the lowest compatible pose rate at this solver clock. A pose interval
// is an integer number of solver ticks, but the rate itself can be fractional.
// Mandatory ticks are distinct, positive, and can include the final tick.
export function rotationSampling(peakRadPerSec,hz,fps,steps,moving,mandatory,extra=0){
 if(peakRadPerSec<Math.PI*fps)return
 if(peakRadPerSec>=Math.PI*480)return {peakRadPerSec,reason:'speed'}
 const minStride=Math.ceil(hz/480)
 let reason='hz'
 for(let stride=Math.round(hz/fps)-1;stride>=minStride;stride--){
   const recommendedFps=hz/stride
   if(peakRadPerSec>=Math.PI*recommendedFps)continue
   reason='poses'
   // Faster rates can coincide with more landmarks. Stop only when
   // the regular grid alone would exceed the pre-reduction pose limit.
   let samples=1+extra+Math.ceil(steps/stride)
   if(samples*moving>10000)break
   for(const tick of mandatory)if(tick!==steps&&tick%stride)samples++
   const poses=samples*moving
   if(poses<=10000)return {peakRadPerSec,recommendedFps,poses}
 }
 return {peakRadPerSec,reason}
}

export function rotationWarning(sampling){
 const prefix='Rotation may exceed half a turn per sample. '
 switch(sampling.reason){
   case 'speed':return prefix+'Slow rotation. Even 480 fps is insufficient.'
   case 'hz':return prefix+'Change rigid.hz or slow rotation. No compatible rate at this clock.'
   case 'poses':return prefix+'Shorten the scene or reduce moving parts to fit 10000 poses.'
   default:return prefix+'Try rigid.fps='+sampling.recommendedFps+' at the same hz.'
 }
}
