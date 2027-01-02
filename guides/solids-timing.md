# Camera e sincronizzazione per i solidi

`applyTiming(scene, {camera, sync})` in `engine/solids/timing.js` trasforma i risultati già campionati di [Camera](toolkit-camera.md) e [Sync](toolkit-sync.md) in [tracce di movimento](solids-motion.md). Passa almeno uno dei due risultati. L’operazione produce una nuova scena normalizzata e immutabile, senza leggere file, caricare audio o eseguire il rendering.

## Prova in memoria

Questo esempio usa solo i valori sintetici inclusi nei due strumenti. Eseguilo come modulo Node ESM dalla radice di Vision.

```js
import {normalizeScene} from './engine/solids/schema.js'
import {sceneAt} from './engine/solids/motion.js'
import {applyTiming} from './engine/solids/timing.js'
import * as optics from './engine/toolkit/camera.js'
import * as av from './engine/toolkit/sync.js'

const base = normalizeScene({
  size:[720,480], duration:1, fps:30,
  objects:[{id:'pin', shape:'cylinder', size:[0.3,1,0.3]}],
  lights:[{position:[3,4,2]}]
})
const camera = optics.run(optics.info.example)
const sync = av.run(av.info.example)
const scene = applyTiming(base, {camera,sync})
const pose = sceneAt(scene, 7.5 / 24)
console.log(pose.lights[0].power, pose.objects[0].center[1])
```

A 0,3125 secondi leggi `5` e `0.0125`. La camera a 4 fps, il controllo a 24 fps e la scena a 30 fps mantengono lo stesso asse temporale in secondi. Il valore esatto è leggibile fra due fotogrammi della scena. Per acquisirlo anche in un film occorre campionare quell’istante.

## Coordinate e ottiche

Una unità di scena corrisponde a un metro. L’asse Y punta in alto. Le cinque tracce della camera descrivono `eye`, `target`, `fov` verticale in gradi, `focus` in metri e `aperture` come raggio della pupilla d’ingresso in metri. Il raggio è `focalMm / (2000 × fStop)`. La scena conserva la propria esposizione e la propria risoluzione. Per una corrispondenza anche orizzontale usa un rapporto larghezza/altezza uguale a `camera.gate.aspect`. ISO, tempo di otturazione e profondità di campo teorica rimangono nel report ottico.

La prima posa fornisce la verticale fissa della scena. Un roll costante è compreso in questa posa. Un roll variabile, compresa una correzione di raccordo variabile, produce errore. La rotazione della verticale dovuta al trasporto parallelo lungo un binario curvo può differire dalla verticale fissa anche con roll zero. Controlla in particolare gli attraversamenti dello zenit. Una mira parallela alla verticale interrompe il campionamento. Una fotocamera statica a durata zero produce cinque tracce costanti.

## Collegare i controlli

Il risultato `roccia.sync/1` deve provenire da una mappa già verificata a monte. L’adattatore legge `samples[].values` e controlla la coerenza di tempo locale, fotogramma, tempo del brano e orologio. La verifica della revisione AV e delle sue impronte rimane nel flusso di Sync. Conserva quella revisione nel progetto. La scena risultante contiene i campioni numerici, senza la mappa, le sue impronte o la registrazione.

| Canale Sync | Traccia generata | Unità |
| --- | --- | --- |
| `object.pin.center.y` | `objects.pin.center` | metri |
| `object.pin.rotation.x` | `objects.pin.rotation` | gradi Euler XYZ |
| `object.pin.size.z` | `objects.pin.size` | dimensioni totali in metri |
| `light.0.position.x` | `lights.0.position` | metri |
| `light.0.radius` | `lights.0.radius` | metri |
| `light.0.power` | `lights.0.power` | scala della scena |

Le tre componenti `x`, `y`, `z` sono disponibili su ogni canale vettoriale. Gli assi animati sono assoluti. Gli altri mantengono il valore della scena iniziale. Calibra `base` e `amp` in Sync, soprattutto quando lavori senza la proiezione opzionale degli oggetti. Per `size` usa il risultato a valori piatti senza quella proiezione e rispetta i vincoli della forma. Gli indici delle luci partono da zero.

Le reazioni `reaction.*` restano a disposizione del chiamante. Il collegamento le salta quando sono presenti anche oggetti o luci animati e segnala errore se tutte le destinazioni sono reazioni. Indirizza il segnale verso una proprietà concreta per ottenere un cambiamento visibile.

## Tempi e conflitti

- Ogni sequenza deve avere tempi strettamente crescenti dentro la durata della scena. Per Sync richiedi una griglia o tempi ordinati senza doppioni, dal secondo zero fino a prima della fine AV. L’ultimo campione di Camera coincide con la fine del suo binario, anche fuori griglia.
- Le curve fra campioni sono lineari. Gli estremi si mantengono costanti fuori dall’intervallo campionato. Un evento stretto può sfuggire fra due campioni. Includi esplicitamente inizio, massimo e fine degli attacchi, oppure aumenta i sottocampioni di Sync.
- Il collegamento accetta una pagina per sorgente, fino a 4.097 pose della camera e 4.096 campioni Sync, con al massimo 64 canali e 65.536 valori Sync. Le tracce finali, comprese quelle preesistenti, devono rispettare il limite di 65.536 chiavi della scena.
- Il percorso di una traccia già esistente produce un errore che lo identifica. Due assi Sync della stessa posizione confluiscono in una sola traccia. Se esiste già una traccia di posizione, prepara prima un’unica curva combinata.

Verifica locale con `node tests/solids/test-timing.js`.

## Tagli a frequenza frazionaria

L’ultima chiave può coincidere con il taglio della scena. A 30000/1001 fps il fotogramma 15 cade a 0,5005 secondi. Se la divisione numerica supera quel taglio soltanto per arrotondamento, il controllo conserva il valore della chiave all’istante del taglio. La tolleranza relativa è di quattro volte `Number.EPSILON`. Il termine della sorgente AV resta escluso e due chiavi che coincidono dopo il taglio vengono rifiutate. Verifica con `node tests/solids/test-av-precision.js`.

## Tagli al bordo dell’esposizione

Per un centro esatto di fotogramma, il motore combina indice e frazione di otturatore prima di convertire in secondi. A 25 fps il fotogramma 6, con `temporal:2` e `shutter:1`, campiona a 0,23 e 0,25 secondi. Una chiave `hold` che inizia a 0,23 vale già al primo campione. Le foto impostate tra due fotogrammi conservano l’istante richiesto. Con `detail` verifica gli istanti usati in `a.times` e `b.times`. Il piano di revisione e il controllo della camera usano la stessa regola.
