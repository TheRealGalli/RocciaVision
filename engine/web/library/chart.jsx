import { useTime, useVideo, measure, ease, clamp } from 'visions'
export const pure = true
export const about = 'A chart that draws itself: columns or a line. One value is the story and has the colour, the others stay quiet. The scale always starts from zero for columns.'
export const props = {
  title: ['Streams, first six months', 'what the numbers are'], data: [[{ label: 'Jan', value: 12 }, { label: 'Feb', value: 19 }, { label: 'Mar', value: 17 }, { label: 'Apr', value: 31 }, { label: 'May', value: 44 }, { label: 'Jun', value: 68 }], 'list of {"label","value"}; 3 to 10 columns, up to 60 points for a line'],
  kind: ['columns', 'columns or line'], unit: ['k', 'written after every number'], hot: [-1, 'index of the value that matters; -1 = the last'], source: ['', 'where the numbers come from'], decimals: [0, 'digits after the point'],
  color: ['#17181a', 'colour of the words'], quiet: ['#cfcac0', 'colour of the other columns'], accent: ['#e8472b', 'colour of the value that matters'], background: ['#f4f0e7', 'colour behind'], seconds: [1.8, 'how long the drawing takes'],
}
export default function Chart({ title, data, kind, unit, hot, source, decimals, color, quiet, accent, background, seconds }) {
  const t = useTime(), { width: W, height: H } = useVideo(), U = Math.min(W, H) / 1080, n = data.length, star = hot < 0 ? n - 1 : Math.min(hot, n - 1), pad = 76 * U, tall = H > W, x0 = pad, x1 = W - pad, y0 = tall ? H * .4 : H * .4, y1 = tall ? H * .76 : H * .82, most = Math.max(...data.map(d => d.value)) || 1, tick = nice(most / 3), top = kind === 'line' ? Math.max(most, tick * Math.floor(most / tick)) : most, text = v => v.toFixed(decimals).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + unit
  const reveal = (a, d = .8) => ease.swift((t - a) / d), soft = { fill: color, fillOpacity: .62 }, label = 30 * U, big = data[star], run = ease.drama((t - .35) / seconds), up = ease.drama((t - .35 - star / n * seconds * .35) / (seconds * .72)), head = { position: 'absolute', left: pad, right: pad, color }
  const Y = v => y1 - v / top * (y1 - y0), step = (x1 - x0) / n, bar = Math.min(step * .72, 120 * U), P = data.map((d, i) => [x0 + (x1 - x0 - 40 * U) * i / Math.max(1, n - 1) + 4 * U, Y(d.value)]), line = P.map((p, i) => (i ? 'L' : 'M') + p.map(v => v.toFixed(2)).join(' ')).join(''), size = P.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0) || 1
  // where the pen is, for the line
  let left = size * run, pen = P[0]; for (let i = 1; i < n; i++) { const s = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (left <= s) { const q = left / s; pen = [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * q, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * q]; break } left -= s; pen = P[i] }
  const many = Math.ceil(n * 82 * U / (x1 - x0)), shown = i => i === star || i % many === 0 && Math.abs(i - star) >= many
  return <div style={{ position: 'absolute', inset: 0, background }}>
    <div style={{ ...head, top: tall ? H * .13 : H * .08 }}>
      <div style={{ overflow: 'hidden' }}><div style={{ font: `600 ${40 * U}px/1.3 Manrope`, letterSpacing: '-.015em', transform: `translateY(${(1 - reveal(0)) * 110}%)` }}>{title}</div></div>
      <div style={{ font: `800 ${196 * U}px/1.02 Manrope`, letterSpacing: '-.055em', marginTop: 8 * U, marginLeft: -8 * U, opacity: clamp((t - .2) / .3), fontVariantNumeric: 'tabular-nums' }}>{text(kind === 'line' && star === n - 1 && run < 1 ? (y1 - pen[1]) / (y1 - y0) * top : big.value * up)}</div>
    </div>
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
      <g style={{ font: `600 ${label}px Manrope` }}>
        {kind === 'line' ? <>
          {Array.from({ length: Math.floor(top / tick + 1e-6) + 1 }, (_, i) => i * tick).map((v, i) => <g key={i} opacity={reveal(.15 + i * .08)}><line x1={x0} x2={x1} y1={Y(v)} y2={Y(v)} stroke={color} strokeOpacity={v ? .13 : .45} strokeWidth={Math.max(1, 1.5 * U)} />{v > 0 && <text x={x0} y={Y(v) - 12 * U} {...soft} fillOpacity={.5} style={{ fontSize: 24 * U }}>{text(v)}</text>}</g>)}
          <path d={line} fill="none" stroke={accent} strokeWidth={7 * U} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={`${size} ${size}`} strokeDashoffset={size * (1 - run)} opacity={run > 0 ? 1 : 0} />
          {run > 0 && <circle cx={pen[0]} cy={pen[1]} r={14 * U} fill={accent} stroke={background} strokeWidth={5 * U} />}
          {data.map((d, i) => shown(i) && <text key={i} x={P[i][0]} y={y1 + 52 * U} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} {...soft} fillOpacity={(i === star ? 1 : .62) * reveal(.3 + i / n * seconds * .8)}>{d.label}</text>)}
        </> : <>
          {data.map((d, i) => { const g = ease.drama((t - .35 - i / n * seconds * .35) / (seconds * .72)), x = x0 + step * (i + .5) - bar / 2, y = Y(d.value * g), r = Math.min(8 * U, (y1 - y) / 2), on = i === star; return <g key={i}><path d={`M${x} ${y1}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + bar - r}Q${x + bar} ${y} ${x + bar} ${y + r}V${y1}Z`} fill={on ? accent : quiet} />
            {!on && <text x={x + bar / 2} y={y - 18 * U} textAnchor="middle" {...soft} fillOpacity={.62 * ease.smooth((g - .7) / .3)}>{text(d.value)}</text>}<text x={x + bar / 2} y={y1 + 52 * U} textAnchor="middle" fill={color} fillOpacity={(on ? 1 : .62) * reveal(.2 + i * .05)}>{d.label}</text></g> })}
          <line x1={x0} x2={x0 + (x1 - x0) * reveal(.1, 1)} y1={y1} y2={y1} stroke={color} strokeWidth={Math.max(1, 2 * U)} />
        </>}
      </g>
    </svg>
    {source && <div style={{ ...head, top: y1 + 96 * U, font: `500 ${22 * U}px "JetBrains Mono"`, opacity: .55 * reveal(1) }}>{source}</div>}
  </div>
}
// a round step for the lines of the grid: 1, 2, 2.5 or 5 followed by zeros
const nice = v => { const k = 10 ** Math.floor(Math.log10(v)), m = v / k; return (m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * k }
