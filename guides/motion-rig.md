# Bracci, prese e fibre 3D

Usa `motion_rig` per costruire un meccanismo articolato nella nuvola di punti. [Tensione](../examples/motion-rig.json) tende tre fasci fra due bracci metallici. [Presa](../examples/motion-rig-presa.json) lega una punta al perno mobile dell’altro braccio per il 38% dell’inquadratura. La posa resta tridimensionale durante l’intera ripresa.

## Inquadratura per le prove

`diagnostics.framing` propone i parametri `motion` per una camera `locked`. La stima proietta l’ingombro dei giunti e i centri dei fasci su tutte le pose dello studio, con due intensità di cassa. Il campo usa la proporzione 4:5 quando lavori direttamente con `motion_rig`. `vision_preview` e `studio_take` con `kind:"rig"` lo calcolano sulla dimensione richiesta e lo usano quando non hai già indicato camera o movimento. Le oscillazioni fisiche e le trasformazioni successive possono oltrepassare il margine. Controlla la tavola.

`diagnostics.physics[].minSlack` dà il rapporto minimo fra la corda più lunga osservata e quella di riposo, arrotondato per eccesso al millesimo e con minimo 1. Se supera 3, cambia la posa iniziale o avvicina le ancore. L’evoluzione fra le pose campionate può richiedere più gioco. Verifica `overreach` nei fotogrammi critici. Gli avvisi di `vision_preview` includono i superamenti.

## Provare una presa

Dalla cartella di Roccia Vision, su un progetto di prova nuovo, esegui i comandi seguenti.

```sh
node visions.js new banco-presa
node visions.js motion_rig banco-presa examples/motion-rig-presa.json
node visions.js inspect banco-presa assets/presa.rvp
```

Con MCP usa `motion_rig` con i campi della ricetta e `project`. Consulta le parti con `particle_catalog` e copia tutto lo `shot` restituito dentro `shots` di `particle_video`. Per recuperarlo in seguito apri `assets/presa.rig.json`. Il file conserva anche `mapping`, gli ID delle parti e le misure di contatto. Conserva insieme il JSON e l’RVP. Il rig usa di norma RVP2 con `storage:"exact"`, compresso senza perdita. Per un lettore RVP1 chiedi `storage:"raw"`. Entrambe le scelte conservano i float dei punti di aggancio.

Per un provino muto, questo comando prepara nel progetto una ricetta di montaggio con soli impulsi di controllo. La scrittura esclusiva protegge un montaggio già esistente.

```sh
node --input-type=module <<'JS'
import fs from 'node:fs'
const root='projects/banco-presa/'
const {shot}=JSON.parse(fs.readFileSync(root+'assets/presa.rig.json'))
const video={size:[640,400],duration:6,fps:24,background:'#000000',
  music:{timing:{hits:{kick:[.85,1.9,2.4,3.8,4.7]}}}}
const shots=[{...shot,camera:'locked',motion:{turn:15,tilt:9,distance:1110}}]
fs.writeFileSync(root+'assets/prova.json',JSON.stringify({video,shots},null,2),{flag:'wx'})
JS
node visions.js direct banco-presa gesto projects/banco-presa/assets/prova.json
node visions.js check banco-presa gesto
```

La presa va da 1,80 a 4,08 secondi in questo esempio. Guarda in particolare l’avvicinamento, il colpo a 2,4 secondi e il distacco. Per il brano autorizzato usa gli eventi di `song` o `music` come indicato nella [guida alle particelle](particles.md).

## Cambiare camera durante un gesto

Per seguire una presa in più inquadrature, imposta `"clock":"sequence"` nella richiesta a `motion_rig`. Per un rig esistente aggiungilo a `shot.set.motion` nelle copie della ricetta in memoria. Riutilizza lo stesso RVP e la stessa descrizione del movimento. Puoi cambiare l’angolo, la distanza o la luce. Per esempio, con `presa` già restituito da `motion_rig` e un video di tre secondi, prepara così le inquadrature per `vision_preview` e `particle_video`.

```js
const shot = structuredClone(presa.shot)
shot.set.motion.clock = 'sequence'
const shots = [
  {...shot, camera:'locked', motion:{distance:1680, turn:-30, tilt:12}},
  {...shot, from:1.4, camera:'locked', motion:{distance:1480, turn:30, tilt:6},
    travel:{seconds:.5}}
]
```

La presa va da 0,9 a 2,04 s se usi la ricetta Presa senza anticipi musicali. Durante il raccordo i due punti di vista condividono la posizione dei giunti e l’inerzia dei fasci. Per uno stacco secco usa `travel:{cut:true}`. Su strati compatibili il passaggio evita la dispersione automatica. Puoi ancora prescrivere `swirl`, `threads`, `spread` o `flow`. Per mantenere la silhouette controlla anche che densità, posizione e scala del modello rimangano coerenti.

Ogni `cue` regola solo la sua frazione del gesto. Le formule di camera e luce conservano il tempo locale. Una scena intermedia senza il rig, una sorgente diversa o una modifica di `set.motion` iniziano una nuova sequenza. Controlla `timeline[].rigs` nel rapporto di `particle_video` o `rigs` nella risposta di `vision_preview`. I campi `first` e `last` sono indici di inquadratura da zero, `from` e `to` sono secondi del video. La modalità `sequence` richiede il montaggio offline.

## Spazio e controlli

- `name` accetta da 1 a 60 lettere ASCII, cifre, trattini e trattini bassi. Ogni esecuzione richiede un nome libero. `count` indica il numero complessivo di campioni, da 100 a 262144, con 32768 come valore iniziale.
- Definisci da 1 a 8 elementi in `chains`. Ogni catena ha un nome univoco, `root` per l’origine, `lengths` per le lunghezze di 1–12 segmenti, `target` per la punta e `pole` per il punto verso cui si piega il gomito. Le coordinate sono XYZ locali al modello, con Y verso l’alto. Mantieni i punti dell’RVP iniziale entro ±900.
- `root`, `target` e la curvatura `bend` dei fili accettano una terna fissa oppure da 2 a 64 chiavi `[p,x,y,z]` in ordine crescente. Il progresso `p` va da 0 a 1 nella singola inquadratura e segue l’eventuale `cue`. L’interpolazione rallenta fino all’arresto a ogni chiave. All’esterno delle chiavi mantiene il valore più vicino.
- Con `"root":"base:1"` un braccio parte dal primo giunto dopo l’origine della catena base, già descritta. L’indice 0 indica la radice. L’indice finale coincide con il numero di segmenti. Questo ordine evita dipendenze circolari.
- `radius` controlla la larghezza, `color` e `jointColor` il colore dei bracci e dei perni in formato `#RRGGBB`. Ogni segmento è una superquadrica. Con `power:2` ottieni un ellissoide, con 6 spigoli arrotondati. Prova `"power":[[0,2],[0.5,8],[1,2]]` per passare da una sezione tonda a una squadrata e tornare. La potenza ammessa è 1,05–16. Il motore mantiene la direzione locale di ogni punto e ricalcola forma e normale con la stessa potenza.
- `kick:[x,y,z]` somma alla posizione libera della punta uno spostamento pesato dal segnale di cassa, limitato tra 0 e 1. In un fascio a curvatura controllata lo stesso parametro muove il ventre dei fili. Senza segnale la spinta è zero.

## Contatti e fili

Un contatto ha la forma `{"from":0.3,"to":0.68,"at":"perno:2","ease":0.1}`. Per bloccare la punta nello spazio locale sostituisci `at` con una terna. Entrambi gli estremi temporali sono inclusi. Il colpo sulla catena che afferra si attenua durante l’avvicinamento e si annulla nella presa. Se l’ancora si muove la punta la segue. `ease` indica la durata del raccordo prima e dopo la presa, in frazioni di atto, con 0,04 come valore iniziale. Disponi fino a 32 contatti in ordine, senza sovrapporre i raccordi.

I fasci in `fibers` collegano due ancore, ad esempio `{"from":"a:1","to":"b:2","strands":9,"spread":22,"twist":1.5,"bend":[0,-50,20]}`. Ogni fascio può contenere da 1 a 128 fili. `spread` misura l’apertura centrale e `twist` i giri. La componente di `bend` parallela alla corda viene rimossa. La deviazione è proporzionale a 4u(1−u), così svanisce ai due estremi. Ciascun capo arriva al centro del relativo perno. Senza `physics` il motore segue direttamente il profilo disegnato. Evita ancore coincidenti e inversioni esatte di 180°.

## Fibre con inerzia e collisioni

Per attivare la simulazione su [Presa](../examples/motion-rig-presa.json) puoi aggiungere questo blocco a `fibers[0]` nella ricetta. Se hai già l’RVP inseriscilo in `shot.set.motion.fibers[0]` prima di montare l’inquadratura. Il perno di ciascun braccio trascina il fascio. La cassa imprime un impulso verso l’alto e in profondità.

```json
{
  "physics": {
    "segments":14,
    "mass":1,
    "slack":1.15,
    "gravity":[0,-680,0],
    "damping":1.6,
    "stiffness":0.22,
    "guide":5,
    "impulse":[0,240,95],
    "floor":-150,
    "radius":2,
    "spheres":[{"center":[40,-90,0],"radius":64}]
  }
}
```

La simulazione usa coordinate locali al modello. Il passo è fisso a 120 Hz, indipendente dagli fps. A ogni passo il motore ricalcola le ancore sulla posa dello scheletro, integra il movimento con il metodo di Verlet e risolve i vincoli di distanza, flessione e contatto. Per i fili inestensibili corregge insieme le lunghezze residue con un sistema tridiagonale. La GPU interpola i nodi lungo la fibra e tra i due campioni dell’otturatore. Tutti i punti conservano la propria posizione lungo il filo.

| Parametro | Effetto e intervallo |
|---|---|
| `segments`, `iterations` | Da 4 a 24 segmenti per fascio (60 con `contacts:true`) e da 2 a 32 passaggi di vincolo per passo. Entrambi partono da 12. |
| `mass` | Massa totale da 0,05 a 100, ripartita fra i nodi interni. I due estremi seguono i giunti. Valore iniziale 1. |
| `slack` | Lunghezza a riposo divisa per la distanza fra le ancore nella posa di aggancio. Da 1 a 3, inizialmente 1,12. |
| `gravity` | Accelerazione XYZ in unità al secondo quadrato fra −5000 e 5000 per asse. Di base `[0,-680,0]`. |
| `damping` | Smorzamento esponenziale della velocità da 0 a 40 al secondo, inizialmente 1,6. |
| `stiffness` | Resistenza alle pieghe fra nodi adiacenti da 0 a 1, inizialmente 0,22. |
| `compliance` | Cedevolezza dei vincoli di lunghezza fra 0 e 0,01. A zero il risolutore tende a conservare la lunghezza esatta. Per una corda elastica prova 0,0001. |
| `guide` | Attrazione verso il profilo animato di `bend` e `kick`, da 0 a 200. A zero la curvatura iniziale stabilisce il verso di caduta, poi il fascio resta libero. |
| `impulse` | Vettore di impulso sui colpi effettivi di `music.timing.hits.kick` o `low`. Ogni asse va da −3000 a 3000, inizialmente zero. L’intensità è massima al centro e si annulla alle due ancore. Un impulso entra nel primo passo utile, al più 1/120 s dopo il colpo. |
| `drive` | Forza continua opzionale. Per sollevare il centro del fascio sulla voce usa `"drive":{"signal":"voice","force":[0,1700,600]}` dentro `physics`. Ogni asse va da −5000 a 5000. La spinta diminuisce fino a zero alle ancore e si somma a `impulse` prima di risolvere i vincoli. |
| `floor`, `spheres`, `radius` | Quota Y del piano opzionale da −1800 a 1800 e fino a sei sfere opzionali di raggio 0,1–900. Il centro può essere una terna o un giunto, ad esempio `"perno:2"`. Il raggio di collisione del fascio va da 0 a 300, inizialmente 2. |

La curva proviene da `music.timing.signals`, ad esempio `"voice":{"fps":4,"values":[0,0,1,1,0]}`. Il motore integra il livello fra 0 e 1 a ogni passo, rispettando `music.start` e l’inizio della scena. Se manca la curva o resta a zero, `particle_video` avvisa e le altre forze continuano ad agire. In `vision_preview` controlla `frames[].fibers[].level` per il livello medio nell’ultimo passo completo. Per muovere solo i fili mantenendo i giunti fermi usa `physics.drive` e lascia disattivata la deformazione globale `set.elastic`.

Si simula la linea centrale di ciascun fascio e si controllano gli urti anche tra due nodi. I singoli fili ne seguono il movimento con il proprio avvolgimento. Se occorre tenere tutto il fascio lontano da una superficie, imposta il raggio di collisione almeno pari a `spread` e verifica il movimento. Il piano e le sfere agiscono come ostacoli invisibili. Con le impostazioni iniziali i fasci restano indipendenti. Attiva `physics.contacts` per il contatto fra tratti e l’attrito. Le ancore hanno priorità quando la distanza supera la lunghezza a riposo o quando un perno entra in un ostacolo.

Con il valore predefinito `clock:"shot"` il tempo di simulazione riparte da zero all’inizio di ciascuna inquadratura. Con `clock:"sequence"` riparte a ogni nuova sequenza. L’eventuale `cue` adatta il progresso del gesto alla partitura. Il passo fisico segue i secondi. Per riprodurre lo stesso stato dopo un salto temporale si conservano al massimo 64 istantanee del calcolo e 16 passi recenti per livello. Le istantanee distano almeno due secondi e si diradano sulle inquadrature lunghe. La modalità richiede una sequenza offline. Per il flusso live conserva la curvatura controllata.

## Annodare una corda

Chiedi in chat «Crea un’asola aperta, fai passare il capo destro sotto il ramo e attraverso l’apertura. Tira i due capi e tienili fermi. Attiva il contatto della corda con sé stessa. Verifica anche lo stesso tiro senza infilaggio».

1. Crea due ancore cinematiche distinte. Per ciascuna usa il giunto 0 di un piccolo braccio mobile e anima la radice. In `fibers` indica `from` e `to`. Usa il rig intero restituito in `shot.set.motion` con il suo RVP. Il file di punti da solo mostra la posa di riferimento.
2. In `fibers[].physics` imposta `contacts:true`, `segments:36`, `iterations:24`, `radius:4`, `friction:0.35`. Fornisci in `path` 37 terne XYZ nell’ordine materiale, da un capo all’altro, senza `slack`. Ogni lato definisce la propria lunghezza a riposo e deve misurare almeno un diametro. I capi devono coincidere con le ancore iniziali, anche in presenza di impulsi. Lascia luce fra i rami e mettili su profondità distinte. Per una corda ad arco puoi omettere `path` e usare `slack`.
3. Il contatto agisce fra segmenti non consecutivi della stessa corda e con le altre corde abilitate nello stesso rig. Usa un raggio positivo e `compliance:0`. Con i contatti, i valori iniziali sono un filo, `spread:0`, `stiffness:0` e attrito 0,35 (0–2). L’attrito è una correzione tangenziale limitata dallo spostamento normale. Il raggio è fisico, l’aspetto dei punti dipende dalla resa. I singoli fili decorativi non hanno un contatto proprio.
4. Muovi il capo nello spazio attraverso l’asola, poi allontana le estremità. Per sostenere il cappio fino al passaggio aggiungi fino a otto prese interne distinte, per esempio `"pins":[{"index":8,"from":0,"to":0.4,"track":[[0,15,50,5],[0.4,15,50,5]]}]` in `physics`. Indici interni da 1 a `segments-1`, intervallo incluso in progresso 0–1, da 2 a 64 chiavi. Al rilascio riprende la dinamica. Evita salti di posizione alla presa. I capi restano guidati.
5. Confronta con il medesimo tiro lasciando il capo fuori dal cappio. Verifica gli incroci sopra e sotto da più viste. Un nodo aperto può sciogliersi. Per isolare la fisica usa `gravity:[0,0,0]` e disattiva gli effetti secondari. Mantieni `clock:"sequence"` per conservare la simulazione tra inquadrature contigue.

A 120 Hz il motore cerca il primo avvicinamento delle capsule lungo il moto lineare previsto, poi corregge i contatti e le lunghezze. Per corde in contatto si usa il massimo delle iterazioni richieste. L’avanzamento ha un limite di 24 ricerche per coppia e passata. Controlla `contactDepth`, `maxEdgeError` e `blockedContact` nelle misure del fotogramma. Quest’ultimo segnala una correzione impedita da punti bloccati, anche se la posa finale appare libera. Vincoli incompatibili, attraversamenti molto rapidi o pose fra passi possono lasciare errori. `fiberCheck` rimane un controllo indipendente fra due fasci. Con `path`, `minSlack` è nullo e `restLength` vale la somma dei lati. Per il campionamento con contatti servono almeno `max(8,segments+1)` punti per filo.

## Catena a maglie

In chat chiedi «Sospendi sei maglie al primo perno, spostalo verso destra e lascia che la catena ricada e si appoggi al pavimento». Passa questa richiesta a `motion_rig` aggiungendo il progetto locale.

```json
{
  "name":"pendente", "count":8192, "clock":"sequence",
  "chains":[{
    "name":"catena", "links":true, "radius":10,
    "root":[[0,-100,110,0],[0.45,60,90,25],[1,60,90,25]],
    "lengths":[42,42,42,42,42,42], "target":[152,110,0], "pole":[0,320,0],
    "physics":{"floor":-130,"maxBend":48,"selfContact":true,"damping":1.1}
  }]
}
```

- `links:true` genera anelli ovali alternati, un ID e almeno 64 punti per maglia. Ogni lunghezza deve superare il doppio del raggio. Ometti `power`. La scelta della forma è indipendente dalla dinamica.
- `chains[].physics` attiva masse ai giunti e segmenti rigidi a 120 Hz. La radice segue una posizione o una traccia locale. La punta è libera dopo l’avvio da `target` fisso. Con `pinTip:true` segue invece il bersaglio raggiungibile, anche animato. Nella stessa catena ometti `kick` e le prese cinematiche. I suoi giunti dinamici non possono comandare altri bracci, fibre o sfere.
- `gravity`, `damping`, `mass`, `iterations`, `stiffness`, `floor` e `impulse` hanno gli stessi intervalli delle fibre. I valori iniziali sono 16 passate e rigidità di flessione zero. `maxBend` limita il cambio di direzione fra segmenti a 10–175 gradi. `selfContact:true` separa i tratti non adiacenti con capsule. Il margine sul piano è 1,32 volte il raggio. Fra maglie il raggio di ingombro è 1,16 volte quello indicato.
- I giunti tengono insieme le maglie. La simulazione approssima gli ingombri e non calcola gli urti fra le superfici metalliche dei singoli anelli o fra catene diverse. Con pieghe estreme verifica la luce fra maglie. Le lunghezze e le ancore hanno priorità. Leggi `maxBendError` in gradi, `maxEdgeError` e `maxPenetration` nelle voci di `stats.fibers` con campo `chain`. La diagnostica iniziale del rig studia la posa cinematica. La dinamica dipende dalla durata e dalle forze del video.

## Verificare un incrocio fra fasci

Per verificare se i due fasci fisici iniziali passano abbastanza lontano l'uno dall'altro, aggiungi `"fiberCheck":{"pair":[0,1],"ticks":120}` alla richiesta di `motion_rig`. Gli indici di `pair` si riferiscono a `fibers`, partono da zero e devono indicare due fasci distinti con `physics`. Scegli un intervallo da 1 a 720 passi a 120 Hz, cioè fino a 6 s. Senza questa opzione il controllo si salta.

Leggi `diagnostics.fiberCheck` prima di riutilizzare lo shot. Per ogni coppia di segmenti il controllo sottrae alla distanza minima fra le linee centrali la somma dei due `physics.radius`. Le misure sono in unità locali. `clearance` riporta il minimo osservato e `lowerBound` un limite inferiore prudente. `closest.seconds` e `closest.segments` individuano l'istante e i due segmenti, da zero, della misura più stretta. Se `tickClearance` è positivo e `clearance` negativo, i fasci si sovrappongono fra due passi.

- `clear` indica separazione, `touch` contatto entro la tolleranza di 0,000001 unità, `overlap` compenetrazione osservata. In caso di incrocio indesiderato, sposta le ancore in profondità e riprova con un nuovo nome. Un perno condiviso può creare una sovrapposizione intenzionale.
- `uncertain` richiede un controllo della zona critica. `limited:true` segnala che si è raggiunto il limite di 24 suddivisioni in profondità o di 500.000 valutazioni aggiuntive fra segmenti. Considera l'intervallo fra `lowerBound` e `clearance`.

La prova usa il simulatore a progresso lineare da 0 a 1, con segnali musicali spenti. Fra due passi interpola linearmente i nodi. La posa con ancore corrette fra i passi, gli impulsi, la curvatura dovuta alla musica e i singoli fili del fascio possono differire nel film. Il controllo segnala il problema e lascia invariata la dinamica. Con i contatti attivi `maxPenetration` include anche la profondità residua fra capsule.

## Verifiche e limiti

La cinematica inversa costruisce triangoli nel piano dato da origine, bersaglio e polo. A ogni passo sceglie una distanza compatibile con le lunghezze rimanenti. Un bersaglio libero fuori portata si ferma sul limite raggiungibile. Un contatto irraggiungibile genera un errore. Allinea il polo fuori dall’asse del braccio per evitare inversioni. Il sistema controlla la posizione delle punte. Non impone limiti anatomici, orientamento della presa o collisioni fra solidi.

`diagnostics` misura 121 istanti equidistanti, le chiavi e i bordi dei contatti, con cassa a zero e al massimo. Controlla `maxLengthError`, `maxTargetError`, `maxContactError`, `singular`, `collapsed` e `warnings`. È una verifica per campioni. Il motore verifica la raggiungibilità del contatto anche alla posa richiesta durante il render. L’otturatore interpola due pose e la GPU usa float32. Effetti successivi come `scatter`, `wave` e `texture` possono spostare i singoli punti. Lasciali a zero quando controlli il contatto.

Se usi `physics`, confronta `diagnostics.physics[].maxChord` con `restLength` per stimare l’allungamento necessario nelle pose campionate. Nel renderer, `video.pixels(t, stats)` con `stats={}` restituisce le misure del fotogramma in `stats.fibers`. Controlla la lunghezza effettiva `length`, lo scarto massimo per segmento `maxEdgeError`, la penetrazione massima `maxPenetration` e l’eccesso di distanza fra i perni `overreach`. Sono misure della linea centrale in unità del modello.

Il limite di 32 posizioni nella tabella delle trasformazioni comprende una posizione per giunto, una per segmento a potenza fissa, due per segmento a potenza animata e due per fascio. Per ogni fascio simulato aggiungi un posto ogni quattro nodi interni o frazione. Con 14 segmenti ci sono 13 nodi interni e servono quattro posti aggiuntivi. Le radici condivise usano il giunto esistente. Per garantire il campionamento servono almeno 12 punti per solido e 8 per filo. Per anteprime ridotte controlla che i dettagli sottili restino visibili.

Puoi cambiare i bersagli, il tempo delle prese e le spinte nello `shot.set.motion` salvato. Mantieni `bind` intatto perché registra la posa in cui sono stati campionati i punti. Per cambiare numero e ordine delle articolazioni, trama, colore o avvolgimento dei fili genera un nuovo RVP. Per animazioni GLB già esistenti usa [rig_pair](rig.md).

Esegui `node tests/regia/test-motion-rig.js` per verificare lunghezze, prese mobili, precisione dei capi, persistenza, limiti e render GPU. La prova fisica include 36 secondi, 90 colpi, salti temporali, confronto fra fotogrammi e misure dei vincoli. Con `VISION_RIG_CPU_ONLY=1` il test salta il render.
