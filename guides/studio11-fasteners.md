# Vision 1.1 · Aste con flange e bulloni

`run` in `engine/studio11/fasteners.js` collega due punti in metri. `start` ed `end` sono i centri delle facce esterne di appoggio. Le due flange e i bulloni restano nello spazio compreso fra queste facce. L’asse Y locale dell’asta punta da `start` verso `end`.

## Un collegamento

```json
{"id":"ponte","start":[0,0,0],"end":[0.5,1.2,-0.4],"radius":0.04,"boltCount":8,"phase":22.5}
```

Per un singolo collegamento, `id` è facoltativo e vale `link`. Per più collegamenti passa `connections` con un ID distinto per ciascuna voce. Le opzioni della singola voce hanno precedenza su quelle comuni.

```json
{
  "radius":0.055,
  "flangeRadius":0.12,
  "flangeThickness":0.026,
  "boltCount":6,
  "connections":[
    {"id":"left","start":[-0.55,0,0.2],"end":[-0.12,1.1,-0.15]},
    {"id":"right","start":[0.55,0,0.2],"end":[0.12,1.1,-0.15],"phase":30}
  ]
}
```

## Uso nella scena

```js
import {run, example} from './engine/studio11/fasteners.js'
const {meshes, materials, instances, connections} = run(example)
const scene = {
  duration:1, fps:24, background:'#10131a',
  camera:{eye:[1.6,1.1,3],target:[0,.55,0],up:[0,1,0],fov:36},
  meshes, materials, instances
}
```

`connections` è il resoconto delle misure. Contiene asse, lunghezza totale, lunghezza libera dell'asta (`span`), raggio della circonferenza dei bulloni (`pitch`) e dimensioni effettive. Per muovere un intero collegamento anima la radice `<id>_strut`. Le flange `<id>_a_flange` e `<id>_b_flange` seguono l'asta. Teste e rondelle seguono ciascuna flangia. L'esempio riutilizza quattro geometrie e tre materiali per 54 istanze e 4.896 triangoli.

## Regolazioni e limiti

- Le coordinate XYZ sono comprese entro ±1.000.000 m. La distanza ammessa va da 1 mm a 1.000.000 m. Sono ammessi da 1 a 64 collegamenti. Gli ID iniziano con una lettera ASCII e ammettono lettere ASCII, cifre, trattini e trattini bassi fino a 48 caratteri. I nomi riservati dei prototipi sono esclusi.
- Il raggio dell’asta `radius` vale di base il 5,5% della lunghezza. `flangeRadius` e `flangeThickness` valgono 2,15 e 0,48 volte il raggio dell’asta.
- `boltCount` indica le teste per flangia, da 3 a 24, di base 6. `boltRadius` è il raggio esterno della testa esagonale. Il valore automatico si adatta allo spazio disponibile. `phase` sposta entrambe le corone in gradi, da +X verso +Z locali. Vale zero di base.
- Il controllo geometrico considera l'ingombro delle rondelle, lo smusso della flangia e la distanza fra le teste opposte. Le parti visibili dei bulloni comprendono teste e rondelle. Foratura, filetti, precarico, resistenza e interferenze fra collegamenti distinti restano fuori dal modello visivo.

Esegui `node tests/studio11/test-fasteners.js` per verificare in CPU l'allineamento delle superfici, gli assi, i casi degeneri e i limiti.
