import fs from 'node:fs'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {fileURLToPath} from 'node:url'
export async function disparities(left,right,w,h){
 const local=name=>fileURLToPath(new URL(name,import.meta.url))
 const python=process.env.VISIONS_PYTHON||local('../.cache/acting/venv/'+(process.platform==='win32'?'Scripts/python.exe':'bin/python'))
 if(!fs.existsSync(python))throw Error('Local OpenCV environment required. See guide volume.')
 const {stdout}=await promisify(execFile)(python,[local('stereo-points.py'),left,right],{encoding:'buffer',timeout:60000,maxBuffer:4e6})
 if(stdout.length!==4*w*h)throw Error('Stereo shape mismatch')
 const d=new Float32Array(stdout.buffer.slice(stdout.byteOffset,stdout.byteOffset+stdout.length))
 return {depth:{w,h,d},inliers:Uint8Array.from(d,v=>v>0)}
}
