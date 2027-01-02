# Corona · generatore in sezione

`build()` restituisce una scena autonoma di quattro secondi a 24 fotogrammi al secondo. Mostra una macchina immaginaria con bobine di rame avvolte lungo un anello aperto. Le finestre nella carenatura lasciano visibili gli avvolgimenti anche dopo il montaggio. Il movimento è una scelta di regia. La scena non calcola campi, scariche elettriche o vincoli meccanici.

## Uso in memoria

Dalla radice del motore, in un modulo ESM.

```js
import {build} from './engine/studio11/arc.js'
import {makeMesh} from './engine/studio11/geometry.js'
import {poses} from './engine/studio11/transforms.js'
import {cameraAt} from './engine/studio11/cinema.js'

const scene = build({sectors:12})
const meshes = Object.fromEntries(
  Object.entries(scene.meshes).map(([id,d]) => [id,makeMesh(d)])
)
const t = 72 / scene.fps
const camera = cameraAt(scene.cameraTrack,t)
const draws = poses(scene.instances,t).map(p => ({
  id:p.id, matrix:p.matrix, mesh:meshes[p.mesh], material:scene.materials[p.material]
}))
```

Conserva le mesh tra i fotogrammi. Per ogni indice da 0 a 95 aggiorna solo il tempo, la camera e le pose. Il piano dell'anello è XY, il fronte guarda verso Z positivo. Il raggio della linea centrale è 2,45 metri. L'apertura di 68° è in alto a destra.

- Da 0 a 1,90 s i moduli rientrano lungo la direzione radiale. Ogni modulo trascina i propri raccordi, le flange e i fissaggi.
- Entro 2,28 s si appoggiano le ultime coperture. Per vedere frontalmente le bobine usa `cameraAt(scene.cameraTrack,2.4)`.
- Tra 2,4 e 3,7 s il compositore può usare `scene.beam.points` come guida dei filamenti. I 25 punti sono in coordinate mondo e partono dalla superficie della lente superiore per arrivare a quella inferiore. Il primo fotogramma nella finestra è il 58, l'ultimo è l'88. Il generatore fornisce il percorso e i tempi, il disegno dei filamenti spetta al compositore.

## Dimensionamento

`sectors` ammette interi da 8 a 16, con valore iniziale 12. Cambiano anche la lunghezza dei gusci, il numero di spire e la posizione delle flange. Le due lenti restano allineate agli stessi estremi del percorso luminoso.

| Settori | Istanze | Triangoli con ripetizioni | Byte JSON compatto |
| ---: | ---: | ---: | ---: |
| 8 | 1.100 | 119.060 | 267.952 |
| 12 | 1.596 | 151.712 | 326.200 |
| 16 | 2.092 | 184.364 | 386.468 |

Esegui `node tests/studio11/test-arc.js` per ricontrollare le geometrie, le normali, la gerarchia, le estremità del percorso e la camera. La prova non genera immagini né scrive progetti. Per valutare riflessi, occlusioni e resa dei dettagli serve un provino visivo separato.
