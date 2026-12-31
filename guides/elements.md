# Web elements: HTML and React as pictures of a video

Any page (`.html`) or React component (`.jsx .tsx`) becomes a picture of the video, drawn by the Chrome, Edge or Chromium already on the computer, without a window. The clock is ours: second 3.2 is always the same pixels, also when you jump back. Transparent where the page is empty.

## Points or web?

| You need | Use |
|---|---|
| light, matter, a world, something that transforms, a photo that comes alive | **points** (`acts`) |
| sharp words, names, numbers, prices, lyrics to read | **web**, in `over` |
| a flat or printed background, a pattern, moving cloth | **web**, in `background` |
| a chart, a phone, a browser window, an interface | **web**, in `over` |
| a page made elsewhere (an artifact exported from Claude as HTML or React, a landing page) | **web**, the file in `web/` |
| words made of the same matter as the video | points: `titles`, or a web picture used by the world `photo` |

The three meet: `{"world":"photo","picture":"intro"}` turns a page into points, one for every pixel, and the points can then fly away.

```json
{"pictures":{
  "paper":{"library":"print","props":{"drawing":"bands"}},
  "intro":{"library":"kinetic-title","props":{"text":"new\n*single*","until":2.6}},
  "mine":{"web":"web/score.jsx","props":{"value":71}}},
 "background":{"picture":"paper"},
 "over":[{"picture":"intro","from":0,"to":3.2},{"picture":"mine","from":3.2,"to":6}],
 "acts":[{"world":"stars"}]}
```

One picture takes about 35-60 ms a frame at 1080x1920 on a MacBook M1, a tilted `device` a little more. Three or four together are fine. Do not open ten: put them in one component.

## What you can write in a web picture

`web` (file of the project) or `library` (name of one of ours), `props`, `at` second of the video when it starts (0: with an `over` that enters at second 5, write `"at":5` or its entrance is already over), `from` second of the page where it starts, `size` `[w,h]` of the page if it was drawn for another size, `fit` `cover`/`contain`, `scale`, `x`, `y` (1 = one video width or height), `background` (default transparent), `css` (extra rules, for example `"body{background:none}"` to remove the background of an exported page), `scroll` `[[0,0],[1,0],[4,2400]]` (second, pixels: a site that scrolls), `play:false` (a still), `seed`, `network:true` (fonts, images and styles from https; code never. Only for pages you trust: with it a page can also send out).

## Our elements

All made for this engine, free to use, no other library. Every one has sizes that follow the frame: 9:16, 1:1, 16:9.

| Name | What | Props that matter |
|---|---|---|
| `kinetic-title` | words that enter; every line fills the width | `text` (`\n` new line, `*word*` accent), `style` rise, stretch, weight, track; `by` letter, word, line; `upper`, `size`, `y`, `until`, `beat` |
| `counter` | big number with rolling digits | `from`, `to`, `seconds`, `decimals`, `prefix`, `suffix`, `label` |
| `lower-third` | name and role, low in the frame | `name`, `role`, `style` plate, line; `side`, `y`, `until` |
| `lyrics` | words of a song in time | `lines` `[{"t":12.4,"text":"..."}]`, `words` with the second of each word if you have it, `style` stack, one; `accent`, `size` |
| `marquee` | rows of huge words that run | `text`, `rows`, `tilt`, `speed`, `hot`, `outline` |
| `tiles` | geometric tiles that turn in waves | `colors`, `columns`, `every` (0 = on the beat), `seed` |
| `chart` | columns or a line that draws itself, one value matters | `data` `[{"label","value"}]`, `title`, `kind`, `hot`, `unit`, `source` |
| `device` | phone or browser in space | `kind`, `image` (scrolls if tall), or `messages`; `title`, `turn`, `tilt`, `size` |
| `silk` | folds of coloured cloth | four `colors` from shadow to light, `folds`, `turn`, `contrast`, `seed` |
| `dots` | board of lamps, a word lights up or runs | `text`, `color`, `columns`, `waves` |
| `print` | two inks on rough paper, out of register | `drawing` sun, bands, paper; `first`, `second`, `paper`, `boil` |
| `liquid` | flat drops that join and separate | three `colors`, `drops`, `rings`, `size` |

A wrong name in `props` answers with the full list. Colours: take them from the video, never leave the defaults of two elements together. To change more than the props allow, copy the file from `engine/web/library/` into `web/` of the project and edit it.

## Your own component

```jsx
import { useTime, useSong, useVideo, Sequence, spring, interpolate, ease } from 'visions'
export const pure = true
export const props = { value: [71, 'the score'], color: ['#ffffff', 'colour of the number'] }
export default function Score({ value, color }) {
  const t = useTime(), { kick } = useSong(), { width } = useVideo(), U = width / 1080
  return <div style={{ position: 'absolute', left: 72 * U, top: 200 * U, color, font: `800 ${260 * U}px Manrope`, letterSpacing: '-.05em',
    transform: `translateY(${(1 - spring(t)) * 80 * U}px) scale(${1 + kick * .03})`, opacity: interpolate(t, [0, .2], [0, 1]) }}>
    {Math.round(interpolate(t, [0, 1.6], [0, value], { ease: ease.out }))}
    <Sequence from={1.8}><Under /></Sequence>
  </div>
}
const Under = () => <div style={{ height: 6, width: `${interpolate(useTime(), [0, .6], [0, 100], { ease: ease.swift })}%`, background: '#ff5a36' }} />
```

- **Time**: `useTime()` seconds, `useFrame()`. Inside `<Sequence from to>` time starts again from 0. **Song**: `useSignal('kick')`, `useSong()` = `beat bar kick snare hat bass harmony effects voice energy rise impact section` (0 without a song; `section` is its name). **Frame**: `useVideo()` = `width height fps duration`.
- **Numbers**: `ease.in out inOut smooth outExpo inOutExpo outBack swift drama bezier(a,b,c,d)`, `spring(t,{stiffness,damping,mass,velocity,from,to})`, `interpolate(x,[..],[..],{ease})` (numbers, lists, colours, `"12px"`), `random('seed'+i)`, `noise(x,y,t)`, `mix`, `clamp`, `measure(text,font)`, `letters(text,font)`.
- **Drawing**: `<Canvas draw={(g,{t,w,h,song})=>{}}/>` and `<Shader code="vec4 color(vec2 p){...}" set={{ink:'#ff4400'}}/>` (GLSL, `p` in pixels from the top left; `t size hash noise fbm lab unlab` are there). A page made only of one full canvas is read directly: grain and gradients cost no more than flat colours.
- **Fonts always there**: `Anton`, `Manrope` (200-800, variable), `JetBrains Mono`. Others: a file in the project and `@font-face` in a `.css` you import. System fonts change from one computer to another.
- **Files**: paths from the project folder, `<img src="assets/logo.png"/>`, or `import logo from './logo.svg'`. Wait for something slow with `wait(promise)`.
- **`export const pure = true`** when everything comes from `useTime`, `useSong` and props: jumps are immediate. Leave it out if the component remembers (`useState` that grows, simulations): then the engine replays it from the start, and it is still exact.
- Never `setTimeout`, `Date`, `Math.random` for the design: they work (they follow our clock) but time formulas are clearer. No `<video>` and `<audio>`: footage is a picture of its own (`{"clip":...}`), sound is the music of the video.

**Plain HTML** works as it is: CSS animations, transitions, Web Animations, SVG `<animate>`, `requestAnimationFrame`, timers all follow the video. To hear the song: `visions.onFrame((t,song)=>{...})`, also `visions.t`, `visions.props`, `visions.video`.

## What makes it look professional

- One idea on screen at a time. Words stay at least 0.4 s for each word, plus half a second.
- Letters big: titles over 120 pixels, small text never under 28 in a frame 1080 wide. Two sizes, one family; the contrast does the work.
- Margins 64-80 pixels; in 9:16 keep words out of the top 250 and the bottom 350 pixels (buttons of the social apps).
- Entrances 0.4-0.8 s with `ease.swift` or a spring that hardly bounces; exits half as long. Pieces enter 0.03-0.08 s apart. Never everything together, never a plain fade.
- Two or three colours from the video. No purple to blue gradients, no glow, no shadows under words, no emoji.
- On a kick move 2-4 per cent, not more.
- Look at three moments, middle of the entrance, still, middle of the exit, at full size, before rendering.

## Open libraries, used correctly

Install them in the project, never in the MCP: `npm install three --prefix <project>/web`. React is already here, always one copy. An import that starts with `@/` looks in `web/`. Components that need Tailwind: take their plain CSS version. **Code from a CDN does not load**: save the file in the project.

Licences read at the source on 24 December 2026. They change: read them again before a paid work.

| Library | Licence | What it means here |
|---|---|---|
| [React](https://github.com/facebook/react/blob/main/LICENSE), [esbuild](https://github.com/evanw/esbuild/blob/main/LICENSE.md) | MIT | installed with the MCP |
| [three.js](https://github.com/mrdoob/three.js/blob/dev/LICENSE) | MIT | free. Render in `useLayoutEffect` with the time of `useTime()` |
| [Motion](https://github.com/motiondivision/motion/blob/main/LICENSE.md) (motion.dev) | MIT | free |
| [lottie-web](https://github.com/airbnb/lottie-web/blob/master/LICENSE.md) | MIT, the player. Every animation file has its own author and licence | `autoplay:false`, then `goToAndStop(t*1000)` at each frame |
| [GSAP](https://gsap.com/community/standard-license/) | its own "no charge" licence, not open source | free in videos, paid ones too; code written by an AI is allowed. Forbidden inside visual animation tools that compete with Webflow: so it stays in the project of the person, never in this package |
| [React Bits](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md) | MIT + Commons Clause | a person may put its components in their video, also a paid one. The components cannot be sold or given out again, alone, in a bundle or translated: never copy them into this package or into a template |
| [Remotion](https://github.com/remotion-dev/remotion/blob/main/LICENSE.md) | its own | free for individuals, non-profits and companies up to 3 people, the others need a paid licence. Not included, and its components do not run here: render there and import the file as a clip |
| [HyperFrames](https://github.com/heygen-com/hyperframes/blob/main/LICENSE) | Apache-2.0 | free. Its pages are HTML: render them there and import the clip |

**Claude Motion** ([help page](https://support.claude.com/en/articles/17454997-get-started-with-claude-motion)), on Team and Enterprise plans: ask Claude for an animation, then Share, Export. MP4 and GIF, or MOV when its background is clear. Bring the file in with `asset` and use it as `{"clip":"assets/title.mov"}`: the MOV keeps its transparent parts.

Tested here with this clock: GSAP 3.15, three.js 0.187. The others use the same browser clocks and should follow; look at the same second twice before trusting them.

## Limits, honestly

- It needs Chrome, Chromium, Edge or Brave on the computer (`VISIONS_CHROME` = path, if it is somewhere unusual). Same computer, same pixels; another computer or another version of Chrome can differ slightly on the edges of letters.
- Animated GIF and WebP images and Web Workers keep their own clock: import a GIF as a clip.
- A page with memory and no `pure` is replayed from its start when you jump back: in a long video keep such pages short, or start them with `at`.
- Not in the live window: there use worlds and titles.
