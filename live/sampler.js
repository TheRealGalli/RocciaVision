// One local, user-selected sample per contact zone. Loading may happen before
// the gesture that opens audio. No files, links or buffers leave the page.
const MiB=1024*1024
const bytes=buffer=>buffer?buffer.numberOfChannels*buffer.length*4:0

export class Sampler {
  #context
  #maxVoices
  #voices=new Set()
  #buffers=new Map()
  #pending=new Map()
  #size=0
  #disposed=false

  constructor({maxVoices=12}={}){
    if(!Number.isInteger(maxVoices)||maxVoices<1||maxVoices>64)throw new RangeError('maxVoices must be 1..64')
    this.#maxVoices=maxVoices
  }

  #audio(){
    if(this.#disposed)throw new Error('Sampler closed')
    return this.#context??=new AudioContext({latencyHint:'interactive'})
  }

  // Call directly from a click or touch. A suspended context never queues hits.
  async open(){
    const audio=this.#audio()
    if(audio.state!=='running')await audio.resume()
  }

  async load(zoneId,file){
    if(typeof zoneId!=='string'||!zoneId.trim()||zoneId.length>96)throw new TypeError('Expected a zone ID')
    if(!(file instanceof File)||!file.size||file.size>8*MiB)throw new TypeError('Choose an audio file up to 8 MiB')
    const audio=this.#audio()
    const ticket=Symbol()
    this.#pending.set(zoneId,ticket)
    const current=()=>this.#pending.get(zoneId)===ticket
    try{
      const data=await file.arrayBuffer()
      if(!current())return false
      const buffer=await audio.decodeAudioData(data)
      if(!current())return false
      const size=this.#size-bytes(this.#buffers.get(zoneId))+bytes(buffer)
      if(!(buffer.duration>0&&buffer.duration<=30))throw new RangeError('Choose a sample up to 30 seconds')
      if(size>64*MiB)throw new RangeError('Decoded samples exceed 64 MiB')
      this.#buffers.set(zoneId,buffer)
      this.#size=size
      return true
    }catch(error){
      // A late decoder error must not replace the status of a newer selection.
      if(!current())return false
      throw error
    }finally{
      if(current())this.#pending.delete(zoneId)
    }
  }

  #release(voice){
    if(!this.#voices.delete(voice))return
    voice.source.onended=null
    voice.source.disconnect()
    voice.gain.disconnect()
  }

  #cut(voice){
    this.#release(voice)
    voice.source.stop()
  }

  // A camera or file timestamp is not an AudioContext time. Play at receipt.
  trigger(event){
    const audio=this.#context
    if(event?.type!=='hit'||audio?.state!=='running')return false
    const buffer=this.#buffers.get(event.zone)
    if(!buffer||!Number.isFinite(event.strength)||event.strength<=0||event.strength>1)return false
    if(this.#voices.size>=this.#maxVoices)this.#cut(this.#voices.values().next().value)
    const source=audio.createBufferSource(),gain=audio.createGain()
    const voice={source,gain}
    source.buffer=buffer
    gain.gain.value=.5*event.strength
    source.connect(gain)
    gain.connect(audio.destination)
    source.onended=()=>this.#release(voice)
    this.#voices.add(voice)
    try{
      source.start(audio.currentTime)
    }catch(error){
      this.#release(voice)
      throw error
    }
    return true
  }

  stop(){
    for(const voice of this.#voices)this.#cut(voice)
  }

  unload(zoneId){
    this.#pending.delete(zoneId)
    this.#size-=bytes(this.#buffers.get(zoneId))
    this.#buffers.delete(zoneId)
  }

  reset(){
    this.stop()
    this.#pending.clear()
    this.#buffers.clear()
    this.#size=0
  }

  async dispose(){
    this.#disposed=true
    this.reset()
    const audio=this.#context
    this.#context=undefined
    if(audio&&audio.state!=='closed')await audio.close()
  }
}
