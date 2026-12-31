import {depthPoints} from '../engine/depth-points.js'
export function registerDepthPoints(tool,{proj,s,n,b,txt,dir}){
 tool('depth_points','Estimate a visible surface','Store an adaptive visible depth point set from one image (Mac) or two rectified views (OpenCV). Use guide volume. Error measures compression of estimates. Hidden surfaces and metric scale are unknown.',{
 project:proj,blackMatte:b('Discard pure black only for rendered subjects isolated on black'),right:s('Rectified right asset matching the left file, up to 1 MP'),rectified:b('Confirm parallel, horizontally rectified stereo with matched principal points'),focalPx:n('Calibrated focal length in pixels'),baselineMm:n('Calibrated camera separation in mm'),preview:b('Also create an offline WebGL inspector in out, requires esbuild'),file:s('Imported assets/image.png, webp or jpeg'),name:s('New R3D stem'),tolerance:n('Maximum normalized range before splitting a cell, 0.005 to 0.25, default 0.04'),background:b('Include whole frame, default false')
 },['project','file','name'],async a=>[txt(await depthPoints(dir(a.project),a))])
}
