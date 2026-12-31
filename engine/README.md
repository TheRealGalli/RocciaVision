# Il motore unico (contratto fra i pezzi)

Un solo motore, un solo formato: il **video** (`acts`). Lo stile dei videoclip a punti (luce su nero) è uno dei tanti.

```
 immagini (pictures)          mondi (worlds)            sfondo (background)
 foto · clip · pagina React   buco nero · pianeta ·     colore · sfumatura ·
 scena 3D · disegno           modello 3D · testo        sfondo vivo · immagine
        └──────────────┬──────────────┘                        │
                 PUNTI: uno per ogni pixel                     │
                       │                                       │
        segni (marks): pixel · lettere · triangoli ·           │
        linee · qualsiasi disegno                              │
                       │                                       │
        modo (mode): luce · inchiostro · pieno ────────────────┤
                       │                                       │
              sopra (over): immagini nitide (React, titoli) ───┘
                       │
        film · immagine · striscia · dal vivo nel browser
```

Regole: dati, non codice (tranne pagine web e mondi WGSL). Ogni fotogramma è funzione pura del tempo. Tutto ciò che sta in `engine/core/` gira uguale in Node e nel browser: niente `node:`, niente `fs`, niente ffmpeg lì dentro.

## Il formato

```jsonc
{ "size":[1080,1920], "fps":30, "duration":30, "music":{...}, "photo":"assets/foto.png",
  "pictures":{                       // tutto ciò che produce un'immagine nel tempo; un nome a testa
    "moto":{"clip":"assets/moto.mp4","from":3,"speed":1,"cutout":false},
    "intro":{"web":"web/intro.jsx","props":{"text":"ciao"}},
    "anello":{"scene":"anello.json"},
    "logo":"assets/logo.png" },
  "background":"#ffffff",            // colore · {"gradient":[..],"angle":90} · {"name":"aurora","set":{},"colors":[..]} · {"picture":"moto"}
  "mode":"auto",                     // light (la luce si somma) · ink (inchiostro su carta) · solid (copre)
  "colors":{"main":"#..","second":"#..","ink":"#111111"},
  "marks":{"shape":"letters","cell":[8,12],"size":1,"vary":0,"turn":0,"follow":0,"change":0,"by":"light","text":"","pixels":0},
  "over":[{"picture":"intro","from":0,"to":3,"in":0.3,"out":0.3,"blend":"normal","opacity":1}],
  "acts":[ {"world":"photo","picture":"moto","from":0}, {"world":"planet","from":4,"marks":{"shape":"triangles"},"background":"#f4efe6"} ],
  "titles":[...] }
```
`background`, `mode`, `marks`, `colors`, `light`, `camera` si possono cambiare in ogni atto. Numeri = numero, formula o `{"speed":"formula"}`.

## Contratto 1 · una sorgente di immagini (`engine/sources/<tipo>.js`)

```js
export default { name:'web', key:'web', about:'…',
  // spec = l'oggetto scritto in "pictures"; ctx = {W,H,fps,base,name,seconds,signalsAt}
  // signalsAt(t) -> {t, beat, bar, kick, snare, hat, bass, harmony, effects, voice, energy, rise, impact}
  async check(spec, ctx){},                 // errori chiari, senza aprire niente di pesante
  async open(spec, ctx){ return {
     still:false,                           // true = non cambia mai: letta una volta sola
     alpha:true,                            // ha parti trasparenti
     async frame(t){ return Uint8Array },   // W*H*4, RGBA, alfa NON premoltiplicata; t = secondi dall'inizio del video
     async close(){} } } }
```
`frame` è chiamata quasi sempre in ordine crescente, ma deve funzionare anche a salti (striscia, prova). Le proprietà comuni (`from` = da che punto della sorgente parte, `at` = a che secondo del video comincia, `fit`: cover · contain, `x y scale`) le applica la sorgente.

## Contratto 2 · un mondo (`engine/core/worlds/<nome>.js`)

Come prima (guida `worlds`), più: `async data(ctx)` facoltativa. ctx = `{set, act, hits, sections, W, H, U, base, picture, build}`; restituisce `Float32Array` di vec4, che il mondo legge da `C` a partire da `u32(p(P).z)`, per `u32(p(P).w)` vec4. Chi ha bisogno di Node (scene 3D, file) riceve in `ctx.build` le funzioni: `await ctx.build.cloud(spec, n)` → vec4 × 3 per punto: posizione + luce, normale + materiale, colore rgb + pezzo.

## Contratto 3 · dal vivo

`engine/core/stage.js` esporta `openStage(doc, env)`. `env` = `{device, canvas(w,h), text(url), image(src), json(src), sound(...), sources, build}`: uno per Node (`engine/video.js`), uno per il browser (`live/env.js`). Dal vivo lo stesso palco accetta atti nuovi mentre gira.
