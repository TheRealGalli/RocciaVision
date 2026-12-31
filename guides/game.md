# Vision · Simulazione e particelle interattive

Modulo sperimentale indipendente in `engine/game`. Usa le righe native RVP, i perni di `set.motion`, la funzione GPU di frattura e gli eventi di Vision. I file e le interfacce di regia restano invariati. Il modulo non richiede un altro motore, non registra strumenti MCP e non genera asset.

## Prova interattiva senza progetto

Dalla radice di Vision basta un comando.

```sh
/opt/homebrew/bin/node engine/game/probe.js
```

Su Mac, in un terminale interattivo, si apre Chrome. In altri ambienti aprire in Chrome l'indirizzo locale stampato dal processo. La stanza viene generata in memoria e serve soltanto a verificare il motore. Fare clic per catturare il mouse e tenere premuto W per attraversare il varco. Il bersaglio si trova in asse. Rilasciare W dopo il varco e fare un secondo clic. I giunti si aprono e le particelle si separano. Quattro colpi sul nucleo esauriscono il bersaglio. Esc mette in pausa, ricaricare la pagina ripristina lo stato iniziale e Ctrl+C chiude l'host.

La prova accetta da subito i comandi live descritti più avanti. Provare `{"op":"state","ids":["threshold"]}`. La parete ha un'apertura di 4,6 m. Prima di attraversarla si può restringerla a 50 cm con `{"op":"edit","expectedVersion":0,"changes":[{"id":"threshold","set":{"opening":{"width":0.5}}}]}` e riportarla alla larghezza iniziale con la revisione successiva. Le fasce luminose, i pannelli laterali e i basamenti seguono il varco. Se si scavalca il parapetto e si cade sotto la piattaforma, il motore riporta il giocatore al punto sicuro senza ripristinare il bersaglio. Per conservare le modifiche a ogni ricarica della pagina finché l'host è aperto, usare `checkpoint` come descritto più avanti.

## Verifiche locali

Per verificare in memoria il passaggio dalla stanza all'esterno eseguire `node --test tests/game/replay.test.js tests/game/input-rate.test.js`. Il primo test ripete la stessa sequenza a 30, 60, 120 e 144 fotogrammi simulati al secondo. Restringe il varco, rifiuta una misura invalida, confronta l'arresto con l'anteprima, annulla la modifica e verifica che si possa passare e colpire il bersaglio inquadrato. Controlla anche la continuità dei dati di frattura inviati al disegno durante una raffica. Le frequenze sono cadenze di prova e non misure di prestazione della GPU.

Dalla radice di Vision, su Apple Silicon con Node arm64 e le dipendenze già presenti, eseguire un comando per volta.

```sh
export PATH="/opt/homebrew/bin:$PATH"
node --test --test-concurrency=1 tests/game/*.test.js
node tests/game/draw.test.js --gpu
node tests/game/lamp-gpu.test.js --gpu
node tests/game/contact-gpu.test.js --gpu
node tests/game/pose-gpu.test.js --gpu
node --expose-gc tests/bench/bench-poses.js --memory
node --expose-gc tests/bench/bench-stride.js --memory
node --expose-gc tests/bench/bench-capture.js --memory
node --expose-gc tests/bench/bench-history.js --dense --memory
node --expose-gc tests/bench/bench-pick.js --memory
node --expose-gc tests/bench/bench-pick-actors.js --memory --limit
node tests/bench/bench-checkpoint.js
node tests/bench/bench-surfaces.js
node --expose-gc tests/bench/bench-edits.js
node tests/bench/bench-gpu.js projects/NOME/assets/MODELLO.rvp 1280 720 250000
node tests/bench/bench-world.js projects/NOME/assets/MODELLO.rvp 16 250000 720
node scripts/check-package.js
```

Sostituire NOME e MODELLO con un progetto e un RVP già presenti. Il banco bench-world usa un frammento di un massimo di 32.768 punti condiviso fra le istanze. Prova fisica, visuale, decisioni, colpi, parti mobili, eventi temporali e rendering con attesa del completamento GPU. Misura il tempo di 300 fotogrammi dopo 60 di riscaldamento. La prova richiede un modello con un punto iniziale rappresentativo e impatti effettivi. Le colonne p50, p95 e p99 indicano i tempi in millisecondi entro cui terminano rispettivamente il 50%, il 95% e il 99% dei campioni. Controllare anche il massimo e quanti superano 16,67 ms. Nessun dato sul ritardo del monitor o sulla riproduzione audio.

## Aprire una sessione

Con una configurazione JSON in una sottocartella del proprio progetto si può eseguire `node engine/game/host.js NOME game/config.json`. Aprire in Chrome l'indirizzo locale stampato dal processo. Il server è limitato a questo computer. Chiudere con Ctrl+C. Evitare URL pubblici, dati personali e percorsi privati nei campi di gioco. Le sorgenti vengono risolte all'avvio. Il browser riceve le righe decodificate tramite chiavi logiche. Non vengono servite cartelle del progetto.

Il clic attiva la simulazione. In 3D il primo clic cattura il mouse. WASD o frecce muovono, spazio salta, Shift scatta, Ctrl o C abbassano il corpo, il tasto sinistro spara e R ricarica. Esc o la perdita del focus interrompono i comandi. In 2D la mira segue la posizione del cursore rispetto al giocatore. I comandi sono rimappabili tramite `input.bindings`. Il gamepad usa la mappatura standard del browser. Un corpo senza pavimento cade per gravità.

La sessione conserva per un passo anche un tocco breve di direzione o di accovacciamento. Se si inverte subito la marcia prevale il tasto ancora premuto sullo stesso asse. In un host personalizzato richiamare `input.sample(dt, out)` a ogni passo fisico e `input.captureButtons()` nei fotogrammi attivi senza passi. Quest'ultima chiamata legge i pulsanti del gamepad senza ruotare la visuale. Pressioni multiple della stessa azione prima del passo si fondono. Un tocco del gamepad interamente fra due letture può sfuggire al browser.

È possibile usare le API direttamente da un altro progetto locale. Lo schema minimo per un test di simulazione in memoria è il seguente.

```js
import {createWorld} from './engine/game/world.js'
const w = createWorld({dimension:3,clock:{hz:120}})
w.advance(1/60, (dt,tick) => ({x:0,z:1,yaw:0,pitch:0,jump:tick===1}))
w.frame()
console.log(w.clock.tick,w.player.center,w.camera.position)
```

Per integrare il browser si usa `createSession(canvas, config, load, {onFrame,onError})` da `session.js`. Qui `config.models` è la lista delle chiavi e `load(key)` restituisce una Float32Array, anche tramite Promise. A fine uso chiamare `session.destroy()`. Un programma Node può usare `serveGame(base,config)` da `host.js` e poi `await host.close()`. Questo percorso accetta invece la tabella delle sorgenti descritta sotto.

## Configurazione

| Proprietà | Significato |
|---|---|
| dimension | 3 per prospettiva in prima persona, 2 per simulazione XY con camera ortografica. Metri, secondi e radianti. Y in alto, sguardo iniziale −Z, yaw positivo verso +X e pitch positivo in alto. In XY i corpi devono avere la stessa Z e le scatole attraversare quel piano. |
| models | Dizionario di chiavi. Ogni valore ha source e count facoltativo. Sono ammesse una risorsa assets/nome.rvp o una ricetta nativa inline strokes o parametric. Consultare [particelle](particles.md). Il caricatore riconosce RVP1 e RVP2, verifica il file completo e condivide i prefissi in RAM durante la preparazione. |
| boxes | Solidi statici invisibili con min, max XYZ e id intero facoltativo. Dare spessore a ogni asse. Le superfici disegnate sono indipendenti dai contatti. |
| historyDepth | Numero massimo di modifiche metriche conservate in memoria per sessione, da 1 a 16. Il valore predefinito è 1. La stanza tecnica usa 8. |
| instances | Elementi visivi statici. Usano key, position XYZ, scale in metri per unità RVP, yaw, pitch, roll, tint RGB da 0 a 1 e size in pixel. Valore di scale predefinito 1 per elementi statici. |
| player e actors | Player è un singolo corpo con ID 0. Actors è una lista numerata da 1. Position è il centro dei piedi. La nuvola indicata da key è centrata a metà altezza. Scale predefinita 1/900. In prima persona il corpo del giocatore è nascosto. Health è la vita, radius è il raggio di base in metri. |
| motor | Dentro ogni corpo. Regola velocità, gravità, altezza, raggio, accelerazione, frenata, controllo in aria, gradino, salti in aria, tolleranza dopo il bordo, anticipo del salto, scatto e scivolata. Vedere i valori in movement.js. |
| ai | Facoltativa per ogni agente. Stili pressure, orbit, kite. La mira può anticipare il moto. Reaction, telegraph, burst, recovery sono durate in secondi. I percorsi locali aggirano ostacoli sullo stesso piano e seguono le scale metriche fra pianerottoli. |
| weapon e shot | Interval e reload in secondi, magazine in colpi, automatic booleano. Speed 0 per colpo istantaneo, altrimenti metri al secondo. Range e radius in metri, damage in punti vita. Il contenitore combat.capacity limita i proiettili attivi. Per visualizzarli fornire projectile con key, scale e size a livello principale. |
| motion e poses | Per ogni corpo, motion è la lista numerica set.motion di Vision, con pivot e shift nelle coordinate native, rotazioni XYZ in gradi, firstPart e lastPart inclusivi. Poses modula questi giunti in base allo stato. |
| parts o fitParts | Parti colpibili. ID della parte RVP in id, centro di riposo in anchor e radius in unità native, multiplier e health opzionali. Con fitParts il server adatta le sfere ai punti prima della riduzione di dettaglio. Per le quote nominali dichiarare cylinder o box con anchor esplicita. Specificare solo le parti desiderate. Se esistono parti, sostituiscono il bersaglio sferico di base. Lasciare un nucleo senza health di parte o garantire sufficiente vita totale. |
| fracture | Per corpo. Radius, impulse, gravity, floor e cell in unità native e secondi. Burn fra 0 e 1. Duration predefinita 0,55 s. Di norma la frattura visiva più recente sostituisce la precedente. Con partFractures si distinguono fino a otto parti. Una parte distrutta diventa subito non colpibile, poi scompare dopo 0,28 s. |
| poseInterpolation | Attiva l’interpolazione visiva di orientamento, giunti e proiettili in XY e in 3D. Valore iniziale false. La prova tecnica la attiva esplicitamente. |
| camera e comfort | Fov verticale in radianti. OrthoHeight in metri in 2D. Intensity, shake, bob, roll e fov dentro comfort regolano la risposta della visuale da 0 a 1. Intensity 0 disattiva le oscillazioni. |
| budget e maxPixels | Min e max sono limiti di punti per fotogramma, target la frequenza desiderata. Predefiniti 32.000, 250.000 e 60. MaxPixels predefinito 921.600. La coda ammette due invii pendenti. Debug true mostra il passo della simulazione e i salti di disegno. |

I nomi delle proprietà JSON iniziano con la minuscola, per esempio `maxSpeed`, `health`, `ai.style`, `camera.fov` e `comfort.intensity`.

## Dalle geometrie di Vision al ritmo di gioco

### Riutilizzare una ripresa di particle_video

La chat può chiedere di usare la linguetta di una ripresa come parte mobile nella simulazione. Si usa lo stesso indice RVP per seguirne la punta, misurarla e far partire un colpo. L'esempio presuppone che il progetto disponga già di `assets/gauge.rvp`. Il file sorgente `riprese.json` contiene la normale ricetta Vision.

```json
{
  "video":{"duration":1,"fps":30,"size":[320,320]},
  "shots":[{
    "source":"assets/gauge.rvp","count":32768,
    "macro":{"metresPerUnit":0.00002,"widthMetres":0.006,"distanceMetres":0.01,"index":7,"part":2},
    "set":{"motion":[{"firstPart":2,"pivot":[480,0,25],"rotate":[0,0,"60*p"]}]}
  }]
}
```

In una configurazione Game dello stesso progetto basta indicare il file e la ripresa. L'indice 0 seleziona la prima. La scala e il punto di osservazione vengono da `macro`. Il corpo è appoggiato al pavimento, il centro dell'anello è a 11 mm di altezza e la camera osserva il pezzo nel suo insieme.

```json
{
  "models":{"ring":{"shot":{"file":"riprese.json","index":0}}},
  "actors":[{"key":"ring","position":[0,0,-0.045],"size":3.2,
    "motor":{"height":0.022,"radius":0.0101},
    "fitParts":[
      {"id":1,"anchor":[0,0,0],"cylinder":{"axis":[0,0,1],"innerRadius":470,"radius":500,"halfHeight":25}},
      {"id":2,"anchor":[370,0,30],"box":{"halfSize":[110,9,5]}}]}],
  "boxes":[{"min":[-1,-1,-1],"max":[1,0,1]}],
  "player":{"motor":{"height":0.0125,"radius":0.004}},
  "camera":{"near":0.002,"far":2,"fov":0.62},
  "poseInterpolation":true
}
```

Avviare `node engine/game/host.js NOME game/config.json --live`. Il percorso della ricetta è relativo alla radice del progetto. In alternativa `models.ring.shot` accetta direttamente un oggetto della lista `shots`. Per una ripresa senza `macro` fornire `metresPerUnit` accanto a `shot`. Il caricamento rifiuta scale discordanti. In Node `await prepareGame(base, config)` da `engine/game/host.js` restituisce `{config,clouds}` per le prove con `createWorld`. Le curve numeriche e la nuvola sono condivise per chiave, mentre ciascun attore conserva la propria posa e le proprie collisioni.

Su una pagina collegata, inviare una riga di comando per volta. La prima interroga il punto scelto dalla regia e i due testimoni del perno. La seconda controlla direttamente il punto 7.

```jsonl
{"op":"state","markers":[{"actor":1},{"actor":1,"index":0,"part":1},{"actor":1,"index":3,"part":2}]}
{"op":"state","markers":[{"actor":1,"index":7,"part":2}],"muzzles":true}
```

- Si possono leggere da 1 a 32 punti per chiamata. `actor:0` indica il giocatore. `local` contiene le coordinate articolate nelle unità del modello e `point` le coordinate mondiali in metri, misurate al passo fisico `tick`. `active` segnala se il corpo e la parte sono ancora attivi. Una parte staccata conserva il riferimento teorico, senza seguire i singoli frammenti. La lettura non dipende dal numero di particelle disegnate. Per la posa visiva interpolata usare `pick` o `locate` sui volumi.
- `actor.shot.muzzle` può usare `{"part":2,"index":7}` al posto delle coordinate `anchor`. La parte deve essere registrata sul corpo. La punta segue il giunto prima del rinculo. In XY l'origine fisica è proiettata sul piano del tiratore. Un indice fuori dal prefisso caricato o una parte diversa causano un errore. Sostituire il file con uno che riordina punti della stessa parte può cambiare il riferimento senza cambiare l'ID.
- Le formule accettano `t` locale, `T` uguale a `shot.from + t`, `p` da 0 a 1, `beat`, `bar` e i segnali standard del modulo rhythm. Il tempo della simulazione parte dall'ingresso della ripresa. Si usa il successivo `from` o `video.duration`, in secondi. Se manca il termine o si passa lo shot direttamente, impostare `duration` accanto a `shot` per le formule. Con `"at":0.23` si congela la posa esatta a 230 ms dall'ingresso, anche fra due passi. Senza `at` la curva avanza al ritmo fisico e poi resta sulla posa finale. Un file usa `video.music` per le formule, lo shot diretto usa `config.music`. Il ritmo degli altri comportamenti di gioco resta indipendente. Nessun audio viene riprodotto.
- Il caricatore legge da uno a otto file JSON di riprese per configurazione. Il modello usa il prefisso nativo di 262.144 punti se manca `count`, limitato alla lunghezza reale. La regia accetta da 100 a un milione di punti espliciti. La memoria RVP della pagina resta limitata a 48 MiB. Per le formule il limite aggregato è di 262.144 valori scalari, con riuso delle espressioni identiche nello stesso modello. La durata massima per ripresa è 900 s. La verifica di tutte le pose precede l'apertura della pagina. Il browser riceve numeri e nomi logici.
- Il trasferimento riguarda la geometria e gli array di giunti rigidi con perni costanti, rotazioni XYZ in gradi, spostamenti e scale positive. Le rotazioni interpolate seguono l'arco breve. Si possono aggiungere pose Game dopo il movimento importato. Sono esclusi i perni variabili, la velocità integrata, `walk`, `rig`, morph, più livelli, cue, curve e binding esterni, variabili di film e rallentamenti. L'eventuale `set.size` deve essere 900, `spin` e `dust` zero. Camera, materiali, effetti della materia, otturatore e montaggio restano propri della regia. I segnali sono letti sul passo di gioco, senza massimi d'esposizione. Vicino a un impulso o fra due passi le pose possono differire. Il confronto metrico va fatto sui punti RVP, non sull'ingombro dei dischi o delle sfere di contatto.

Per verificare in isolamento eseguire `node --test --test-concurrency=1 tests/game/vision*.test.js`. Le prove usano solo dati sintetici e richiedono Node, senza avviare la GPU.

### Collisioni di precisione sulle parti

Esempio di richiesta in chat. «Nella prima ripresa usa le quote nominali dell’anello. Verifica che il raggio passi a 9,39 mm dal centro sul lato sinistro e colpisca a 9,41 mm. Prova anche una sonda di raggio 0,1 mm a 9,31 mm. Continua a seguire la linguetta durante la rotazione.»

Con la configurazione precedente inviare questa riga al canale locale. Tutte le coordinate di `trace` e il raggio della sonda sono in metri.

```json
{"op":"trace","rays":[{"from":[-0.00939,0.011,0],"to":[-0.00939,0.011,-0.08],"ignore":0},{"from":[-0.00941,0.011,0],"to":[-0.00941,0.011,-0.08],"ignore":0},{"from":[-0.00931,0.011,0],"to":[-0.00931,0.011,-0.08],"ignore":0,"radius":0.0001}]}
```

Si ottengono un passaggio libero e due contatti con l’attore 1, parte 1. Il secondo raggio percorre 44,5 mm fino alla faccia anteriore. La sonda tocca il bordo interno, con normale obliqua. Per un tiro dello stesso spessore impostare `shot.radius` a 0,0001. Il motore avanza il centro fino a `position`, restituisce il punto di contatto in `point` e applica il danno una volta alla parte. Se la sonda parte già sovrapposta, la distanza è zero e il punto di risposta può essere interno al materiale.

- Ogni ID in `parts` o `fitParts` può avere una sola forma. Con `fitParts` il caricatore verifica che l’ID esista nel prefisso RVP. Per una forma nominale fornire sempre `anchor`, il centro a riposo, e tutte le quote nelle unità locali del modello. Servono le dimensioni di progetto. Una nuvola sparsa o compressa può discostarsi dal solido dichiarato. Per le altre parti restano disponibili le sfere adattate. Per ripetere l’esempio con il metodo precedente impostare `"fitParts":[{"id":1,"sphereCount":64},{"id":2,"sphereCount":12}]`.
- `cylinder` ha `radius` esterno e `halfHeight` positivi. `innerRadius` vale zero per un cilindro pieno e deve essere minore del raggio esterno. `axis` è la direzione locale dell’asse, predefinita [0,0,1]. Le due basi sono chiuse salvo il foro passante. La trasformazione può scalare separatamente altezza e sezione circolare. Una sezione ellittica o una deformazione di taglio produce un errore.
- `box.halfSize` contiene le tre semidimensioni positive sugli assi XYZ locali. La scatola segue l’orientamento della parte e ammette scale diverse sui tre assi purché rimangano ortogonali. Usare rotazioni rigide e scale uniformi nei giunti composti per evitare deformazioni durante le pose dinamiche.
- `trace`, colpi istantanei e proiettili condividono la decisione di contatto. Per una sonda sferica si considerano anche gli spigoli e i bordi circolari. Per impostazione predefinita un proiettile in volo usa la traslazione lineare del centro durante la frazione di passo percorsa. Orientamento e dimensioni sono quelli di fine passo. Per rotazioni veloci usare `continuous:true` sui solidi rigidi e verificare con `clock.hz` più elevata, fino a 240 Hz. I contatti di locomozione e `walk` continuano a usare i volumi del motore di movimento.
- `pick` usa il solido nella posa presentata. In prospettiva un raggio che passa dalla faccia anteriore può colpire la parete del foro più indietro. `locate` usa il centro geometrico, che può cadere nel vuoto. Per compatibilità entrambe le letture indicano il volume singolo con `sphere:0`. Il colpo fisico su una forma nominale omette `sphere`. Con `{"op":"state","hits":true}`, `lastHit.local` dà il punto riportato nella posa di riposo per la frattura. `local` dei marcatori descrive invece la posa articolata.
- Con `ai.aimParts` attivo gli osservatori provano quattro punti sulla parete di un cilindro cavo. In questo caso `aimSphere` indica il campione di mira da 0 a 3. La forma di collisione resta continua. Una fessura visibile soltanto tra due campioni può sfuggire all’IA.

Per le verifiche isolate usare `node --test --test-concurrency=1 tests/game/cylinder*.test.js tests/game/oriented-box.test.js tests/game/precision.test.js`.

### Riconoscimento automatico delle parti

Per chiedere alla chat di riconoscere anello e linguetta della prima ripresa, sostituire `fitParts` sull’attore del precedente esempio con le due opzioni seguenti.

```json
{"recognizeParts":{"ids":[1,2]},"continuous":true}
```

L’host usa il riconoscitore di regia sul file RVP completo e verifica che gli ID scelti siano anche nel prefisso caricato. Occorre la scala dell’attore, esplicita o ricavata dalla ripresa. La stima viene condivisa fra istanze con le stesse opzioni, sorgente e scala. In Node `prepareGame` espone i rapporti in `recognition`. La pagina riceve i solidi risolti. Se un ID manca o resta incerto, l’avvio si ferma. Verificare le quote e indicare `fitParts` manuali se necessario. Usare una sola fra `parts`, `fitParts` e `recognizeParts`.

- La selezione accetta da 1 a 8 ID. `maxError` è il limite sul residuo nelle unità locali. Usare `orthogonalGrid:1` solo se il disegno originale è su una griglia ortogonale di passo 1 nelle unità del modello. Una piccola quantizzazione può cambiare l’ordine di due eventi radenti. Il riconoscimento non determina i perni o la presenza di cavità invisibili.
- Una scatola già orientata nella nuvola può includere `box.axes`, tre vettori XYZ unitari, ortogonali e destrorsi nell’ordine delle semidimensioni. La tolleranza di ingresso è 0,000001. Questi assi vengono poi trasformati dai giunti e dall’attore.

### Primo contatto lungo un arco

Esempio per la chat. «Nella ripresa fai ruotare il braccio di 60 gradi in un passo. Lascia ferma una sonda alla metà dell’arco e misura quando la parete la raggiunge.» In Node avanzare prima di un passo con `w.advance(w.clock.dt)` e interrogare `w.sweep(rays)`. Sul canale live la misura riguarda soltanto l’ultimo passo completato al momento della lettura.

```json
{"op":"sweep","rays":[{"from":[0.0061358984,0.009,-0.0444],"to":[0.0061358984,0.009,-0.0444],"radius":0.00003,"ignore":0}]}
```

- Da 1 a 64 segmenti in metri, anche con estremi coincidenti. `fraction` è la frazione di passo percorsa dalla sonda e `time` il tempo in secondi entro quel passo. Per un contatto al passo positivo `tick`, il tempo dall’avvio è `(tick-1)*dt+time`. Un esito `clear` termina alla frazione 1. Un contatto con sonda ferma ha distanza percorsa zero anche se avviene a metà passo. Le letture usano i corpi ancora attivi. Per parti distrutte durante il passo leggere l’evento di impatto.
- Con `continuous:true` sull’attore, `sweep` e i colpi con `speed>0` seguono i solidi nominali nel tempo. Si rispettano il ritardo, la gittata e il primo contatto con una copertura. `trace` e i colpi istantanei interrogano la posa corrente. Per i solidi nominali `local` e `localNormal` restituiscono punto e normale nella posa di riposo. `point` e `normal` restano nel mondo.
- La traslazione è lineare. La rotazione di ogni giunto percorre l’arco breve fra le pose fisiche confermate. La gerarchia conserva i perni eccentrici. Il calcolo include nella ricerca anche l’ingombro intermedio. Nel riferimento della parte, il limite sull’accelerazione della sonda consente di scartare intervalli interi e restringere il primo contatto fino a una tolleranza spaziale. Il disegno interpolato può essere disattivato indipendentemente.
- Occorrono scale dei giunti uniformi e costanti. Evitare rotazioni di 180° o più per passo, inversioni nascoste tra due campioni e traslazioni impulsive. Se le pose estreme coincidono, il motore non può ricostruire un giro intero. Aumentare `clock.hz` entro il limite di 240 Hz o fornire pose più ravvicinate. Le parti sferiche adattate mantengono il proprio calcolo lineare.
- Le interrogazioni condividono l’indice spaziale fino al passo successivo o alla modifica della mappa. Per interventi diretti sugli array fisici in Node chiamare `w.invalidateContacts()` dopo la mutazione. Le normali operazioni della chat lo fanno automaticamente.

### Montare un perno e limitare una cerniera

Esempio completo per simulazione CPU senza disegno. Le lunghezze locali sono in millimetri. Il gioco richiesto alla battuta è in metri. Il perno e la sede sono fissi sullo stesso attore, il braccio ha un giunto proprio. Un comando di 120° incontrerebbe la battuta a metà corsa anche se la posizione a 120° è libera.

```json
{
  "clock":{"hz":120},
  "boxes":[{"min":[-1,-1,-2],"max":[1,0,1]}],
  "actors":[{
    "position":[0,0,-1],"scale":0.001,"continuous":true,
    "parts":[
      {"id":1,"anchor":[0,0,0],"cylinder":{"radius":2,"halfHeight":4}},
      {"id":2,"anchor":[0,0,0],"cylinder":{"innerRadius":2.05,"radius":3,"halfHeight":3}},
      {"id":3,"anchor":[15,0,0],"box":{"halfSize":[12,1,1]}},
      {"id":4,"anchor":[10,17.32050807569,0],"cylinder":{"radius":1,"halfHeight":1}}
    ],
    "motion":[{"firstPart":3,"name":"arm","pivot":[0,0,0]}],
    "poses":[{"driver":"cycle","period":0.016666666666666666,"pose":{"arm":{"rotate":[0,0,120]}}}],
    "hinge":{"pin":1,"seat":2,"arm":3,"stops":[4],"minDegrees":0,"maxDegrees":150,"gapMetres":0.00005}
  }]
}
```

Dopo un passo, inviare la richiesta seguente o usare `w.mechanics(fits)` in Node. Si può anche controllare il solo incastro fra due attori diversi, senza dichiarare una cerniera.

```json
{"op":"mechanics","fits":[{"pin":{"actor":1,"part":1},"seat":{"actor":1,"part":2}}]}
```

- Fino a 32 coppie. Per ogni incastro si misurano il gioco radiale e diametrale nominali, il disassamento `offset`, il gioco residuo `clearance` e la sovrapposizione assiale `overlap`, in metri. `fits` richiede sovrapposizione positiva e gioco residuo non negativo. Gli assi devono essere paralleli o antiparalleli. Una richiesta invalida lascia inalterata la scena.
- `hinges` descrive fino a 64 cerniere attive e `hingeCount` dà il totale. Nell’esempio il gioco radiale è 0,05 mm e il braccio si ferma a circa 54,1168°. Si leggono angolo richiesto ed effettivo, ID della battuta, arresto e distanza minima. Un piccolo margine conserva il gioco durante la conversione delle matrici a 32 bit.
- Si tratta di un vincolo cinematico planare. Il perno deve seguire un asse locale X, Y o Z, il braccio è una scatola con una direzione parallela al perno. Il giunto radice del braccio può solo ruotare attorno a quell’asse. Usare da 1 a 16 battute cilindriche fisse, parallele e sovrapposte assialmente al braccio. I componenti devono essere permanenti. L’angolo iniziale zero deve essere libero. L’intervallo deve includere zero e coprire al massimo 180°. La cerniera abilita la modalità continua salvo rinuncia esplicita.
- Il limite meccanico viene calcolato prima della simulazione e vincola l’angolo prima di comporre le matrici. La traiettoria del passo congiunge le pose effettive già vincolate. Non vengono calcolati impulsi di reazione, attrito o rimbalzo. Per eventuali altri ostacoli occorre una verifica separata.

### Preparare le parti e i segnali

Leggere gli ID con `node visions.js inspect NOME assets/MODELLO.rvp`. Una stessa key può apparire in molte istanze. Sul dispositivo viene caricata una volta per chiave. Scegliere count sufficiente a includere le parti piccole. Il limite dei punti disegnati non cambia le sfere di collisione. La sfera unica predefinita può includere il foro centrale di un anello. Per un volume cavo generico si possono adattare più sfere sotto lo stesso ID. Per un foro cilindrico di diametro noto usare la geometria nominale descritta sopra. La posizione dei centri segue le matrici dei giunti. Il test durante il passo interpola linearmente fra gli estremi e usa il maggiore dei due raggi. Suddividere i movimenti molto rapidi.

Un agente può annunciare la scarica aprendo una parte. Il frammento di configurazione seguente presuppone che il modello collegato abbia la parte 7. Il perno si sceglie sul modello reale.

```json
{
  "motion":[{"name":"leva","firstPart":7,"lastPart":7,"pivot":[0,0,0]}],
  "poses":[{"signal":"charge","pose":{"leva":{"rotate":[0,0,35]}}}],
  "ai":{"style":"orbit","telegraph":0.25,"sync":{"channel":"kick","window":0.6,"division":2}}
}
```

Con `music.timing` passare un oggetto Vision con hits, signals e sections, oppure il nome di un JSON locale sotto assets tramite il server. Sono supportati anche music.start, bpm e offset. Il sistema sceglie il primo attacco utile dopo il preavviso, altrimenti la prossima suddivisione della griglia. Un ostacolo può annullare il piano. Cadenza dell'arma, mira e ricarica rimangono vincolanti. In alternativa `fireOn` limita il grilletto ai soli passi che contengono l'evento indicato o una pulsazione con beat. Non combinare le due opzioni. Un canale assente non inventa eventi.

Una posa può usare charge, speed, fire o un segnale della mappa. Gain e bias trasformano il peso prima del limite 0–1. Additive true sovrappone al movimento base. I tempi del gioco avanzano sulla simulazione. Il modulo rhythm può seguire un lettore esterno con follow, senza leggere o riprodurre musica. La pagina locale è muta.

### Legare il gesto ai metri percorsi

Per animare due gruppi di particelle in opposizione di fase, aggiungere questo frammento al corpo che li contiene. Le parti 1 e 2 sono ID della nuvola. Scegliere i perni locali su quella nuvola. Con un ciclo di due metri, a un metro di distanza il primo gruppo ha completato la rotazione e il secondo è a riposo. A due metri le posizioni si invertono.

```json
{
  "strideFade":0.1,
  "motion":[
    {"name":"sinistra","firstPart":1,"lastPart":1},
    {"name":"destra","firstPart":2,"lastPart":2}
  ],
  "poses":[
    {"driver":"stride","length":2,"pose":{"sinistra":{"rotate":[32,0,0]}}},
    {"driver":"stride","length":2,"phase":0.5,"pose":{"destra":{"rotate":[32,0,0]}}},
    {"driver":"land","duration":0.18,"additive":true,"pose":{"sinistra":{"shift":[0,15,0]},"destra":{"shift":[0,15,0]}}},
    {"driver":"shot","duration":0.12,"additive":true,"pose":{"destra":{"rotate":[-15,0,0]}}}
  ]
}
```

- Ogni corpo con almeno uno strato `stride` somma le distanze fra le posizioni dei piedi a inizio e fine passo, dopo la risoluzione dei contatti. In XY conta lo spostamento assoluto in X, in 3D la lunghezza sul piano XZ. Anche arretrando la fase avanza. Contro un muro avanza solo la componente tangenziale. Sui gradini si esclude il dislivello. Nessun calcolo di cinematica inversa vincola la punta a un punto del suolo.
- `length` è la distanza positiva in metri per un giro completo. `phase` è l'anticipo da 0 a 1 giro. L'ampiezza sale e scende con una curva cubica. `strideFade` è il tempo in secondi per la variazione completa, predefinito 0,1. Con zero la risposta è immediata. A riposo il peso torna a zero e la fase resta in memoria. `gain` e `bias` si applicano dopo il calcolo del peso.
- Salto, volo, passo di atterraggio, scatto e scivolata sospendono il conteggio. Le correzioni di posizione alla partenza sono escluse. Il recupero dopo la caduta azzera distanza e ampiezza. Per geometrie che devono continuare a muoversi anche da ferme usare `cycle` con `period` in secondi.
- `jump`, `land`, `dash` e `shot` portano il peso a 1 al passo dell'evento effettivo e rientrano a 0 nella durata positiva `duration` in secondi. Una nuova attivazione riavvia la curva. Lo scatto risponde solo all'inizio. Per il tiro conta almeno un colpo accettato nel passo, compresi quelli sincronizzati al ritmo. Il pulsante tenuto durante una ricarica o con il limite di proiettili raggiunto non basta. I segnali precedenti, incluso `signal:"fire"`, restano disponibili.
- In una sessione live, `{"op":"state","stride":true}` restituisce `stride.distance` e `stride.amount` per il giocatore e per ciascuno dei primi 64 attori. Un corpo senza questa animazione restituisce `null`. La lettura fotografa il passo fisico corrente. Il fotogramma può essere interpolato.
- `node --expose-gc tests/bench/bench-stride.js --memory` misura la traiettoria a riposo e confronta due passi più una presentazione CPU, alternando l'ordine dei due comandi su percorsi identici. Verifica le matrici e ripete 10.000 passi con 32 corpi. La prova browser `bench-stair-guide.js --browser` combina i giunti con scala, arresto, riapertura, ombre e attacchi sincronizzati.

### Campionare il movimento fra due passi

Con `"poseInterpolation":true` nella configurazione principale, i punti della nuvola, le ombre di contatto degli attori e i limiti usati per la visibilità seguono la stessa posa visuale. L'opzione si può usare con le configurazioni esistenti di `motion`, `poses` e `projectile`. La prova interattiva senza progetto la usa sul bersaglio a sette parti.

```js
import {createWorld} from './engine/game/world.js'

const world = createWorld({...config, poseInterpolation:true})
world.advance(world.clock.dt)
const actor = world.actors[1]
world.frame(0.5)
const displayed = actor.visual.rig.point(7, [400, 0, 0])
const simulated = actor.rig.point(7, [400, 0, 0])
```

L'esempio presuppone che il primo attore abbia un giunto per l'ID 7. Le due letture sono in unità locali RVP. Per passare ai metri del mondo applicare alla prima `actor.visual.scale`, `actor.visual.yaw` e `actor.visual.position`. Per la seconda usare `actor.scale`, `actor.angle` e `actor.center`.

- `world.frame()` usa la frazione residua dell'orologio. `frame(0)` mostra la posa precedente, `frame(1)` quella dell'ultimo passo e `frame(0.5)` la posa a metà strada. Questo allineamento al centro del corpo ha un ritardo massimo di un passo rispetto allo stato simulato. La direzione della camera resta quella del controllo corrente. I colpi, la mira e i controlli `trace` usano la simulazione.
- Le rotazioni seguono l'arco breve fra due campioni locali. Il motore interpola scala e traslazione, poi applica perni e gerarchia di Vision. Per una rotazione voluta di oltre 180 gradi fra campioni, aumentare la frequenza fisica o ridurre la velocità. Se le scale combinate di padre e figlio superano i limiti numerici durante il passaggio, il disegno usa il più vicino dei due estremi validi.
- Per usare il solo modulo di animazione, `createRig(motion,{interpolate:true})` conserva le due pose valide più recenti. Dopo `rig.sample(layers)` leggere `rig.frame(alpha)`. Con `rig.snap()` si riparte dalla posa corrente senza attraversare lo spazio intermedio. I risultati sono viste in sola lettura riutilizzate alla chiamata successiva. I buffer aggiuntivi occupano 288 byte per giunto interpolato. Le istanze metriche statiche restano sul percorso ordinario.
- Con una nuvola `projectile` configurata si vede anche il tratto di un proiettile partito e terminato nello stesso passo, se il fotogramma cade nell'intervallo in cui era in volo. Il ritardo di sparo, la fine della portata e il contatto determinano l'intervallo. Lo storico copre un passo e cresce fino alla capacità di combattimento, con 80 byte per posto allocato. I raggi istantanei non creano traiettorie. L'età visiva della frattura tiene conto del tempo di contatto entro il passo. Le decisioni di danno e rottura restano legate al passo fisico.
- `node --expose-gc tests/bench/bench-poses.js --memory` confronta il centro di un punto con la sua traiettoria analitica a diverse frequenze, misura il tempo CPU per gruppi fino a 128 attori e ripete 10.000 letture su 32 attori. `node tests/game/pose-gpu.test.js --gpu` misura la posizione del punto nel fotogramma GPU e confronta in memoria due letture della stessa posa.

## Parti cave e fratture localizzate

Su un attore con un modello RVP, per esempio un nucleo con ID 0 e una corona con ID 7, si può chiedere al caricatore di suddividere la corona in sedici zone. I punti originali rimangono nello stesso ordine.

```json
{
  "key":"strumento",
  "scale":0.002,
  "fitParts":[{"id":0},{"id":7,"sphereCount":16,"health":25,"multiplier":1.5}],
  "partFractures":true
}
```

- `sphereCount` da 1 a 64 imposta un massimo per parte. A 1 si mantiene la sfera unica. Punti coincidenti possono dare meno gruppi. La suddivisione avviene una volta per ricetta prima del disegno. Con Node si può passare a `createWorld` il risultato di `resolveHitRegions(config,clouds)` da `host.js`, dove `clouds` è il risultato di `loadClouds`. La prova tecnica ha 96 sfere su 7 ID.
- Per scegliere a mano le zone usare per esempio `"parts":[{"id":7,"spheres":[{"anchor":[-120,0,0],"radius":28},{"anchor":[120,0,0],"radius":28}]}]`. Le coordinate e i raggi sono locali, prima dei giunti. Usare `spheres` oppure `sphereCount`. La scena accetta in totale 16.384 sfere delle parti composte, contando le istanze. Le parti singole mantengono il comportamento precedente.
- Ogni sfera segue la posa della propria parte. Un colpo produce un solo danno anche in una sovrapposizione. La vita, il moltiplicatore e la rottura appartengono all'ID comune. Un colpo successivo può attraversare subito una parte distrutta. Il campo `sphere` negli eventi di parti composte è un indice da zero. Per conservarlo come riferimento tra caricamenti scegliere sfere manuali, perché cambiare il campione sorgente può cambiare i gruppi automatici.
- Con `partFractures:true` la frattura parte dall'ancora della sfera colpita nella nuvola a riposo e agisce solo sull'ID interessato. L'ultimo colpo sullo stesso ID ne riavvia l'effetto. Si mantengono le otto parti più recenti. Il colpo fatale coinvolge l'intero modello. Il disegno riusa lo spazio libero del buffer dei giunti. In caso di saturazione sono prioritari giunti e parti già staccate. Leggere `gpu.partImpacts` e `gpu.droppedPartImpacts` per gli effetti caricati e quelli omessi per mancanza di spazio.
- Con `"aimParts":true` in `ai`, l'agente mira a un centro esposto e cerca di mantenerlo in vista. Se perde l'aggancio o la parte si rompe, ricalcola la scelta. L'anticipo usa solo osservazioni consecutive dello stesso volume. L'opzione ordinaria continua a mirare al centro del corpo.
- Gli osservatori condividono la misura dei centri del giocatore sulla posa fisica corrente. Da 384 a 16.384 centri attivi, quando serve una nuova mira, il motore raggruppa i centri vicini. Per ogni gruppo conserva gli estremi delle coordinate e il raggio massimo. Una parte in portata ha precedenza su una fuori portata. Fra parti visibili della stessa categoria si preferisce quella con il maggior raggio apparente, poi l'ID più basso e la prima sfera nell'ordine di definizione. L'ordine interno di ricerca lascia invariati i riferimenti RVP e gli ID degli impatti.
- La ricerca esclude un gruppo fuori dal campo visivo, nascosto interamente da una stessa copertura o incapace di migliorare una mira già visibile. I centri rimasti vengono provati alle coordinate originali. Se un giunto si muove, le misure si aggiornano. Con una posa invariata o una mira ancora valida si può riutilizzare il lavoro precedente. Gli osservatori mantengono separati memoria, angolo di vista e stato del tiro.
- La richiesta locale `{"op":"state","perception":true}` aggiunge `actors[i].perception` per i primi 64 attori. Descrive la decisione presa all'inizio dell'ultimo passo fisico completato, prima dello spostamento. `visible` è il risultato della percezione, `state` la fase dell'IA, `fire` la richiesta di tiro e `fired` il numero di colpi effettivamente emessi nel passo. Un'arma in attesa può quindi dare `fire:true` e `fired:0`. `telegraph` varia da zero a uno, `attackAt` indica in secondi un eventuale attacco sincronizzato, `aimPart` e `aimSphere` identificano la mira osservata. I riferimenti assenti valgono `null`.
- L'intero campo vale `null` senza IA, alla morte, durante il recupero e finché la nuova revisione della mappa non ha completato il primo passo. La lettura non fa avanzare l'orologio. Con la simulazione ferma si può usare `trace` per interrogare subito la nuova geometria, anche dopo un annullamento. Un'anteprima lascia valide le decisioni della scena corrente.
- Il risultato approssima i campioni trattenuti. Un raggio matematico può passare in una fessura fra campioni. Se opportuno dare spessore al proiettile, per esempio `"shot":{"radius":0.001}` per 1 mm. Il moto fra due passi usa la corda fra due posizioni. Con rotazioni molto veloci o scale diverse sui tre assi valutare l'errore sul modello reale. Il contatto fisico del personaggio resta separato.
- `node --expose-gc tests/bench/bench-regions.js` confronta 128 attori e gruppi di 1, 16 o 64 sfere su una nuvola procedurale, con uno o 1.024 proiettili per scarica. Verifica gli impatti al centro e sul bordo. Esclude disegno e decisioni IA.

## Sparare da una parte animata

Per far partire il tiro da un punto del modello, impostare `shot.muzzle`. Senza questa opzione il tiro parte dagli occhi del giocatore in 3D e dal centro negli altri casi. In questo esempio l'arto 7 si prepara all'attacco sul segnale `charge` e arretra per 0,12 s quando parte un colpo. L'IA può usare gli impulsi `kick` della configurazione musicale della sessione.

```json
{
  "position":[0,0,-8],
  "yaw":3.141592653589793,
  "scale":0.002,
  "parts":[
    {"id":0,"anchor":[0,0,0],"radius":120},
    {"id":7,"anchor":[230,40,-60],"radius":65,"health":25}
  ],
  "motion":[{"name":"arm","firstPart":7,"lastPart":7,"pivot":[105,0,0]}],
  "poses":[
    {"signal":"charge","pose":{"arm":{"rotate":[0,0,18]}}},
    {"driver":"shot","duration":0.12,"additive":true,"pose":{"arm":{"shift":[0,0,45]}}}
  ],
  "ai":{"reaction":0.1,"telegraph":0.18,"sync":{"channel":"kick","window":0.4}},
  "weapon":{"interval":0.18,"magazine":6,"reload":1.1},
  "shot":{"speed":28,"damage":4,"radius":0.015,"muzzle":{"part":7,"anchor":[275,40,-95]}}
}
```

Il frammento descrive un attore fisico. Per disegnarlo usare `key` con una nuvola che abbia gli stessi ID. In alternativa a `parts` si può usare `fitParts` con il modello caricato. L'ID di `muzzle.part` deve essere presente fra le parti colpibili. La rottura di quella parte disattiva le emissioni dal passo successivo. I colpi già in volo continuano.

- `anchor` è un punto nelle coordinate locali del modello a riposo. Se omesso si usa l'ancora della parte. Il motore applica gerarchia dei giunti, scala, rotazione del corpo e traslazione. In XY mantiene la Z del corpo. L'orientamento della mira rimane indipendente dalla rotazione del giunto.
- Per il giocatore, la direzione è parallela all'asse di mira. Con `"muzzle":{"part":7,"zero":9}` converge sul punto dell'asse a 9 metri dagli occhi in 3D o dal centro in XY. Se il punto è già alle spalle della canna, il tiro viene rifiutato.
- Per l'IA la convergenza segue la mira autorizzata dalla percezione. L'anticipo tiene conto dell'origine laterale, del ritardo di sparo e della velocità osservata. L'agente controlla anche la linea di tiro effettiva, incluse le singole sfere degli alleati nella posa precedente al rinculo. Il controllo riguarda il momento del lancio. Corpi che entrano dopo sulla traiettoria possono essere colpiti.
- Il motore verifica il segmento dalla posizione di tiro ordinaria alla canna con il raggio fisico del proiettile. Una parete attraversata da quel segmento impedisce di sparare, anche se la punta sporge dall'altra parte. Il rifiuto lascia intatti munizioni e rinculo. Con un'arma semiautomatica bisogna rilasciare il grilletto prima del tentativo successivo.
- Il punto è misurato dopo il movimento e dopo i segnali del passo, con il rinculo residuo e prima del nuovo impulso. Più emissioni nello stesso passo condividono la posa e conservano i rispettivi ritardi. L'evento `fire` di un'arma montata contiene `part`, `origin` in metri e `direction` normalizzata.

Con `{"op":"state","muzzles":true,"perception":true}` leggere `muzzle` per il giocatore e `actors[i].muzzle` per ciascuno dei primi 64 attori. Un'arma priva di montaggio restituisce `null`. Il campo `origin` descrive la punta nella posa fisica attuale. `last` riporta l'ultimo tentativo, con versione della mappa, passo, ritardo e punto di lancio al momento della decisione. Può riferirsi a una versione precedente. Una pausa o un'anteprima non aggiungono tentativi.

| last.status | Significato |
|---|---|
| fired | Emissione accettata. Gli identificativi di tiro e parte permettono di collegare la direzione agli eventi fisici. |
| covered | Solido fra corpo e punta. Leggere `box` e, per la mappa metrica, `elementId`. |
| screened | Solo per l'IA. La linea dalla punta al punto mirato incontra una copertura. |
| ally | Un alleato si trova sul percorso dell'arma o del colpo. |
| broken | Parte di montaggio distrutta. |
| behind | Convergenza impossibile in avanti. |
| unseen | Manca una mira autorizzata in questo passo. |
| capacity | La simulazione ha esaurito i posti per i proiettili. |

`node --expose-gc tests/bench/bench-muzzle.js --memory` misura 32 tiratori su 961 solidi e ripete 3.600 passi con 9.600 spari. Aggiungere `--native` per ricavare dal modello RVP della prova 96 sfere e sette parti mobili per tiratore. I tempi CPU del confronto comprendono la simulazione fisica. Con Chrome e Playwright locali, `--browser` riusa la prova tecnica in memoria. Un ostacolo si sposta dal braccio alla traiettoria laterale mentre la linea centrale resta libera. La prova verifica il blocco, il ripristino, l'attacco a tempo e il colpo del giocatore.

## Comportamento e limiti

Il motore elabora al massimo otto passi da 1/120 s per aggiornamento. Conserva il resto frazionario per l'interpolazione e conta il tempo scartato in clock.dropped. I risultati di frame sono riutilizzati. Leggere subito events dopo advance, prima della chiamata successiva. Le posizioni vengono interpolate. Per impostazione iniziale i giunti seguono l'ultimo passo. Con `poseInterpolation` seguono la frazione mostrata. La camera riceve l'impulso di rinculo dopo il colpo.

Il disegno WebGPU in tempo reale usa profondità, punti singoli o dischi, luce direzionale e riflessi semplificati. Il percorso video e le sue funzioni di finitura restano separati. Restano da gestire pendii e percorsi globali fra piani. Le sfere si applicano ai colpi. I corpi in movimento usano scatole allineate agli assi per il contatto col mondo. Nessuna scena o meccanica di un titolo specifico è necessaria per usare il modulo.

## Ambienti in metri e correzioni dalla chat

L'estensione facoltativa `elements` accetta volumi rettangolari allineati agli assi. La configurazione preesistente con boxes e instances rimane indipendente. Per un elemento metrico il centro e le tre dimensioni governano sia le superfici di particelle sia il contatto. Non duplicare questi volumi in boxes. Il disegno usa una sola nuvola di riferimento in memoria con sei ID di faccia e le trasformazioni di Vision. I componenti ricevono inizialmente ID numerici negativi in ordine di creazione. Gli elementi rimasti nella sessione conservano i propri ID quando si aggiunge o si rimuove un vicino. Gli spazi liberi si possono riusare. Per riferimenti persistenti usare il nome dell'elemento. Usare ID non negativi per le vecchie boxes. Il campo elementId riporta il nome originale.

Si può verificare una modifica da terminale, senza aprire pannelli e senza scrivere file.

```sh
node engine/game/map-check.js <<'JSON'
{
  "version":3,
  "expectedVersion":3,
  "scene":{"elements":[
    {"id":"soglia","center":[0,1.5,-4],"dimensions":[6,3,0.2],
     "opening":{"width":0.5,"height":2.1,"offset":0}}
  ]},
  "changes":[{"id":"soglia","set":{"opening":{"width":1.1,"offset":0.35}}}]
}
JSON
```

La risposta contiene la nuova versione, la scena completa e i limiti fisici di ogni componente. Il controllo da terminale è geometrico e può anche verificare percorsi se si specifica `routes`. Il controllo della sessione attiva verifica in più gli ingombri dei personaggi e il recupero. Per correggere in memoria una sessione attiva usare `world.editElements(changes,world.map.version)` fra due aggiornamenti. L'operazione conserva gli oggetti non coinvolti, il tempo e gli attori. Un errore scarta tutto il gruppo di modifiche. Leggere il risultato grafico dal successivo `world.frame()`. La sessione non salva la revisione su disco.

- `center` e `dimensions` sono terne XYZ in metri. La quota del pavimento è il centro Y più metà dello spessore. Per corpi con foro la quota inferiore del varco è il fondo della parete.
- `opening.axis` indica la direzione lungo cui si misura la larghezza, x oppure z. `offset` sposta il centro del varco rispetto al centro della parete lungo tale asse. Una modifica parziale conserva le altre misure. Con opening nullo si richiude il muro.
- `tint` accetta RGB da 0 a 1. `size` regola il diametro dei punti in pixel. `solid:false` esclude esplicitamente il contatto. `elementPoints` a livello principale imposta da 24 a 262.144 punti per la nuvola comune, normalmente 32.768.
- La simulazione respinge elementi solidi che penetrano nel corpo di un attore vivo. In XY i volumi solidi devono attraversare il piano del giocatore. La misura di un varco non garantisce da sola la percorribilità. Verificare anche statura, raggio e traiettoria.
- Per misurare la memoria durante 20.000 aggiornamenti usare `node --expose-gc tests/bench/bench-map.js`. Il campione riguarda preparazione e simulazione in memoria, esclusi driver e browser.

## Collegare più elementi

Il campo facoltativo `attach` collega un elemento a un punto di un altro. Le coordinate `center` rimangono assolute in metri. Alla creazione il motore registra la posizione relativa fra il centro del figlio e il punto scelto sul genitore. Con `attach.from` si può usare anche un punto del figlio al posto del suo centro. Quando si modifica il genitore, il figlio segue lo spostamento del punto conservando le proprie dimensioni. La sezione sull'allineamento mostra come unire due bordi e mantenere il contatto quando cambia anche la misura del figlio.

```json
{
  "elements": [
    {"id":"porta","center":[0,1.5,-4],"dimensions":[6,3,0.2],"opening":{"width":2,"height":2.1}},
    {"id":"stipite","center":[1.25,1,-3.85],"dimensions":[0.2,2,0.1],"attach":{"to":"porta","anchor":"openingMax"}},
    {"id":"luce","center":[1.25,1,-3.78],"dimensions":[0.04,1,0.02],"solid":false,"emission":1.2,"attach":{"to":"stipite"},
     "lamp":{"offset":[0,0.2,0.12],"radius":3,"color":[1,0.52,0.18],"intensity":1.4,"shadow":1}}
  ]
}
```

Allargando la porta da 2 a 4 m, sia lo stipite sia la luce passano a X 2,25. Anche il contatto dello stipite avanza di un metro. La lampada resta 20 cm sopra il centro dell'elemento e 12 cm più avanti lungo Z. La sua posizione finale è [2.25, 1.2, −3.66] in metri. `anchor` accetta il centro `center` predefinito, il centro della faccia superiore `top`, le due estremità inferiori del varco lungo il suo asse `openingMin` e `openingMax`, oppure il centro del bordo superiore del varco `openingTop`. I punti del varco si trovano a metà dello spessore della parete.

Una modifica esplicita di `center` sul figlio imposta la sua nuova posizione assoluta rispetto alla configurazione finale del gruppo di modifiche. Usare `"attach":null` per separarlo. Il motore respinge cicli e riferimenti mancanti. Per chiudere un'apertura collegata, separare o ricollegare nello stesso gruppo tutti i figli ancorati al varco. La risposta live riporta in `changedCount` anche gli spostamenti indiretti. Se ci sono al massimo 64 elementi cambiati, include le loro definizioni in `changed`.

## Collegare due quote con una scala

In una sessione 3D vuota, con i piedi all'origine, inviare le righe seguenti in ordine. Il primo comando aggiunge due pianerottoli e una scala che sale verso −Z. Verifica sia la salita sia la discesa prima di applicare la modifica. Il secondo prova a dimezzare il numero di gradini. Il terzo ne usa sedici.

```jsonl
{"op":"edit","expectedVersion":0,"changes":[{"id":"scala","add":{"center":[0,1.2,-2.92],"dimensions":[3,2.4,3.84],"stairs":{"count":12,"axis":"z","reverse":true},"coverage":1.1}},{"id":"base","add":{"center":[0,-0.1,1],"dimensions":[3,0.2,4],"attach":{"to":"scala","anchor":"stairsStart"},"coverage":1.1}},{"id":"arrivo","add":{"center":[0,2.3,-6.84],"dimensions":[3,0.2,4],"attach":{"to":"scala","anchor":"stairsEnd"},"coverage":1.1}}],"routes":[{"id":"su","stairs":"scala"},{"id":"giu","stairs":"scala","reverse":true}]}
{"op":"preview","expectedVersion":1,"changes":[{"id":"scala","set":{"stairs":{"count":6}}}],"routes":[{"id":"su","stairs":"scala"},{"id":"giu","stairs":"scala","reverse":true}]}
{"op":"edit","expectedVersion":1,"changes":[{"id":"scala","set":{"stairs":{"count":16}}}],"routes":[{"id":"su","stairs":"scala"},{"id":"giu","stairs":"scala","reverse":true}]}
```

La salita iniziale è di 2,4 m con pedate da 32 cm e alzate da 20 cm. L'anteprima con alzate da 40 cm restituisce `pass:false` per il limite predefinito di 35 cm del personaggio. La revisione resta 1. Con sedici gradini le alzate scendono a 15 cm e le pedate a 24 cm. La revisione diventa 2. Per proteggere sempre il percorso, aggiungere le due verifiche a `requiredRoutes` nella scena iniziale che contiene già la scala.

- `stairs.count` accetta da 1 a 64 gradini interi. `axis` indica la direzione della salita, X positiva per impostazione iniziale, oppure Z in 3D. Scrivere `"x"` o `"z"`. `stairs.reverse:true` inverte la salita. In XY usare X. L'altezza totale è la dimensione Y e la lunghezza totale è la dimensione lungo l'asse scelto. Pedata e alzata devono misurare almeno 1 mm.
- Ogni gradino occupa un componente e riusa la nuvola comune a sei facce. I volumi sono pieni dalla base alla pedata, senza passaggio sottostante. Disegno, ombre e collisioni usano gli stessi ingombri. Il limite complessivo è di 1.024 componenti metrici anche se si usano pochi ID. Le altre istanze visibili riducono la capacità disponibile. `solid:false` crea solo la forma. `stairs:null` ripristina il parallelepipedo. `opening` e `stairs` si escludono sullo stesso elemento.
- `stairsStart` e `stairsEnd` seguono i centri dei bordi esterni alla quota di partenza e di arrivo. Usare `transform` sull'ID della scala per ruotare anche i pianerottoli. Modificare soltanto l'asse o il verso con `set` mantiene gli scostamenti dei figli negli assi del mondo. Per il recupero con `on` scegliere un pianerottolo piano. Un punto XYZ esplicito può usare una pedata abbastanza ampia per il corpo.
- Il percorso `{"id":"su","stairs":"scala"}` parte e termina sul prolungamento della mezzeria, oltre ciascun bordo di una distanza pari al raggio del corpo più 25 cm. Prevedere appoggi alle due quote. `reverse:true` nel percorso prova la discesa. I selettori `stairs`, `through` e `points` sono alternativi.
- Per attenuare gli scatti verticali in prima persona impostare `"comfort":{"stepSmooth":0.09}` nella configurazione di avvio. Il valore in secondi regola la durata indicativa del rientro, da 0 a 0,25. Zero è il valore iniziale. La correzione agisce sul passaggio fra appoggi, anche con `intensity:0`. La camera interpola la stessa correzione usata all'origine del tiro. La posizione dei piedi e la visuale XY restano invariate. La compensazione si limita all'ingombro verticale del personaggio, quindi può restare uno scatto su gradini alti o molto ravvicinati.
- `node --expose-gc tests/bench/bench-stairs.js --dense` misura gli scostamenti della camera, 2.000 revisioni con controllo dei due versi e i tempi CPU su 961 solidi. Con Chrome e Playwright locali, `--browser` aggiunge il confronto dei fotogrammi in memoria e l'andata e ritorno via tastiera. Il test non scrive immagini.

### Inseguimento tra due pianerottoli

Con una scala solida, gli attori con `ai` possono impegnare la rampa nei due sensi in XY e in 3D. Per provare la scala dell'esempio precedente, partire con i tre elementi già presenti e impostare questi valori nella configurazione. Il giocatore è sul pianerottolo alto e guarda verso la rampa. La posizione di ogni corpo indica i piedi.

```json
{
  "bodyContacts":true,
  "player":{"position":[0,2.4,-5.84],"yaw":3.14159265,"pitch":-0.5},
  "actors":[{"position":[0.6,0,0],"ai":{"style":"pressure","spacing":0.7,"memory":2}}]
}
```

Per osservare il movimento di un modello assegnargli anche `key` e la relativa voce in `models`. Per misurare soltanto la traiettoria sono sufficienti i dati sopra. Con la sessione attiva, `{"op":"state","navigation":true}` restituisce le posizioni e, per ogni attore elencato, l'ID `stairs` della rampa seguita oppure `null`. La sezione `navigation` è disponibile dopo il primo passo della revisione corrente. Senza IA o con la simulazione ancora ferma sulla revisione precedente è nulla.

| Campo | Misura |
|---|---|
| `flights`, `profiles` | Scale solide e profili di movimento distinti degli inseguitori. |
| `checks`, `slices`, `hits` | Totali cumulativi delle verifiche avviate, delle porzioni eseguite e dei risultati già disponibili e riutilizzati. |
| `following`, `pending`, `blocked` | Agenti guidati, in attesa di verifica o fermati da un'incompatibilità nell'ultimo passo. |

- L'agente segue il centro della scala verso la posizione osservata. Se il bersaglio si ferma su una pedata, la distanza di arresto tiene conto di `spacing`. All'ingresso, due agenti affiancati con contatti attivi danno precedenza a quello più avanzato e poi all'ID inferiore. Lasciare lo spazio per la manovra. Il moto è affidato al normale controllore del corpo.
- Il bersaglio deve essere stato visto. Se scompare alla vista, l'IA conserva l'ultima osservazione per la durata di `memory` e interrompe il tiro. Un arto isolato che sporge da una copertura non rivela la posizione dei piedi. La visibilità, la mira e gli attacchi sincronizzati continuano ad avere i propri controlli.
- La guida verifica la mezzeria con un secondo controllore del medesimo profilo. La prova è condivisa tra agenti con gli stessi parametri nella stessa direzione. La simulazione esegue al massimo una porzione della verifica per passo. Le prove più lunghe possono quindi ritardare la partenza. Ogni modifica pubblicata invalida i risultati e interrompe la prova in corso. L'anteprima lascia valida la scena attiva.
- Il percorso è locale. L'ingresso va avvicinato da un appoggio continuo, in corrispondenza della rampa e a circa sei metri o meno dal bordo. La verifica copre la mezzeria e i suoi estremi oltre i gradini. Non cerca una catena di scale o una deviazione attraverso stanze distanti. Per corridoi e accessi specifici usare anche `routes` con `points`.
- `node --expose-gc tests/bench/bench-stair-guide.js --memory` misura gli inseguitori, le prove suddivise su più passi e 1.000 sostituzioni di una rampa durante il calcolo. Con Chrome e Playwright locali, `--browser` aggiunge una prova in memoria con le articolazioni RVP della prova tecnica, segnali ritmici sintetici, blocco e riapertura durante l'inseguimento.

## Contatti fra attori e attraversamento dei varchi

Con `"bodyContacts":true` alla radice, i personaggi vivi occupano un volume verticale in XY o XYZ. La larghezza e la profondità valgono due volte `motor.radius`, la statura segue l'accovacciamento. La prova tecnica usa questa opzione. Per escludere un singolo attore aggiungere `"bodyContact":false` sull'attore. Il contatto fisico è separato dalle sfere che ricevono i colpi. Una posizione iniziale sovrapposta a un altro corpo attivo o a un solido viene rifiutata.

Il motore verifica il movimento relativo lungo il passo, limita la componente che causerebbe la compenetrazione e ricontrolla i muri prima di calcolare pose, mira e colpi. Non trasferisce impulsi fra i corpi e non li usa come piattaforme mobili. Il primo contatto su una faccia produce un evento `contact` con `a`, `b`, `axis` e `tick`. Per muovere un giunto al tocco usare ad esempio `{"driver":"contact","duration":0.35,"additive":true,"pose":{"leva":{"rotate":[0,0,15]}}}` in `poses`. Tenere il contatto non riavvia l'animazione. Il comando `state` con i contatti attivi riporta in `contacts` passaggi del solutore, coppie esaminate, correzioni e contatti presenti nell'ultimo passo. `entered` conta gli inizi di contatto e `limited` i passi in cui, raggiunto il limite di 12 iterazioni, si è fermato il gruppo per quel passo.

L'IA 3D controlla le misure effettive fra gli stipiti di un elemento metrico. Negli spazi stretti dà precedenza al corpo più avanzato, poi all'ID inferiore. Con `"cooperate":true` in `ai`, un agente senza bersaglio può seguire l'uscita indicata al passo precedente da un compagno vicino e visibile. Entrambi devono usare cooperazione e contatti. L'indicazione scade a ogni modifica accettata della mappa. La posizione del bersaglio resta privata e ogni agente verifica autonomamente la linea di tiro. La guida è locale e presuppone che ci sia spazio per mettersi in fila.

- Se un incontro accorcia l'ultimo passo su una scala, il motore ricontrolla l'appoggio nel punto effettivamente raggiunto. La ricerca verticale si limita al dislivello già previsto e si arresta sopra un altro corpo. Il contatto con un personaggio sotto i piedi non equivale al pavimento.
- `node tests/bench/bench-contacts.js` misura la simulazione di 128 corpi e controlla separatamente le traiettorie fra due passi in 2D e 3D. Aggiungere `--stairs` per verificare le posizioni finali di 48 corpi di raggio variabile su 12 gradini a 30, 60, 120 e 240 Hz.
- `node tests/bench/bench-passage.js` verifica sei agenti su due file, con e senza correzione in corsa del varco, su entrambi gli assi e in entrambe le direzioni.
- `node tests/bench/bench-perception.js --crowd` confronta 32 agenti con e senza 960 solidi aggiuntivi. Ogni campione misura due passi a 120 Hz e la preparazione del fotogramma su CPU. La prova verifica decisioni, posizioni ed eventi, anche dietro una copertura mobile, col bersaglio articolato da 96 sfere e nel ricalcolo simultaneo di una deviazione.
- Aggiungere `--limit` per concentrare 1.024, 4.096 e infine tutte le 16.384 sfere su un singolo bersaglio. Solo per questi casi si misura un passo fisico per campione. Con `--limit --fire` 32 osservatori sparano a 30 m/s per 120 passi con copertura alternata e altri 120 a vista libera. La prova conta colpi, blocchi, impatti e proiettili ancora in volo. Il primo passo a freddo e i picchi di carico possono superare gli 8,33 ms disponibili a 120 Hz.
- `node tests/bench/bench-aim.js --limit --exact` confronta 5.120 decisioni con la scansione completa. Misura il tempo di percezione e decisione di 32 osservatori su 16.384 centri, escludendo il tempo del confronto, del motore fisico e del disegno. Le prove comprendono rotazione, fessura da 24 mm, bersaglio fuori campo, centri coincidenti e ordine dei centri cambiato a ogni passo. `node --expose-gc tests/bench/bench-aim.js --limit --memory` ripete 1.000 pose misurando la memoria e confronta un osservatore per passo.
- `node --expose-gc tests/bench/bench-spatial.js --memory` confronta 64 raggi per richiesta con e senza indice su 1.023 solidi. Misura anche 1.000 modifiche a un varco con un raggio e un passo IA per modifica. Con Chrome e Playwright locali, `--browser` aggiunge 800 solidi fuori campo alla prova tecnica e controlla che una chiusura interrompa il tiro e che l'annullamento lo riattivi.
- Con `--browser --aim` la stessa prova usa il modello RVP in memoria per definire anche i 448 centri fisici del giocatore in prima persona. L'IA sincronizza l'attacco con impulsi di prova e cambia bersaglio fra due parti opposte quando un pannello si sposta davanti al centro. La risposta riporta la sfera mirata e quella colpita. Se più sfere si sovrappongono il contatto può avvenire prima di raggiungere la sfera mirata.

Da 32 solidi metrici in su, vista, controlli di passaggio, raggi e proiettili condividono un albero di volumi costruito su richiesta. Gli indici dei solidi restano quelli originali. I volumi definiti in `boxes` restano modificabili. Se si riordina o sostituisce a mano un volume metrico in `world.boxes`, le interrogazioni tornano alla scansione ordinaria finché la parte metrica non coincide di nuovo con la revisione pubblicata. Per modificare anche la resa visiva usare sempre i comandi sugli elementi.

Per escludere un bersaglio composto con almeno 16 centri attivi, l'IA verifica se una singola scatola copre tutti gli otto vertici del volume che li contiene. Due stipiti separati possono lasciare visibile un centro tra loro. In caso di dubbio si esaminano i singoli centri. Per aggirare un ostacolo l'IA esamina prima i solidi lungo il percorso diretto. Se una colonna chiude un angolo o un tratto della deviazione, può includere anche i suoi angoli nella seconda ricerca. Ogni ricerca locale ha al massimo 34 nodi. Nei labirinti complessi la ricerca può restare senza percorso.

## Recupero dalle cadute

Aggiungere `recovery` nel giocatore o in un attore. La prova tecnica usa due punti in ordine di preferenza.

```json
{"recovery":{"below":-3,"points":[{"on":"floor","offset":[0,5]},[0,0,-6]]}}
```

La quota `below` si riferisce ai piedi. Ogni punto può essere una terna XYZ assoluta oppure un riferimento alla faccia superiore di un elemento solido senza varco. `offset` è uno spostamento XZ dal centro della faccia, in metri. In 2D la Z resta quella del piano di movimento. Sono ammessi fino a 32 punti. Omettendo `points` si usa la posizione di partenza.

Il motore cerca un appoggio che sostenga tutta la base del corpo su un singolo volume e lasci libera la statura in piedi. Se una modifica invaliderebbe tutti i punti, viene scartata. A parità di sicurezza si preferiscono le posizioni libere da altri attori. Un corpo con contatti attivi aspetta con `recoveryPending:true` finché si libera un punto. Gli attori esclusi dai contatti possono rientrare sul primo punto valido anche se occupato. Il recupero conserva vita, munizioni, orientamento, orologio e stato della scena. Azzera velocità, scatto e interpolazione della caduta e produce un evento `recover` con ID attore, passo, indice del punto da zero e posizione. Il contatore `recoveries` è disponibile in `state`. In assenza di `recovery` rimane il comportamento originario.

## Modificare la scena aperta dalla chat

Avviare `node engine/game/host.js NOME game/config.json --live` in un processo che mantiene aperto lo standard input. Aprire l'URL locale in una singola scheda. Dare al processo una riga JSON per volta e attendere la risposta. In questo esempio la scena iniziale contiene un elemento chiamato `porta` con un varco e la prima lettura restituisce versione 0.

```jsonl
{"op":"state","ids":["porta"]}
{"op":"edit","expectedVersion":0,"changes":[{"id":"porta","set":{"opening":{"width":1.25,"offset":0.2}}}]}
{"op":"state"}
```

Per l'uso programmato chiamare `serveGame(base,config,{live:true})`, attendere `host.connected`, poi usare `await host.command(request)`. Il controllo live si abilita solo dal processo locale. La pagina può confermare comandi. Non può aprire file o inviare modifiche all'host. Il limite è 128 KiB per richiesta, una richiesta in corso. Il processo espone l'URL solo su loopback. Tenerlo privato.

- Per rileggere i dati correnti di singoli elementi aggiungere `ids` a `state`. La risposta include `elements` nello stesso ordine, con `null` per ogni ID sconosciuto. Massimo 64 identificatori.
- Leggere `version` prima di intervenire. In caso di timeout o disconnessione verificare di nuovo lo stato. Una risposta persa potrebbe corrispondere a una modifica già applicata. Al ricaricamento la pagina riparte dall'ultimo `checkpoint` esplicito, oppure dalla configurazione iniziale.
- `state` riporta posizione dei piedi, stato del giocatore, conteggi, vita e posizione dei primi 64 altri attori. `gpu.completedVersion` identifica l'ultima versione per cui la coda GPU ha finito il lavoro, inizialmente −1. Attendere che raggiunga `version` per verificare il disegno anche in pausa. Più revisioni possono confluire nello stesso fotogramma. Il completamento GPU precede la presentazione del browser.
- Con Playwright e Chrome locali già disponibili si può eseguire `node tests/bench/bench-browser.js --memory`. Il banco simula il mouse e la tastiera e misura con raccolta forzata il consumo di memoria JavaScript durante 1.000 correzioni aggiuntive. Il runtime interattivo funziona anche senza Playwright.

### Trovare gli elementi senza conoscerne gli ID

Leggere la versione con `state`. Con la prova tecnica appena aperta, cercare le pareti con un varco e poi controllare quali solidi occupano la porzione centrale del passaggio. La prima ricerca trova `threshold`. La seconda restituisce zero elementi perché il volume indicato è interamente nel vuoto dell'apertura.

```jsonl
{"op":"survey","expectedVersion":0,"query":{"kind":"opening","bounds":{"min":[-0.4,0.1,-4.5],"max":[0.4,1.9,-4.3]}}}
{"op":"survey","expectedVersion":0,"query":{"geometry":"solid","bounds":{"min":[-0.4,0.1,-4.5],"max":[0.4,1.9,-4.3]}}}
```

- `query` è facoltativo. Con `{}` si leggono le prime 32 definizioni metriche nell'ordine della mappa. `survey.total` conta tutte le corrispondenze. `survey.elements` contiene la pagina corrente. Per continuare usare il valore di `survey.next` come `query.offset` e conservare la stessa versione, gli stessi filtri e lo stesso `limit` da 1 a 64. Fermarsi a `null`. Se la revisione cambia ripartire dalla prima pagina.
- `kind` può essere `opening`, `stairs`, `box` per i volumi semplici oppure `lamp` per qualunque elemento che porta una sorgente. Il filtro spaziale riguarda l'elemento che ospita la luce. `bounds` è una scatola XYZ in metri. Serve una sovrapposizione di volume sui tre assi. Un contatto di faccia entro la tolleranza di 10⁻¹⁰ m è escluso.
- `geometry` vale inizialmente `extent` e considera l'ingombro completo, inclusi i vuoti. `parts` considera i singoli volumi destinati al disegno, comprese le parti decorative. `solid` considera solo le scatole fisiche. Ogni ID appare una volta sola. Queste letture riguardano `elements`. Per misurare anche vecchie `boxes` o attori usare `trace`, per il transito di un corpo usare `walk`.
- In `map-check.js` passare l'oggetto dei filtri direttamente in `survey` insieme a `scene` e alla versione. Questa lettura restituisce soltanto `version` e `survey`. Tenerla separata da correzioni, ispezioni di gruppi e controlli di percorso. Le pagine descrivono le geometrie attuali, senza stato dei corpi o cronologia.
- `node --expose-gc tests/bench/bench-survey.js` esegue 10.000 letture per modalità su 1.024 elementi. `bench-transform.js --browser` controlla su Chrome la lettura di due pagine, il rifiuto della versione superata e la ricerca dopo l'annullamento.

### Conservare una revisione per la prossima apertura della pagina

Con la prova tecnica appena avviata, impostare un varco da 2,4 metri e controllare il transito prima di conservarlo. Inviare le righe separatamente e attendere ogni risposta.

```jsonl
{"op":"edit","expectedVersion":0,"changes":[{"id":"threshold","set":{"opening":{"width":2.4}}}],"routes":[{"id":"uscita","through":"threshold"}]}
{"op":"checkpoint","expectedVersion":1}
```

Quando la risposta contiene `checkpoint:true`, ricaricare la pagina sullo stesso host. Verificare con `{"op":"state","ids":["threshold"]}`. Il varco ha ancora larghezza 2,4 m e la mappa riparte dalla versione 1. La simulazione ricomincia dal passo zero, con posizioni, salute e munizioni iniziali. Si azzerano proiettili, eventi e cronologia. Una correzione ulteriore resta temporanea finché non viene richiesto un altro `checkpoint`.

- Il comando passa dal processo locale. L'host conserva in RAM un solo avvio per volta. La pagina corrente continua a funzionare. Chiudendo il processo si perde questa copia. Nessun file viene creato o modificato.
- Prima della sostituzione vengono verificati gli elementi, le posizioni iniziali rispetto ai solidi, i recuperi, i percorsi obbligatori e il limite delle nuvole RVP. Una parete dietro il personaggio può occupare il suo punto di partenza. In quel caso il comando fallisce e l'avvio precedente resta disponibile. Per imporre un pavimento percorribile usare `requiredRoutes`. I personaggi possono anche iniziare in aria.
- Dopo il riavvio rileggere la versione e usare gli ID degli elementi. I numeri delle singole scatole vengono assegnati di nuovo. La sessione conserva le rotazioni accumulate dei supporti, anche quando una piattaforma quadrata ha esattamente lo stesso ingombro dopo un quarto di giro.

### Riapplicare la geometria a una copia della configurazione locale

Per ottenere le definizioni da una sessione live, il processo Node può leggere tutte le pagine e ricostruire la configurazione originale aggiornata. `source` è la configurazione locale usata per avviare quell'host. Usare ogni volta la stessa sorgente iniziale per applicare le rotazioni una volta sola.

```js
import {restoreScene} from './engine/game/map-check.js'

const {version} = await host.command({op:'state'})
const pages = await host.capture(version)
const {scene} = restoreScene(source, pages, version)
```

- A mano, iniziare con `{"op":"capture","expectedVersion":1,"offset":0}` per la versione 1. Conservare il solo valore `state.capture` della risposta da terminale. Ripetere la richiesta con `offset` uguale a `next` fino a `null`. Una pagina comprende fino a 64 elementi. Anche una mappa vuota ha una pagina. Per la CLI `map-check.js` fornire l'oggetto con `scene` originale, `capture` contenente l'elenco ordinato delle pagine e `expectedVersion` uguale alla revisione letta.
- Le pagine contengono le definizioni metriche, i quarti di giro dei riferimenti locali e i dati per ricomporre la revisione. Ogni gruppo ha un identificatore che distingue due sessioni anche a parità di numero di versione. Se manca una pagina, l'ordine è errato o le revisioni differiscono, scartare il gruppo e ripetere la lettura. L'identificatore aiuta a rilevare scambi accidentali. Usare materiale di provenienza locale nota.
- `restoreScene` restituisce `{version,scene}` e conserva la sorgente. Controlla la geometria e gli avvii. Modelli, parti da calcolare con `fitParts`, segnali musicali e riferimenti ai file provengono dalla sorgente locale. Il caricamento dei materiali resta affidato a `serveGame`. Una nuova sessione aperta con `scene` parte dalla versione zero e con gli offset di recupero già ruotati. Non usare il solo elenco di `survey` per ricostruire gli offset.
- `node --expose-gc tests/bench/bench-capture.js --memory` misura acquisizione e ripristino in memoria su 128 e 1.024 elementi. Aggiungere `--browser` con Chrome e Playwright disponibili per provare il passaggio, 24 richieste durante il movimento, una durante una frattura, il rifiuto di un avvio ostruito e 100 sostituzioni in RAM a simulazione ferma. Confronta i fotogrammi prima e dopo la ricarica senza salvarli.
- `node tests/bench/bench-checkpoint.js` misura il tempo fra la richiesta e la conferma dell'host locale con una pagina di geometria, prima senza segnali e poi con 120.000 campioni sintetici. Il controllo finale confronta la curva originaria con quella disponibile al riavvio. La parte fissa della configurazione viene preparata una sola volta.

### Comporre e correggere senza perdere la revisione valida

Una sessione può iniziare con `{"elements":[]}`. L'esempio seguente costruisce un piano e una parete con un varco. Ogni riga è un comando completo da inviare separatamente all'host locale con `--live`. Il valore di `expectedVersion` è quello restituito dalla risposta precedente.

```jsonl
{"op":"edit","expectedVersion":0,"changes":[{"id":"base","add":{"center":[0,-0.1,-3],"dimensions":[6,0.2,9],"coverage":1.1}},{"id":"porta","add":{"center":[0,1.5,-4],"dimensions":[6,3,0.2],"opening":{"width":1.2,"height":2.1},"coverage":1.1}}],"routes":[{"id":"uscita","through":"porta"}]}
{"op":"preview","expectedVersion":1,"changes":[{"id":"porta","set":{"opening":{"height":1.2}}}],"routes":[{"id":"in-piedi","through":"porta"},{"id":"abbassato","through":"porta","crouch":true}]}
{"op":"edit","expectedVersion":1,"changes":[{"id":"porta","set":{"opening":{"width":1.5,"offset":0.2}}}],"routes":[{"id":"percorso","points":[[0,0,0],[0,0,-6]]}]}
{"op":"edit","expectedVersion":2,"changes":[{"id":"porta","remove":true}]}
{"op":"undo","expectedVersion":3}
{"op":"redo","expectedVersion":4}
```

- Una modifica contiene `id` e una sola azione fra `add`, `set` e `remove:true`. Aggiunte e rimozioni riguardano solo gli elementi metrici in memoria. Per eliminare un genitore occorre rimuovere o scollegare anche i figli nello stesso gruppo. Per scollegare un figlio usare `"set":{"attach":null}`. Si può riutilizzare un nome eliminato dalla revisione successiva. Rimangono i limiti di 1.024 elementi e 1.024 componenti disegnabili. La nuvola delle superfici si carica una sola volta, alla prima aggiunta effettiva se si parte dal vuoto.
- `preview` costruisce una versione ipotetica e valuta i collegamenti. `version` resta quella attiva. `proposedVersion`, `proposedCount` e `proposedBoxes` descrivono il risultato ipotetico. `changed` elenca gli elementi aggiunti o modificati, compresi quelli spostati dai genitori. `added` e `removed` contengono i nomi. Oltre 64 voci per elenco viene restituito solo il relativo conteggio. Le risposte riportano anche `before` e `routes` per confrontare i percorsi prima e dopo. Nell'esempio solo il personaggio abbassato può passare con l'architrave a 1,2 m.
- `edit` applica l'intero gruppo solo se la geometria e gli eventuali percorsi richiesti sono validi al momento dell'applicazione. Un personaggio può essersi spostato dopo una buona anteprima. Ogni gruppo accettato conta come una modifica.
- Dal terminale `map-check.js` accetta anche `"preview":true`, `changes` e `routes` accanto a `scene` e `version`. In anteprima restituisce la scena originale e il riepilogo delle differenze. L'esecuzione singola da terminale non conserva cronologia o stato sulla macchina.

### Provare e annullare più modifiche insieme

Nella stanza tecnica appena avviata, restringere il varco in due passaggi e controllare il percorso di ritorno alla larghezza iniziale. La terza riga simula l'annullamento. La quarta lo applica solo se il percorso è libero. L'ultima ripristina la prima larghezza ridotta, pari a 2,4 metri.

```jsonl
{"op":"edit","expectedVersion":0,"changes":[{"id":"threshold","set":{"opening":{"width":2.4}}}]}
{"op":"edit","expectedVersion":1,"changes":[{"id":"threshold","set":{"opening":{"width":0.5}}}]}
{"op":"preview","restore":"undo","steps":2,"expectedVersion":2,"routes":[{"id":"uscita","through":"threshold"}]}
{"op":"undo","steps":2,"expectedVersion":2,"routes":[{"id":"uscita","through":"threshold"}]}
{"op":"redo","expectedVersion":3}
```

- `state` e le risposte alle modifiche indicano in `historyCounts.undo` e `historyCounts.redo` quante modifiche si possono percorrere in ciascuna direzione. Dopo l'ultima riga entrambi valgono 1. Il campo storico `history` indica la direzione inversa dell'ultima operazione oppure `null` all'avvio.
- `steps` vale 1 se omesso. Un salto di più modifiche pubblica una sola versione nuova. Si verificano geometria, personaggi, punti di recupero e percorsi sulla destinazione. Gli stati intermedi rimangono in memoria e non appaiono nemmeno per un fotogramma. Tempo, azioni, salute e colpi in corso proseguono. Se cambia l'appoggio di un personaggio, la fisica lo ricontrolla.
- Usare `preview` con `restore` uguale a `undo` o `redo` per ispezionare differenze e percorsi senza spostarsi nella cronologia. Una versione superata, una destinazione respinta e una simulazione lasciano disponibili entrambe le direzioni. Una nuova modifica accettata dopo un annullamento sostituisce il seguito. Quando si supera `historyDepth`, esce la modifica più vecchia.
- Le revisioni meno recenti condividono le definizioni immutate. Il motore ricostruisce solo le parti necessarie, mantenendo identificativi, orientamenti e riferimenti degli ancoraggi. `checkpoint` conserva la geometria corrente per la ricarica. Al riavvio la cronologia è vuota.
- Con `node --expose-gc tests/bench/bench-history.js --dense --memory` misurare le modifiche a uno o a tutti i 1.024 elementi e i salti di 16 posizioni. Con Chrome e Playwright disponibili, aggiungere `--browser` per confrontare fotogrammi in memoria, verificare il caricamento del checkpoint e attraversare il varco tenendo premuto W. Usare `--browser --xy` per la variante ortografica. Qui cambia l'altezza di un architrave e si avanza con D.

### Misurare, ruotare e spostare un gruppo

La selezione parte da uno o più ID di `elements` e include automaticamente i discendenti collegati con `attach`. Per esempio, nella prova tecnica il varco `threshold` porta con sé pannelli, stipiti luminosi, basamenti e altri dettagli. Questi comandi si possono inviare in ordine all'host appena avviato, prima di attivare il giocatore.

```jsonl
{"op":"inspect","expectedVersion":0,"ids":["threshold"]}
{"op":"preview","expectedVersion":0,"transform":{"ids":["threshold"],"quarterTurns":2,"pivot":[0,0,-4.4],"requireClear":true},"routes":[{"id":"accesso","through":"threshold"}]}
{"op":"preview","expectedVersion":0,"transform":{"ids":["threshold"],"quarterTurns":2,"pivot":[0,0,-4.4],"translate":[0,0,-0.8],"requireClear":true},"routes":[{"id":"accesso","through":"threshold"}]}
{"op":"edit","expectedVersion":0,"transform":{"ids":["threshold"],"quarterTurns":2,"pivot":[0,0,-4.4],"translate":[0,0,-0.8],"requireClear":true},"routes":[{"id":"accesso","through":"threshold"}]}
{"op":"undo","expectedVersion":1}
{"op":"redo","expectedVersion":2}
```

La selezione conta 31 elementi. La prima anteprima ruota di mezzo giro la parete. Il varco resta percorribile, ma due volumi si sovrappongono alle pareti laterali e `pass` è falso. La seconda sposta anche il gruppo di 80 cm verso −Z, supera entrambi i controlli e può essere applicata. Le anteprime lasciano la versione a zero. Il gruppo viene applicato in una singola revisione.

- `inspect` misura senza modificare la mappa. `group.bounds` contiene `min`, `max`, `center` e `dimensions` in metri XYZ dell'involucro selezionato. Comprende gli elementi decorativi e l'intera estensione delle pareti con varchi. `group.count` conta gli elementi, `group.solidCount` i volumi fisici. `group.ids` elenca i membri in ordine di scena fino a 64 elementi. Le trasformazioni riportano anche `group.previousBounds`.
- `group.clear` riguarda le intersezioni fisiche nell'assetto indicato. Il motore considera i volumi solidi effettivi ai lati e sopra ogni apertura, confrontandoli con i solidi esterni al gruppo e i volumi invisibili di `boxes`. Due facce a contatto possono coincidere. Sono escluse le intersezioni interne al gruppo. `overlapCount` conta le coppie di volumi sovrapposte e `overlaps` dà fino a otto esempi con identificativi e limiti XYZ della zona comune.
- Con `requireClear:true` anche una sola sovrapposizione esterna residua impedisce di applicare la modifica. Omettendolo, il controllo rimane informativo e consente giunzioni intenzionali. I controlli sui personaggi, sui punti di recupero e sui percorsi richiesti restano attivi. La verifica riguarda la posa finale. Il gruppo cambia posizione istantaneamente e non trasporta giocatori o attori.
- Per `preview` o `edit` scegliere un solo campo fra `changes` e `transform`. Specificare da 1 a 1.024 ID esistenti, senza ripetizioni. Un discendente selezionato anche tramite il genitore si muove una sola volta. Se il genitore resta esterno al gruppo, il collegamento del figlio viene aggiornato nella posizione finale.
- `quarterTurns` è un intero da −3 a 3, predefinito 0. Per ruotare usare `pivot` in metri XYZ oppure il riferimento di origine di `align`. L'asse verticale passa per quel punto. Un quarto di giro positivo manda −Z verso +X e +X verso +Z. Un eventuale `translate` in metri XYZ si applica dopo la rotazione lungo gli assi del mondo. In 2D si possono allineare e traslare gli elementi sul piano XY, con eventuale `translate:[dx,dy,0]`. Le rotazioni disponibili conservano i solidi allineati agli assi del motore.
- Cambiano insieme dimensioni, asse e segno dello spostamento dei varchi, collegamenti ai lati, posizioni delle lampade e punti di recupero ancorati con `on`. Le coordinate assolute di recupero e i percorsi a punti fissi rimangono nel mondo. Per un controllo che segua l'apertura usare `through`. Per identificare la parete dopo la rotazione usare il suo ID testuale. I numeri dei singoli solidi seguono l'ordine dei lati nella nuova orientazione.
- Per Node usare `world.inspectElements(ids,version)`, `world.previewElements({transform},version,routes)` e `world.commitElements({transform},version,routes)`. Per `map-check.js` fornire `inspect:["id"]` accanto a `scene` per la sola misura, oppure `transform` accanto a `scene` per una revisione. Aggiungere `preview:true` per esaminarla senza applicarla. La scena restituita dopo una rotazione contiene gli offset di recupero già ruotati e si può ricaricare. Il controllo offline verifica i supporti dei punti di recupero nelle trasformazioni. Solo la sessione attiva conosce gli ingombri attuali dei personaggi.
- `node --expose-gc tests/bench/bench-transform.js --dense` verifica 4.000 rotazioni e l'ispezione di gruppi in mappe da 1.024 elementi. Con Chrome e Playwright locali, `--browser` confronta in memoria i fotogrammi prima e dopo le operazioni. `--memory` estende la prova a 400 quarti di giro. Non scrive immagini o progetti.

### Allineare due elementi e mantenere il contatto fra bordi

Per appoggiare un pianerottolo sull'ultimo gradino indicare i due punti da far coincidere. In una sessione 3D vuota con il giocatore all'origine, questi comandi creano una scala e un pianerottolo staccato. L'anteprima ruota il pianerottolo di 90° e verifica il cammino completo. Dopo l'applicazione si allunga e si ispessisce il pianerottolo.

```jsonl
{"op":"edit","expectedVersion":0,"changes":[{"id":"scala","add":{"center":[0,0.9,-3],"dimensions":[3,1.8,4],"stairs":{"axis":"z","count":9,"reverse":true},"coverage":1.1}},{"id":"base","add":{"center":[0,-0.1,1.5],"dimensions":[4,0.2,5],"coverage":1.1}},{"id":"piano","add":{"center":[6,-0.1,-3],"dimensions":[7,0.2,4],"coverage":1.1}}]}
{"op":"inspect","expectedVersion":1,"ids":["piano","scala"],"anchors":true}
{"op":"preview","expectedVersion":1,"transform":{"ids":["piano"],"quarterTurns":1,"align":{"from":{"id":"piano","anchor":"topMaxX"},"to":{"id":"scala","anchor":"stairsEnd"},"bind":true},"requireClear":true},"routes":[{"id":"salita","via":[[0,0,0],{"stairs":"scala"},[0,1.8,-9]]}]}
{"op":"edit","expectedVersion":1,"transform":{"ids":["piano"],"quarterTurns":1,"align":{"from":{"id":"piano","anchor":"topMaxX"},"to":{"id":"scala","anchor":"stairsEnd"},"bind":true},"requireClear":true},"routes":[{"id":"salita","via":[[0,0,0],{"stairs":"scala"},[0,1.8,-9]]}]}
{"op":"edit","expectedVersion":2,"changes":[{"id":"piano","set":{"dimensions":[4.5,0.4,8]}}],"routes":[{"id":"salita","via":[[0,0,0],{"stairs":"scala"},[0,1.8,-9]]}]}
{"op":"inspect","expectedVersion":3,"ids":["piano","scala"],"anchors":true}
```

Inizialmente il centro del bordo `topMaxX` si trova a [9.5, 0, −3] m. Dopo la rotazione il suo nome diventa `topMaxZ`. Il punto coincide con `stairsEnd` a [0, 1.8, −5] m anche dopo il cambio di spessore. Il centro finale del pianerottolo è [0, 1.6, −9] m. La prova in `before` fallisce per mancanza di appoggio. La proposta supera la verifica.

Con `anchors:true`, `inspect` restituisce in `group.anchors` i punti in metri dei soli ID espliciti, nell'ordine richiesto, fino a 32. Il resto di `group` include come sempre i discendenti. Ogni voce contiene `id` e `points` con i nomi disponibili per quell'elemento. In Node usare `world.inspectElements(ids,version,true)`, nel controllo offline `{"inspect":["piano","scala"],"anchors":true}` accanto a `scene`.

| Punti | Posizione |
|---|---|
| `center`, `top`, `bottom` | Centro del volume, della faccia superiore e della faccia inferiore. |
| `minX`, `maxX`, `minZ`, `maxZ` | Centro della faccia laterale alla coordinata indicata. |
| `topMinX`, `topMaxX`, `topMinZ`, `topMaxZ` | Centro del bordo superiore sul lato indicato. |
| `openingBase`, `openingTop`, `openingMin`, `openingMax` | Centro della soglia, centro sotto l'architrave ed estremi della soglia lungo l'asse di larghezza. |
| `stairsStart`, `stairsEnd` | Estremità inferiore e superiore della scala sulla linea mediana. |

Facce e bordi si riferiscono all'ingombro complessivo. Per verificare l'appoggio effettivo su una scala o il passaggio attraverso un'apertura usare anche `routes`.

- In `transform.align`, `from` appartiene al gruppo selezionato e `to` indica un elemento esterno. Con `copy` il punto di destinazione può appartenere all'originale. Il punto predefinito è `center`. La rotazione usa `from` come perno, quindi omettere `pivot`. Un eventuale `translate` aggiunge uno scostamento in metri lungo gli assi del mondo dopo l'allineamento.
- Per allineare solo alcune coordinate usare `axes` dentro `align`. Sono ammessi `x`, `y`, `z`, `xy`, `xz`, `yz`, `xyz`. In 2D usare solo X e Y. Per esempio, allineando i due punti `openingBase` di pareti parallele con `"axes":"x"` le aperture si centrano sulla stessa X conservando le rispettive profondità. Con `bind:true` il vincolo segue gli assi scelti. Ruotando insieme genitore e figlio ruotano anche questi assi.
- Con `bind:true` scegliere una sola radice e usarla in `from.id`. Il nuovo collegamento sostituisce un eventuale genitore esterno della radice e conserva i discendenti. Nell'esempio il motore registra `"attach":{"to":"scala","anchor":"stairsEnd","from":"topMaxZ"}`. Un `center` esplicito ridefinisce la distanza tra i punti. Usare `"attach":null` per sganciare il figlio. Se si elimina un varco o una scala, aggiornare nella stessa operazione i collegamenti che ne usano i punti, anche sul figlio.
- Senza `bind` il posizionamento è singolo. Per uno spostamento restano i collegamenti preesistenti. La copia conserva solo quelli interni. `group.align.from` e `group.align.to` riportano le coordinate di partenza e di riferimento. `group.align.result` riporta l'ID finale, il nome del punto dopo la rotazione e la sua posizione effettiva. `group.align.translate` misura lo spostamento complessivo di quel punto.
- `node --expose-gc tests/bench/bench-align.js --dense --memory` misura allineamento, ridimensionamento e propagazione su 1.024 elementi. Con Chrome e Playwright locali, `--browser` confronta in memoria i fotogrammi dopo annullamento, ripetizione, riapertura e ridimensionamento. Poi sale sul pianerottolo e colpisce il bersaglio articolato della prova tecnica.

### Duplicare una composizione e modificare solo la copia

Partendo dalla prova tecnica alla revisione zero, questi comandi creano un secondo varco 2,4 metri oltre il primo. Poi lo stringono a 50 cm, misurano il passaggio e lo riaprono a 1,1 m. Il primo resta largo 4,6 m.

```jsonl
{"op":"preview","expectedVersion":0,"transform":{"ids":["threshold"],"translate":[0,0,-2.4],"copy":{"prefix":"far-","lamps":false},"requireClear":true},"routes":[{"id":"primo","through":"threshold"},{"id":"secondo","through":"far-threshold"}]}
{"op":"edit","expectedVersion":0,"transform":{"ids":["threshold"],"translate":[0,0,-2.4],"copy":{"prefix":"far-","lamps":false},"requireClear":true},"routes":[{"id":"primo","through":"threshold"},{"id":"secondo","through":"far-threshold"}]}
{"op":"edit","expectedVersion":1,"changes":[{"id":"far-threshold","set":{"opening":{"width":0.5}}}]}
{"op":"walk","expectedVersion":2,"routes":[{"id":"primo","through":"threshold"},{"id":"secondo","through":"far-threshold"}]}
{"op":"edit","expectedVersion":2,"changes":[{"id":"far-threshold","set":{"opening":{"width":1.1}}}],"routes":[{"id":"primo","through":"threshold"},{"id":"secondo","through":"far-threshold"}]}
{"op":"state","ids":["threshold","far-threshold"]}
```

In anteprima il secondo percorso in `before` fallisce per ID assente e risulta percorribile in `routes`. La chiusura intenzionale omette la condizione sui percorsi. Aggiungendola anche alla terza riga, il motore respingerebbe la chiusura e la versione resterebbe 1. I due controlli `through` misurano i singoli varchi. Per verificare anche lo spazio fra loro usare un percorso continuo a punti. Se uno stipite sporgente impedisce l'avvicinamento diagonale, l'inseguitore prova ad allinearsi sul proprio lato e controlla che entrambi i tratti siano liberi prima di entrare.

- Inserire `copy` dentro `transform`. Si possono combinare la traslazione e la rotazione descritte sopra. `prefix` inizia con una lettera o cifra ASCII e accetta anche punti, trattini e trattini bassi nei caratteri successivi. Ogni nuovo ID concatenato deve essere libero e lungo al massimo 63 caratteri. Usare un nuovo prefisso per ripetere l'operazione.
- La copia comprende i figli, ricollega gli ancoraggi interni ai nuovi ID e stacca le radici dai genitori esterni, conservandone la posa trasformata. Ogni volume riceve un nuovo identificativo fisico. I punti di recupero e gli attori restano associati alla configurazione iniziale. `group.previousBounds` misura gli originali, `group.bounds` misura la copia. Con `requireClear:true` anche gli originali contano come ostacoli.
- Le lampade si duplicano per impostazione predefinita. Nella prova le due sorgenti disponibili sono già impegnate. `lamps:false` conserva materiale ed emissione e omette solo le sorgenti della copia. Il risultato riporta `group.copy.omittedLamps` pari a 2. Il gruppo aggiunge 31 elementi, 33 componenti visibili potenziali e 5 solidi. Restano i limiti di 1.024 elementi, 1.024 componenti e due lampade. Qualsiasi errore respinge il gruppo intero. Un solo `undo` subito dopo l'inserimento rimuove tutto il gruppo.
- Anche `map-check.js` accetta `transform.copy`. Per misurare copie e annullamenti usare `node --expose-gc tests/bench/bench-copy.js --dense`. Con Playwright e Chrome locali, `--browser` confronta in RAM i fotogrammi dopo annullamento, ripetizione e ricarica del checkpoint, poi tiene premuto W per misurare arresto e riapertura. Con `--browser --memory` misura anche la memoria di Chrome dopo 100 revisioni, attendendo ogni fotogramma sulla GPU.

### Verificare il passaggio con il corpo del personaggio

Con la prova tecnica aperta, inviare per esempio questo comando su una sola riga.

```json
{"op":"walk","routes":[{"id":"soglia","through":"threshold"},{"id":"rientro","through":"threshold","reverse":true},{"id":"linea","points":[[0,0,0],[0,0,-7]]}]}
```

`through` segue il centro dell'apertura di una parete 3D e considera un avvicinamento libero di 25 cm oltre l'ingombro del corpo su ciascun lato. Per un percorso fisso in XY o XYZ usare `points` con 2–32 posizioni dei piedi in metri, sempre con tre coordinate. In XY la Z coincide con quella del personaggio. Il controllo usa il motore isolato del giocatore o il profilo indicato da `actor` (0 per il giocatore, 1 per il primo attore). `crouch:true` richiede il percorso abbassati. `reverse:true` inverte la direzione.

Il risultato indica `pass`, `reason`, il segmento da zero, i passi simulati, la posizione raggiunta e, quando identificabile, il solido che blocca. Il controllo comprende gradini, statura, scostamenti laterali, continuità dell'appoggio e quota d'arrivo. Il personaggio segue i segmenti senza tentare deviazioni, salti o scatti. Gli altri attori non fanno da ostacoli nella prova. Il limite è 2.400 passi per percorso. Un esito `timeout` indica una prova incompleta. Dividere i percorsi lunghi.

Ogni comando ammette 1–8 percorsi facoltativi con nomi distinti. I percorsi di `walk` e `preview` servono alla misura. Quelli aggiunti a `edit`, `undo` o `redo` devono essere tutti percorribili per accettare l'operazione. Per controllare lo stesso accesso fin dall'avvio e a ogni revisione, aggiungere alla configurazione principale per esempio `"requiredRoutes":[{"id":"ingresso","through":"threshold"}]`. Un varco che deve chiudersi intenzionalmente può restare fuori da questo elenco.

In JavaScript usare `world.checkRoutes(routes,version)`, `world.previewElements(changes,version,routes)` e `world.editElements(changes,version,routes)`. L'anteprima restituisce `snapshot`, `before`, `routes` e `pass`. La modifica restituisce lo snapshot pubblicato. I buffer dei giunti sono condivisi in sola lettura. Per i tempi e la memoria usare `node --expose-gc tests/bench/bench-routes.js`. Con Playwright e Chrome locali, `node tests/bench/bench-compose.js --memory` verifica aggiunte, rimozioni e ripristino da una pagina vuota.

### Verificare anche i tratti tra varchi e scale

Per proteggere un intero tragitto da una stanza all'altra usare `via`. Il motore ricava le coordinate dai singoli ID ad ogni revisione e simula il cammino con un solo corpo. In questo esempio sulla prova tecnica alla revisione zero, la prima operazione crea un secondo varco e garantisce andata e ritorno. L'anteprima successiva prova a inserire un divisorio esattamente tra i due passaggi.

```jsonl
{"op":"edit","expectedVersion":0,"transform":{"ids":["threshold"],"translate":[0,0,-2.4],"copy":{"prefix":"far-","lamps":false},"requireClear":true},"routes":[{"id":"andata","via":[{"through":"threshold"},{"through":"far-threshold"}]},{"id":"ritorno","via":[{"through":"threshold"},{"through":"far-threshold"}],"reverse":true}]}
{"op":"preview","expectedVersion":1,"changes":[{"id":"divisorio","add":{"center":[0,1.1,-5.6],"dimensions":[5,2.2,0.1]}}],"routes":[{"id":"primo","through":"threshold"},{"id":"secondo","through":"far-threshold"},{"id":"andata","via":[{"through":"threshold"},{"through":"far-threshold"}]},{"id":"ritorno","via":[{"through":"threshold"},{"through":"far-threshold"}],"reverse":true}]}
{"op":"walk","expectedVersion":1,"routes":[{"id":"percorso","via":[[0,0,0],{"through":"threshold"},{"through":"far-threshold"},[0,0,-7.7]]}]}
```

In anteprima entrambi i varchi restano percorribili se controllati separatamente. I due percorsi completi si fermano al segmento 1 contro `divisorio`. All'andata `viaFrom` vale 0 e `viaTo` vale 1. Al ritorno valgono 1 e 0. La terza riga verifica che il tragitto reale sia ancora libero. La revisione resta 1.

- Scegliere una sola forma per percorso fra `via`, `through`, `stairs` e `points`. Dentro `via` un punto XYZ esplicito occupa una posizione e un riferimento occupa due posizioni, all'ingresso e all'uscita. Il totale deve essere fra 2 e 32. I 2.400 passi sono condivisi fra tutti i tratti. Anche le porzioni tra un'uscita e l'ingresso successivo richiedono un appoggio continuo.
- La direzione normale di `through` è verso −Z per un'apertura larga lungo X e verso +X per un'apertura larga lungo Z. `stairs` sale dal pianerottolo inferiore. Per esempio `"via":[{"stairs":"scala"},{"through":"porta","reverse":true}]` sale e attraversa la porta nel verso opposto a quello normale. Se si ruota una parete verificare il verso dopo la rotazione. In XY usare scale lungo X e punti sul piano del personaggio.
- `reverse:true` dentro una voce scambia i suoi due estremi. Sul percorso intero inverte anche l'ordine delle voci. `viaFrom` e `viaTo` indicano le voci originali contando da zero. Coincidono nel tratto interno a un varco o a una scala. `segmentFrom` e `segmentTo` danno le coordinate in metri dell'ultimo segmento esaminato e `pointCount` conta i punti risolti. Se un riferimento manca o ha un tipo incompatibile la prova termina prima del movimento, con zero passi e l'indice della voce interessata.
- La verifica misura una traiettoria esplicita. Gli inseguitori continuano a usare percezione e memoria proprie. Se la traiettoria verso il centro della seconda apertura taglierebbe lo stipite della prima, un inseguitore può allinearsi prima alla porta più vicina.

Nel browser i comandi `walk` e `preview` suddividono le verifiche di movimento per lasciare tempo ai comandi e al disegno. `walkSlices` conta le porzioni elaborate e `walkPauses` le volte in cui si è ceduto il controllo al browser. Se la geometria cambia durante il calcolo il risultato viene respinto. Prima di restituire l'anteprima il motore ricontrolla l'ingombro dei personaggi in movimento. In Node `world.checkRouteBatches(routes,version)` restituisce un generatore. Aggiungere come terzo argomento le modifiche per esaminare una proposta. Consumare con `.next()` fino a `done:true` e leggere il risultato in `value`.

Ogni `walk` esegue una nuova simulazione. Per anteprime e modifiche protette il motore riutilizza una verifica solo a parità di profilo, dimensione, postura, punti e solidi locali, inclusi ID e ordine. Conserva fino a 32 verifiche e complessivamente 4.096 solidi locali. Le modifiche, incluso l'annullamento, rimangono atomiche e sincrone. Per un intervento esteso eseguire prima l'anteprima e preferire la pausa per l'applicazione. `node --expose-gc tests/bench/bench-via.js --dense` confronta le operazioni su due e sedici varchi. Aggiungere `--memory` per 4.000 anteprime seguite da modifica o rifiuto. Con Playwright e Chrome locali, `--browser` misura gli intervalli grafici durante il percorso e verifica il rifiuto del divisorio.

### Misurare una linea o il tragitto di una sfera

Con la prova tecnica aperta, inviare su una sola riga questo comando. Le due misure usano lo stesso istante e le stesse coordinate in metri.

```json
{"op":"trace","rays":[{"from":[0,1.584,0],"to":[0,1.584,-10],"ignore":0},{"from":[0,1.584,0],"to":[0,1.584,-10],"radius":0.32,"solidsOnly":true}]}
```

Il primo raggio ignora il giocatore e può individuare il bersaglio oltre il passaggio. Il secondo verifica il percorso di una sfera di raggio 32 cm contro i soli solidi. Se si stringe il varco a 50 cm, restituisce `elementId:"threshold"` mentre il primo arriva ancora al bersaglio. È una misura a una quota, quindi per verificare la statura completa va usato anche il motore di movimento.

La risposta contiene da 1 a 64 risultati in `rays` nell'ordine delle richieste. `type` vale `clear`, `solid` o `actor`. `distance` misura lo spostamento del centro fino a `position`, `point` è il contatto in superficie, `normal` la normale. Sono disponibili secondo il caso `box`, `elementId`, `target`, `part` e `sphere`. Si possono passare `expectedVersion` per respingere una misura obsoleta e `ignore` su ogni raggio per escludere un ID attore. In JavaScript usare `world.trace(rays,expectedVersion)`. La misura non avanza il tempo e non produce eventi. Per verificare la memoria durante diecimila richieste da 64 raggi dopo mille revisioni usare `node --expose-gc tests/bench/bench-edits.js --trace`. Per leggere invece l'ultimo impatto reale inviare `{"op":"state","hits":true}` e leggere `lastHit`.

### Trovare un elemento nell'inquadratura e correggerlo per ID

Con una sessione live, `pick` risale da un punto dello schermo al componente metrico. `locate` fa il percorso inverso. Entrambi leggono l'ultima inquadratura completata dalla GPU, senza spostare la camera, sparare o far avanzare il tempo. Si possono usare anche in pausa. Nella stanza tecnica appena aperta, in formato 16:9, le righe seguenti individuano la fascia luminosa a destra della porta, controllano cosa c'è dietro e spostano la fascia insieme allo stipite.

```jsonl
{"op":"pick","expectedVersion":0,"points":[[0.743845,0.5]],"layers":2}
{"op":"pick","expectedVersion":0,"points":[[0.743845,0.5]],"solidsOnly":true}
{"op":"locate","expectedVersion":0,"targets":[{"id":"r-seal","face":"maxZ"},{"id":"threshold","component":2}]}
{"op":"preview","expectedVersion":0,"changes":[{"id":"threshold","set":{"opening":{"width":2.4}}}],"routes":[{"id":"uscita","through":"threshold"}]}
{"op":"edit","expectedVersion":0,"changes":[{"id":"threshold","set":{"opening":{"width":2.4}}}],"routes":[{"id":"uscita","through":"threshold"}]}
{"op":"state"}
{"op":"locate","expectedVersion":1,"targets":[{"id":"r-seal","face":"maxZ"}]}
```

La prima lettura restituisce `r-seal` e poi `threshold`. La fascia è decorativa, `solid` vale false e `parent` indica la parete da modificare. La seconda lettura filtra le decorazioni e trova subito la parete. Dopo la modifica attendere che `gpu.completedVersion` coincida con `version` prima di interrogare la nuova inquadratura. A parità di vista, il centro della faccia della fascia passa da circa `[0.74443,0.42260]` a `[0.63940,0.42260]`. Su altri formati partire da `locate` e usare `locations[0].uv` in `pick`.

- In `points` indicare da 1 a 16 coppie normalizzate `[u,v]` sul canvas. L'origine è in alto a sinistra, il centro è `[0.5,0.5]` e l'estremo inferiore destro è `[1,1]`. Per il centro del pixel di indici interi X e Y, partire da zero e usare `[(X+0.5)/larghezza,(Y+0.5)/altezza]`. Usare le dimensioni della stessa immagine da cui sono stati letti i pixel.
- Le risposte in `picks` seguono l'ordine dei punti. Ogni elenco `hits` contiene al massimo `layers` superfici d'ingresso, da 1 a 8, con valore iniziale 1. In caso di parità conta l'ordine nella mappa. Ogni contatto riporta `elementId`, indice `component`, `solid`, genitore diretto `parent`, faccia `face`, posizione `point` in metri XYZ, normale uscente `normal` e profondità `depth` lungo l'asse di vista. Gli spazi vuoti restano liberi. Le facce più vicine del piano di ritaglio anteriore e quelle oltre il limite lontano sono escluse.
- In `targets` indicare da 1 a 16 oggetti con `id`, indice `component` facoltativo da 0 a 63 e faccia facoltativa fra `minX`, `maxX`, `bottom`, `top`, `minZ` e `maxZ`. In assenza di faccia si misura il centro del componente. Il componente predefinito è 0. Per una parete con varco, 0 e 1 sono i lati negativo e positivo dell'asse dell'apertura e 2 è l'architrave. Per una scala si conta dal gradino inferiore.
- Ogni voce di `locations` indica il punto in metri, le coordinate `uv`, la profondità e il contatto in primo piano `front`, quando disponibile. Lo stato `clear` si riferisce solo al campione scelto. `covered` segnala una copertura, anche da parte di un'altra faccia dello stesso oggetto. `outside` indica un punto fuori dall'inquadratura, `missing` un ID o componente assente, `notSubmitted` un componente in campo escluso dall'invio, `clipped` un ingresso tagliato.
- La risposta `view` contiene progressivo `frame`, passo `tick`, frazione `alpha`, risoluzione, proiezione, posizione della camera, direzione e numero dei componenti metrici inviati. Passare `expectedFrame` per respingere una lettura se il fotogramma è cambiato nella sessione. La versione della mappa `expectedVersion` è sempre richiesta. Con `timings:true` la risposta contiene anche `queryMs`, il tempo della sola interrogazione nel browser. Il tragitto del comando fra terminale e pagina si misura separatamente.
- Per impostazione iniziale la misura riguarda le superfici ideali dei componenti metrici inviati. Le singole particelle possono lasciare interstizi. Attori, nuvole indipendenti ed effetti possono coprire lo stesso punto. Per includere gli attori aggiungere `actors:true` come descritto sotto. Per gli impatti fisici, comprese le scatole invisibili e i personaggi, usare `trace`. Per una verifica del movimento usare `walk`.
- In JavaScript live usare `session.pick(request)` con una delle due operazioni. Su CPU, `pickMetric(snapshot,frame,points,options)` e `locateMetric(snapshot,frame,targets)` in `engine/game/pick.js` considerano l'intera mappa. Usare il vettore `frame` di `createDrawPlan` prima del prossimo piano oppure copiarlo. Il banco `node --expose-gc tests/bench/bench-pick.js --memory` prova 2.000 revisioni di 1.024 componenti. Con Playwright, Chrome e pngjs locali aggiungere `--browser` oppure `--browser --xy` per confrontare in RAM il colore del pixel selezionato, lo spostamento, l'annullamento, il cambio di formato e le letture in movimento.

### Identificare un giunto RVP nell'inquadratura

Nella prova tecnica appena avviata, il centro dell'immagine cade nel vuoto dell'apertura e sul nucleo del bersaglio. Le prime due richieste isolano questa differenza. La terza localizza un punto sul nucleo, uno sul primo braccio e uno sullo stipite nella stessa inquadratura.

```jsonl
{"op":"pick","expectedVersion":0,"points":[[0.5,0.5]]}
{"op":"pick","expectedVersion":0,"actors":true,"points":[[0.5,0.5]],"layers":4}
{"op":"locate","expectedVersion":0,"actors":true,"targets":[{"actor":1,"part":0,"sphere":19},{"actor":1,"part":1,"sphere":7},{"id":"r-seal","face":"maxZ"}]}
```

In formato 16:9 e prima di attivare i comandi, la prima risposta ha `hits` vuoto. La seconda trova l'attore 1, parte 0, sfera 19. Il centro della sfera è circa a `[0.50744,0.50722]`. La sfera 7 sul primo braccio si trova circa a `[0.53822,0.49744]`. Il centro della sfera e la posizione di contatto sulla sua superficie hanno profondità diverse.

- Con `actors:true` le superfici metriche e i volumi degli attori partecipano allo stesso ordinamento per profondità. I contatti con `type:"actor"` riportano `actor`, `part`, `sphere`, `point`, `normal` e `depth`. Per ogni parte viene scelta la prima sfera raggiunta. Gli spazi vuoti fra sfere rimangono attraversabili. In caso di parità hanno precedenza le superfici metriche, poi l'ID attore minore, l'ordine di dichiarazione delle parti e l'indice della sfera. `solidsOnly:true` è riservato alla sola geometria metrica e non si combina con `actors:true`.
- In `locate` il numero di attore corrisponde a quello di `state`. Il giocatore ha ID 0 ed è selezionabile in XY se viene disegnato. `part` è l'ID RVP. Omettendolo si usa la prima parte dichiarata. Un corpo senza parti usa `part:null`. `sphere` parte da 0 ed è 0 se omesso. Una sfera davanti a quella richiesta può dare `covered` anche nella stessa parte. `inactive` indica una parte o un corpo senza salute nella posa inviata. `notSubmitted` indica un attore assente dall'invio. `missing` indica un riferimento inesistente.
- La lettura congela la trasformazione della posa mostrata e usa gli stessi giunti e gli stessi volumi di `fitParts` o `parts`, inclusi i cilindri e le scatole orientate. Le parti rotte escono dalla selezione al nuovo invio anche mentre si vedono i frammenti. Il volume approssima la nuvola. Non segue ogni singola particella dispersa. Per un tiro conta la fisica del passo, che può essere più avanti dell'immagine interpolata. In XY la camera osserva lungo Z e il proiettile viaggia nel piano XY. Può quindi colpire una sfera diversa della stessa parte.
- Per una prova su CPU, passare `world.actors` a `createPickFrames`, preparare `world.frame(alpha)` e il piano di disegno, quindi usare `begin`, `capture`, `complete` e `read` come in `tests/bench/bench-pick-actors.js`. Con `--memory --limit` il banco confronta 96 e 16.384 sfere. Con `--browser` oppure `--browser --xy` verifica sulla GPU la copertura temporanea, l'annullamento, la selezione del braccio, un colpo reale e la scomparsa della parte rotta.

## Misurare i tempi nel browser

Con `"timings":true` nella configurazione principale, già attivo nella prova tecnica, inviare `{"op":"state","timings":true}`. Leggere `gpu.timings` oppure `session.report(true).timings` da JavaScript. La finestra conserva al massimo 240 campioni attivi completati, occupando 7.680 byte per i tempi. La raccolta si ferma in pausa. L'elaborazione dei percentili avviene solo su richiesta.

- `intervalMs` misura gli intervalli fra le chiamate di animazione che hanno inviato un fotogramma. Include eventuali occasioni saltate per coda piena. `peaks` elenca i tre intervalli maggiori.
- `simulationMs` misura i passi della simulazione. `encodeMs` comprende preparazione del disegno, aggiornamento eventuale delle ombre e invio. `queueMs` termina alla notifica di completamento in JavaScript e comprende l'attesa dietro a lavori precedenti. Il primo intervallo precede queste operazioni. Evitare di sommarlo alle altre misure.
- Con orologio del browser a decimi di millisecondo, 16,7 ms supera numericamente 16,67 ms anche a cadenza regolare. Per interpretare `over16_67ms` controllare anche percentili, `gpu.skipped` e `dropped`. La prova non misura il ritardo del monitor.
- `node --expose-gc tests/bench/bench-edits.js` ripete mille modifiche del varco con componenti collegati e ombre, verificando memoria e coerenza dei volumi. Alla prima variazione geometrica il motore conserva un solo strato statico delle ombre, 256 KiB aggiuntivi in RAM. Alle successive correzioni degli stessi elementi ricalcola solo la parte variabile. Il trasferimento della griglia alla GPU rimane completo.

### Adattare la risoluzione sotto carico

Con `budget.minScale` si può dare al browser un margine per abbassare la risoluzione interna quando i punti sono già al minimo. La prova tecnica usa la configurazione seguente.

```json
{"budget":{"min":90000,"max":228000,"target":60,"minScale":0.75},"maxPixels":921600}
```

- A 1, valore predefinito, la risoluzione interna resta fissa per una data finestra. Sono ammessi valori da 0,5 a 1. La scala vale per entrambi i lati dopo il limite di `maxPixels` e quello del dispositivo. Per esempio a 0,75 si può scendere da 1280 × 720 a 960 × 540. Scendono anche i diametri dei punti espressi in pixel fino al minimo di un pixel. La finestra, gli angoli della camera e le misure fisiche rimangono invariati.
- A budget minimo servono dodici intervalli lenti consecutivi o quattro campioni consecutivi con la coda piena per scendere di un ottavo per lato. Un intervallo puntuale riduce il conteggio di uno. La riduzione successiva attende almeno 45 campioni. Dopo 180 intervalli regolari si recupera un gradino di risoluzione. Tornati alla scala piena, continua il recupero dei punti.
- `state` riporta `gpu.width`, `gpu.height`, `gpu.scale`, `gpu.pointBudget` e `gpu.resizes` dell'ultimo invio completato. Il conteggio riguarda i cambiamenti di scala richiesti dal regolatore. Un calo di risoluzione aiuta soprattutto quando il costo dipende dal numero di pixel. Il tempo di simulazione e il carico delle altre applicazioni restano da misurare.
- Con Chrome e Playwright locali, `node tests/bench/bench-resolution.js` usa intervalli controllati per verificare la riduzione e il recupero sulla GPU reale. Con `--xy` verifica che il mouse colpisca la stessa parte di un bersaglio 2D alle due risoluzioni. Le frequenze di questa prova sono simulate. Per misurare la traiettoria a 960 × 540 usare `node tests/bench/bench-surfaces.js --contact --low-res`.

## Densità delle superfici e illuminazione

In `elements` il parametro `coverage` da 0 a 2 è opzionale. A zero si usa `size` in pixel. Un valore positivo esprime il raggio dei dischi nel piano della faccia in multipli della distanza media fra campioni. Il raggio segue il dettaglio effettivo anche quando il budget scende. I dischi si fermano ai bordi e si allungano con i giunti. Iniziare con 1,1 per un muro visto da vicino. Aumentarlo può coprire piccoli vuoti e aumenta le sovrapposizioni di pixel. Non cambia la collisione. La nuvola comune e i modelli caricati insieme devono rientrare nei 48 MiB del browser.

La proprietà principale `elementGrain` regola il contrasto fra le particelle della nuvola comune. A 1 si mantiene la variazione originale, a 0 si uniforma il colore. La prova tecnica usa 0,16. La scelta vale per tutta la sessione e conserva dimensioni, normali, ID e memoria della nuvola.

Per una nuvola metrica nativa, il motore usa le dimensioni XYZ del singolo componente per escludere i volumi interamente esterni a uno dei sei piani di vista. Il controllo conserva i bordi dei punti disegnati in pixel e funziona anche con camera ortografica. Leggere in `state` i campi `gpu.visible` e `gpu.culled` per le istanze inviate ed escluse dalla camera, `gpu.requestedPoints` per la domanda prima del limite e `gpu.droppedInstances` per le istanze scartate per capacità. `node tests/bench/bench-surfaces.js --frustum` confronta il controllo con quello basato sulla sfera che contiene il volume. Le normali istanze RVP con giunti o fratture mantengono i propri limiti conservativi.

Per gli elementi metrici con `coverage` positivo, le righe della nuvola contengono coppie di facce opposte. Il disegno sceglie una sola faccia per coppia in base alla camera. `gpu.points` riporta i punti assegnati dal budget e `gpu.submittedPoints` quelli inviati a disegno dopo la selezione. Gli attori e le nuvole libere mantengono il percorso completo. Per confrontare i due percorsi sulla stessa traiettoria usare `node tests/bench/bench-surfaces.js --pairs`.

Per ogni componente metrico immutabile che usa la nuvola nativa verificata, il disegno invia le tre dimensioni dentro i 128 byte dell'istanza. Si risparmiano 64 byte di giunto per componente visibile a ogni fotogramma. Nel browser le matrici restano disponibili a chi legge `instance.rig` e vengono costruite solo alla prima lettura. I dati dei giunti metrici sono di sola lettura e possono essere condivisi fra copie. Le articolazioni animate conservano il formato RVP di Vision.

In `state`, `gpu.inlineExtents` conta i componenti inviati in questa forma. `gpu.joints` conta i posti usati per giunti e parti staccate e `gpu.uploadedBytes` include anche la camera e le mappe di luce o contatto aggiornate nel fotogramma. Per confrontare i due modi di inviare la stessa geometria usare `node tests/bench/bench-surfaces.js --extent`. Il primo e il secondo caso usano lo stesso budget di particelle. Il secondo imposta `metricExtent:false` nelle opzioni di disegno. Il terzo misura il budget minimo. Il campo `instanceBytes` del banco considera soltanto istanze, giunti e colpi locali.

La configurazione accetta un oggetto `lighting`. Esempio con luce direzionale, due emisferi di luce diffusa, una sorgente locale e foschia.

```json
{
  "lighting": {
    "directional": {"direction":[1,2,1], "color":[0.9,0.95,1], "intensity":0.8},
    "sky":[0.42,0.48,0.58], "ground":[0.14,0.10,0.08],
    "points":[{"position":[0,1.8,-1], "radius":3, "color":[1,0.58,0.2], "intensity":1.2, "shadow":1}],
    "fog":{"start":4,"end":26,"color":[0.12,0.18,0.24],"strength":0.7}
  }
}
```

Colori RGB lineari fra 0 e 1, intensità fra 0 e 16, direzione verso la sorgente. Al massimo due luci puntiformi. Posizioni, raggi e profondità lungo l'asse della camera in metri. La foschia agisce solo sulle particelle. La luce direzionale usa il parametro separato `shadows` descritto sotto. In assenza di illuminazione esplicita si conserva la resa iniziale.

### Lampade sugli elementi e ombre locali

Una sorgente fissa in `lighting.points` ha `position` assoluta. Una sorgente `lamp` su un elemento ha `offset` in metri XYZ rispetto al suo centro finale, inclusi gli spostamenti di `attach`. I valori predefiniti sono offset nullo, colore bianco, raggio 4 m, intensità 1 e ombra 0. Con `shadow:1` un muro opaco blocca la luce diretta. Con valori intermedi ne blocca una frazione. A zero si conserva la propagazione libera. La sorgente deve stare fuori dai volumi opachi. Usare un offset verso l'esterno per una lampada incassata.

Esempio per la configurazione con porta, stipite e luce della sezione sui collegamenti. L'anteprima sposta la lampada. La modifica successiva cambia anche la sua intensità mantenendo il colore, il raggio e l'ombra.

```jsonl
{"op":"preview","expectedVersion":0,"changes":[{"id":"porta","set":{"opening":{"width":4}}}]}
{"op":"edit","expectedVersion":0,"changes":[{"id":"porta","set":{"opening":{"width":4}}},{"id":"luce","set":{"lamp":{"intensity":0.8}}}]}
{"op":"edit","expectedVersion":1,"changes":[{"id":"luce","set":{"lamp":null}}]}
```

- `lamps` riporta le sorgenti degli elementi con ID e posizione assoluta. `proposedLamps` restituisce le coordinate dell'anteprima. Una lampada occupa un posto anche se l'elemento è diviso in tre parti da un varco. Le luci fisse occupano i primi posti. Oltre due sorgenti complessive viene respinto il gruppo intero. `lamp:null` rimuove la sorgente lasciando l'elemento e la sua `emission`.
- Solo i solidi di `elements` proiettano queste ombre. Gli attori, le nuvole libere e i volumi invisibili di `boxes` restano esclusi dal calcolo degli ostacoli. Per ogni lampada attiva si calcolano sei facce da 96 × 96 profondità, 216 KiB in RAM e altrettanti sulla GPU. Quattro confronti per pixel attenuano il bordo. Schermi sottili, angoli tra le facce e aperture lontane possono far filtrare luce o perdere dettagli.
- L'host riutilizza le mappe finché posizione, raggio e solidi interessati restano identici. Le mantiene disponibili dopo la rimozione per riusarle in caso di ripristino. `gpu.lampMaps` conta quelle attive, `gpu.lampBytes` i byte di profondità prenotati sulla GPU e `gpu.lampUploadedBytes` i byte inviati nell'ultimo fotogramma completato. Provare `node tests/bench/bench-surfaces.js --lamps` per confrontare il costo con e senza ombre locali.
- Per un'integrazione diretta creare una volta `const bake = createLampMaps(config.lighting,{live:true})` dal modulo `engine/game/lamp.js`. Passare a `draw` le opzioni `lighting:world.lighting` e `lampMaps:bake(world.map,world.lighting)`. Le profondità sono riusate alla modifica successiva. Per il solo `createMap` riservare gli eventuali posti fissi con `reservedLights`.

### Ombre di contatto degli attori

La proprietà facoltativa `contactShadows` alla radice attiva in 3D una zona di ombre mobili sul terreno. La prova tecnica usa questa impostazione.

```json
{"contactShadows":{"span":24,"strength":0.86,"reach":2.8,"maxActors":8}}
```

- `span` è il lato in metri della zona XZ centrata sulla camera, da 2 a 128 e predefinito 16. `reach` è la distanza verticale in metri oltre cui svanisce l'ombra, da 0,05 a 16 e predefinito 2. `strength` è la forza massima da 0 a 1, predefinita 0,8. `maxActors` limita gli attori vicini, da 1 a 32 e predefinito 16.
- Proiettano gli attori vivi con una nuvola visiva, escluso il giocatore. Impostare `castContact:false` su un attore per escluderlo. Le sfere delle parti seguono le pose e smettono di proiettare alla rottura. Senza parti si usa l'ingombro del corpo. L'ombra si allarga e si attenua quando il corpo si alza. Il calcolo considera i primi 256 gruppi, al massimo 96 sfere per attore e 768 complessive. Oltre i limiti il motore campiona le parti e dà precedenza ai corpi vicini.
- Per ogni posizione XZ si considera il piano solido metrico più alto sotto il centro dell'attore. Le pareti verticali, la foschia e la luce propria delle particelle restano inalterate. Il disegno consente rivestimenti fino a 3 cm sopra il piano e una tolleranza di 3 mm sotto. La mappa da 256 × 256 registra una sola quota per posizione. Su più piani sovrapposti prevale la quota più alta. Restano possibili perdite di dettaglio su gradini e bordi stretti. Le ombre di contatto approssimano l'oscuramento locale e sono indipendenti dalla direzione del sole.
- Per l'uso diretto creare una volta `const cast = createContactMap(config.contactShadows)` da `engine/game/contact-map.js`. Dopo `world.frame()` passare `contactMap:cast?.(world)` a `draw`. L'host lo fa automaticamente. I dati sono prestati fino al calcolo successivo. Il primo invio attivo occupa 524.320 byte sulla GPU. Gli invii successivi aggiornano le righe precedenti e quelle correnti. Senza variazioni o senza proiettori il trasferimento è nullo.
- Leggere `gpu.contactCasters`, `gpu.contactBytes` e `gpu.contactUploadedBytes` per attori attivi, memoria GPU e trasferimento più recente. `node tests/bench/bench-surfaces.js --contact` confronta la resa con e senza contatto. `node --expose-gc tests/bench/bench-edits.js --contact` verifica modifiche, movimento e memoria sulla CPU.

## Passaggio fra unità locali e metri

`createUnits(instance)` in `units.js` usa una posa con `scale` uniforme in metri per unità, `position` in metri e rotazioni in radianti. Aggiornarla con `set(instance)`. Le deformazioni dei giunti vanno applicate prima della posa. `toWorld` e `toLocal` convertono punti, direzioni, vettori, lunghezze e sfere. Solo i punti ricevono la traslazione. Velocità e accelerazioni si riferiscono alla posa istantanea e usano i secondi. Esempio per trasformare la gravità terrestre in un vettore locale.

```js
import {createUnits} from './engine/game/units.js'
const units = createUnits({scale:1/900,position:[0,1.5,-4]})
const g = units.toLocal.gravity(9.81)
const contact = units.toWorld.sphere({center:[0,90,0],radius:180})
```

Per un attore verticale si può impostare `"fractureMetres":{"radius":0.2,"cell":0.03,"impulse":2,"gravity":9.81,"groundY":0,"duration":0.6,"burn":0.3}`. Distanze in metri, impulso in m/s, gravità in m/s², durata in secondi, bruciatura fra 0 e 1. Il piano orizzontale usa la quota assoluta al momento dell'impatto. Scegliere una sola convenzione per attore. Il campo storico `fracture` resta in unità native. I valori omessi e il raggio finale di distruzione conservano i valori predefiniti nativi.

## Cielo, emissione e ombre dell'architettura

`sky` a livello principale imposta lo sfondo procedurale. Le tre tinte vanno dallo zenit all'orizzonte e fino al nadir. Omettere `sunDirection` per togliere il sole. `sunRadius` è il raggio angolare in radianti. L'orientamento della visuale cambia il cielo e il sole. La traslazione della camera li lascia fermi. La vista ortografica ha raggi paralleli, quindi il colore di sfondo è uniforme.

```json
{
  "sky": {
    "zenith":[0.065,0.205,0.41], "horizon":[0.99,0.66,0.42], "nadir":[0.11,0.16,0.22],
    "sunDirection":[0.228,0.255,-1], "sunRadius":0.062, "sunColor":[1,0.97,0.8]
  },
  "lighting":{"directional":{"direction":[0.228,0.255,-1],"intensity":2}},
  "shadows":{"center":[0,-5],"span":24,"strength":0.94}
}
```

- `emission` su un elemento, attore o istanza aggiunge il colore della particella prima di tinta e foschia. Intervallo 0–4. La luce emessa non si propaga ad altri oggetti.
- `shadows` abilita la proiezione degli elementi solidi verso il piano XZ. Indicare il centro XZ e il lato in metri della zona proiettata a Y zero. Per illuminare anche i piani alti con il sole basso, aumentare la zona e spostarne il centro nella direzione delle ombre. La direzione deve puntare verso una luce sopra l'orizzonte. La componente orizzontale può misurare al massimo sei volte la verticale.
- La griglia da 256 × 256 registra la quota massima di intersezione lungo ogni raggio e interpola quattro confronti per pixel. La simulazione riutilizza la stessa memoria e aggiorna la griglia solo se variano i limiti dei solidi metrici. Gli attori e le nuvole libere possono ricevere ombre. Le proiettano soltanto i solidi di `elements`. La risoluzione limita la precisione su aperture sottili. Il cielo e l'illuminazione sono indipendenti, perciò conviene dare la stessa direzione al sole e alla luce.
- `poses` supporta anche `{"driver":"cycle","period":3.5,"phase":0,"pose":{"leva":{"rotate":[0,0,20]}}}` per un ciclo sinusoidale e `{"driver":"impact","duration":0.74,"additive":true,"pose":{"leva":{"shift":[20,0,0]}}}` per la risposta all'ultimo impatto. Il tempo è quello della simulazione in secondi. La fase è una frazione di giro. Ogni strato sceglie un solo `driver` oppure `signal`. I segnali sonori esistenti conservano i loro nomi.

`node tests/bench/bench-surfaces.js` confronta sulla stessa traiettoria tre configurazioni con due passi di simulazione per fotogramma, attesa GPU e nessun file di scena. Con Chrome e Playwright disponibili, `node tests/bench/bench-probe.js` verifica il passaggio, la modifica errata e i colpi nel browser. Aggiungere come argomento una cartella privata esistente vuota per salvare tre schermate e un registro JSON. Le prove sono indipendenti dalla riproduzione musicale e non richiedono un progetto Vision.
