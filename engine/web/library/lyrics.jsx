import { useTime, useSignal, useVideo, measure, ease, clamp, mix, spring } from 'visions'
export const pure = true
export const about = 'The words of a song, in time. "stack": the lines scroll and the one being sung lights up word by word. "one": one line at a time, as large as the frame allows.'
export const props = {
  lines: [[{ t: 0.3, text: 'the lights go down' }, { t: 2.1, text: 'and the room is ours' }, { t: 4.2, text: 'say it again' }, { t: 5.6, text: 'say it louder' }], 'list of {"t":second,"text":"words"}; optional "end":second and "words":[second of every word]'],
  style: ['stack', 'stack or one'], font: ['Manrope', 'Manrope, Anton or JetBrains Mono'], upper: [false, 'capital letters'], color: ['#ffffff', 'words already sung'], rest: [0.26, 'how visible the words not yet sung are, 0-1'],
  accent: ['', 'colour of the word being sung; empty = the same colour'], background: ['transparent', 'colour behind'], size: [98, 'letter size in a frame 1080 wide, for stack'], y: [0.42, 'height of the line being sung, for stack'], beat: [0.02, 'how much the line swells on the kick'],
}
export default function Lyrics({ lines, style, font, upper, color, rest, accent, background, size, y, beat }) {
  const t = useTime(), kick = useSignal('kick'), { width: W, height: H, duration } = useVideo(), U = Math.min(W, H) / 1080, weight = font === 'Anton' ? 400 : 800, css = s => `${weight} ${s}px "${font}"`, tight = font === 'Manrope' ? -.035 : 0, pad = 72 * U, room = W - pad * 2
  const L = lines.map((l, i) => { const words = (upper ? l.text.toUpperCase() : l.text).split(/\s+/).filter(Boolean), end = l.end ?? lines[i + 1]?.t ?? l.t + words.length * .45 + 1, span = Math.min((end - l.t) * .82, words.length * .42), len = words.map(w => w.length + 2), all = len.reduce((a, b) => a + b, 0); let s = 0; return { t: l.t, end, words: words.map((w, k) => { const a = l.words?.[k] ?? l.t + s / all * span; s += len[k]; return { w, a, b: l.words?.[k + 1] ?? l.t + s / all * span } }) } })
  let now = 0; while (now < L.length - 1 && t >= L[now + 1].t - .12) now++
  const wide = (w, s) => measure(w, css(s)).width + tight * s * w.length, wrap = (words, s, max) => { const rows = [[]], gap = s * (font === 'Anton' ? .22 : .24); let x = 0; for (const q of words) { const w = wide(q.w, s); if (x && x + w > max) { rows.push([]); x = 0 } rows.at(-1).push({ ...q, x, wide: w }); x += w + gap } return rows }
  const word = (q, k, s, sung, alpha) => { const p = sung === 'past' ? 1 : sung === 'next' ? 0 : ease.smooth((t - q.a) / Math.max(.12, (q.b - q.a) * .6)), live = accent && t >= q.a && t < q.b; return <span key={k} style={{ position: 'absolute', left: q.x, top: 0, whiteSpace: 'pre', opacity: mix(rest, 1, p) * alpha, color: live ? accent : color, transform: `translateY(${(1 - p) * s * .035}px)` }}>{q.w}</span> }
  if (style === 'one') {
    const l = L[now]; if (!l || t < l.t - .05 || t > l.end + .4) return <div style={{ position: 'absolute', inset: 0, background }} />
    let s = 420 * U, rows; for (; s > 40 * U; s *= .94) { rows = wrap(l.words, s, room); if (Math.max(...l.words.map(q => wide(q.w, s))) <= room && rows.length * s * .98 < H * .7) break }
    const lh = s * (font === 'Anton' ? 1.16 : .98), away = ease.in((t - l.end + .16) / .16)
    return <div style={{ position: 'absolute', inset: 0, background }}><div style={{ position: 'absolute', left: pad, top: (H - rows.length * lh) / 2, font: css(s), lineHeight: `${lh}px`, letterSpacing: tight + 'em', transform: `scale(${1 + beat * kick})`, transformOrigin: `${room / 2}px 50%` }}>{rows.map((r, i) => <div key={i} style={{ height: lh, position: 'relative' }}>{r.map((q, k) => { const a = spring(t - q.a, { stiffness: 320, damping: 24 }); return <span key={k} style={{ position: 'absolute', left: q.x, whiteSpace: 'pre', color: accent && t >= q.a && t < q.b ? accent : color, opacity: clamp((t - q.a) / .08) * (1 - away), transform: `translateY(${(1 - a) * s * .22}px) scale(${.94 + .06 * a})`, transformOrigin: '0 80%' }}>{q.w}</span> })}</div>)}</div></div>
  }
  const s = size * U, lh = s * 1.1, space = s * .62; let top = 0; const P = L.map(l => { const rows = wrap(l.words, s, room), q = { rows, top, mid: top + rows.length * lh / 2 }; top += rows.length * lh + space; return q })
  const slide = i => i > 0 ? mix(P[i - 1].mid, P[i].mid, spring(t - L[i].t + .12, { stiffness: 95, damping: 17 })) : P[0].mid, off = H * y - slide(now)
  return <div style={{ position: 'absolute', inset: 0, background, overflow: 'hidden', font: css(s), lineHeight: `${lh}px`, letterSpacing: tight + 'em' }}>{L.map((l, i) => {
    const d = Math.abs(i - now), Y = P[i].top + off; if (Y > H || Y + P[i].rows.length * lh < 0) return null
    const fade = i === now ? 1 : i < now ? Math.max(0, .42 - (d - 1) * .14) : Math.max(.12, 1 - (d - 1) * .22), sung = i < now ? 'past' : i > now ? 'next' : 'now', was = i === now - 1 ? 1 - ease.smooth((t - L[now].t + .12) / .5) : 0, enter = ease.smooth((t + .2 - i * .06) / .6)
    return <div key={i} style={{ position: 'absolute', left: pad, top: Y, transform: `scale(${i === now ? 1 + beat * kick : 1})`, transformOrigin: '0 50%' }}>{P[i].rows.map((r, k) => <div key={k} style={{ height: lh, position: 'relative' }}>{r.map((q, j) => word(q, j, s, sung, mix(fade, 1, was) * enter))}</div>)}</div>
  })}</div>
}
