import { useTime, useSignal, useVideo, measure, letters, ease, clamp, mix, spring } from 'visions'
export const pure = true
export const about = 'A title that enters letter by letter, word by word or line by line. Every line fills the width, like a poster. Write *word* to give it the accent colour, a new line where the line ends.'
export const props = {
  text: ['Make it\n*move*', 'the words; \\n ends a line, *word* takes the accent colour'],
  style: ['rise', 'rise (from behind an edge), stretch (grows tall from the ground), weight (thin to heavy, a wave that keeps breathing), track (letters come together)'],
  by: ['letter', 'letter, word or line: what moves as one piece'],
  font: ['Anton', 'Anton, Manrope, JetBrains Mono or a font of the project'],
  upper: [true, 'capital letters'],
  color: ['#ffffff', 'colour of the words'],
  accent: ['#ff5a36', 'colour of the *words*'],
  background: ['transparent', 'colour behind'],
  size: [0, 'letter size in a frame 1080 wide; 0 = every line fills the width'],
  align: ['left', 'left, center or right, when size is given'],
  y: [0.5, 'height of the middle of the block, 0 top, 1 bottom'],
  each: [0.04, 'seconds between one piece and the next'],
  until: [0, 'second when it starts to leave; 0 = it stays'],
  beat: [0.03, 'how much it swells on the kick'],
}
export default function KineticTitle({ text, style, by, font, upper, color, accent, background, size, align, y, each, until, beat }) {
  const t = useTime(), kick = useSignal('kick'), { width: W, height: H } = useVideo(), U = Math.min(W, H) / 1080, heavy = style === 'weight', face = heavy ? 'Manrope' : font, base = face === 'Anton' ? 400 : 800, pad = 64 * U, room = W - pad * 2
  const css = (w, s) => `${w} ${s}px "${face}"`, gap = upper ? .13 : .26
  let word = 0, mark = false, piece = 0
  const lines = String(text).split('\n').map((raw, row) => {
    const plain = [], hot = []; for (const c of raw) if (c === '*') mark = !mark; else { plain.push(upper ? c.toUpperCase() : c); hot.push(mark) }
    const s = plain.join(''), m = measure(s, css(base, 100)), capital = measure('H', css(base, 100)).up, tall = Math.max(capital, upper ? 0 : m.up), low = upper ? 0 : m.down
    const grown = heavy ? (m.width || 1) / measure(s, css(330, 100)).width : 1, L = letters(s, css(base, 100)).map((l, i) => ({ ...l, hot: hot[i], n: by === 'line' ? row : by === 'word' ? word + l.word : piece + l.i })); word += (L.at(-1)?.word ?? 0) + 1; piece += L.length
    return { s, L, width: m.width || 1, tall: tall * grown, low: low * grown, k: size ? size * U / 100 : room / (m.width || 1) }
  }).filter(l => l.s.trim())
  let high = lines.reduce((a, l) => a + (l.tall + l.low) * l.k, 0) * (1 + gap); const fit = Math.min(1, H * .84 / high); high *= fit; let top = H * y - high / 2
  const total = by === 'line' ? lines.length : by === 'word' ? word : piece, step = by === 'letter' ? each : each * 3
  return <div style={{ position: 'absolute', inset: 0, background, overflow: 'hidden' }}><div style={{ position: 'absolute', inset: 0, transform: `scale(${1 + beat * kick})` }}>
    {lines.map((l, r) => {
      const k = l.k * fit, px = 100 * k, h = (l.tall + l.low) * k, at = top; top += h * (1 + gap)
      // the wave of weight: every letter has its own, the line is measured again so it always fills the width
      let L = l.L, wide = l.width * k
      if (heavy) { const w = L.map(q => Math.round(mix(200, 800, ease.smooth(clamp((t - q.n * step) / .9)) * (.62 + .38 * Math.sin(t * 2.6 - q.n * .42)))) ), a = L.map((q, i) => measure(q.c === ' ' ? 'i' : q.c, css(w[i], 100)).width), sum = a.reduce((x, v) => x + v, 0), z = size ? 1 : l.width / sum; let x = 0; L = L.map((q, i) => { const o = { ...q, x: x * z, weight: w[i], z }; x += a[i]; return o }); wide = (size ? sum : l.width) * k }
      const left = size ? (align === 'center' ? (W - wide) / 2 : align === 'right' ? W - pad - wide : pad) : (W - wide) / 2
      return <div key={r} style={{ position: 'absolute', left, top: at, width: wide, height: h, clipPath: style === 'rise' ? `inset(${-.24 * px}px ${-W}px ${l.low ? -.02 * px : -.012 * px}px)` : 'none' }}>
        {L.map((q, i) => {
          if (q.c === ' ') return null
          const a = t - q.n * step, b = until ? t - until - q.n * step * .5 : -1, inn = ease.swift(a / .75), go = ease.in(b / .45); let move = '', alpha = 1, origin = '50% 100%'
          if (style === 'stretch') { const s = Math.max(.0001, spring(a, { stiffness: 230, damping: 21 }) * (1 - ease.in(b / .35)) * (1 + .035 * Math.sin(t * 2.2 - q.n * .5) * clamp(a))); move = `scaleY(${s})`; alpha = a > 0 ? 1 : 0 }
          else if (style === 'track') { move = `translateX(${(q.x + q.w / 2 - l.width / 2) * k * .55 * (1 - ease.outExpo(a / 1.5)) + (q.x + q.w / 2 - l.width / 2) * k * .4 * go}px)`; alpha = ease.smooth(a / .7) * (1 - go) }
          else if (heavy) { alpha = ease.smooth(a / .5) * (1 - go); if (q.z) move = `scale(${q.z})`; origin = '0 100%' }
          else { move = `translateY(${(1 - inn) * h * 1.25 - go * h * 1.3}px) rotate(${(1 - inn) * 7}deg)`; origin = '0 100%' }
          const lift = l.tall * k
          return <span key={i} style={{ position: 'absolute', left: q.x * k, top: 0, height: lift, transform: move, transformOrigin: origin, opacity: alpha, color: q.hot ? accent : color, font: css(q.weight || base, px), lineHeight: 0, whiteSpace: 'pre' }}><span style={{ display: 'inline-block', height: lift }} />{q.c}</span>
        })}
      </div>
    })}
  </div></div>
}
