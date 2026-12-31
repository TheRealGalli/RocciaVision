import { useTime, useSignal, useVideo, measure, ease } from 'visions'
export const pure = true
export const about = 'Rows of huge words that run in opposite directions, full and outlined, on a tilted plane. A background with a lot of character, or a passage between two scenes.'
export const props = {
  text: ['louder', 'the word or sentence that repeats'], rows: [7, 'how many rows'], speed: [150, 'pixels a second in a frame 1080 wide'], tilt: [-9, 'degrees'], font: ['Anton', 'Anton or Manrope'], upper: [true, 'capital letters'], mark: ['/', 'what separates one word from the next'],
  color: ['#f5f1e8', 'colour of the words'], accent: ['#ff4d2e', 'colour of one row'], hot: [2, 'which row has the accent, from 0; -1 none'], background: ['#111111', 'colour behind'], outline: [true, 'every other row is only an outline'], beat: [0.35, 'how much the outline fills on the kick, 0-1'],
}
export default function Marquee({ text, rows, speed, tilt, font, upper, mark, color, accent, hot, background, outline, beat }) {
  const t = useTime(), kick = useSignal('kick'), { width: W, height: H } = useVideo(), U = Math.min(W, H) / 1080, a = Math.abs(tilt) * Math.PI / 180, w = W * Math.cos(a) + H * Math.sin(a), h = H * Math.cos(a) + W * Math.sin(a), row = h / rows, weight = font === 'Anton' ? 400 : 800, s = (upper ? text.toUpperCase() : text), cap = measure('H', `${weight} 100px "${font}"`).up, px = row * .8 / cap * 100, css = `${weight} ${px}px "${font}"`, space = px * .22
  const one = measure(s, css).width + measure(mark, css).width + space * 2, many = Math.ceil(w / one) + 2
  return <div style={{ position: 'absolute', inset: 0, background, overflow: 'hidden' }}><div style={{ position: 'absolute', left: (W - w) / 2, top: (H - h) / 2, width: w, height: h, transform: `rotate(${tilt}deg)`, font: css, whiteSpace: 'nowrap' }}>
    {Array.from({ length: rows }, (_, r) => {
      const dir = r % 2 ? 1 : -1, pace = speed * U * (1 + .35 * ((r * 7) % 5) / 5), run = ((t * pace + r * 260 * U) % one + one) % one, x = dir < 0 ? -run : run - one, thin = outline && r % 2 === 1 && r !== hot, c = r === hot ? accent : color, come = 1 - ease.outExpo((t + .25 - r * .06) / 1.1)
      return <div key={r} style={{ position: 'absolute', left: 0, top: r * row, height: row, transform: `translateX(${x - dir * come * w * .5}px)`, color: thin ? `color-mix(in srgb, ${c} ${beat * kick * 100}%, transparent)` : c, WebkitTextStroke: thin ? `${Math.max(1, 2.5 * U)}px ${c}` : undefined, paintOrder: 'stroke', lineHeight: 0 }}>
        {Array.from({ length: many }, (_, i) => <span key={i} style={{ position: 'absolute', left: i * one, top: row / 2 + cap * px / 200 }}>{s}<span style={{ margin: `0 ${space}px`, opacity: thin ? 1 : .32 }}>{mark}</span></span>)}
      </div>
    })}
  </div></div>
}
