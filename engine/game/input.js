// Fixed-tick controls for a Vision canvas. No DOM access until createInput.
// Bind an action to one code or an array of alternatives. [] unbinds it.
// Pad numbers follow the browser standard mapping. Directions are local
// movement, not look. A click that requests pointer lock never shoots.
const defaults = {
  left:['KeyA','ArrowLeft'], right:['KeyD','ArrowRight'],
  forward:['KeyW','ArrowUp'], back:['KeyS','ArrowDown'],
  jump:['Space','Pad0'], dash:['ShiftLeft','ShiftRight','Pad4'],
  crouch:['ControlLeft','ControlRight','KeyC','Pad1'],
  fire:['Mouse0','Pad7'], reload:['KeyR','Pad2']
}
const LEFT=1, RIGHT=2, FORWARD=4, BACK=8, JUMP=16, DASH=32, CROUCH=64, FIRE=128, RELOAD=256

function bindings(custom) {
  const codes=new Map(), buttons=[]
  let bit=1
  for(const name of Object.keys(custom)){
    if(!Object.hasOwn(defaults,name)) throw RangeError('Unknown input action '+name)
  }
  for(const [name,base] of Object.entries(defaults)){
    const value=custom[name]??base
    for(const code of Array.isArray(value)?value:[value]){
      if(typeof code!=='string'||!code) throw TypeError('Invalid input binding '+name)
      if(/^Pad\d+$/.test(code)){
        const index=Number(code.slice(3))
        if(index>63) throw RangeError('Invalid button '+code)
        buttons[index]=(buttons[index]||0)|bit
      }else codes.set(code,(codes.get(code)||0)|bit)
    }
    bit*=2
  }
  return {codes,buttons}
}
const clamp=(x,limit)=>Math.max(-limit,Math.min(x,limit))
const axis=x=>Number.isFinite(x)?clamp(x,1):0
function stickScale(x,y,deadZone) {
  const r=Math.hypot(x,y)
  return r<=deadZone?0:(Math.min(r,1)-deadZone)/((1-deadZone)*r)
}

/**
 * sample(dtSeconds, out?) once per physics tick. Mouse deltas are radians
 * per CSS movement unit after sensitivity. Stick lookSpeed is rad/s.
 * In XY mode, options.aimOrigin() returns the projected player in client
 * coordinates, defaulting to the centre of the canvas (CSS pixels).
 * Positive yaw turns right from -Z. Positive pitch looks up.
 */
export function createInput(canvas, options={}) {
  const doc=canvas?.ownerDocument, win=doc?.defaultView
  if(!win) throw TypeError('Expected an attached canvas with a window')
  const {dimension=3, sensitivity=.002, deadZone=.16, lookSpeed=3.6,
    invertY=false, gamepad=true, gamepadIndex, aimOrigin, onLockError}=options
  if(dimension!==2&&dimension!==3) throw RangeError('dimension must be 2 or 3')
  if(!Number.isFinite(sensitivity)||sensitivity<0||!Number.isFinite(lookSpeed)||lookSpeed<0||
    !Number.isFinite(deadZone)||deadZone<0||deadZone>=1) throw RangeError('Invalid input sensitivity or deadZone')
  if(aimOrigin!=null&&typeof aimOrigin!=='function'||onLockError!=null&&typeof onLockError!=='function')
    throw TypeError('Expected aimOrigin/onLockError callbacks')
  const {codes,buttons}=bindings(options.bindings??{})
  const xy=dimension===2, lock=!xy&&options.pointerLock!==false
  const limit=xy?Math.PI/2:Math.PI/2-1e-4
  const held=new Set(), listeners=[]
  let active=false, destroyed=false, pending=false
  let yaw=0, pitch=0, down=0, edges=0, padDown=0
  let mouseX=0, mouseY=0, mouseAim=false
  function setLook(y,p) {
    if(!Number.isFinite(y)||!Number.isFinite(p)) throw TypeError('Expected finite yaw and pitch')
    yaw=y
    pitch=clamp(p,limit)
    mouseAim=false
  }
  setLook(options.yaw??(xy?Math.PI/2:0),options.pitch??0)
  function reset() {
    held.clear()
    down=edges=padDown=0
    mouseAim=false
  }
  function press(code) {
    const mask=codes.get(code)
    if(!mask||held.has(code)) return
    held.add(code)
    edges|=mask&~(down|padDown)
    down|=mask
  }
  function up(code) {
    if(!held.delete(code)) return
    down=0
    for(const c of held) down|=codes.get(c)
  }
  function release() {
    active=pending=false
    reset()
    if(doc.pointerLockElement===canvas) doc.exitPointerLock?.()
  }
  function locked() {return doc.pointerLockElement===canvas}
  function lockError(error) {
    if(!pending) return
    pending=false
    onLockError?.(error)
  }
  function lockChange() {
    if(!locked()){
      active=false
      reset()
    }else if(destroyed||doc.hidden||(!pending&&!active)) release()
    else {
      active=true
      pending=false
    }
  }
  function capture() {
    if(destroyed||doc.hidden||active||pending) return
    if(!lock){active=true;return}
    pending=true
    try {
      // Both the legacy void and modern promise forms use pointerlockchange.
      const result=canvas.requestPointerLock()
      result?.then(()=>{
        if((destroyed||!pending&&!active)&&locked()) doc.exitPointerLock?.()
      },lockError)
    }catch(error){lockError(error)}
  }
  function on(el,type,fn) {
    el.addEventListener(type,fn)
    listeners.push(()=>el.removeEventListener(type,fn))
  }
  if(lock) {
    on(doc,'pointerlockchange',lockChange)
    on(doc,'pointerlockerror',lockError)
  }
  on(canvas,'click',capture)
  on(win,'blur',release)
  on(doc,'visibilitychange',()=>{if(doc.hidden) release()})
  on(win,'keydown',e=>{
    if(!active) return
    if(e.code==='Escape'){release();return}
    // macOS may consume keyup events for keys pressed alongside Command.
    if(e.metaKey){reset();return}
    if(e.isComposing||!codes.has(e.code)) return
    e.preventDefault()
    if(!e.repeat) press(e.code)
  })
  on(win,'keyup',e=>up(e.code))
  function cursor(e) {
    if(Number.isFinite(e.clientX)&&Number.isFinite(e.clientY)){
      mouseX=e.clientX
      mouseY=e.clientY
      mouseAim=true
    }
  }
  on(canvas,'mousedown',e=>{
    if(!lock) capture()
    if(!active) return
    if(xy) cursor(e)
    press('Mouse'+e.button)
    e.preventDefault()
  })
  on(canvas,'contextmenu',e=>{if(active) e.preventDefault()})
  on(win,'mouseup',e=>up('Mouse'+e.button))
  if(!lock){
    on(win,'mousedown',e=>{if(e.target!==canvas) release()})
    on(doc,'focusin',e=>{if(e.target!==canvas) release()})
  }
  on(doc,'mousemove',e=>{
    if(!active) return
    if(xy){cursor(e);return}
    if(Number.isFinite(e.movementX)) yaw+=e.movementX*sensitivity
    if(Number.isFinite(e.movementY)) pitch=clamp(pitch+(invertY?1:-1)*e.movementY*sensitivity,limit)
  })

  let canPoll=gamepad&&typeof win.navigator?.getGamepads==='function'
  function poll() {
    if(!active||!canPoll) return
    try {
      const pads=win.navigator.getGamepads()
      for(const pad of pads){
        if(pad&&pad.connected!==false&&(gamepadIndex==null||pad.index===gamepadIndex)) return pad
      }
    }catch{canPoll=false} // Embedding policy may disable gamepad access.
  }
  function aimXY(dx,dy) {
    if(dx===0&&dy===0) return
    yaw=dx<0?-Math.PI/2:Math.PI/2
    pitch=Math.atan2(dy,Math.abs(dx))
  }
  // A display frame can have no simulation step. Remember digital
  // transitions without consuming a click or integrating stick motion.
  function rememberButtons(pad) {
    let pressed=0
    if(pad)for(let i=0;i<buttons.length;i++){
      const b=pad.buttons?.[i]
      if(buttons[i]&&(b?.pressed||b?.value>.5)) pressed|=buttons[i]
    }
    edges|=pressed&~(down|padDown)
    padDown=pressed
  }
  function captureButtons(){rememberButtons(poll())}
  function sample(dt=1/120,out={}) {
    if(!Number.isFinite(dt)||dt<0) throw RangeError('Invalid input tick duration')
    const pad=poll()
    rememberButtons(pad)
    let x=0, z=0
    if(pad){
      const a=pad.axes??[]
      const sx=axis(a[0]), sy=xy?0:axis(a[1]), k=stickScale(sx,sy,deadZone)
      x=sx*k
      z=-sy*k
      const rx=axis(a[2]), ry=axis(a[3]), r=stickScale(rx,ry,deadZone)
      if(r&&xy){
        mouseAim=false
        aimXY(rx,-ry)
      }else if(r){
        yaw+=rx*r*dt*lookSpeed
        pitch=clamp(pitch+(invertY?1:-1)*ry*r*dt*lookSpeed,limit)
      }
    }
    if(xy&&mouseAim){
      if(aimOrigin){
        const [cx,cy]=aimOrigin()
        if(Number.isFinite(cx)&&Number.isFinite(cy)) aimXY(mouseX-cx,cy-mouseY)
      }else{
        const rect=canvas.getBoundingClientRect()
        aimXY(mouseX-rect.left-rect.width/2,rect.top+rect.height/2-mouseY)
      }
    }
    const rising=edges, buttonsNow=down|padDown
    edges=0
    // Keep a short directional tap for one step (e.g. Shift+D), but
    // prefer the currently held direction after a rapid reversal.
    const horizontal=(buttonsNow&(RIGHT|LEFT))||rising
    const longitudinal=(buttonsNow&(FORWARD|BACK))||rising
    x+=Number(!!(horizontal&RIGHT))-Number(!!(horizontal&LEFT))
    if(!xy) z+=Number(!!(longitudinal&FORWARD))-Number(!!(longitudinal&BACK))
    const norm=Math.max(1,Math.hypot(x,z))
    out.x=x/norm
    out.z=z/norm
    out.yaw=yaw
    out.pitch=pitch
    out.jump=!!(rising&JUMP)
    out.dash=!!(rising&DASH)
    out.reload=!!(rising&RELOAD)
    out.fire=!!((buttonsNow|rising)&FIRE)
    out.crouch=!!((buttonsNow|rising)&CROUCH)
    return out
  }
  function destroy() {
    if(destroyed) return
    destroyed=true
    release()
    for(const off of listeners) off()
    listeners.length=0
  }
  return {sample,captureButtons,reset,setLook,capture,release,destroy,
    get active(){return active}, get locked(){return locked()}}
}
