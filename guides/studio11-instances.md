# Studio 1.1 · Riutilizzare i solidi

Per controllare un'inquadratura o assemblare nuovi componenti, `fromSolids(scene,time)` legge una scena `roccia.solids/1` e restituisce una posa Studio 1.1 in memoria. Il tempo è in secondi, da zero alla durata inclusa. Se omesso vale zero.

```js
import {fromSolids,run,example} from './engine/studio11/instances.js'
import {makeMesh} from './engine/studio11/geometry.js'
import {poses} from './engine/studio11/transforms.js'

const frame = fromSolids(example.scene, 1)
const geometry = new Map(Object.entries(frame.meshes).map(([id,d]) => [id,makeMesh(d)]))
const draws = poses(frame.instances, 0).map(({id,mesh,material,matrix}) => ({
  id, matrix, mesh:geometry.get(mesh), material:frame.materials[material]
}))
console.log(run(example))
```

Nell'esempio la fascia ruota di 45° e i due perni condividono la geometria. `run({scene,time})` restituisce conteggi, i primi sei elementi, i limiti e le sostituzioni di identificativi che iniziano con cifre o trattini bassi. Gli identificativi validi restano disponibili anche se un alias potrebbe coincidere con il loro nome.

## Che cosa passa a Studio

- La posa usa le tracce di Solids per oggetti, camera, colori, materiali, luci ed esposizione. La rotazione è in gradi sugli assi X, Y, Z. Le dimensioni restano in metri.
- Scatole a spigoli vivi, sfere e cilindri condividono primitive unitarie scalate per istanza. Restano possibili ellissoidi e cilindri a base ellittica.
- I tori e le capsule condividono triangoli con normali analitiche quando hanno la stessa proporzione. Le superfici di rivoluzione usano 48 segmenti. Una capsula di altezza uguale al diametro diventa una sfera.
- Le scatole raccordate conservano ingombro e raggio. Se il raccordo raggiunge metà del lato minore, la superficie usa triangoli espliciti. Come in Solids, i raccordi sotto la precisione del corpo si considerano spigoli vivi.

## Limiti

Durata e frequenza dei fotogrammi restano nella scena. Le tracce si applicano una sola volta alla posa scelta. Per un altro istante richiama `fromSolids` sulla sorgente originale. Conserva quella sorgente per il film. Risoluzione, campionamento e seme restano impostazioni del render originale.

Lo shader di Studio usa una camera senza apertura, luci puntiformi e il proprio ambiente. Raggio delle lampade, fuoco e luce ambientale di Solids non si trasferiscono. Le superfici curve sono triangolate e in primo piano il contorno può apparire poligonale. Per vetri, assorbimento, rifrazioni e resa ottica finale usa Solids. La conversione segnala un errore se un materiale assegnato ha `transmission > 0`.

Sono ammessi al massimo 512 oggetti e 24 geometrie procedurali distinte per posa, contando insieme tori, capsule e scatole con raccordo massimo. Il limite viene controllato prima di generare i triangoli. La conversione non scrive file.

Per verificare le pose, le superfici chiuse, le dimensioni, i limiti e la rasterizzazione CPU esegui `node tests/studio11/test-instances.js`.
