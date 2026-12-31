import { useTime, useVideo, ease, clamp, spring, measure } from 'visions'
export const pure = true
export const about = 'A phone or a browser window in space, with your picture inside that scrolls, or a conversation that writes itself.'
export const props = {
  kind: ['phone', 'phone or browser'], image: ['', 'a picture of the project, like assets/screen.png: it scrolls if it is taller than the screen'], messages: [[{ text: 'did you hear the new one?' }, { me: true, text: 'three times already' }, { text: 'the drop at 1:12' }, { me: true, text: 'I had to stop the car' }, { text: 'play it at my funeral' }], 'without an image: a conversation, {"text","me":true for the right side}'],
  title: ['Nina', 'name of the conversation, or address in the browser'], every: [0.95, 'seconds between two messages'], scroll: [[1, 5], 'seconds in which the picture scrolls, [from,to]'], turn: [-16, 'degrees to the side'], tilt: [7, 'degrees up and down'], float: [1, 'how much it moves in the air, 0 = still'],
  size: [0.74, 'height of the phone, or width of the browser, as a part of the frame'], paper: ['#ffffff', 'colour of the screen'], ink: ['#15161a', 'colour of the words'], accent: ['#1f6bff', 'colour of my messages'], frame: ['#1b1c20', 'colour of the case'], background: ['transparent', 'colour behind'],
}
export default function Device({ kind, image, messages, title, every, scroll, turn, tilt, float, size, paper, ink, accent, frame, background }) {
  const t = useTime(), { width: W, height: H } = useVideo(), phone = kind !== 'browser', h = phone ? Math.min(H * size, W * .82 / .49) : W * size * (H > W ? 1.18 : 1) * .64, w = phone ? h * .49 : h / .64, u = w / 400, e = spring(t, { stiffness: 60, damping: 13 }), a = float, bezel = (phone ? 9 : 0) * u, r = (phone ? 50 : 14) * u
  const ry = turn * (.6 + .4 * e) + a * 4 * Math.sin(t * .7) + (1 - e) * 38, rx = tilt + a * 2.5 * Math.sin(t * .9 + 1), line = `${1 * u}px solid color-mix(in srgb, ${ink} 12%, transparent)`, move = scroll[1] > scroll[0] ? ease.inOut((t - scroll[0]) / (scroll[1] - scroll[0])) : 0
  const depth = 10, shell = { position: 'absolute', inset: 0, borderRadius: r }
  return <div style={{ position: 'absolute', inset: 0, background, perspective: Math.max(W, H) * 1.5, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>
    <div style={{ position: 'relative', width: w, height: h, transformStyle: 'preserve-3d', transform: `translateY(${(1 - e) * H * .35 + a * h * .008 * Math.sin(t * 1.3)}px) rotateX(${rx}deg) rotateY(${ry}deg)`, opacity: clamp(t / .2) }}>
      <div style={{ ...shell, transform: `translate3d(${-ry * .9 * u}px, ${(26 + rx) * u}px, ${-60 * u}px)`, background: 'rgba(0,0,0,.42)', filter: `blur(${34 * u}px)` }} />
      {Array.from({ length: depth }, (_, i) => <div key={i} style={{ ...shell, transform: `translateZ(${(i - depth) * 1.5 * u}px)`, background: i === depth - 1 ? frame : `color-mix(in srgb, ${frame} ${i < 2 ? 70 : 88}%, #fff)` }} />)}
      <div style={{ ...shell, background: frame, padding: bezel, boxShadow: `inset 0 0 0 ${1.2 * u}px rgba(255,255,255,.16)` }}>
        <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: r - bezel, overflow: 'hidden', background: paper, color: ink, display: 'flex', flexDirection: 'column', font: `600 ${15.5 * u}px/1.32 Manrope`, letterSpacing: '-.01em' }}>
          {phone ? !image && <div style={{ padding: `${38 * u}px 0 ${13 * u}px`, borderBottom: line, textAlign: 'center' }}><div style={{ width: 50 * u, height: 50 * u, borderRadius: '50%', margin: `0 auto ${7 * u}px`, background: ink, color: paper, display: 'grid', placeItems: 'center', font: `800 ${20 * u}px Manrope` }}>{title.slice(0, 1)}</div><div style={{ font: `700 ${14 * u}px Manrope` }}>{title}</div></div>
            : <div style={{ height: 30 * u, flex: 'none', display: 'flex', alignItems: 'center', gap: 5 * u, padding: `0 ${11 * u}px`, borderBottom: line, background: `color-mix(in srgb, ${ink} 5%, ${paper})` }}>{[0, 1, 2].map(i => <i key={i} style={{ width: 7.5 * u, height: 7.5 * u, borderRadius: '50%', background: `color-mix(in srgb, ${ink} 20%, ${paper})` }} />)}<div style={{ flex: 1, margin: `0 ${46 * u}px 0 ${24 * u}px`, height: 18 * u, borderRadius: 9 * u, background: paper, border: line, font: `500 ${8.5 * u}px/${16.5 * u}px "JetBrains Mono"`, textAlign: 'center', letterSpacing: 0 }}>{title}</div></div>}
          {image ? <div style={{ position: 'relative', flex: 1, overflow: 'hidden' }}><img src={image} style={{ position: 'absolute', left: 0, top: `${move * 100}%`, width: '100%', minHeight: '100%', objectFit: 'cover', transform: `translateY(${-move * 100}%)` }} /></div> : <Chat {...{ t, messages, every, u, w: w - bezel * 2, ink, paper, accent, phone }} />}
          {phone && <div style={{ position: 'absolute', top: 13 * u, left: '50%', width: 11 * u, height: 11 * u, marginLeft: -5.5 * u, borderRadius: '50%', background: frame }} />}
          <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(${115 + ry}deg, rgba(255,255,255,.13) 0%, rgba(255,255,255,0) 38%)`, mixBlendMode: 'screen' }} />
        </div>
      </div>
    </div>
  </div>
}
function Chat({ t, messages, every, u, w, ink, paper, accent, phone }) {
  const z = phone ? 1.2 : .62, px = 15.5 * u * z
  return <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: phone ? 'flex-start' : 'center', gap: 8 * u * z, padding: `${18 * u * z}px ${15 * u}px`, fontSize: px }}>
    {messages.map((m, i) => { const a = t - .7 - i * every, type = m.me ? 0 : Math.min(.5, every * .55), p = spring(a, { stiffness: 380, damping: 26 }); if (a <= 0) return null; const writing = a < type, wide = Math.min(w * .74, measure(m.text, `600 ${px}px Manrope`).width + 30 * u * z)
      return <div key={i} style={{ alignSelf: m.me ? 'flex-end' : 'flex-start', width: writing ? 54 * u * z : wide, padding: `${9.5 * u * z}px ${14 * u * z}px`, borderRadius: 19 * u * z, [m.me ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: 5 * u * z, background: m.me ? accent : `color-mix(in srgb, ${ink} 8%, ${paper})`, color: m.me ? '#fff' : ink, transform: `scale(${.6 + .4 * p}) translateY(${(1 - p) * 20 * u}px)`, transformOrigin: m.me ? '100% 100%' : '0 100%', opacity: clamp(a / .1) }}>{writing ? <span style={{ display: 'flex', gap: 4 * u * z, height: '1.32em', alignItems: 'center' }}>{[0, 1, 2].map(k => <i key={k} style={{ width: 6 * u * z, height: 6 * u * z, borderRadius: '50%', background: ink, opacity: .3 + .4 * Math.max(0, Math.sin(t * 9 - k)) }} />)}</span> : m.text}</div> })}
    {phone && <div style={{ marginTop: 'auto', display: 'flex', gap: 9 * u, alignItems: 'center', paddingBottom: 6 * u }}><div style={{ flex: 1, height: 38 * u, borderRadius: 19 * u, border: `${1.2 * u}px solid color-mix(in srgb, ${ink} 16%, ${paper})` }} /><div style={{ width: 38 * u, height: 38 * u, borderRadius: '50%', background: accent, display: 'grid', placeItems: 'center' }}><svg width={16 * u} height={16 * u} viewBox="0 0 16 16"><path d="M8 14V2.5M3 7.5L8 2.5L13 7.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg></div></div>}
  </div>
}
