import { Canvas, noise, ease, clamp } from 'visions'
export const pure = true
export const about = 'A board of round lamps, like an old station display: waves of light cross it, a word appears made of lamps, long sentences run.'
export const props = {
  text: ['on air', 'the word on the board; empty = only waves'], color: ['#ffb21a', 'colour of the lamps'], background: ['#0d0c0a', 'colour of the board'], columns: [54, 'lamps across the frame'], size: [0.9, 'width of the word as a part of the board; if it does not fit it runs'], y: [0.5, 'height of the word'], run: [0, 'columns a second; 0 = still, or automatic when it does not fit'],
  waves: [0.55, 'strength of the waves behind, 0-1'], off: [0.09, 'how visible a lamp is when it is off'], start: [0.3, 'second when the word lights up'], beat: [0.6, 'how much a ring of light starts on the kick, 0-1'],
}
let pad
export default function Dots({ text, color, background, columns, size, y, run, waves, off, start, beat }) {
  return <Canvas draw={(g, { t, w, h, song }) => {
    const c = w / columns, rows = Math.ceil(h / c), oy = (h - rows * c) / 2; g.fillStyle = background; g.fillRect(0, 0, w, h)
    // the word is drawn very small, one pixel for every lamp
    let on = null, x0 = 0, y0 = 0, tw = 0, th = 0
    if (text) { pad ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const f = s => `800 ${s}px Manrope`, s = text.toUpperCase(); pad.font = f(100); const free = pad.measureText(s).width; let px = columns * size / free * 100; const small = px < 11; if (small) px = 15; px = Math.round(px); pad.font = f(px); const m = pad.measureText(s); tw = Math.ceil(m.width) + 2; th = px + 4; pad.canvas.width = tw; pad.canvas.height = th; pad.font = f(px); pad.fillStyle = '#fff'; pad.textBaseline = 'alphabetic'; pad.fillText(s, 1, Math.round(px * .86)); on = pad.getImageData(0, 0, tw, th).data; const v = run || (small ? 16 : 0), up = m.actualBoundingBoxAscent; y0 = Math.round(rows * y - Math.round(px * .86) + up / 2); x0 = v ? Math.round(columns - ((t - start) * v) % (columns + tw)) : Math.round((columns - tw) / 2) }
    const R = c * .43, shine = [], CX = columns / 2, CY = rows * y, reach = Math.hypot(CX, rows / 2), ring = (1 - (song.kick || 0)) * reach
    g.fillStyle = color; g.globalAlpha = off; g.beginPath(); for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) { const X = (i + .5) * c, Y = oy + (j + .5) * c; g.moveTo(X + R, Y); g.arc(X, Y, R, 0, 7) } g.fill()
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const u = i / columns, v = j / columns, a = noise(u * 3.1 + 5, v * 2.4 - t * .32, t * .22), b = Math.sin((u * 1.4 + v * 2.2 + a * .9) * 6.283 - t * 1.7); let l = waves * clamp(b * .5 + .5) ** 5 * clamp(.35 + a * 1.3) * ease.smooth(t / 1.2)
      if (beat && song.kick > .02) l += beat * song.kick * Math.exp(-(((Math.hypot(i - CX, j - CY) - ring) / 2.6) ** 2))
      if (on) { const X = i - x0, Y = j - y0, k = X >= 0 && Y >= 0 && X < tw && Y < th ? on[(Y * tw + X) * 4 + 3] / 255 : 0, d = clamp((t - start - Math.abs(i - CX) / columns * .7 - ((i * 7 + j * 13) % 5) * .03) / .12); if (k) l = l * (1 - k * d) + clamp((k - .3) * 2.2) * d; else { const near = X > -3 && Y > -3 && X < tw + 3 && Y < th + 2; if (near) l *= 1 - .85 * d } }
      if (l > .03) shine.push([i, j, Math.min(1, l)])
    }
    for (const [i, j, l] of shine) { const X = (i + .5) * c, Y = oy + (j + .5) * c; g.globalAlpha = l; g.beginPath(); g.arc(X, Y, R * (.72 + .3 * l), 0, 7); g.fill() }
    // the glass over the brightest lamps
    g.fillStyle = '#fff'; for (const [i, j, l] of shine) if (l > .7) { g.globalAlpha = (l - .7) * 1.5; g.beginPath(); g.arc((i + .5) * c, oy + (j + .5) * c, R * .42, 0, 7); g.fill() }
  }} />
}
