// Living elements and 3D models in React (18 or 19), also with server rendering (Next.js, Remix, Astro). Copy this file together with
// visions-player.js and visions-model.js in the same folder; the .visions and .glb files go where your site serves its files. Apache-2.0
//   <Visions src="/record.visions" play="auto" drag spin={10} alt="A record player made of letters" />
//   <VisionsModel src="/packet.glb" drag spin={15} alt="A packet of rolling papers" onReady={el => el.pause()} />
'use client'
import { createElement, useEffect, useRef } from 'react'

// attributes of the elements: true becomes an empty attribute, false and missing ones disappear
const plain = props => Object.fromEntries(Object.entries(props).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => [k, v === true ? '' : String(v)]))

function use(load, handlers) {
  const ref = useRef(null), now = useRef(handlers)
  now.current = handlers
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ready = () => now.current.onReady?.(el), error = e => now.current.onError?.(e.detail || e)
    el.addEventListener('ready', ready)
    el.addEventListener('error', error)
    load().catch(error) // the element is drawn only in the browser: nothing runs on the server
    return () => { el.removeEventListener('ready', ready); el.removeEventListener('error', error) }
  }, [])
  return ref
}

/** A shape made of marks (render as "web"). play: auto, scroll, manual · to: shape to go to, when play is manual. */
export function Visions({ src, alt = '', play = 'auto', drag = false, spin, size, fit, hold, paper = false, ground, to, seconds = 1.5, className, style, onReady, onError }) {
  const ref = use(() => import('./visions-player.js'), { onReady, onError })
  useEffect(() => {
    if (to === undefined) return
    let on = true
    customElements.whenDefined('visions-shape').then(() => on && ref.current?.to?.(to, seconds))
    return () => { on = false }
  }, [to, seconds])
  return createElement('visions-shape', { ref, class: className, style, ...plain({ src, alt, play, drag, spin, size, fit, hold, paper, ground }) })
}

/** A 3D model (render as "model", or any .glb without compression). playing: its own movement · time: a second chosen by you (stops the movement). */
export function VisionsModel({ src, alt = '', drag = false, zoom = false, spin, turn, tilt, fit, light, exposure, speed, playing = true, time, className, style, onReady, onError, children }) {
  const ref = use(() => import('./visions-model.js'), { onReady, onError })
  useEffect(() => {
    let on = true
    customElements.whenDefined('visions-model').then(() => {
      const el = ref.current
      if (!on || !el) return
      if (time !== undefined) { el.pause(); el.time = time; el.kick() } else playing ? el.play() : el.pause()
    })
    return () => { on = false }
  }, [playing, time])
  return createElement('visions-model', { ref, class: className, style, ...plain({ src, alt, drag, zoom, spin, turn, tilt, fit, light, exposure, speed, still: !playing || time !== undefined }) }, children)
}
