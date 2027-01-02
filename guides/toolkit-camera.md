# Camera · foto e movimenti in 3D

`engine/toolkit/camera.js` esporta `run(input)` sincrona e `info.example`. Il modulo restituisce dati in memoria. Non apre file, non avvia il motore grafico e non modifica il progetto. Coordinate XYZ destrorse in metri con +Y in alto, angoli in gradi, tempi in secondi. Converti le eventuali coordinate native di un RVP prima di usare questa interfaccia.

## Fotografare un dettaglio

```json
{
  "camera":{"eye":[0,1.3,5],"target":[0,1.3,0],"up":[0,1,0]},
  "gate":{"widthMm":36,"heightMm":24,"aspect":1.5},
  "lens":{"focalMm":50,"fStop":4,"focusM":3,"iso":100,"cocMm":0.03}
}
```

Leggi `samples[0].camera` per utilizzare la posa. Con questa ottica il piano del bersaglio misura 3,6 × 2,4 m nel fotogramma, il campo verticale è 26,9915° e il fuoco è a 3 m. Cambiare la messa a fuoco lascia invariata la proiezione centrale. Senza parametri, `run({})` offre una foto a 5 m dall'origine, lungo +Z, con focale 50 mm.

## Inseguire un soggetto su due binari

```json
{
  "rail":[[-2,1.4,6],[0,2,5],[2,1.6,4]],
  "targetRail":[[0,1,0],[1,1.1,0]],
  "gate":{"aspect":1.7777777777777777},
  "lens":{"focalMm":50,"fStop":5.6,"shutterAngle":180},
  "dollyZoom":true,
  "duration":2,"fps":24,"easing":"c2",
  "limits":{"speedMps":5,"angularDegS":60}
}
```

Il piano del bersaglio mantiene lo stesso campo inquadrato. La prospettiva del fondo cambia. La posa finale è compresa nei 49 campioni. Per un video di 48 fotogrammi usa i primi 48 e conserva l'ultimo per il raccordo. Con una durata frazionaria l'ultimo campione cade esattamente sul termine, anche fuori griglia.

## Parametri

- `camera` accetta `eye`, `target`, `up` e `fov` verticale fra 0,1° e 179,9°. Ometti `eye` quando usi `rail`, `target` con `targetRail` e `fov` con `lens.focalMm`. Ogni vettore ha tre numeri finiti entro ±10⁶. Con il trasporto predefinito un asse iniziale parallelo alla mira attiva un'alternativa segnalata in `warnings`.
- `rail` e `targetRail` accettano da 2 a 64 punti ciascuno. I duplicati consecutivi collassano in una posa. Nodi distinti distanti meno di 10⁻⁹ m sono rifiutati. `path` vale `smooth` (Catmull–Rom centripeto, 128 corde per tratto) `linear` (spezzata) oppure `periodic` (cubica chiusa descritta sotto). I due percorsi condividono la frazione di lunghezza percorsa. La prima variante approssima la curva e può oltrepassare il volume dei nodi.
- `easing` vale `linear`, `smooth` cubico o `c2` quintico predefinito. Il quintico ha velocità e accelerazione del progresso nulle agli estremi. La regolarità interna dipende anche dal percorso. Il trasporto parallelo dell'asse verticale evita ribaltamenti allo zenit. `roll` positivo ruota secondo la mano destra intorno alla direzione di vista. Usa una coppia continua, ad esempio [179,181] per attraversare 180° con 2° di rotazione. Limiti ±3600°.
- `dolly` è la distanza assoluta della camera dal bersaglio, fra 10⁻⁶ e 10⁶ m. Conserva la direzione calcolata sui binari. `dollyZoom:true` moltiplica la focale iniziale per il rapporto tra distanza corrente e iniziale. È incompatibile con una coppia di focali.
- `roll`, `dolly`, `lens.focalMm` e `lens.focusM` accettano un numero oppure una coppia iniziale e finale interpolata con lo stesso progresso. `duration` è 0 per una singola posa, da 0,0001 a 3600 s per una sequenza, predefinita a 1 s se ci sono movimenti. `fps` da 1 a 240, predefinito 24. Massimo 4097 campioni inclusi gli estremi.
- `gate` ha dimensioni fisiche `widthMm` e `heightMm` da 1 a 300 mm, di base 36 × 24. `aspect` è larghezza divisa per altezza, da 0,1 a 10, predefinito sul formato fisico. `fit:"crop"` ritaglia nel sensore. `horizontal` conserva la larghezza, `vertical` l'altezza e `overscan` include l'intero sensore. Questi ultimi modi possono produrre un'apertura virtuale più ampia. `gate.activeMm` riporta il formato risultante.
- `lens` ammette focale fra 0,01 e 100000 mm, fuoco da 10⁻⁶ a 10⁸ m oltre la focale, di base sul bersaglio. `fStop` da 0,1 a 256 (4), `cocMm` da 0,0001 a 1 (0,03), `iso` da 1 a 10⁷ (100), `shutterAngle` da 0,01° a 360° (180). `exposure` contiene durata dell'esposizione e `ev100` corretto per ISO. Le indicazioni derivano da un modello ideale a lente sottile. Distorsione, variazioni del campo con il fuoco e sfocatura effettiva non sono simulate.

## Lettura e continuità

Ogni elemento di `samples` include `frame` da zero, `time`, `progress`, `camera:{eye,target,up,fov}`, `distanceM`, `focalMm`, `horizontalFov`, `frameM` sul piano del bersaglio, `focusM`, `hyperfocalM`, `nearM` e `farM`. Il limite lontano infinito è `null`.

Passa la camera finale come `previous`. In assenza di `camera.up`, l'orientamento iniziale riparte dal suo asse verticale. Per evitare un doppio roll, parti da zero. `join` riporta scarti di posizione, bersaglio, rotazione e FOV, con avviso oltre 10⁻⁷ m o gradi. Il controllo misura la posa al taglio. Le velocità ai due lati vanno confrontate separatamente.

`motion` riporta lunghezze dei binari, distanza percorsa per corde e massimi di velocità, accelerazione e velocità angolare tra campioni. `limits.speedMps` e `limits.angularDegS` da 0 a 10¹² attivano avvisi senza modificare il gesto. Aumenta la frequenza per rotazioni rapide e cambi di direzione. La distanza minima dei binari è calcolata anche tra campioni sulle spezzate usate dal modulo, prima del dolly. Sotto 10⁻⁸ m la mira è rifiutata. Il modulo non verifica ostacoli, geometrie della scena o collisioni meccaniche.

Verifica locale con `node tests/toolkit/test-camera.js`.

## Orbita chiusa, posa lunga e limiti di regia

```json
{
  "rail":[[0,2,4],[4,2,0],[0,2,-4],[-4,2,0]],
  "loop":true,"duration":4,"fps":30,"easing":"linear",
  "camera":{"target":[0,0,0]},
  "lens":{"focalMm":35,"shutterSeconds":0.016666666666666666}
}
```

Con `loop:true` ogni binario mobile richiede almeno tre nodi dopo la rimozione dei duplicati consecutivi e dell'eventuale ripetizione del primo nodo in chiusura. Il modulo chiude la curva, usa una tangente comune al raccordo per `smooth` e distribuisce lungo il giro la correzione di orientamento `motion.loopCorrectionDeg`. Il campione espone `rollDeg` comprensivo della correzione. Distanza dolly, focale e fuoco devono avere estremi uguali. Il roll può compiere giri interi. Per ripetere l'orbita a velocità costante usa easing lineare e scarta la posa finale già presente all'inizio. Per una sosta in corrispondenza del raccordo usa `c2`.

In alternativa a `lens.shutterAngle`, imposta `lens.shutterSeconds`. Per una foto singola sono ammessi da 10⁻⁶ a 3600 secondi e l'angolo vale `null`. Per una ripresa il tempo massimo è 1/fps e il modulo ricava l'angolo equivalente. Una foto con `{"lens":{"shutterSeconds":8,"iso":100,"fStop":8}}` ha EV100 pari a 3.

Per controllare un cambio di fuoco imposta `limits.focusDioptersS` in diottrie al secondo. Per lo zoom usa `limits.focalMmS` in mm/s e per la partenza del carrello `limits.accelerationMps2` in m/s². Ciascun limite è compreso fra 0 e 10¹². Leggi `motion.maxFocusDioptersS`, `motion.maxFocalMmS` e `motion.maxAccelerationMps2`. Una variazione di roll di almeno mezzo giro tra due campioni produce un avviso anche se il fotogramma finale ha lo stesso orientamento del primo. La velocità angolare riportata prende il maggiore tra lo scarto di posa e il roll esplicito per unità di tempo. Resta una misura campionata. I cambi di direzione interni a un fotogramma possono sfuggire alla misura.

## Piano sequenza con zoom compensato e controllo del fuoco

Il soggetto si sposta verso destra mentre il carrello gli gira intorno e dimezza la distanza da 6 a 3 m. La focale passa da 60 a 30 mm. Il formato attivo da 36 × 20,25 mm mantiene sul piano del soggetto un campo di 3,60 × 2,025 m. L'altezza costante della mira e della camera permette di mantenere l'orizzonte con l'asse verticale fisso di `solids/1`.

```json
{
  "rail":[[-3,1.25,5],[0,1.25,5],[2,1.25,4]],
  "targetRail":[[-0.5,1.25,0],[0.6,1.25,0]],
  "dolly":[6,3],
  "dollyZoom":true,
  "easing":"c2",
  "duration":6,
  "fps":24,
  "gate":{"aspect":1.7777777777777777},
  "lens":{"focalMm":60,"fStop":4,"cocMm":0.03,"shutterAngle":180},
  "diagnostics":true,
  "limits":{
    "speedMps":3,"accelerationMps2":4,"angularDegS":30,
    "focalMmS":10,"focusDioptersS":0.1,"frameDriftPct":0.001,
    "timingEyeErrorM":0.001,"timingFrameErrorPct":0.01,"timingUpErrorDeg":0.01
  }
}
```

Per ripetere la verifica interamente in memoria, assegna il JSON sopra a `input` ed esegui il codice seguente dalla radice del motore come modulo ESM.

```js
import { run } from './engine/toolkit/camera.js';
import { applyTiming } from './engine/solids/timing.js';

const clip = run(input);
const { focus, framing, timing } = clip.motion.diagnostics;
const scene = {
  duration: 6,
  objects: [{id:'ball', shape:'sphere', center:[0,1,0], size:[1,1,1]}]
};
const timed = applyTiming(scene, { camera: clip });
```

La sfera statica è un elemento sintetico per la convalida della scena. La mira di camera segue `targetRail`. Animare un oggetto nella scena richiede una traccia propria. Controlla che l'uscita abbia lo stesso rapporto di forma del gate. Passa tutte le 145 chiavi, inclusa quella a 6 s. Per un video di 144 fotogrammi la chiave finale serve a chiudere l'interpolazione.

`applyTiming` produce cinque tracce lineari per `eye`, `target`, `fov`, `focus` e `aperture`. Quest'ultima è il raggio della pupilla in metri, pari a `focalMm/(2000*fStop)`. L'adattatore conserva il primo `up`, rifiuta il roll variabile e segnala eventuali conflitti con tracce già presenti. Un roll costante può comunque comportare una differenza di orizzonte quando la mira si muove in 3D. La durata della scena deve coprire quella della camera.

### Leggere la diagnostica

Attiva `diagnostics:true` per ottenere `motion.diagnostics`. I quattro limiti aggiuntivi dell'esempio attivano lo stesso controllo anche se ometti il flag. Ogni picco è una coppia `{value,time}` con il primo istante in secondi in cui è stato osservato. Le percentuali sono espresse su scala 0–100 e possono superare 100. Il rapporto ha dimensione fissa indipendente dal numero di pose.

- `focus.blurMm` misura il massimo diametro del disco di sfocatura sul sensore per il centro del bersaglio. `outside` conta le pose sopra `cocMm` e `firstMiss` riporta il primo istante o `null`. La soglia è inclusiva con tolleranza relativa di 10⁻¹⁰. Omettere sia `focusM` sia `focusRadiusM` mantiene il fuoco sul bersaglio ai fotogrammi esatti. Per provare un errore deliberato imposta `focusM:6` e `fStop:2` nella lente dell'esempio.
- `framing.driftPct` misura la variazione assoluta percentuale dell'altezza inquadrata rispetto alla prima posa. Un carrello con zoom compensato dovrebbe tenerla prossima a zero a ogni chiave.
- `timing.eyeErrorM`, `targetErrorM`, `frameErrorPct` e `upErrorDeg` confrontano la ripresa prevista con il comportamento delle chiavi lineari e dell'asse verticale iniziale. La variazione del campo confronta le altezze alla stessa frazione temporale. L'errore di orizzonte confronta gli assi proiettati sul piano normale alla mira interpolata.
- `timing.blurMm` usa il FOV interpolato per ricavare la focale, con pupilla e distanza di fuoco interpolate separatamente. `timing.firstMiss` e `invalidFocusTime` segnalano il primo superamento del circolo ammesso e il primo fuoco fisicamente invalido. Sono `null` in assenza di problemi.
- `timing.closestM` misura il minimo della distanza fra i due binari lineari con il relativo istante. `poleTime` segnala la degenerazione dell'asse verticale fisso e `varyingRoll` la variazione di roll. Il controllo esamina le corde tra chiavi anche per i passaggi fuori dai punti di misura. Se la mira si annulla, gli scarti ottici in quel punto sono indefiniti e vengono omessi.
- `limits.frameDriftPct`, `timingEyeErrorM`, `timingFrameErrorPct` e `timingUpErrorDeg` accettano valori da 0 a 10¹² e producono avvisi. Nessun avviso cambia la traiettoria o i campioni.

Oltre alle chiavi si verificano ¼, ½ e ¾ di ogni intervallo. Con 145 pose sono 577 punti di controllo. Si tratta di stime discrete. I picchi reali possono cadere fra le verifiche. La diagnostica non sostituisce la convalida della scena con `applyTiming`, non simula la luce e non produce fotogrammi. Aumenta la frequenza e confronta gli scarti se una soglia è critica.

## Ripresa prodotto in ciclo continuo

La prova privata `camera.json` è una richiesta completa per `solid_studio` con `op:"validate"`. Il campo `build.base` descrive un piccolo planetario. Per isolare la regia passa solo `build.camera` a `run`. Il percorso sale dal fronte, supera l’eclittica sul retro e ridiscende mostrando il basamento. Il bersaglio è a 21 cm dal piano. L’ottica varia da 50,89 a 62,22 mm per mantenere costante il campo sul piano di mira. Il sensore 36 × 24 mm viene ritagliato a 24 × 24 mm.

- Con `path:"periodic"`, `loop:true` ed `easing:"linear"` il carrello attraversa il raccordo senza fermarsi. Ogni binario mobile richiede almeno tre nodi. La cubica periodica con passo parametrico uniforme raccorda tangenti e derivate seconde. Una tabella con 128 intervalli per tratto approssima la lunghezza, con tangenti unitarie condivise fra intervalli. Evita inversioni su nodi coincidenti, tangenti nulle e spaziature molto irregolari. Verifica gli ingombri, perché la curva può oltrepassare i nodi. La distanza minima fra i binari usa le corde della tabella.
- `horizon:"fixed"` richiede roll zero e una mira che eviti i poli. Riproduce il riferimento verticale conservato da `solid_studio`, ossia il primo `up` ortogonalizzato rispetto alla mira. Per conservare +Y, inizia con una vista orizzontale e `up:[0,1,0]`. Il limite esplicito `timingUpErrorDeg` determina la tolleranza dell’avviso in questa modalità. Il valore predefinito di `horizon` è `transport`.
- `lens.focusRadiusM` è il raggio in metri di una sfera centrata sul bersaglio. Zero disattiva la funzione. Un raggio positivo, fino a 10⁶ m e inferiore alla distanza di ripresa, esclude `focusM` e attiva la diagnostica. Per distanza d e raggio r, il fuoco d − r²/d bilancia i dischi di sfocatura alle due estremità d ± r. `motion.diagnostics.product` riporta il massimo `blurMm`, il primo superamento di `cocMm` in `firstMiss` e il massimo `occupancyPct` sul lato corto. La sfera va dimensionata per includere il prodotto. Il piano d’appoggio è escluso.
- Con diagnostica e loop attivi, `motion.diagnostics.loop` distingue l’ultimo fotogramma visibile dalla chiave terminale. Su 12 s a 30 fps si riproducono gli indici 0–359. Mantieni la chiave 360 a 12 s per interpolare e riparti da 0. Esportare anche la 360 introdurrebbe una pausa. Controlla `closureM`, `closureDeg`, `focusGapM` e `focalGapMm` alla chiusura e `wrapStepM` e `wrapStepDeg` da 359 a 0.
- `velocityGapMps` confronta le velocità del carrello stimate sui tre campioni di ciascun lato. L’avviso scatta oltre il 10% della velocità adiacente maggiore con soglia minima 10⁻⁶ m/s. `wrapAccelerationMps2` include il raccordo nel controllo dell’accelerazione. Entrambe le stime sono `null` con meno di tre fotogrammi o una durata frazionaria in fotogrammi. La verifica del fuoco usa chiavi e quarti di intervallo. La prova controlla separatamente gli istanti dell’otturatore del motore, che limita i tempi negativi al primo istante della scena.

Per verificare la prova dalla radice del motore con il JSON esterno disponibile, esegui `/opt/homebrew/bin/node tests/toolkit/test-camera-product.js ../prove/camera.json`. Senza argomento il test usa soltanto scene in memoria.
