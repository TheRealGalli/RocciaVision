import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-track-')))
process.env.VISIONS_HOME=tmp
process.env.ROCCIA_AUTO_PREVIEW='0'
process.env.ROCCIA_MUSIC_LOCK=path.join(tmp,'test.lock')
try{
  const {create,HOME}=await import('../../engine/project.js')
  const {solid}=await import('../../engine/solids/index.js')
  const {soundtrack}=await import('../../engine/solids/soundtrack.js')
  const {ffmpegPath,ffprobePath}=await import('../../engine/shared.js')
  assert.equal(HOME,tmp)
  const project='music',name='glass',root=create(project)
  const local=file=>path.join(root,file)
  const audio='assets/Prova 01.wav'
  const wav=Buffer.alloc(44+48000*2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length-8,4)
  wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16)
  wav.writeUInt16LE(1,20)
  wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(48000,24)
  wav.writeUInt32LE(96000,28)
  wav.writeUInt16LE(2,32)
  wav.writeUInt16LE(16,34)
  wav.write('data',36)
  wav.writeUInt32LE(wav.length-44,40)
  wav.writeInt16LE(21000,44+2*14400) // Single diagnostic impulse at 300 ms.
  fs.writeFileSync(local(audio),wav)
  async function film(fps,duration){
    const scene={fps,duration,size:[32,24],samples:1,objects:[{}]}
    const {revision}=await solid({op:'save',project,name,scene})
    return solid({op:'film',project,name,revision,backend:'cpu',cacheMiB:0})
  }
  const first=await film(30000/1001,.135)
  assert.equal(first.frames,4)
  const request={project,name,audio,exportNumber:first.receipt.revision,startSeconds:.25}
  const run=(args={},opts)=>soundtrack({...request,...args},opts)
  for(const entry of [{exportNumber:undefined},{exportNumber:0},{startSeconds:-1},
      ...['../music/assets/x.wav','assets/../assets/Prova 01.wav','https://invalid','/a.wav',
        'assets/movie.mp4','assets/hidden/.a.wav','assets/missing.wav','assets/Prova 01.WAV'].map(audio=>({audio}))]){
    await assert.rejects(run(entry))
  }
  await assert.rejects(run({},{signal:AbortSignal.abort()}),{name:'AbortError'})
  fs.linkSync(local(audio),local('assets/alias.wav'))
  await assert.rejects(run(),/links/)
  fs.unlinkSync(local('assets/alias.wav'))
  if(process.platform!=='win32'){
    fs.symlinkSync(local('assets'),local('audio'))
    await assert.rejects(run({audio:'audio/Prova 01.wav'}),/directory/)
    fs.unlinkSync(local('audio'))
    fs.symlinkSync(local('assets'),local('film'))
    await assert.rejects(run(),/directory/)
    fs.unlinkSync(local('film'))
  }
  let probe
  try{probe=ffprobePath()}catch{
    await assert.rejects(run(),/ffprobe/)
    console.log('Missing optional ffprobe reported. Skipping mux.')
  }
  const supportsFD=bin=>/^ +fd *$/m.test(execFileSync(bin,['-hide_banner','-protocols'],{encoding:'utf8'}))
  if(probe && (!supportsFD(probe)||!supportsFD(ffmpegPath()))){
    await assert.rejects(run(),/fd support/)
    console.log('Missing optional fd protocol reported. Skipping mux.')
  }else if(probe){
    const before=fs.readFileSync(local(first.file))
    const result=await solid({op:'soundtrack',...request})
    assert.equal(result.file,'film/glass-av-v000001.mp4')
    assert.equal(result.samples,6406)
    assert.equal(result.startSample,12000)
    const metadata=JSON.parse(fs.readFileSync(local(result.sidecar)))
    assert.deepEqual(metadata.delivery,result)
    assert.equal(metadata.video.file,first.file)
    assert.equal(metadata.audio.file,audio)
    assert(!JSON.stringify(metadata).includes(tmp))
    const read=(file,...args)=>execFileSync(ffmpegPath(),['-nostdin','-v','error','-i',local(file),...args,'pipe:1'])
    const h264=file=>read(file,'-map','0:v:0','-c:v','copy','-f','h264')
    assert.deepEqual(h264(result.file),h264(first.file))
    const samples=read(result.file,'-map','0:a:0','-ac','1','-ar','48000','-f','s16le')
    let peak=-1,max=0
    for(let i=0;i<samples.length/2;i++){
      const n=Math.abs(samples.readInt16LE(i*2))
      if(n>max){peak=i;max=n}
    }
    assert.equal(peak,2400)
    const dir=local('film')
    const list=()=>fs.readdirSync(dir).sort()
    const old=list()
    await assert.rejects(run({startSeconds:.95}),/too short/)
    fs.writeFileSync(local('assets/invalid.wav'),'#EXTM3U\nProva 01.wav')
    await assert.rejects(run({audio:'assets/invalid.wav'}),/command failed/)
    assert.deepEqual(list(),old)
    assert.deepEqual(fs.readFileSync(local(first.file)),before)
    assert.deepEqual(fs.readFileSync(local(audio)),wav)
    const previous=fs.readFileSync(local(result.file))
    fs.writeFileSync(local('film/glass-av-v000002.json'),'preserve')
    const next=await film(60,1/60)
    const single=await run({exportNumber:next.receipt.revision,startSeconds:0})
    assert.equal(single.file,'film/glass-av-v000003.mp4')
    assert.equal(single.samples,800)
    assert.deepEqual(fs.readFileSync(local(result.file)),previous)
    assert.equal(fs.readFileSync(local('film/glass-av-v000002.json'),'utf8'),'preserve')
    console.log('Verified H.264 stream copy, 6406 samples at 30000/1001, impulse at',peak,'and single-frame MP4')
  }
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
