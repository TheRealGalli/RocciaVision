# Sync · controlli di animazione da una mappa AV

`engine/toolkit/sync.js` espone `run(input)` sincrona e `info` con una descrizione e un esempio sintetico eseguibile. Ogni richiesta produce dati JSON in memoria. Il modulo non legge file, non valuta formule, non accede all'audio e non avvia il rendering.

## Prima prova

Da un modulo ESM alla radice della copia privata si può provare l'esempio incorporato.

```js
import { info, run } from './engine/toolkit/sync.js'

const input = structuredClone(info.example)
input.objects = [{
  id:'pin', shape:'cylinder', material:'steel',
  center:[0,0,0], rotation:[0,0,0], size:[0.02,0.04,0.02]
}]
input.lights = [{position:[0,1,1],color:'#fff3c4',power:1,radius:0.1}]
const {samples} = run(input)
```

Al fotogramma 7,5 a 24 fps il tempo è 0,3125 s. In `samples[1]` la potenza della luce è 5, il centro dell'oggetto sale a Y = 0,0125 m e `values['reaction.ring']` vale 1. La prova usa un solo impulso numerico e tre campioni di spostamento. L'esempio genera internamente impronte e riscontro sintetici, riconoscibili da `synthetic:true`.

## Dati AV e confine della verifica

Il chiamante fornisce insieme quattro campi. Consultare [Partitura condivisa](av-score.md) per il significato della revisione.

- `version` è il nome esplicito scelto in Studio, per esempio `"v7"`. Sono ammesse da una a sedici cifre dopo la v, senza zero iniziale.
- `score` è il risultato di `av_score.read` in formato `roccia.av/1`, oppure il testo JSON UTF-8 originale della revisione salvata. Passare l'oggetto di lettura completo. Sync esclude automaticamente `file` e `sha256` dal calcolo dell'impronta. Se la serializzazione originale usa spazi o un ordine delle chiavi diverso, passare il testo della revisione salvata.
- `verification` è il risultato fidato di `av_score.verify` per quella revisione. Servono `ok:true`, `issues:[]`, nome, revisione, versione e impronta SHA-256 della revisione corrispondenti.
- `timing` è la mappa `roccia.timing/1`, con `source.version` uguale alla versione scelta. Passare preferibilmente il testo originale del JSON. Con un oggetto vale la serializzazione `JSON.stringify`. L'impronta deve corrispondere a `score.timingSha256`. Anche uno spazio aggiunto può cambiare l'impronta. Un percorso non viene aperto.

Il modulo verifica la coerenza dei dati consegnati. La verifica della catena delle revisioni e dei file rimane a monte in `av_score.verify`. Chi può sostituire tutti gli input può anche fornire nuove impronte. Conservare il riscontro approvato separatamente. Una mappa priva di versione esplicita viene rifiutata. Il risultato riporta `schema:"roccia.sync/1"`, `name`, `version`, `revision`, `sha256`, `timingSha256`, `synthetic`, `clock` e `samples`. Il flag sintetico riflette `timing.source.by === 'synthetic'`.

La revisione AV e la versione dell'arrangiamento sono indipendenti. Un esempio valido usa `score.revision:3` e `version:"v7"`. Occorre la stessa coppia nel riscontro e `timing.source.version:"v7"`. Come `av_score`, Sync usa `format` se `schema` manca o vale `null`, e `duration` se `seconds` manca o vale `null`. Conserva il testo originale della mappa per mantenere l’impronta, anche quando un campo facoltativo vale `null`.

Se presenti, i riferimenti di lettura devono appartenere alla stessa revisione. Per esempio, la revisione 3 di `trial` richiede `score.file = "av/trial/00000003.json"`. Il campo `score.music.timing` deve indicare `av/trial/timing-<timingSha256>.json` e `score.music.start` deve coincidere con `clock.start`. Sync confronta solo i valori ricevuti in memoria.

## Tempi e pagine

`times` accetta da 1 a 4.096 richieste ordinate liberamente, anche ripetute. Un numero indica secondi locali. Gli oggetti ammettono una sola coordinata, per esempio `{"frame":7.5}`, `{"sample":15000}` oppure `{"songTime":0.3125}`. I fotogrammi possono essere frazionari, i campioni sono interi. L'inizio è incluso e la fine esclusa. Le letture in secondi assoluti vengono convertite in tempo locale a nove decimali. Ogni campione restituisce `time`, `songTime`, `frame` frazionario e `values`.

Per gli impulsi e le richieste `songTime`, Sync stabilisce l'appartenenza al taglio sui secondi originali, prima di arrotondare al nanosecondo e applicare i ritardi. Tiene conto dell'errore numerico al confine fra due tagli decimali. A 60000/1001 fps, un impulso a 1001/60000 s appartiene al secondo fotogramma. Se il primo fotogramma costituisce l'intero estratto, un ritardo negativo non può anticipare quell'impulso nell'estratto.

In alternativa a `times`, usare `grid`. Senza entrambi si campiona all'inizio di ciascun fotogramma, nel limite della pagina. Questa richiesta restituisce quattro istanti per fotogramma, senza includere la fine.

```js
delete input.times
input.grid = {fromFrame:0, frames:12, subframes:4}
const first = run(input)
input.grid.fromFrame = 12
const second = run(input)
```

Nell'esempio a 24 fps, ciascuna pagina contiene 48 istanti. La concatenazione restituisce gli stessi 96 campioni della richiesta unica con `grid:{subframes:4}`.

`fromFrame` e `frames` sono interi, `subframes` va da 1 a 32. L'ultimo fotogramma può essere parziale. Le pagine condividono la stessa origine e gli stessi eventi. Il clock segue AV, con 1–240 fps, 8.000–384.000 campioni/s, mappa di 0,001–36.000 s, BPM 30–300 e 1–12 battiti per battuta. Il BPM da solo non genera eventi.

## Controlli

Ogni elemento di `bindings` associa un `target` a un solo `hit` o `signal`. Si usa il modo diretto `position` di particle-score. L'integrazione di velocità resta esterna. Il valore di ogni canale è la base più la somma dei contributi moltiplicati per `amp` (predefinito 1), limitata una sola volta a `range:[min,max]` se presente. Basi o limiti incompatibili sullo stesso canale sono un errore.

```json
[
  {"target":"light.0.power","hit":"tap","attack":0.04,"hold":0.02,"decay":0.3,"shape":"smoothstep","amp":4,"range":[0,8]},
  {"target":"object.pin.rotation.y","signal":"travel","amp":30,"delay":0.025},
  {"target":"reaction.ring","hit":"tap","delay":-0.01,"combine":"sum","decay":0.1}
]
```

- Gli eventi `hits[nome]` sono secondi assoluti o coppie `[secondi, livello]` in ordine non decrescente. L'intensità è 1 se omessa, altrimenti 0–10⁶. Si sottrae `clock.start` una sola volta. L'offset della griglia è già applicato. Si selezionano gli eventi dell'estratto prima del ritardo. Un ritardo negativo può lasciare visibile la coda di un picco anticipato. Eventi esterni all'estratto non generano code.
- L'inviluppo sale da zero al livello in `attack`, resta al picco per `hold` e scende a zero in `decay`. Durate predefinite 0, 0 e 0,2 s. Attacco e tenuta tra 0 e 3.600 s, decadimento tra 1 ns e 3.600 s. Tempi degli inviluppi arrotondati al nanosecondo. `shape` accetta `linear` o `smoothstep` cubica. `combine` accetta `max` o `sum`, predefinito massimo.
- Le curve `signals[nome]` seguono `{fps,values}`, frequenza 0,01–96.000 Hz. Interpolazione lineare a `start + time - delay`, zero prima del primo campione e mantenimento dell'ultimo. Gli inviluppi d'attacco si applicano ai soli eventi. `delay` va da −3.600 a 3.600 s per entrambi i tipi di controllo.

## Collegamento alla scena

Senza scena il risultato per ogni istante è una mappa piatta di valori con base zero. Il nome del target è composto da due a sei segmenti separati da punti, massimo 96 caratteri. Non viene eseguito come codice.

Con `objects` o `lights` si ottengono anche copie indipendenti di entrambi gli array per ogni istante. La base implicita è il valore iniziale della scena. Un `base` esplicito lo sostituisce. Sono ammessi solo questi target.

| Target | Unità e convenzione |
|---|---|
| `object.<id>.center.x`, `.y`, `.z` | Metri, Y verso l'alto |
| `object.<id>.rotation.x`, `.y`, `.z` | Gradi Euler XYZ |
| `light.<indice>.position.x`, `.y`, `.z` | Metri, indice da zero |
| `light.<indice>.power`, `.radius` | Potenza nella scala della scena e raggio in metri, entrambi non negativi |
| `reaction.<nome>` | Valore scalare da collegare a valle, disponibile in `values` |

Oggetti con ID univoco, forma box, sphere, cylinder, capsule o torus, centro XYZ, dimensioni XYZ positive, rotazione XYZ e nome del materiale. Luci con posizione XYZ, colore `#rrggbb`, potenza e raggio. Una scena che produce potenza negativa viene respinta. Usare un limite esplicito per evitarlo.

## Limiti di lavoro

Una pagina ammette 64 binding, 65.536 combinazioni binding × istante, 128 oggetti, 64 luci e 4.096 istanze di scena complessive. Massimo 128 canali di origine, 50.000 eventi e 1.048.576 contributi di inviluppi attivi per chiamata. Per richieste più grandi suddividere le letture con `grid`. Il modulo limita segnali, basi, ampiezze, intervalli e componenti di scena a valori finiti di modulo al massimo 10⁹.

Limiti interni per strutture JSON con profondità fino a 20, 300.000 nodi, 1.024 chiavi per oggetto, 262.144 elementi per array e 6 milioni di caratteri di testo. Revisione fino a 2.000.000 byte e timing fino a 4.000.000 byte. Ogni testo JSON interno viene validato anche dopo la decodifica.

La prova locale è `node tests/toolkit/test-sync.js`. I casi usano esclusivamente eventi e curve sintetici.

## Uso avanzato con Solids

Il [ponte Solids](solids-timing.md) importa `samples[].values` tramite `applyTiming(base,{sync})`. I tempi devono essere strettamente crescenti. Le proprietà animate sono assolute. Il ponte riunisce in un solo vettore gli assi della stessa proprietà, lascia fermi gli altri e conserva le tracce esistenti. Se il percorso è già animato segnala un conflitto. Le reazioni restano nei dati Sync, quindi serve almeno un controllo di luce o oggetto per ottenere una traccia Solids.

Con `grid.cues:true` la griglia si arricchisce di istanti che possono cadere fra due fotogrammi. La griglia predefinita resta invariata. L'opzione richiede un valore booleano ed è alternativa alla lista manuale `times`.

- Per ogni impulso attivo si aggiungono inizio ritardato, picco, fine della tenuta e fine del decadimento. Una rampa `smoothstep` è suddivisa in 32 intervalli per fase.
- Per un segnale campionato si includono i tempi originali dei campioni nell'estratto, traslati del ritardo. Un segnale diradato conserva i cambi di pendenza e la coda costante.
- Un salto istantaneo riceve un campione di protezione 1 ns prima, se compreso nell'estratto. L'ultima pagina aggiunge un valore un nanosecondo prima della durata arrotondata per limitare il congelamento dell'ultimo tratto. L'estremo finale resta escluso.
- I tempi vengono ordinati e le coincidenze accorpate al nanosecondo. Se un segnale campionato parte da un valore diverso da zero, la chiave conserva il suo inizio esatto anche quando la griglia cade una frazione di nanosecondo prima. Fra più partenze nello stesso nanosecondo prevale la più tarda. Le componenti di una stessa chiave sono valutate insieme. Le pagine contigue usano indici assoluti dei sottofotogrammi. L'attacco sul confine appartiene alla pagina successiva.
- Le chiavi aggiunte contano nei limiti della pagina, inclusi i 4.096 campioni, le 65.536 combinazioni e le copie opzionali di scena. Al massimo 1.048.576 istanti candidati per richiesta, prima di accorpare i duplicati. In caso di superamento ridurre `grid.frames`. Il ponte accetta al massimo 4.096 campioni complessivi per singolo risultato Sync.

### Una linguetta in movimento e un lampo fra fotogrammi

Esempio ESM dalla radice del motore. Solo dati sintetici. La sorgente è a 24 fps, la scena a 30 fps. Il segnale lento di spostamento ha tre valori a 2 Hz. Un impulso a 0,25 s fa salire la luce dopo 5 ms, con 10 ms di attacco e 20 ms di decadimento.

```js
import {info,run} from './engine/toolkit/sync.js'
import {applyTiming} from './engine/solids/timing.js'
import {sceneAt} from './engine/solids/motion.js'

const base = {
  duration:1, fps:30,
  objects:[{id:'pin',shape:'box',size:[0.02,0.12,0.03],center:[1,2,-3]}],
  lights:[{position:[3,4,2],power:20}]
}
const input = structuredClone(info.example)
delete input.times
input.grid = {cues:true}
input.bindings = [
  {target:'object.pin.center.x',signal:'travel',base:1,amp:2},
  {target:'object.pin.center.y',signal:'travel',base:2,amp:-1},
  {target:'object.pin.rotation.y',signal:'travel',amp:30},
  {target:'light.0.power',hit:'tap',base:20,amp:60,delay:0.005,attack:0.01,decay:0.02},
  {target:'reaction.pin',hit:'tap',decay:0.025}
]
const sync = run(input)
const scene = applyTiming(base,{sync})
const peak = sceneAt(scene,0.265)
```

| Tempo locale (s) | Potenza | Centro XYZ (m) | Rotazione Y (°) |
| --- | ---: | --- | ---: |
| 0,250 | 20 | [2, 1.5, -3] | 15 |
| 0,260 | 50 | [2.04, 1.48, -3] | 15,6 |
| 0,265 | 80 | [2.06, 1.47, -3] | 15,9 |
| 0,275 | 50 | [2.1, 1.45, -3] | 16,5 |
| 0,285 | 20 | [2.14, 1.43, -3] | 17,1 |

Senza i cue aggiunti, i fotogrammi AV 6 e 7 misurano entrambi potenza 20. Il ponte può ora leggere il picco fra i due. La presenza di una chiave in una traccia non garantisce che una futura acquisizione a frequenza fissa campioni proprio il picco.

### Dimensioni del solido e raggio della luce

Ripartire dalla stessa scena iniziale. Si usano valori piatti senza le copie opzionali `input.objects` e `input.lights`. La validazione delle dimensioni specifiche della forma appartiene a Solids.

```js
input.grid = {subframes:2,cues:true}
input.bindings = [
  {target:'object.pin.size.y',signal:'travel',base:0.12,amp:0.08},
  {target:'light.0.radius',signal:'travel',base:0.3,amp:-0.2}
]
const pulse = applyTiming(base,{sync:run(input)})
const detail = sceneAt(pulse,0.375)
```

A 0,375 s la dimensione totale Y misura 0,18 m e il raggio della luce 0,15 m.

### Precisione del ponte

Le tracce Solids sono lineari. Per una singola fase cubica normalizzata in 32 intervalli uniformi, il limite teorico di errore di interpolazione è 6/(8 × 32²), pari a circa 0,000733 dell'escursione, prima dell'arrotondamento dei tempi. Un massimo tra inviluppi sovrapposti o un limite di saturazione possono introdurre altri cambi di pendenza. Per esempio, il massimo tra `1-t/2` e `t` tra zero e un secondo vale 1 ai due estremi e 2/3 all'incrocio. Per riprodurlo inserire l'incrocio in una lista esplicita di tempi ordinati, oppure aumentare i sottofotogrammi e controllare lo scarto.

Per gli esempi conservare le impronte nel risultato Sync. La scena prodotta dal ponte contiene le sole tracce numeriche. Le prove non creano file di scena né immagini.

## Calibro a due stazioni

Nella copia privata di Vision 1.0, `../prove/sync.json` contiene una richiesta completa per `build`. La mappa sintetica usa due segnali a 4 Hz. `travel` sposta insieme carrello, stelo, testa e luce lungo X. `stroke` estende lo stelo di 180 mm tenendo fermo l’attacco superiore. I due impulsi `probe` comandano una luce color ambra. La versione e le impronte sono dati dimostrativi interni all’esempio.

Da un modulo ESM alla radice del motore si possono leggere le pose senza produrre immagini.

```js
import { readFileSync } from 'node:fs'
import { build } from './engine/solids/build.js'
import { sceneAt } from './engine/solids/motion.js'

const spec = JSON.parse(readFileSync('../prove/sync.json','utf8'))
const { scene } = await build(spec)
for (const frame of [18,93]) {
  const pose = sceneAt(scene,frame/scene.fps)
  const head = pose.objects.find(o => o.id === 'head')
  console.log(frame,head.center,pose.lights[1].power)
}
```

Il taglio parte a 0,25 s sulla mappa e dura 4,004 s, pari a 120 fotogrammi a 30000/1001 fps. Gli indici partono da zero. Ai fotogrammi 18 e 93 la testa si trova rispettivamente a X = −0,48 m e X = +0,48 m, con Y = 0,30 m e Z = 0. La luce raggiunge 0,87 in entrambe le posizioni. Il bordo inferiore della testa rimane 20 mm sopra ciascun disco.
