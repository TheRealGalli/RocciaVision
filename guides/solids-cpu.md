# Solidi · rendering CPU

Il renderer riceve una scena normalizzata all’istante scelto. Restituisce larghezza, altezza e un `Uint8ClampedArray` RGBA8 sRGB in ordine di riga, con origine in alto a sinistra e alfa 255.

```js
import {normalizeScene} from './engine/solids/schema.js'
import {sceneAt} from './engine/solids/motion.js'
import {renderCPU} from './engine/solids/cpu.js'

const scene = normalizeScene({
  size:[96,64], samples:4, seed:42,
  objects:[{id:'ball',shape:'sphere',size:[2,2,2]}]
})
const frame = await renderCPU(sceneAt(scene,0), {signal:AbortSignal.timeout(10000)})
```

## Inquadratura

- `fov` è il campo verticale in gradi. Il campo orizzontale deriva dal rapporto larghezza/altezza.
- `focus` è la distanza del piano nitido lungo l’asse ottico. Per mettere a fuoco il centro di interesse usa la distanza tra `eye` e `target`.
- `aperture` è il **raggio** della pupilla circolare in unità mondo. A zero la proiezione è centrale. Aumentalo gradualmente per sfocare lo sfondo. Il modello normalizza l’esposizione al variare del raggio.
- `exposure` agisce sulla media dei campioni lineari. Ogni stop in più raddoppia la luce, poi il renderer applica la curva filmica ACES approssimata e la codifica sRGB.

## Scelte di qualità

Per una prima ispezione usa un campione al centro di ogni pixel e apertura zero. Quattro campioni dispongono i raggi su una griglia ruotata. Con profondità di campo, riflessi ruvidi o ombre morbide parti da 16 campioni e confronta con 32 su un’inquadratura piccola. La grana è visibile soprattutto con aperture grandi e pochi campioni. Ogni fotogramma valuta una posa istantanea.

Lo stesso seed e la stessa scena producono lo stesso risultato CPU a parità di ambiente. Ogni raggio ha una sequenza indipendente dalle decisioni dello shader per gli altri raggi. CPU e GPU condividono la proiezione e la tabella dei campioni. I diversi arrotondamenti possono cambiare i colori ai bordi e le intersezioni radenti.

Il costo base è larghezza × altezza × campioni, cui si aggiungono riflessi e ombre. Il renderer lavora su un solo thread, conserva un’immagine da quattro byte per pixel e accumula la luce di un pixel alla volta. Controlla l’annullamento almeno ogni 64 raggi primari e restituisce periodicamente il controllo al ciclo eventi. Un singolo calcolo dello shader può ritardare la risposta. Un'interruzione rifiuta la promessa e non consegna un fotogramma parziale.

Prova locale con `node tests/solids/test-cpu.js`.
