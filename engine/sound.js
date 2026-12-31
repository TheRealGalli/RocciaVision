// sound.js: how finished audio is written, and proof that nothing broke on the way.
// ffmpeg's own "aac" makes audible clicks on hard kicks and impacts: on a Mac use Apple's encoder; elsewhere libfdk if present; always measure with clicks()
import{ffmpegPath}from'./shared.js';import{spawnSync}from'node:child_process';let best
export function codec(){if(best)return best;const l=spawnSync(ffmpegPath(),['-hide_banner','-encoders'],{encoding:'utf8'}).stdout||'';best=/ aac_at /.test(l)?'aac_at':/ libfdk_aac /.test(l)?'libfdk_aac':'aac';return best}
export const aac=(kbps=320)=>['-c:a',codec(),'-b:a',kbps+'k']
const pcm=(f,ss,to)=>{const r=spawnSync(ffmpegPath(),['-v','error',...(ss?['-ss',''+ss]:[]),...(to?['-t',''+to]:[]),'-i',f,'-vn','-f','f32le','-ar','48000','-ac','2','-'],{maxBuffer:1<<30});if(r.status||!r.stdout.length)throw new Error('cannot read the sound of '+f);return new Float32Array(r.stdout.buffer,r.stdout.byteOffset,r.stdout.length>>2)}
// moments (seconds) where the encoded file departs suddenly from the source
export function clicks(file,source,{start=0,seconds,limit=.25}={}){const a=pcm(file),b=pcm(source,start,seconds),n=Math.min(a.length,b.length),at=[];let peak=0,mx=0,last=-9;for(let i=0;i<n;i++){const d=Math.abs(a[i]-b[i]),v=Math.abs(a[i]);if(v>peak)peak=v;if(d>mx)mx=d;if(d>limit&&i/96000-last>.05){last=i/96000;at.push(+last.toFixed(2))}}return{codec:codec(),peak:+peak.toFixed(3),worst:+mx.toFixed(3),clicks:at.slice(0,20),clean:!at.length&&peak<=1}}
