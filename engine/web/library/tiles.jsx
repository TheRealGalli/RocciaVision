import { Canvas, random, ease } from 'visions'
export const pure = true
export const about = 'A wall of geometric tiles, quarter circles, half circles, arches, that turn in waves and compose new drawings. Flat colours, like a printed poster.'
export const props = {
  colors: [['#f3ecdf', '#e8472b', '#16324f', '#f0a92e', '#8fb8b0'], 'from 3 to 6 flat colours, the first is the paper'], columns: [6, 'tiles across the shorter side'], every: [0.5, 'seconds between two moves; 0 = on every beat of the song'], share: [3, 'one tile in this many turns at each move'], seed: [4, 'another number, another drawing'], gap: [0, 'space between tiles, 0-0.3'], beat: [0.1, 'how much the shapes swell on the kick'],
}
export default function Tiles({ colors, columns, every, share, seed, gap, beat }) {
  return <Canvas draw={(g, { t, w, h, song }) => {
    const c = Math.ceil(Math.min(w, h) / columns), X = Math.ceil(w / c), Y = Math.ceil(h / c), ox = Math.round((w - X * c) / 2), oy = Math.round((h - Y * c) / 2), now = every ? t / every : song.beat || 0, r = (i, k) => random(`${seed}:${i}:${k}`)
    g.fillStyle = colors[0]; g.fillRect(0, 0, w, h)
    for (let y = 0; y < Y; y++) for (let x = 0; x < X; x++) {
      const i = y * X + x, back = colors[Math.floor(r(i, 'b') ** 1.5 * colors.length)], others = colors.filter(q => q !== back), ink = others[Math.floor(r(i, 'i') * others.length)], third = others[Math.floor(r(i, 'j') * others.length)], kind = Math.floor(r(i, 'k') * 7)
      // a move crosses the wall like a wave: far tiles start a little later
      const late = Math.hypot(x - X * .5, y - Y * .5) / Math.hypot(X, Y) * .8, m = now - late, n = Math.floor(m), phase = Math.floor(r(i, 'p') * share), turns = s => Math.floor((s + phase) / share), a = turns(n), before = turns(n - 1), move = a > before ? before + (a - before) * ease.outBack((m - n) * (every ? every : .5) / .42) : a
      const z = c * (1 - gap), enter = ease.outExpo((t + .15 - late * .7) / .9); if (enter <= 0) continue
      g.save(); g.translate(ox + (x + .5) * c, oy + (y + .5) * c); if (enter < .999) g.scale(enter, enter); g.beginPath(); g.rect(-z / 2, -z / 2, z, z); g.fillStyle = back; g.fill(); g.clip(); g.rotate((Math.floor(r(i, 'r') * 4) + move) * Math.PI / 2)
      const s = z * (1 + beat * (song.kick || 0)), q = s / 2, d = Math.PI; g.fillStyle = ink; g.beginPath()
      if (kind === 0) { g.moveTo(-q, -q); g.arc(-q, -q, s, 0, d / 2); g.fill() }
      else if (kind === 1) { g.arc(0, -q, q, 0, d); g.fill(); g.beginPath(); g.fillStyle = third; g.arc(0, q, q, d, d * 2); g.fill() }
      else if (kind === 2) { g.moveTo(-q, -q); g.arc(-q, -q, s, 0, d / 2); g.fill(); g.beginPath(); g.fillStyle = back; g.moveTo(-q, -q); g.arc(-q, -q, s * .66, 0, d / 2); g.fill(); g.beginPath(); g.fillStyle = third; g.moveTo(-q, -q); g.arc(-q, -q, s * .33, 0, d / 2); g.fill() }
      else if (kind === 3) { g.arc(0, 0, q * .62, 0, d * 2); g.fill() }
      else if (kind === 4) { g.moveTo(-q, -q); g.arc(-q, -q, s, 0, d / 2); g.fill(); g.beginPath(); g.fillStyle = third; g.moveTo(q, q); g.arc(q, q, s * .42, d, d * 1.5); g.fill() }
      else if (kind === 5) { g.arc(-q, 0, q, -d / 2, d / 2); g.fill(); g.beginPath(); g.arc(0, 0, q, -d / 2, d / 2); g.fill() }
      else { g.rect(-q, 0, s, q); g.fill() }
      g.restore()
    }
  }} />
}
