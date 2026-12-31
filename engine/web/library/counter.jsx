import { useTime, useSignal, useVideo, measure, ease, clamp } from 'visions'
export const pure = true
export const about = 'A big number that runs up (or down) with digits that roll like a mechanical counter. A label under it, a thin line that fills.'
export const props = {
  from: [0, 'first number'], to: [128400, 'last number'], seconds: [2.6, 'how long it runs'], decimals: [0, 'digits after the point'],
  prefix: ['', 'before the number, like + or $'], suffix: ['', 'after the number, like % or km'], separator: [',', 'between thousands'], point: ['.', 'before the decimals'],
  label: ['people listening tonight', 'small line under the number'],
  color: ['#ffffff', 'colour of the number'], accent: ['#ffb000', 'colour of prefix, suffix and line'], background: ['transparent', 'colour behind'],
  font: ['Anton', 'Anton, Manrope or JetBrains Mono'], line: [true, 'the thin line that fills'], beat: [0.02, 'how much it swells on the kick'],
}
export default function Counter({ from, to, seconds, decimals, prefix, suffix, separator, point, label, color, accent, background, font, line, beat }) {
  const t = useTime(), kick = useSignal('kick'), { width: W, height: H } = useVideo(), U = Math.min(W, H) / 1080, p = ease.drama(t / seconds), unit = 10 ** decimals, n = Math.abs(p >= 1 ? Math.round(to * unit) : (from + (to - from) * p) * unit), minus = Math.min(from, to) < 0 && from + (to - from) * p < 0
  const places = Math.max(1 + decimals, ...[from, to].map(v => String(Math.round(Math.abs(v) * unit)).length)), weight = font === 'Anton' ? 400 : 800, css = s => `${weight} ${s}px "${font}"`
  // from the smallest digit: one rolls, the next moves only while the one before goes from 9 to 0
  const rolls = []; let part = 0; for (let k = 0; k < places; k++) { const x = n / 10 ** k, whole = Math.floor(x + 1e-9), d = whole % 10; part = k ? (rolls[k - 1].d === 9 ? part : 0) : Math.max(0, x - whole); rolls.push({ d, part, shown: k <= decimals || whole > 0 || part > 0 ? 1 : 0 }) }
  const cell = Math.max(...'0123456789'.split('').map(c => measure(c, css(100)).width)), thin = measure(separator || ' ', css(100)).width, cap = measure('0', css(100)).up
  const items = []; if (minus) items.push({ s: '−' }); if (prefix) items.push({ s: prefix, hot: 1 }); for (let k = places - 1; k >= 0; k--) { items.push({ k }); if (decimals && k === decimals) items.push({ s: point }); else if (separator && k > decimals && (k - decimals) % 3 === 0) items.push({ s: separator, of: k }) } if (suffix) items.push({ s: suffix, hot: 1 })
  const wide = items.reduce((a, i) => a + (i.s ? (i.of ? thin : measure(i.s, css(100)).width) : cell), 0) + 2, px = Math.min((W - 150 * U) / wide * 100, 620 * U), high = cap * px / 100, z = px / 100, show = ease.outExpo(t / .8), body = 1.32
  return <div style={{ position: 'absolute', inset: 0, background, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color }}>
    <div style={{ width: wide * z, transform: `scale(${1 + beat * kick})`, opacity: clamp(t / .25) }}>
      <div style={{ display: 'flex', height: high * body, margin: `${-high * (body - 1) / 2}px 0`, font: css(px), lineHeight: `${high * body}px` }}>
        {items.map((i, q) => {
          if (i.s) return <span key={q} style={{ width: (i.of ? thin : measure(i.s, css(100)).width) * z, color: i.hot ? accent : color, opacity: i.of && !rolls[i.of]?.shown ? 0 : 1, whiteSpace: 'pre', transform: `translateY(${shift(i.s, css, z, high)}px)` }}>{i.s}</span>
          const r = rolls[i.k], pos = r.d + r.part
          return <span key={q} style={{ position: 'relative', width: cell * z, opacity: r.shown, maskImage: `linear-gradient(transparent 2%, #000 ${(body - 1) / body * 50}%, #000 ${100 - (body - 1) / body * 50}%, transparent 98%)` }}>{[-1, 0, 1].map(o => { const d = Math.floor(pos) + o; return <span key={o} style={{ position: 'absolute', left: 0, width: '100%', textAlign: 'center', transform: `translateY(${(d - pos) * high * 1.22 + shift('0', css, z, high)}px)` }}>{(d + 10) % 10}</span> })}</span>
        })}
      </div>
      {line && <div style={{ height: Math.max(1, 5 * U), marginTop: 44 * U, background: 'color-mix(in srgb, currentColor 16%, transparent)' }}><div style={{ height: '100%', width: `${p * 100}%`, background: accent }} /></div>}
      {label && <div style={{ overflow: 'hidden', marginTop: 30 * U }}><div style={{ font: `600 ${38 * U}px Manrope`, letterSpacing: '-.01em', transform: `translateY(${(1 - ease.swift((t - .25) / .8)) * 120}%)`, opacity: show }}>{label}</div></div>}
    </div>
  </div>
}
// a line box puts letters a little off the middle: this brings the ink of the digits back to it
const shift = (s, css, z, high) => { const f = measure('0', css(100)); pen ??= document.createElement('canvas').getContext('2d'); pen.font = css(100); const q = pen.measureText('0'); return (f.up / 2 - (q.fontBoundingBoxAscent - q.fontBoundingBoxDescent) / 2) * z }
let pen
