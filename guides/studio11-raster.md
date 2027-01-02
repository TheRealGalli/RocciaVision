# Immagini e profondità delle superfici

Usa `raster` per ricavare l'immagine lineare e la distanza delle superfici opache. Puoi poi dare entrambe a `compose` per nascondere le particelle dietro i solidi e convertire il risultato in un’immagine da visualizzare. Il calcolo usa la CPU.

## Prova in memoria

Dalla radice del motore usa Node in modalità modulo. `run(example)` restituisce statistiche JSON con il colore lineare del materiale senza illuminazione e la profondità del pixel centrale. Nell'esempio la profondità è 2 metri. Per applicare le luci chiama direttamente `raster`.

```js
import {raster, example, run} from './engine/studio11/raster.js'
import {createShader} from './engine/studio11/shade.js'
import {makeMesh} from './engine/studio11/geometry.js'

console.log(run(example))
const camera = {...example.camera, eye:[0,1.3,2]}
const mesh = makeMesh({type:'ring', radius:.5, innerRadius:.3, height:.2})
const draws = [{...example.draws[0], mesh}]
const {rgb, depth, stats} = raster({...example, camera, draws, shade:createShader({camera})})
console.log(stats.covered)
```

Per ripetere una forma, prepara la mesh una volta e passa lo stesso oggetto a ogni istanza. Ogni voce di `draws` contiene un ID univoco, la mesh effettiva, la matrice affine invertibile della posa in ordine di colonna e il materiale effettivo. Il motore calcola i limiti locali una volta per mesh, scarta i volumi interamente fuori campo e riusa lo spazio temporaneo di trasformazione.

## Leggere il risultato

Il pixel `(x,y)` ha indice `i = y * width + x`. L’origine è in alto a sinistra. `rgb` è un Float32Array con tre canali lineari agli indici da `3*i` a `3*i+2`, con valori anche oltre 1. `depth[i]` misura la componente della distanza in metri lungo la direzione di vista. Lo sfondo ha profondità infinita, rappresentata da `null` nella diagnostica JSON.

La camera usa un campo verticale in gradi e un piano vicino a 0,01 m. Ogni campione è al centro del pixel. I triangoli che attraversano il piano vengono ritagliati prima della proiezione. Posizioni e normali usano una interpolazione corretta per la prospettiva. Se la mesh non fornisce normali, il motore usa quella della faccia. Entrambi i lati sono visibili. Le normali sono orientate verso l’osservatore. A parità di profondità Float32 prevale la prima superficie.

Con una funzione personalizzata `shade(position, normal, material)` restituisci tre valori di luce lineare finiti e non negativi. I primi due vettori sono temporanei in coordinate mondo. Copiali se devi conservarli. Il materiale è condiviso. Evita mutazioni degli input.

## Costi e limiti

- `stats.culled` conta le istanze escluse dal volume di vista. `clipped` conta i triangoli successivamente sottoposti al ritaglio. `projected` conta i triangoli con regione di prova sullo schermo.
- `candidates` conta i centri di pixel nei rettangoli di prova. `fragments` conta le valutazioni dello shader e `covered` i pixel distinti coperti. Conviene inviare prima le superfici opache vicine.
- Lati massimi di 4096 pixel, fino a 9 milioni di pixel e 16.384 istanze. Fino a 262.144 vertici per mesh. Il totale delle istanze, comprese quelle fuori campo, è limitato a due milioni di vertici e due milioni di triangoli. La prova geometrica si ferma oltre 150 milioni di candidati o 25 milioni di frammenti.
- I due buffer occupano 16 byte per pixel. Il lavoro sui vertici richiede 72 byte per vertice della mesh più grande più due vertici di ritaglio. Restano da conteggiare le mesh sorgenti, gli indici, i materiali e gli altri passaggi.
- Un solo campione per pixel. Trasparenza, rifrazioni, ombre proiettate e sfocatura di movimento richiedono passaggi separati.

## Visibilità prima dell'illuminazione

Con almeno 128 istanze e 262.144 pixel interni Studio fa una prima passata di profondità. La seconda illumina il solo frammento visibile, conservando l'ordine in caso di parità. Il piano temporaneo usa 4 byte per pixel. La scelta riduce il lavoro sui materiali sovrapposti e ripete la trasformazione geometrica. Nei dati del campione confronta fragments e shaded.
