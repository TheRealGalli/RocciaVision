# Illuminazione di prodotto

`run(input)` in `engine/toolkit/lighting.js` calcola tre luci attorno al centro del prodotto, quattro inquadrature e tre campioni di superficie. Funziona in memoria. Per iniziare usa l'esempio esportato in `info.example`.

```json
{
  "bounds": {"min":[-1,-1,-0.5],"max":[1,1,0.5]},
  "camera":{"eye":[0,0,5],"target":[0,0,0],"up":[0,1,0],"fov":40},
  "material":"metal",
  "color":"#d6aa67",
  "contrast":4
}
```

Per questo caso il centro è l'origine. La key bianca arriva da sinistra, con potenza relativa 23,04. Il contributo al centro vale 1 per la key, 0,25 per la fill e 0,65 per la rim. Per confrontare le inquadrature mantieni ferme le stesse `lights` e cambia solo la camera in `shots[i].camera`.

## Geometria e camera

Usa un sistema destrorso con Y verso l'alto e una sola unità di lunghezza per l'intera scena. Indica una sola delle due forme di ingresso.

- **bounds** contiene `min` e `max`, vettori XYZ ordinati con componenti entro ±2 000 000. Il campo facoltativo `size` deve coincidere con la differenza tra massimo e minimo. Puoi passare direttamente i bounds prodotti da assembly. Sono ammesse lastre.
- **objects** contiene da 1 a 2 048 elementi. Ogni elemento richiede `id` univoco di 1–192 caratteri, `shape`, `center` XYZ entro ±1 000 000 e `size` con tre dimensioni complete da 10⁻⁹ a 1 000 000. Il nome accetta lettere ASCII, cifre, trattini e underscore, con indici e gruppi come `pair[0]/rim`. `rotation` opzionale indica gradi sugli assi fissi X, poi Y, poi Z, entro ±1 000 000. `material` del singolo oggetto è un nome opzionale di 1–64 caratteri. Il provino usa il materiale comune.

La diagonale complessiva deve essere almeno 0,000001. Le dimensioni di box sono libere. Per sphere servono tre diametri uguali. Per cylinder, capsule e torus indica [diametro, altezza, diametro] con asse Y. L'altezza della capsula include le calotte e deve essere almeno pari al diametro. Per il toro l'altezza corrisponde al diametro del tubo e il diametro esterno deve superare il doppio dell'altezza. Gli ingombri delle superfici curve tengono conto della rotazione.

La camera facoltativa contiene `eye` e `target` XYZ entro ±10¹⁰, separati di almeno 10⁻⁹, `up` entro ±10⁶ con norma di almeno 10⁻⁹ e `fov` verticale tra 1 e 170 gradi. Il seno dell'angolo tra verticale e asse ottico deve essere almeno 10⁻⁶. In assenza di camera il modulo inquadra il prodotto da +Z a 40°. `aspect` è larghezza divisa per altezza, da 0,1 a 10, predefinito 1.

## Comandi di luce

| Campo | Valori | Effetto |
| --- | --- | --- |
| side | left, right | Lato della key nell'immagine, inizialmente sinistra |
| contrast | 1–64 | Rapporto key/fill, predefinito 3 |
| exposure | −8…8 | Stop comuni, predefinito 0. Un incremento di 1 raddoppia le potenze |
| rim | 0–4 | Contributo della luce di bordo rispetto alla key, predefinito 0,65. Zero la spegne |
| softness | 0–1 | Allarga le tre sorgenti a parità di potenza e posizione. Se omesso vale il massimo tra metal e 1 − roughness |
| colors | oggetto | Uno o più tra key, fill e rim. Colori sRGB #rrggbb, bianco di base. Nero escluso |
| material | nome o oggetto | matte, satin (predefinito), glossy, metal, steel, gold, glass oppure tutti i campi color, metal e roughness |
| color | #rrggbb | Tinta sRGB del materiale predefinito o scelto per nome. Per un materiale personalizzato usa il suo color interno |

Per un materiale personalizzato metal e roughness sono fra 0 e 1. La luce principale si allarga per superfici lisce o metalliche. Per staccare un bordo scuro aumenta rim. Per schiarire il lato in ombra riduci contrast.

## Lettura dei risultati nel modo standard

- `lights` contiene tre elementi con i soli campi `position`, `color`, `power`, `radius`. L'ordine di `roles` è key, fill, rim. Position è il centro del disco, radius il raggio nelle stesse unità. Ogni disco è rivolto al centro dei bounds.
- `contrast` riporta i livelli key, fill, rim, il rapporto `ratio` e `stops = log2(ratio)`. Il livello di ciascuna lampada vale `power × Y / distanza²`, con Y luminanza Rec. 709 dopo decodifica sRGB. Raddoppiando la scala la potenza relativa quadruplica. I livelli precedono l'incidenza sulla superficie. Il rapporto misurato su una fotografia dipende anche dalle normali, dalla tinta e dai riflessi.
- `shots` conserva la camera reference e propone left, right e high a 35° rispetto alla vista, mirando al centro. Le tre prove riservano l'8% su ogni bordo. `fits` controlla se gli otto vertici sono davanti alla camera e nel campo, senza imporre margini alla reference.
- `samples` misura al centro tre normali a −70°, 0° e +70° rispetto all’asse ottico della vista di riferimento. Ogni disco usa nove direzioni pesate in modo uniforme. Il modello GGX di Vision produce `linear` RGB lineare prima del taglio e `color` sRGB per la consultazione. `clipped` segnala valori sopra 1.
- `shots[i].meter` ripete la misura sui tre provini orientati rispetto a quella vista, a luci ferme. Riporta tinta frontale, picco RGB lineare, intervallo di luminanza in stop tra i campioni e indicatore di saturazione. Se il minimo è zero, `rangeStops` vale null.
- `exposure.suggested` propone una sola esposizione per le quattro viste. Se il picco supera 1, il valore suggerito punta a 0,98 con un minimo di −8 stop. Per provarlo passa il numero ottenuto nel campo di ingresso `exposure`. La proposta lascia invariato il rapporto tra le luci.
- `warnings` può includere `reference-cropped` per taglio o oggetto fuori campo, `sample-clipped` per campioni saturi, `exposure-floor` se −8 stop non bastano e `reflection-only` per glass. Il provino di vetro considera la riflessione superficiale. Restano esclusi rifrazione, ombre, occlusioni, luce indiretta e calibrazione fotometrica. Un picco molto stretto può cadere fra i nove campioni.

## Due prove di prodotto

**Metallo lucido.** Aggiungi `"exposure":3` al primo esempio. La vista frontale mantiene dettaglio nei tre provini mentre la vista destra supera la soglia. Riprova con circa 2,51 stop. Per confrontare i riflessi con la stessa esposizione prova anche `softness` a 0 e a 1.

**Due rulli su fondo neutro.** Questo caso usa nomi e dimensioni compatibili con assembly. La camera viene calcolata automaticamente. La fill fredda conserva il rapporto 3 a 1 grazie alla compensazione della luminanza.

```json
{
  "objects":[
    {"id":"pair[0]/rim","shape":"cylinder","size":[20,6,20],"rotation":[90,0,0],"center":[0,0,0]},
    {"id":"pair[1]/rim","shape":"cylinder","size":[20,6,20],"rotation":[90,0,0],"center":[30,0,0]}
  ],
  "material":"steel",
  "aspect":1.5,
  "colors":{"fill":"#c3d8ff"},
  "side":"right"
}
```

## Prova locale

Dalla radice del motore esegui `node tests/toolkit/test-lighting.js`. Le verifiche sono numeriche e usano solo dati sintetici.

## Dal prodotto di assembly alla scena Solids

Per una cassa in acciaio da 40 mm con ghiera in ottone usa l'ingombro calcolato da `assembly`. La ghiera sporge di 3 mm dal corpo. Il centro della scatola complessiva si sposta verso la camera di 1,5 mm. Il materiale del provino è l'acciaio del corpo. L'ottone rimane assegnato alla ghiera nella scena.

Esegui questo esempio ESM dalla radice del motore. Costruisce i dati della scena in memoria, senza generare immagini o file.

```js
import {run as assemble} from './engine/toolkit/assembly.js'
import {run as illuminate} from './engine/toolkit/lighting.js'
import {build} from './engine/solids/build.js'

const assembly = {unit:'mm', objects:[
  {id:'body', shape:'cylinder', size:[40,12,40], rotation:[90,0,0], material:'steel'},
  {id:'ring', shape:'torus', size:[36,4,36], rotation:[90,0,0], center:[0,0,7], material:'brass'}
]}
const part = assemble(assembly)
if (!part.pass) throw Error('Controlli geometrici falliti')
const lighting = {
  bounds:part.bounds, aspect:1.5, material:'steel', contrast:4,
  solids:{unit:part.unit, angles:[-30,0,30], maxDrift:0.25}
}
const plan = illuminate(lighting)
const base = {size:[900,600], camera:plan.camera, ambient:0, background:'#000000'}
const {scene} = await build({assembly,lighting,base})
console.log(plan.turntable, scene.lights)
```

Passa a `build` la ricetta originale `assembly` e l'ingresso `lighting`. Il costruttore richiama il modulo e usa solo le luci prodotte. Per mantenere la composizione scelta assegna esplicitamente `base.camera` e usa un fotogramma con le stesse proporzioni di `aspect`. Se usi la potenza calcolata non aggiungere di nuovo gli stop di `lighting.exposure` a `base.exposure`.

### Unità e materiali

La presenza di `solids` attiva la conversione in metri. Senza questo campo resta attivo il comportamento standard. Il campo obbligatorio `solids.unit` indica l'unità dei soli `bounds` o `objects` di ingresso, tra mm, cm e m. La camera, anche quando la fornisci, è già in metri. Il centro, gli ingombri, le luci e le camere di uscita sono in metri. Per riusare `scene.objects` scegli m. Gli oggetti normalizzati con `round:0` sono ammessi in questo caso. Per gli spigoli smussati usa gli ingombri.

Il modulo verifica i limiti Solids delle luci e della camera di riferimento. La diagonale minima del prodotto è 0,1 mm. Potenza massima 10⁸, raggi fino a 10⁶ m e coordinate di luci e camera entro ±10⁶ m. Il costruttore Solids con assembly accetta al massimo 512 oggetti e controlla le dimensioni minime dei singoli pezzi.

La misura usa il termine diretto dello shader CPU di Solids. Il livello assegnato al centro è `power × Y / (d² + 0,01)` con d in metri. Il termine costante è importante per piccoli oggetti. La larghezza del riflesso dipende dalla dimensione angolare della sorgente e dalla rugosità. In questa modalità i profili steel, aluminum, brass, copper, gold e rubber corrispondono alla tavolozza di Solids. Se personalizzi il materiale della scena, usa lo stesso colore e la stessa rugosità nel provino e riporta `metalness` nel campo `metal`.

### Confronto delle tre pose

Le quattro camere di `shots` servono a scegliere l'inquadratura. Per il controllo `turntable` la camera di riferimento e le luci restano ferme. Una superficie campione al centro del prodotto parte rivolta verso la camera e ruota attorno a Y. Le tre pose sono misure di prova. Per animare gli oggetti occorrono tracce separate.

| Campo in solids | Valore iniziale | Uso |
| --- | --- | --- |
| angles | [-30, 0, 30] | Tre gradi di rotazione ordinati, negativo, zero, positivo, entro ±75° |
| maxDrift | 1 | Escursione massima ammessa in stop, da 0 a 16 |
| balance | true | Se metal è almeno 0,5 confronta la disposizione iniziale con nove alternative, poi prova fino a 48 piccole variazioni delle direzioni. Usa false per misurare la disposizione iniziale |

Il confronto varia soltanto le direzioni di key e fill. Conserva colori, distanze, dimensioni apparenti e rapporto impostato. Una variante viene scelta solo quando riduce la variazione tra pose senza abbassare la luminanza della posa più scura rispetto alla disposizione iniziale. La soglia `maxDrift` serve alla verifica e non impone un cambiamento del rapporto key/fill.

Per la cassa dell'esempio, la disposizione `balanced` riduce la variazione nelle tre pose da 1,500 a 0,008 stop. Il rapporto incidente rimane 4 a 1. Le luminanze lineari del provino sono circa 0,03616, 0,03627 e 0,03607. Le tre foto rientrano nella soglia di 0,25 stop. Durante la rotazione il metallo intercetta una luce a circa 17°. Il controllo sul movimento segnala ancora 2,112 stop, contro i 3,081 iniziali.

Per un film verifica anche `turntable.sweep`. Il programma campiona 33 angoli, con 15 misure fra ciascuna coppia di pose, e considera anche questi picchi per proporre l'esposizione. Cerca di ridurre l'escursione dell'intero passaggio proteggendo le pose e i minimi di luminanza. `peakAngle` indica in gradi dove cade il massimo canale RGB misurato. `sweep-drift` segnala che l'escursione supera la soglia e `sweep-dark` indica un minimo nullo. Con questi avvisi prova una sorgente più larga, cambia l'angolo o controlla il riflesso con un render breve. Un riflesso molto stretto può cadere tra due campioni. In questo esempio una verifica con 241 campioni misura 2,130 stop.

- `turntable.poses` riporta angolo, normale, RGB lineare, tinta sRGB, luminanza, picco, scarto in stop dalla posa centrale e controllo `fits` sugli otto vertici ruotati attorno al centro degli ingombri.
- `initialDrift` e `drift` misurano il logaritmo in base due del rapporto tra luminanza massima e minima prima e dopo la scelta. `withinLimit` controlla la soglia. Se una misura è nera l'escursione è null. Gli avvisi sono `pose-dark`, `pose-drift` e `pose-cropped`.
- `exposure.suggested` considera sia le quattro viste sia le tre pose. I valori descrivono luce diretta su un provino virtuale. L'ambiente è nero, senza occlusioni, contributi indiretti o emissione. Un provino frontale visto dall'alto può rimanere invariato durante la rotazione. Serve una verifica visiva per giudicare i riflessi sulla geometria reale e le ombre tra pezzi.

### Riflessi e colore in Solids

Per stimare il picco di un bordo lucido, il modulo prova anche la normale che riflette il centro di ogni sorgente accesa verso ciascuna delle quattro camere. Calcola questa normale al centro del prodotto con la bisettrice delle direzioni verso luce e camera. Misura il contributo di tutte le luci insieme. Salta le coppie di direzioni opposte, per cui la bisettrice è indeterminata.

Il massimo canale RGB di queste letture concorre a `exposure.peak` insieme alle viste e ai 33 angoli. I valori `shots[i].meter.peak` e `turntable.peak` restano specifici dei rispettivi campioni. Anche con tutte le pose sotto 1 può comparire `sample-clipped`. È un avviso sul segnale lineare prima della curva filmica ACES e della conversione sRGB. Un riflesso ideale può cadere su una normale assente dalla superficie reale. Controlla l'anteprima prima di ridurre l'esposizione.

### Still life · Radio Sestante

La ricetta di prova `../prove/lighting.json` contiene un build completo. Passa il JSON come valore di `build` a `solid_studio` con `op` uguale a `validate` oppure `inspect`. Per studiare solo la luce passa il suo campo `lighting` a `run`.

La ripresa a tre quarti separa le manopole zigrinate dalla cassa verde petrolio. La key calda disegna la griglia in ottone, la fill fredda conserva il colore dello smalto e la rim schiarisce il bordo. Il rapporto incidente è 2,9 a 1. Gli ingombri includono i comandi e i piedini. Il piano di pietra resta escluso dal calcolo delle distanze delle luci.

Il provino è l'ottone della griglia. A +0,78 stop il picco nelle tre pose è 0,514 e quello con riflesso diretto è 4,004. Per proteggere quel riflesso prova −1,25 stop in `lighting.exposure`, lasciando `base.exposure` a zero. La ricetta conserva +0,78 per dare leggibilità ai mezzitoni dello smalto. Il suggerimento riguarda il solo materiale scelto. Per confrontare altri materiali a luci ferme usa i valori normalizzati della scena e lo stesso provino virtuale.

```js
import {build} from './engine/solids/build.js'
import {run} from './engine/toolkit/lighting.js'
import {patchMeter, reflectionPeak} from './engine/toolkit/lighting/solids.js'

// recipe è il JSON del build completo.
const {scene} = await build(recipe)
const {center, shots} = run(recipe.lighting)
for (const name of ['brass', 'jade', 'ivory', 'red']) {
  const {color, roughness, metalness} = scene.materials[name]
  const sample = patchMeter(scene.lights, center, {color, roughness, metal:metalness})
  const peaks = shots.map(({camera}) => reflectionPeak(sample, scene.lights, center, camera.eye))
  console.log(name, Math.max(...peaks))
}
```

Questo confronto isola la luce diretta. Lascia fuori emissione, geometria effettiva, ombre e rimbalzi. Per verificare la risposta dei colori e il rapporto key/fill da −8 a +8 stop esegui `node tests/toolkit/test-lighting-exposure.js`.
