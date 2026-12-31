// hooks.js: what a component of a video can use. import { useTime, useSong, ease } from 'visions'
// Everything here is a pure function of the time of the video: no clocks, no chance, no memory.
import { createContext, createElement as h, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

const V = window.__visions, Clock = createContext({ t: 0, k: 0, song: {} })
const SONG = { beat: 0, bar: 0, kick: 0, snare: 0, hat: 0, bass: 0, harmony: 0, effects: 0, voice: 0, energy: 0, rise: 0, impact: 0, section: null }
const clock = () => { V.timed = true; return useContext(Clock) }

// ---- time, song, video
export const useTime = () => clock().t                       // seconds, from the start of the picture or of the <Sequence> around it
export const useFrame = () => Math.round(clock().t * V.o.fps) // the same, in frames
export const useSong = () => clock().song                     // {beat, bar, kick, snare, hat, bass, harmony, effects, voice, energy, rise, impact, section}
export const useSignal = name => clock().song[name] ?? 0
export const useVideo = () => V.o.video                       // {width, height, fps, duration}
export const wait = promise => V.wait(promise)                // the frame is taken only when this is done (a file, a model)

// children exist only between two seconds; inside, time starts again from 0
export function Sequence({ from = 0, to = Infinity, keep = false, children }) {
  const c = clock(), t = c.t - from, inside = useMemo(() => ({ ...c, t }), [c, t])
  return (t > -1e-6 && c.t < to - 1e-6) || keep ? h(Clock.Provider, { value: inside }, children) : null
}

// ---- numbers
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x
export const mix = (a, b, p) => a + (b - a) * p
const bezier = (a, b, c, d) => x => {
  if (x <= 0) return 0; if (x >= 1) return 1
  const f = (u, p, q) => 3 * u * (1 - u) ** 2 * p + 3 * u * u * (1 - u) * q + u ** 3
  let lo = 0, hi = 1, u = x; for (let i = 0; i < 30; i++) { f(u, a, c) < x ? lo = u : hi = u; u = (lo + hi) / 2 }
  return f(u, b, d)
}
const E = f => x => f(clamp(x))
export const ease = {
  linear: E(x => x), in: E(x => x ** 3), out: E(x => 1 - (1 - x) ** 3), inOut: E(x => x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2), smooth: E(x => x * x * (3 - 2 * x)),
  inExpo: E(x => x === 0 ? 0 : 2 ** (10 * x - 10)), outExpo: E(x => x === 1 ? 1 : 1 - 2 ** (-10 * x)), inOutExpo: E(x => x === 0 || x === 1 ? x : x < .5 ? 2 ** (20 * x - 10) / 2 : 1 - 2 ** (10 - 20 * x) / 2),
  outBack: E(x => 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2), swift: bezier(.2, .9, .1, 1), drama: bezier(.8, 0, .1, 1), bezier,
}
// how far a spring has gone after t seconds, from 0 to 1 (it may pass 1 and come back). Exact solution, no steps
export function spring(t, { stiffness = 170, damping = 22, mass = 1, velocity = 0, from = 0, to = 1 } = {}) {
  if (t <= 0) return from
  const w = Math.sqrt(stiffness / mass), z = damping / (2 * Math.sqrt(stiffness * mass)), v = -velocity
  let x; if (z < 1) { const d = w * Math.sqrt(1 - z * z); x = Math.exp(-z * w * t) * (Math.cos(d * t) + (z * w + v) / d * Math.sin(d * t)) }
  else if (z === 1) x = Math.exp(-w * t) * (1 + (w + v) * t)
  else { const d = w * Math.sqrt(z * z - 1), a = -z * w + d, b = -z * w - d; x = ((v - b) * Math.exp(a * t) - (v - a) * Math.exp(b * t)) / (a - b) }
  return from + (to - from) * (1 - x)
}
const hex = s => { const m = /^#([\da-f]{3,8})$/i.exec(s.trim()); if (!m) return s; let c = m[1]; if (c.length < 5) c = [...c].map(x => x + x).join(''); const n = c.match(/../g).map(x => parseInt(x, 16)); return `rgba(${n[0]}, ${n[1]}, ${n[2]}, ${n[3] === undefined ? 1 : n[3] / 255})` }
const between = (a, b, p) => {
  if (typeof a === 'number') return mix(a, b, p)
  if (Array.isArray(a)) return a.map((v, i) => between(v, b[i], p))
  const A = hex(a), B = hex(b).match(/-?[\d.]+/g) || []; let i = 0
  return A.replace(/-?[\d.]+/g, v => { const q = mix(+v, +B[i++], p); return /^rgba/.test(A) && i < 4 ? Math.round(q) : +q.toFixed(4) })
}
// interpolate(t, [0, 1, 3], [0, 100, 80], {ease: ease.out}) : numbers, lists, colours, "12px"
export function interpolate(x, xs, ys, { ease: e = v => v, clamp: stop = true } = {}) {
  let i = 0; while (i < xs.length - 2 && x >= xs[i + 1]) i++
  let p = (x - xs[i]) / (xs[i + 1] - xs[i] || 1e-9); if (stop) p = clamp(p)
  return between(ys[i], ys[i + 1], e(p))
}
// the same number for the same seed, always: random('star' + i)
export function random(seed) { const s = String(seed); let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619); a = Math.imul(a ^ a >>> 15, 2246822507); a = Math.imul(a ^ a >>> 13, 3266489909); return ((a ^ a >>> 16) >>> 0) / 4294967296 }
const cell = (x, y, z) => { let a = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995) | 0; a = Math.imul(a ^ a >>> 13, 1274126177); return ((a ^ a >>> 16) >>> 0) / 4294967296 }
// slow wandering between -1 and 1: noise(x), noise(x, y), noise(x, y, t)
export function noise(x, y = 0, z = 0) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = v => v * v * v * (v * (v * 6 - 15) + 10), a = f(x - X), b = f(y - Y), c = f(z - Z), l = k => mix(mix(cell(X, Y, Z + k), cell(X + 1, Y, Z + k), a), mix(cell(X, Y + 1, Z + k), cell(X + 1, Y + 1, Z + k), a), b)
  return mix(l(0), l(1), c) * 2 - 1
}

// ---- drawing surfaces
// <Canvas draw={(g, {t, w, h, song}) => {...}}/> : a 2D canvas, empty again at every frame. Full frame if width and height are missing
export function Canvas({ draw, width, height, style, ...rest }) {
  const c = clock(), ref = useRef(null), v = useVideo(), w = width ?? v.width, H = height ?? v.height, d = window.devicePixelRatio
  useLayoutEffect(() => { const g = ref.current.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.clearRect(0, 0, ref.current.width, ref.current.height); g.setTransform(d, 0, 0, d, 0, 0); g.save(); draw(g, { t: c.t, w, h: H, song: c.song, video: v }); g.restore() })
  return h('canvas', { ref, width: Math.round(w * d), height: Math.round(H * d), style: { display: 'block', width: w, height: H, ...style }, ...rest })
}
const PRE = `#version 300 es
precision highp float; precision highp int; out vec4 pixel; uniform vec2 size; uniform float t; uniform float dpr;
float hash(vec2 p){uvec2 q=uvec2(ivec2(floor(p)));q=q*1664525u+1013904223u;q.x+=q.y*1664525u;q.y+=q.x*1664525u;q^=q>>16u;q.x+=q.y*1664525u;return float((q.x^(q.x>>16u))&0xffffffu)/16777215.;}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.7;a*=.5;}return s;}
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 srgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
vec3 lab(vec3 c){c=lin(c);vec3 m=pow(max(mat3(.4122214708,.2119034982,.0883024619,.5363325363,.6806995451,.2817188376,.0514459929,.1073969566,.6299787005)*c,0.),vec3(1./3.));return mat3(.2104542553,1.9779984951,.0259040371,.7936177850,-2.4285922050,.7827717662,-.0040720468,.4505937099,-.8086757660)*m;}
vec3 unlab(vec3 c){vec3 m=mat3(1.,1.,1.,.3963377774,-.1055613458,-.0894841775,.2158037573,-.0638541728,-1.2914855480)*c;m=m*m*m;return srgb(mat3(4.0767416621,-1.2684380046,-.0041960863,-3.3077115913,2.6097574011,-.7034186147,.2309699292,-.3413193965,1.7076147010)*m);}
`
const POST = `
void main(){vec2 p=vec2(gl_FragCoord.x,size.y*dpr-gl_FragCoord.y)/dpr;vec4 c=color(p);c.a=clamp(c.a,0.,1.);c.rgb=clamp(c.rgb+(hash(gl_FragCoord.xy)-.5)/255.,0.,1.);pixel=vec4(c.rgb*c.a,c.a);}`
// <Shader code="vec4 color(vec2 p){...}" set={{glow:.5, ink:'#ff4400'}}/> : p in pixels from the top left. There are: t, size, hash, noise, fbm, lab, unlab
export function Shader({ code, set = {}, width, height, style }) {
  const c = clock(), ref = useRef(null), G = useRef(null), v = useVideo(), w = width ?? v.width, H = height ?? v.height, d = window.devicePixelRatio
  const vec = x => typeof x === 'string' ? hex(x).match(/[\d.]+/g).slice(0, 3).map(n => n / 255) : x
  useLayoutEffect(() => {
    const g = G.current?.g || ref.current.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }); if (!g) throw new Error('Shader: this computer has no WebGL2')
    if (G.current?.code !== code) {
      const S = (k, s) => { const x = g.createShader(k); g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) { const n = PRE.split('\n').length - 1; throw new Error('Shader: ' + g.getShaderInfoLog(x).replace(/ERROR: 0:(\d+)/g, (_, l) => 'line ' + (l - n - Object.keys(set).length)).trim()) } return x }, P = g.createProgram()
      const kinds = Object.entries(set).map(([k, x]) => { x = vec(x); return typeof x === 'number' ? `uniform float ${k};` : Array.isArray(x) && (Array.isArray(x[0]) || typeof x[0] === 'string') ? `uniform vec${vec(x[0]).length} ${k}[${x.length}];` : `uniform vec${x.length} ${k};` }).join('\n')
      g.attachShader(P, S(g.VERTEX_SHADER, '#version 300 es\nvoid main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}')); g.attachShader(P, S(g.FRAGMENT_SHADER, PRE + kinds + '\n' + code + POST)); g.linkProgram(P); g.useProgram(P); G.current = { g, P, code }
    }
    const { P } = G.current, u = (k, x) => { const l = g.getUniformLocation(P, k); if (!l) return; x = vec(x); if (typeof x === 'number') g.uniform1f(l, x); else { const many = Array.isArray(x[0]) || typeof x[0] === 'string', f = many ? x.flatMap(vec) : x; g[`uniform${many ? vec(x[0]).length : x.length}fv`](l, f) } }
    g.viewport(0, 0, ref.current.width, ref.current.height); u('size', [w, H]); u('t', c.t); u('dpr', d); for (const [k, x] of Object.entries(set)) u(k, x); g.drawArrays(g.TRIANGLES, 0, 3)
  })
  return h('canvas', { ref, width: Math.round(w * d), height: Math.round(H * d), style: { display: 'block', width: w, height: H, ...style } })
}
// sizes of a text in pixels with a CSS font: measure('Hello', '800 100px Manrope') -> {width, up, down} (up and down from the baseline, of the ink)
let pen; const known = new Map
export function measure(text, font) {
  const id = font + '|' + text; let m = known.get(id); if (m) return m
  pen ??= document.createElement('canvas').getContext('2d'); pen.font = font; const q = pen.measureText(text); m = { width: q.width, up: q.actualBoundingBoxAscent, down: q.actualBoundingBoxDescent }
  if (known.size > 5000) known.clear(); known.set(id, m); return m
}
// where every letter goes, with the kerning of the font: [{c, x, w, i, word}]
export function letters(text, font) { let word = 0; return [...text].map((c, i, a) => { const w = measure(c, font).width, x = measure(a.slice(0, i + 1).join(''), font).width - w; if (c === ' ') word++; return { c, x, w, i, word } }) }

// ---- called by the engine, not by components
export function start(M) {
  const C = M.default; if (typeof C !== 'function' && !C?.$$typeof) return V.fail(new Error('the file must "export default" a React component'))
  const known = M.props, given = V.o.props, first = {}
  if (known) { for (const k of Object.keys(given)) if (!(k in known)) return V.fail(new Error(`props.${k}: this component does not have it (it has: ${Object.keys(known).join(', ')})`)); for (const [k, v] of Object.entries(known)) first[k] = Array.isArray(v) && v.length === 2 && typeof v[1] === 'string' ? v[0] : v }
  const page = h(C, { ...first, ...given }), at = (k, song) => ({ t: k / V.o.fps, k, song: { ...SONG, ...song } })
  let turn, now; const Root = () => { const [c, set] = useState(now); turn = set; return h(Clock.Provider, { value: c }, page) }
  const root = createRoot(document.getElementById('root'), { onUncaughtError: (e, i) => V.fail(e, i.componentStack), onCaughtError: () => {} })
  V.wait(Promise.all(['400 20px Anton', '400 20px Manrope', '800 20px Manrope', '500 20px "JetBrains Mono"'].map(f => document.fonts.load(f))))
  V.pure = !!M.pure; V.react = (k, song) => { now = at(k, song); flushSync(() => turn ? turn(now) : root.render(h(Root))) }
}
