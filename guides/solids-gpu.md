# Solidi con WebGPU

Per un fotogramma usa `renderGPU(scene, {signal})`. Passa una scena normalizzata e già valutata all'istante che ti interessa. Ricevi `{width, height, data}` come da `renderCPU`. I pixel RGBA8 sono in ordine di riga dall'alto, con alfa 255.

Per una sequenza mantieni la stessa pipeline tra i fotogrammi. Questo esempio stampa un pixel per fotogramma, così puoi verificare il percorso senza scrivere un file.

```js
import {normalizeScene} from './engine/solids/schema.js'
import {sceneAt} from './engine/solids/motion.js'
import {createGPURenderer} from './engine/solids/gpu.js'

const base = normalizeScene({
  size:[48,32], samples:4,
  objects:[{id:'ring',shape:'torus'}],
  tracks:[{path:'objects.ring.rotation',keys:[[0,[0,0,0]],[1,[75,0,0]]]}]
})
const gpu = await createGPURenderer()
try {
  for (const t of [0,.5,1]) {
    const {width,height,data} = await gpu.render(sceneAt(base,t))
    const offset = 4*((height>>1)*width+(width>>1))
    console.log(t,data.slice(offset,offset+4))
  }
} finally {
  gpu.close()
}
```

Un'istanza elabora un fotogramma per volta. Con `AbortSignal` il lavoro si interrompe al termine del blocco già inviato alla GPU. Il chiamante sceglie se riprovare sulla CPU. L'errore `ERR_GPU_UNAVAILABLE` indica che il modulo opzionale `webgpu` o il dispositivo hardware non è disponibile, oppure che è impostato `VISIONS_GPU=0`. Gli errori dello shader, la perdita del dispositivo e l'annullamento restano distinti. Chiudi sempre l'istanza dopo l'uso per liberare risorse e consentire la chiusura del processo Node.

## Cosa calcola

La camera, le trasformazioni degli oggetti e i campioni subpixel sono condivisi con la CPU. Le coordinate inviate al dispositivo sono relative all'occhio. Un albero di volumi limita i test per ciascun raggio. Per spigoli arrotondati e capsule si risolvono equazioni quadratiche a tratti. Per il toro si cercano gli intervalli fra i punti stazionari della quartica e si raffina il primo attraversamento in 24 passaggi.

Il calcolo include ombre su luci a disco, riflessione GGX con un solo rimbalzo, profondità di campo, esposizione, curva filmica ACES approssimata e conversione sRGB. Vengono elaborati al massimo 262.144 pixel per blocco e 16 campioni per invio. Accumulo, colore e lettura occupano insieme al massimo 6 MiB di buffer per blocco. A questi si sommano la scena, le risorse del driver e l'immagine finale in RAM.

La GPU usa numeri a 32 bit. Vicino a una tangenza, con parti molto sottili rispetto alla distanza di osservazione o con materiali molto lucidi, possono comparire differenze rispetto alla CPU. Per controllare una scena dubbia confronta le immagini allo stesso seme. La prima esecuzione comprende compilazione e inizializzazione, quindi sui fotogrammi piccoli può convenire la CPU.

## Verifica ripetibile

`node tests/solids/test-gpu.js` confronta su scene sintetiche piccole i valori RGB con la CPU, controlla il canale alfa, il riuso e l'annullamento. Se manca un adattatore hardware, il test indica quali verifiche sono state saltate. Non scrive immagini su disco.
