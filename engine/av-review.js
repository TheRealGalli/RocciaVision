import path from 'node:path'
import fs from 'node:fs'
import {ff,input,streams,check} from './av-edit-media.js'
import {inspectDelivery} from './delivery.js'
import {flashes} from './flash.js'

// Additional viewing copy. Preserve the intra-only master and the continuous mix.
export async function reviewEdit(product,plan){
 const file=path.join(product,'visione.mp4'),source=path.join(product,'edit.mp4')
 const {fps,frames,size,range,timeline}=plan
 const audio=!!plan.verified.audioCodec
 await ff([...input,'-i',source,'-map','0:v:0','-map','0:a?','-c:a','copy','-c:v','libx264','-preset','medium',
  '-crf','18','-threads','3','-pix_fmt','yuv420p','-map_metadata','-1','-movflags','+faststart',
  '-movie_timescale','48000','-video_track_timescale',String(fps*1000),file])
 const d=await streams(file),v=d.streams.find(x=>x.codec_type==='video'),a=d.streams.find(x=>x.codec_type==='audio')
 check(+v.nb_frames===frames&&+v.start_time===0&&!!a===audio&&(!a||Math.abs(+a.start_time)<.001&&Math.abs(+a.duration-frames/fps)<.001),'controlla la durata della copia di visione')
 await ff([...input,'-i',file,'-frames:v','1','-q:v','2',path.join(product,'copertina.jpg')])
 const delivery=await inspectDelivery(file,{fps,size,duration:frames/fps,audio})
 const {safe,perSecond,at}=await flashes(file,{fps})
 const cuts=timeline.slice(1).map(k=>k.from-range[0]).filter(n=>n>0&&n<frames)
 const transitions=delivery.jumps.examples.map(j=>({...j,planned:cuts.includes(j.frame)}))
 const allCuts=delivery.jumps.count===transitions.length&&transitions.every(j=>j.planned)
 const review={delivery,cuts,transitions,flash:{safe,perSecond,at},
  notes:delivery.issues.map(i=>i.code==='jump'&&allCuts?'Le discontinuità rilevate coincidono con gli stacchi previsti.':i.detail)}
 if(!safe)review.notes.push('Verificare i lampi prima della pubblicazione.')
 fs.writeFileSync(path.join(product,'verifica.json'),JSON.stringify(review,null,2)+'\n',{flag:'wx'})
 return review
}
