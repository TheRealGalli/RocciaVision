import { useTime, useVideo, measure, ease } from 'visions'
export const pure = true
export const about = 'The name of a person or a place, low in the frame: a bar opens, the name comes out of it, then the role. It closes by itself.'
export const props = {
  name: ['Ada Moretti', 'first line'], role: ['Sound designer, Turin', 'second line'], style: ['plate', 'plate (on a solid block) or line (only a thin line, for quiet pictures)'],
  side: ['left', 'left or right'], y: [0.78, 'height in the frame, 0 top, 1 bottom'], color: ['#111111', 'colour of the name'], plate: ['#ffffff', 'colour of the block'], accent: ['#ff4d2e', 'colour of the bar'], until: [4, 'second when it closes; 0 = it stays'],
}
export default function LowerThird({ name, role, style, side, y, color, plate, accent, until }) {
  const t = useTime(), { width: W, height: H } = useVideo(), U = Math.min(W, H) / 1080, e = (a, d, f = ease.swift) => f((t - a) / d), out = until ? ease.drama((t - until) / .7) : 0, solid = style !== 'line', big = 62 * U, small = 29 * U, right = side === 'right'
  const wide = Math.max(measure(name, `800 ${big}px Manrope`).width - big * .03 * name.length, measure(role, `500 ${small}px "JetBrains Mono"`).width) + (solid ? 84 : 60) * U, bar = 14 * U, open = e(.18, .8, ease.drama) * (1 - out), rise = (a, d = .7) => `translateY(${(1 - e(a, d)) * 115 - (until ? ease.in((t - until + .12) / .35) * 115 : 0)}%)`
  if (t < 0 || (until && t > until + 1.1)) return null
  const grow = e(0, .45, ease.outExpo) * (until ? 1 - ease.inOut((t - until - .55) / .35) : 1), text = { overflow: 'hidden', whiteSpace: 'nowrap' }
  return <div style={{ position: 'absolute', top: H * y, [right ? 'right' : 'left']: 64 * U, transform: 'translateY(-50%)', display: 'flex', flexDirection: right ? 'row-reverse' : 'row', textAlign: right ? 'right' : 'left' }}>
    <div style={{ width: bar, background: accent, transform: `scaleY(${grow})`, transformOrigin: '50% 100%' }} />
    <div style={{ width: wide, clipPath: right ? `inset(0 0 0 ${(1 - open) * 100}%)` : `inset(0 ${(1 - open) * 100}% 0 0)`, background: solid ? plate : 'none', color, padding: solid ? `${26 * U}px ${34 * U}px ${28 * U}px` : `${4 * U}px ${26 * U}px` }}>
      <div style={{ ...text, font: `800 ${big}px/1.16 Manrope`, letterSpacing: '-.03em' }}><div style={{ transform: rise(.42) }}>{name}</div></div>
      <div style={{ ...text, font: `500 ${small}px/1.4 "JetBrains Mono"`, marginTop: 4 * U, opacity: solid ? .72 : .85 }}><div style={{ transform: rise(.56) }}>{role}</div></div>
    </div>
  </div>
}
