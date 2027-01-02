# Riva 96 · calandra manuale da banco

La manovella destra aziona il rullo inferiore. Il rullo superiore è folle e scorre fra le guide. La luce `gap` è la distanza libera fra i due rulli di diametro 28 mm. I supporti hanno due boccole per albero, con gioco radiale nominale di 0,10 mm. La lunghezza utile del rullo è 96 mm.

Modifica `assembly.params.gap` fra 0 e 8 mm e `assembly.params.phase` fra −360 e 360 gradi. Un valore positivo della fase porta la manopola da −Y verso −Z. Le due teste di regolazione e la lunghezza esposta dei puntali seguono la quota di apertura. Il passo illustrativo è 2 mm per giro. La ricetta usa la stessa camera e le stesse luci in tutte le pose.

## Ricetta completa per build

```json
{
  "base":{
    "size":[1280,720],"background":"#141c27","ambient":0.28,
    "camera":{"eye":[0.198,0.158,0.343],"target":[0.011,0.059,0],"fov":25},
    "lights":[
      {"position":[-0.14,0.25,0.19],"power":0.82,"radius":0.11,"color":"#fff2dc"},
      {"position":[0.19,0.16,0.08],"power":0.38,"radius":0.09,"color":"#d4e6ff"},
      {"position":[-0.05,0.19,-0.16],"power":0.75,"radius":0.08,"color":"#e6f4ff"}
    ],
    "materials":{
      "enamel":{"color":"#196467","roughness":0.34,"metalness":0.32},
      "grip":{"color":"#c75a25","roughness":0.42,"metalness":0.05},
      "steel":{"roughness":0.31},"rubber":{"color":"#353b43"}
    }
  },
  "assembly":{
    "unit":"mm",
    "params":{
      "gap":3,"phase":-38,"journal":8,"bore":{"param":"journal","scale":0.5,"offset":0.1},
      "spacing":{"param":"gap","offset":28},
      "stem":{"param":"gap","scale":-1,"offset":19},
      "stemY":{"param":"gap","scale":-0.5,"offset":21.5}
    },
    "modules":{
      "stand":[
        {"id":"foot","shape":"cylinder","size":[12,4,12],"center":[0,2,-19],"material":"rubber","repeat":{"count":2,"step":[0,0,38]}},
        {"id":"seat","shape":"box","size":[14,21,24],"center":[0,22.5,0]},
        {"id":"guide","shape":"box","size":[14,92,6],"center":[0,58,-15.1],"repeat":{"count":2,"step":[0,0,30.2]}},
        {"id":"bridge","shape":"box","size":[14,8,36.2],"center":[0,108,0]},
        {"id":"button","center":[0,112,0],"joint":{"kind":"revolute","axis":[0,1,0],"value":{"param":"gap","scale":-180}},
          "children":[
            {"id":"wheel","shape":"cylinder","size":[22,8,22],"center":[0,4,0],"material":"brass"},
            {"id":"collar","shape":"cylinder","size":[10,3,10],"center":[0,9.5,0],"material":"steel"},
            {"id":"index","shape":"box","size":[4,0.4,1],"center":[7.5,8.2,0],"material":"rubber"}
          ]}
      ],
      "bearings":[
        {"id":"bush","shape":"sleeve","axis":[1,0,0],"innerRadius":"$bore","outerRadius":12.423314164921,"height":14,
          "segments":12,"center":[-58,0,0],"repeat":{"count":2,"step":[116,0,0]},"material":"brass"}
      ],
      "roll":[
        {"id":"drum","shape":"cylinder","size":[28,96,28],"axis":[1,0,0]},
        {"id":"neck","shape":"cylinder","size":["$journal",20,"$journal"],"axis":[1,0,0],
          "center":[-58,0,0],"repeat":{"count":2,"step":[116,0,0]},"material":"steel"},
        {"id":"stop","shape":"cylinder","size":[12,3,12],"axis":[1,0,0],"center":[-69.5,0,0],"material":"brass"}
      ]
    },
    "objects":[
      {"id":"bed","shape":"box","size":[146,8,56],"center":[0,8,0],"material":"enamel"},
      {"id":"frame","use":"stand","center":[-58,0,0],"repeat":{"count":2,"step":[116,0,0]},"material":"enamel"},
      {"id":"fixed","use":"bearings","center":[0,45,0]},
      {"id":"drive","center":[0,45,0],"joint":{"kind":"revolute","axis":[1,0,0],"value":"$phase","limits":[-360,360]},
        "children":[
          {"id":"roller","use":"roll","material":"steel"},
          {"id":"boss","shape":"cylinder","axis":[1,0,0],"size":[12,6,12],"center":[71,0,0],"material":"brass"},
          {"id":"arm","shape":"box","size":[5,36,10],"center":[76.5,-13,0],"material":"enamel"},
          {"id":"handle","shape":"cylinder","axis":[1,0,0],"size":[10,28,10],"center":[93,-26,0],"material":"grip"},
          {"id":"cap","shape":"cylinder","axis":[1,0,0],"size":[6,3,6],"center":[108.5,-26,0],"material":"brass"}
        ]},
      {"id":"slide","center":[0,73,0],"joint":{"kind":"prismatic","axis":[0,1,0],"value":"$gap","limits":[0,8]},
        "children":[
          {"id":"mount","use":"bearings"},
          {"id":"roller","use":"roll","material":"rubber"},
          {"id":"stop","shape":"cylinder","axis":[1,0,0],"size":[12,3,12],"center":[69.5,0,0],"material":"brass"},
          {"id":"pusher","shape":"cylinder","size":[7,"$stem",7],"center":[-58,"$stemY",0],
            "repeat":{"count":2,"step":[116,0,0]},"material":"steel"}
        ]}
    ],
    "checks":[
      {"kind":"bore","a":"fixed/bush[0]","b":"drive/roller/neck[0]","target":0.08},
      {"kind":"bore","a":"fixed/bush[1]","b":"drive/roller/neck[1]","target":0.08},
      {"kind":"bore","a":"slide/mount/bush[0]","b":"slide/roller/neck[0]","target":0.08},
      {"kind":"bore","a":"slide/mount/bush[1]","b":"slide/roller/neck[1]","target":0.08},
      {"kind":"parallel","a":"drive/roller/drum","b":"slide/roller/drum"},
      {"kind":"distance","a":"drive/roller/drum","b":"slide/roller/drum","target":"$spacing"}
    ]
  }
}
```

## Riproduzione

Dalla radice del motore, questo comando stampa su standard output la scena normalizzata. La ricetta è il primo blocco JSON della guida.

```sh
/opt/homebrew/bin/node --input-type=module <<'JS'
import { readFile } from 'node:fs/promises'
import { build } from './engine/solids/build.js'
const guide = await readFile('guides/toolkit-assembly-calandra.md', 'utf8')
const spec = JSON.parse(guide.match(/\x60{3}json\n([\s\S]*?)\n\x60{3}/)[1])
const { scene } = await build(spec)
console.log(JSON.stringify(scene, null, 2))
JS
```

Per ispezionare i sei controlli o le quattro pose dei giunti usa `run(spec.assembly)` da `engine/toolkit/assembly.js`. Il ponte `build` conserva la geometria in metri, applica camera, luci e finiture di `base` e restituisce anche `idMap` separatamente. La scena salvata contiene solo i campi dello schema `roccia.solids/1`.

## Misure e limiti

Con le quote iniziali si ottengono 82 solidi. L'ingombro è 183 × 123 × 56 mm. La luce è 3 mm, l'interasse 31 mm e l'ingaggio dei quattro perni 14 mm. Ruotando la manovella a ±90° l'ingombro lungo Z sale a 59 mm. Le boccole usano dodici settori ciascuna. Il raggio esterno è scelto per ottenere un apotema di 12 mm tra i piani di appoggio. Il volume sommato conta anche le sovrapposizioni fra settori.

La scena rappresenta una posa statica. I giunti esprimono le quote imposte. Il modello non simula filettature, trascinamento del rullo folle, deformazioni o carico. Per altre pose ricalcola la ricetta con la nuova fase. A cavallo di 180° gli angoli Euler equivalenti possono cambiare segno. Le verifiche coprono gli accoppiamenti indicati e le pose campionate, senza garantire una corsa libera da ogni interferenza.

Esegui le prove geometriche, di inquadratura e di conversione con `/opt/homebrew/bin/node tests/toolkit/test-assembly-calandra.js`.
