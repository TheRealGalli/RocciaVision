# Roccia Vision · regia a particelle

Per proporre riprese diverse parti da [Particelle in trasformazione](particle-states.md). Con `particle_catalog` passa `ideas` con una breve descrizione e gli ultimi effetti usati. Prova anche le trasformazioni della materia, per esempio da fiamma a pioggia e bagnato. Per trovare le regole fisiche di una singola famiglia chiedi `guide` con `{"topic":"particle-states","section":"index"}`, poi sostituisci `index` con un titolo, per esempio `Pendoli accordati`. Per leggere la pagina intera ometti `section`.

**[Studio 3D e VFX](studio.md)**. Usa prima il Mac. Atlas è la prima scelta per i modelli e le foto mancanti. Valuta il servizio specialistico solo per una necessità verificata con `studio_plan`. Usa `rig_pair` per legare le particelle a due pose, `face_curves` per le espressioni e `impact` per le fratture. Controlla `quality` e `delivery` prima della consegna.

**Roccia Vision 0.7 · [Regia MCP](regia-mcp.md)**. Usa `vision_preview` per una tavola temporanea e `particle_pack` per confrontare i formati.

**Roccia Vision 0.4 · [Cinema](cinema.md)**. Per i nuovi film usa particle_video con regia Cinema, già attiva. Per le ricette precedenti usa direction manual. I comandi specialistici sono disponibili con ROCCIA_VISION_TOOLS=full.

Per un modello, un ambiente 3D o un videoclip si parte da punti in uno spazio comune. La geometria dà a ciascun punto una posizione di riposo. Il materiale regola come prende la luce. Le formule decidono come si muove. La camera osserva la scena. La scelta del segno viene alla fine.

**[Scie e solchi](pose-path.md)**. Con `set.posePath` ogni punto cambia posa al passaggio di una traiettoria 3D. Per ricavare i tempi da pendenza, attrito, curve e salti usa `particle_catalog` con `slopeRide`.

## Dal modello all'inquadratura

1. Cerca il soggetto con `references` e scegli il progetto con `project`. Per una rotazione usa `shot_check`. Una foto da sola documenta la parte visibile.
2. Per il 3D esistente usa `asset` con `project`, `path` assoluto e facoltativamente `count` e `time`. Converte il modello in RVP, copia le dipendenze locali necessarie e restituisce il percorso in `file`. Usa il percorso restituito anche se il nome è cambiato per evitare conflitti. A contenuto e impostazioni uguali riusa la conversione. `convert:false` richiede la sola copia del file.
3. Per costruire da zero usa `particles` con `source` e un nuovo `name`. Puoi dare una scena con oggetti chiusi, una geometria del laboratorio, una superficie parametrica, un disco o testo. Ottieni `assets/name.rvp`. Per riutilizzare il file basta `source`, senza ripetere `name`.
4. Cerca materiali, effetti, segni, ambienti, sfondi e camere con `particle_catalog`, filtrando per `kind` e `query`. Con `project` e `file` lo stesso comando elenca le parti di un RVP. Consulta `worlds` per i parametri del singolo mondo.
5. Con `particle_video` salva la sequenza di inquadrature. In alternativa `particles` senza nome restituisce un singolo `act` da inserire in `write.data.acts`. Verifica `cue_sheet`, `sheet`, `look` e `check`, poi usa `render` con `as:"film"` e segui `job`. Controlla prima, durante e dopo l'attacco.

Un modello salvato con la propria trama e un secondo volume composto da sei lettere

```json
{"project":"studio","source":"assets/corona.rvp","count":98304,
 "target":{"text":"ROCCIA","font":"anton","depth":42,"spacing":0.065},
 "effect":"return","material":"original","mark":"rings",
 "camera":"orbit","motion":{"turn":[-20,12],"tilt":[12,0],"distance":[1850,1550]}}
```

Per riprendere la stessa corona usa `source:"assets/corona.rvp"`. Il bersaglio può essere un altro modello. Il motore avvicina le superfici ordinando i campioni nello spazio. La corrispondenza è geometrica. Un viso o un rig richiedono controlli specifici. Le scritte estruse accettano fino a quattro righe e 64 caratteri, con font anton, manrope o mono. Verifica simboli e legature.

## Macro su un punto RVP

Per un dettaglio mobile scegli un punto della parte e dichiara quanti metri vale un’unità locale. La scala si ricava da una misura nota. Per esempio, un diametro di 20 mm su 1.000 unità vale 0,00002 m per unità. RVP conserva le coordinate e l’ordine dei punti. La conversione fisica resta nella ripresa.

Con il campione sintetico di prova, questa richiesta a `particle_catalog` individua la punta della linguetta. Sostituisci file e indice con quelli del tuo modello.

```json
{"project":"studio","file":"assets/gauge.rvp","index":7,"metresPerUnit":0.00002}
```

L’indice parte da zero e si riferisce al file intero anche quando si sfogliano le parti. `point` contiene `part`, `position` a riposo e `positionMetres`. `boundsMetres` misura gli ingombri dell’intero file e di ciascuna parte elencata. Il centro degli ingombri della linguetta dista 2,2 mm dal perno. Per la cerniera usa i punti coincidenti 0 e 3, per l’estremità usa il punto 7.

La prima ripresa di `particle_video` centra l’origine locale. La seconda segue la punta sul giunto mentre la camera ruota. Il foro dell’anello misura 18,8 mm. La parete radiale misura 0,6 mm e la linguetta è spessa 0,2 mm.

```json
{"project":"studio","name":"misura","direction":"manual",
 "video":{"size":[360,640],"duration":2,"fps":60,"pointOrder":"balanced","shutter":0},
 "shots":[
  {"source":"assets/gauge.rvp",
   "macro":{"metresPerUnit":0.00002,"widthMetres":0.026,"distanceMetres":0.05}},
  {"from":1,"source":"assets/gauge.rvp","motion":{"turn":[-12,12]},
   "macro":{"metresPerUnit":0.00002,"widthMetres":0.006,"distanceMetres":0.01,"index":7,"part":2},
   "set":{"motion":[{"firstPart":2,"pivot":[480,0,25],"rotate":[0,0,"60*p"]}]}}
 ]}
```

- `widthMetres` misura la larghezza orizzontale sul piano del punto, perpendicolare alla vista. Con 360 pixel su 6 mm si ottengono 60 px/mm su quel piano. La prospettiva cambia le misure alle altre profondità. `distanceMetres` è la distanza dal punto. La camera compensa la scala di scena `set.scale × set.size / 900`. Se cambia il diametro fisico, aggiorna `metresPerUnit`.
- `index` e `part` vanno insieme. Senza entrambi si segue l’origine del modello. Il punto deve appartenere al prefisso selezionato con `count`. La regia verifica parte e coordinate a riposo sul buffer caricato. Se sostituisci o ricampioni la geometria, ricontrolla l’indice e ricompila.
- Usa `manual` o `cinema`, con tagli su entrambi i lati. I tagli sono automatici in assenza di `travel`. La camera gestisce distanza, lente e fuoco. Puoi regolare `motion.turn`, `tilt` e `roll` con valori, coppie o curve sui corrispondenti controlli della camera. `set.motion` accetta giunti affini, gerarchie e formule musicali. Mantieni fissa la trasformazione esterna durante ciascuna ripresa. Le deformazioni dei punti, le pose miscelate, il rig e la camminata richiedono un’altra ripresa.
- In macro la regia elimina la dispersione spaziale del primo modello e quella di proiezione della camera. Imposta di base luce nello spazio della scena e luminosità indipendente da `size`. Solo per sequenze interamente macro sceglie anche `pointOrder:"balanced"` e `shutter:0` se omessi. In un montaggio misto specifica questi due valori quando vuoi misurare un singolo istante. Il resto della sequenza mantiene le sue impostazioni.
- `timeline[].macro` riporta lente, scala, coordinate a riposo, pixel per millimetro, formato e prefisso effettivo. `completeSampling` indica se il budget assegnato al modello copre ogni riga attiva prima di visibilità, luce e ritaglio. Un punto può essere sul retro, fuori fuoco per un effetto successivo o nascosto. Il piano vicino esclude profondità sotto 14 unità di scena. Verifica gli spessori sottili con una vista laterale e un prefisso adeguato.

La proiezione usa coordinate relative all’origine del primo modello anche con due o tre livelli. In una composizione mantieni le posizioni assolute dei mondi nella ricetta. Vision calcola le distanze fra i livelli prima di passare alla precisione singola. Anche l’illuminazione dei modelli con `worldLight:1` e la posizione dell’eventuale lente gravitazionale seguono il riferimento della proiezione. La generazione dei singoli mondi continua a ricevere la posizione della camera nella scena.

- `projectionOrigin` è la traslazione rimossa in unità di scena. `absoluteTranslationStepPixels` stima il passo che avrebbe quella traslazione sul piano della mira in precisione singola. `translationStepPixels` vale zero per la componente comune rimossa. Rimangono gli arrotondamenti delle coordinate locali, le distanze residue fra i livelli, le rotazioni e la rasterizzazione.
- Per spostare l’intera composizione senza variare le distanze, applica lo stesso spostamento a ciascun livello. Un ambiente che genera i propri effetti in coordinate assolute può cambiare aspetto durante lo spostamento. Le ombre, i riflessi e le forze dipendono dal mondo scelto.

Il catalogo legge l’RVP a blocchi di massimo 8.192 righe. Fino a 4.096 parti raccoglie in un passaggio anche gli ingombri di ciascuna. Per un file con più parti utilizza una tabella di presenza da 2 MiB. Se la pagina richiesta contiene parti, la seconda lettura ne misura le estensioni e verifica che la sorgente sia la stessa. Un indice esplicito continua a riferirsi al file intero.

## Riconoscere i solidi di un RVP

Chiedi in chat di misurare le parti, distinguere un foro da un cilindro pieno e segnalare le quote incerte. Con `particle_catalog` seleziona fino a otto ID. `recognize:true` esamina tutti gli ID quando sono al massimo otto. La selezione è indipendente dalla pagina di ingombri. Questa richiesta usa il campione della sezione macro.

```json
{"project":"studio","file":"assets/gauge.rvp","metresPerUnit":0.00002,"recognize":{"ids":[1,2]}}
```

- In `recognition.parts`, `proposal` riporta il centro e una scatola con tre direzioni ortonormali destrorse in ordine di `halfSize`, oppure un cilindro con asse, raggi e semialtezza. `dimensions` contiene le quote intere nelle unità del modello a riposo. `metres` è disponibile fornendo la scala. `bore` è il diametro interno e `wall` la parete radiale. `axisEnds` identifica le estremità dell’asse sul quale può lavorare un perno cilindrico. Il vincolo e la funzione meccanica del giunto richiedono conferma.
- `rms` e `maxError` misurano la distanza dei punti dalla superficie stimata. `sampled` indica quanti punti hanno guidato la stima, al massimo 8.192 per parte. I residui finali coprono tutti i punti della parte. `coverage` sintetizza le zone osservate e `issues` segnala lacune, superfici ambigue o scarti eccessivi. Una cavità nascosta o un foro più piccolo della distanza fra i punti può sfuggire.
- Controlla `complete` prima del riuso. `recognition.fitParts` include solo le parti `accepted` o fornite con `manual`. È copiabile in `fitParts` oppure `parts` di un attore con lo stesso modello e la stessa scala. Per `uncertain` o `insufficient` verifica il modello e passa le quote note. Usa un prefisso RVP che conservi tutti gli ID selezionati.
- Per imporre una soglia alla stima usa `recognize.maxError` in unità native. Le quote manuali rimangono esplicite anche se la superficie differisce. Controlla gli avvisi anche su queste parti. Un basso residuo può nascondere l’errore di quantizzazione di `compact`, il cui passo è indicato da `coordinateStep`. Nelle tangenze esatte un piccolo scostamento può cambiare la parte colpita.
- Se il disegno **è noto** e allineato a XYZ, `orthogonalGrid` indica il passo comune dei centri, dei raggi e delle semidimensioni. Per esempio `"orthogonalGrid":1` richiede multipli interi di un’unità nativa. Se invece due cilindri obliqui hanno assi paralleli per costruzione, passa `"parallel":[19,120]` con i loro ID. Il vincolo conserva i centri distinti e quindi il decentramento. Le due opzioni sono alternative. Le stime compatibili conservano la proposta iniziale in `unconstrained`. Il riconoscitore rifiuta l’attivazione automatica delle parti incompatibili.

Per fornire le quote misurate di un solo pezzo lasciando la stima dell’altro, usa una richiesta come questa.

```json
{"project":"studio","file":"assets/gauge.rvp","metresPerUnit":0.00002,
 "recognize":{"ids":[1,2],"manual":[{"id":1,"anchor":[0,0,0],"cylinder":{"radius":500,"innerRadius":470,"halfHeight":25,"axis":[0,0,1]}}]}}
```

## Bagnato da un contatto

Per un urto simulato direttamente da Vision usa [rigid.contactWet](granular.md#impronta-di-un-urto-su-un-corpo-in-moto). Il motore ricava le coordinate locali dal movimento del corpo.

Chiedi di riportare sulla superficie dell’attore l’impatto misurato e di lasciare asciutti i passaggi nel foro. Passa a `particle_catalog` la sola opzione `contact`. Usa il risultato di una singola sonda del runtime, con `local` e `localNormal` nello spazio originale del modello. Il punto e la normale nel mondo servono a localizzare l’urto nella scena. L’impronta sulla parte articolata richiede le coordinate a riposo.

L’esempio riduce la risposta di una sonda continua ai campi necessari. Il passo 30 si conclude a 0,25 s e il contatto avviene a metà di quel passo, a circa 0,245833 s. La trasformazione fra metri e unità native richiede una scala uniforme.

```json
{"contact":{"target":1,"metresPerUnit":0.00002,"radiusMetres":0.00072,"depthMetres":0.00032,
 "tick":30,"hz":120,"attack":0.05,"halfLife":0.4,
 "hit":{"type":"actor","target":1,"part":2,"local":[370,0,35],"localNormal":[0,0,1],"fraction":0.5}}}
```

Per una sonda istantanea `trace` usa `from` in secondi assoluti del film. Per `sweep` passa il passo completato `tick` e la frequenza `hz`. Per un evento `type:"hit"` che contiene già `tick` e `time` interno al passo, basta `hz`. Queste ultime due conversioni presuppongono che la simulazione inizi al tempo zero del film.

Se `applied` è vero, aggiungi il contenuto di `set` alla ripresa di `particle_video`, mantenendo il movimento originale. Dopo un passaggio libero, un ostacolo della mappa o un altro attore, `set` è vuoto. Un impatto su una parte priva di coordinate locali richiede una misura più precisa.

`set.contactWet` combina il raggio tangente alla superficie, la profondità lungo la normale, l’orientamento della faccia e l’ID di parte. La dose raggiunge il massimo dopo `attack` secondi e si dimezza dopo altri `halfLife` secondi. `strength` e `set.wet` la modulano fra 0 e 1. Copia la stessa impostazione nelle riprese successive del medesimo modello per proseguire l’asciugatura attraverso i tagli. È un effetto superficiale locale. Superfici vicine della stessa parte con normali concordi possono richiedere una profondità ridotta.

È disponibile una sola impronta per livello. Sullo stesso livello si escludono `wetSource`, cambio di fase termico, vapore e rivestimento automatico `rain.relief.coat`. Per il gesto di una singola goccia usa l’impronta. Per un flusso continuo usa le sorgenti descritte in [Particelle in trasformazione](particle-states.md).

## Disegno procedurale con linee di particelle

Per costruire un solo soggetto in più passaggi leggi [Regia per livelli](regia-livelli.md). Puoi [estrudere profili](stroke-extrude.md), [isolare e dirigere i livelli](stroke-layers.md), [animare una medusa](line-creature.md), [disegnare una formula o un segnale](line-trace.md) e [staccare frammenti o bruciare una zona](fracture.md). I preset di rottura nel catalogo sono `impactDust`, `collapse` e `ignite`. Tutti operano sui punti dello stesso soggetto.

Usa `source.strokes` in `particles` o direttamente in uno shot di `particle_video`. Ogni tratto genera particelle native. Non serve un file intermedio. Le coordinate sono già quelle del motore, con Y verso l'alto e Z verso l'occhio. Due coordinate sottintendono Z zero. Lascia i punti entro ±900 inclusi spessore e copie. L'assenza di ricentraggio conserva esattamente i perni tra elementi.

- Una spezzata usa `points` e, se serve, `closed:true`. Con `cubic:true` usa il punto iniziale e poi due maniglie e un arrivo per ogni curva di Bézier. Per una testa usa ad esempio `{"ellipse":{"center":[0,180],"radii":[25,32]},"part":1}`. Il piano di `ellipse` può essere `xy`, `xz` o `yz`.
- Per una strada disegna due bordi con profondità diverse agli estremi. Per le strisce usa `{"points":[[-100,-200,-100],[100,-200,-100]],"repeat":{"count":5,"step":[0,0,50]},"part":2}`. La camera calcola la prospettiva. Le copie condividono la parte.
- Per un personaggio separa avambraccio e braccio con `part` distinti, assegna al gomito le stesse coordinate in entrambi i tratti e usale come `pivot` in `set.motion`. Collega i segmenti con `parent` e anima la rotazione con `kick` o una curva. Il movimento si progetta esplicitamente.
- `color` è un colore esadecimale a sei cifre. `width` indica la larghezza locale da 0 a 90, di base 1. `weight` sostituisce il peso stimato da lunghezza e spessore. Per accoppiare pose mantieni ordine, parti, copie, conteggio dei punti e pesi espliciti identici. Usa `paired:true` con i due RVP.
- Fino a 512 tratti e 4096 copie complessive. Prevedi almeno un campione per copia. Per riusare un RVP disegnato con `particles`, specifica `material:"line"`. Con sorgente diretta il materiale è automatico. Anche la regia Cinema conserva inquadratura e colori di base. Per spostare la camera scegli `camera` e `motion`.

## Figura di profilo e passi musicali

Per far attraversare un ambiente a una figura stilizzata, usa questo shot in `particle_video` o in `vision_preview`. Imposta i BPM in `video.music.bpm`. In due secondi a 120 BPM il bacino avanza di circa 499 unità.

```json
{
  "source":{"figure":{"height":520,"at":[-250,-260,0],"facing":1}},
  "count":32768,
  "set":{"motion":{"kind":"walk","phase":"beat","step":0.24}}
}
```

- `at` è il punto sul pavimento sotto il bacino a fase zero. `height` va da 40 a 1200, con valore iniziale 480. Il disegno di riposo deve restare dentro ±900. `facing` vale 1 verso destra oppure −1 verso sinistra. `width` regola il tratto, `color` e `farColor` distinguono gli arti vicini e lontani.
- `phase` misura passi cumulativi. Il valore iniziale `beat` conserva la camminata tra due inquadrature contigue dello stesso soggetto. La regia mantiene le particelle unite al cambio di camera. Usa `4*p` per quattro passi nell'inquadratura oppure un numero per congelare una posa. Senza `set.motion` ottieni la figura di riposo.
- Per mantenere lo stesso gesto durante un cambio di camera, ripeti la stessa sorgente e lo stesso movimento in inquadrature contigue. `clock:"sequence"` è automatico con `phase:"beat"`. Puoi anche impostarlo con `phase:0` per alzare una mano da fermo oppure con `phase:"4*p"` per distribuire quattro passi sull'intera sequenza. Nelle formule di passo, presa e rotazione, `t` conta i secondi dall'inizio della sequenza e `p` ne misura l'avanzamento da 0 a 1. Un `cue` modifica solo la progressione nel suo intervallo. La camera conserva i tempi di ogni inquadratura. Per ripetere il gesto a ogni stacco usa `clock:"shot"`, predefinito per numeri e formule diverse da `beat`.
- Per fare un numero preciso di passi usa `phase:{"steps":6,"delayBeats":1,"beatsPerStep":0.5}`. Il personaggio attende un battito dall'ingresso della sequenza, parte sul primo battito utile e si ferma dopo sei passi, due per battito. La partenza e la frenata occupano mezzo passo ciascuna. Ogni appoggio resta sulla cadenza. I valori iniziali sono attesa zero e un battito per passo. Con `align:"entry"` il movimento parte subito dopo l'attesa, anche tra due battiti. Il piano usa la griglia BPM, continua nei cambi di camera compatibili e richiede una sequenza offline. I gesti possono seguire segnali indipendenti.
- `step` misura l'avanzamento per passo in frazioni dell'altezza, da 0,05 a 0,27. Calcola la distanza come altezza × passo × variazione di fase. Il personaggio prosegue fuori campo se la camera resta ferma. Il movimento è una camminata di profilo su suolo piano. Le gambe sono risolte geometricamente, l'appoggio dura 1,14 passi e il braccio opposto accompagna ogni gamba.
- Per riusare la figura passa la ricetta a `particles` con `name` e `storage:"compact"` o `"exact"`. Conserva lo `shot` restituito, incluse le misure in `set.motion.figure`. `partsByName` elenca le 11 parti. Puoi cambiare espressione di fase e lunghezza del passo senza rigenerare il file. Per un ambiente indipendente usa `layers` con `source.strokes`.

### Mani, gesti e oggetti di particelle

Per sollevare un cerchio durante il passo, disegnalo rispetto al polso e indica dove portare la mano rispetto alla spalla.

```json
{
  "source":{"figure":{"height":510},"held":{"near":[{"ellipse":{"center":[0,28],"radii":[25,28]},"color":"#ff4422"}]}},
  "count":32768,
  "set":{"motion":{"kind":"walk","phase":"beat","reach":{"near":{"offset":[0.23,0.09],"amount":"smooth(.1,.68,p)","roll":"30*kick"}}}}
}
```

- `held.near` e `held.far` accettano da 1 a 64 tratti ciascuna. Le coordinate sono in unità di scena dal polso, con X verso destra anche se la figura guarda a sinistra. Le parti `farGrip` e `nearGrip` sono automatiche. Conserva anche `set.motion.grips` nello shot di riuso.
- `reach` funziona anche a mani vuote. Per ciascun lato, `offset` indica avanti e alto in frazioni di altezza dalla spalla in movimento. Il primo valore è positivo o zero, la distanza deve essere fra 0,09 e 0,352. `amount` passa dall'oscillazione naturale (0) al bersaglio (1, predefinito) mantenendo le lunghezze del braccio. Usa `phase:0` per gesticolare sul posto.
- L'oggetto rimane agganciato al polso e mantiene l'orientamento iniziale. Con `roll` puoi ruotarlo in gradi attorno al polso. Sia `amount` sia `roll` accettano formule musicali.

## Strada in prospettiva e attraversamento

`source.street` genera marciapiedi, segnaletica, lampioni e due file di edifici con ingressi e finestre. La distanza dalla camera determina la prospettiva. Puoi dirigere separatamente i singoli elementi grazie agli ID restituiti in `partsByName`. `layout` restituisce le coordinate di ogni edificio, del suolo e delle strisce. Mantieni lo `shot` restituito da `particles` se salvi la strada in RVP. Per il disegno diretto basta una ricetta senza file.

```json
{
  "source":{"street":{"blocks":5,"seed":8,"width":390,"ground":-185,"crossing":390}},
  "count":131072,
  "layers":[{
    "source":{"figure":{"color":"#ff4433","farColor":"#bd3444"}},
    "set":{"motion":{"kind":"walk","crossing":8}}
  }]
}
```

- In `street`, `crossing` è la coordinata Z delle strisce (da −640 a 650, `false` per ometterle). `width` va da 260 a 660 e `ground` da −320 a −100. `blocks` sceglie 2–8 edifici per lato. `seed` intero varia le proporzioni. Per dirigere il profilo dei tetti specifica `floors`, una coppia sinistra/destra per isolato dal vicino al lontano in una lista piatta, con valori da 2 a 12. `color` e `accent` scelgono il tratto e le luci.
- Nel movimento della figura, `crossing` è il numero intero di passi tra i marciapiedi. Il sistema ricava posizione e lunghezza del passo dalla larghezza della strada. Per partire da destra scegli `facing:-1`. Ometti `at` e `step`. Se scegli tu l'altezza verifica che ogni passo resti tra il 5% e il 27% della statura.
- Omettendo `phase` la figura attende sul bordo di partenza e si arresta su quello opposto dopo otto passi, anche quando il brano parte a metà. A 120 BPM il tragitto dura quattro secondi più l'attesa del primo battito. Per cambiare la cadenza passa per esempio `phase:{"beatsPerStep":0.5}`. Il numero di passi deriva da `crossing`. Il riferimento spaziale è il centro del bacino su terreno piano.
- `timeline[].walks` riporta tempi di partenza e arrivo in secondi video, durata del passo e `complete`. Se la sequenza finisce troppo presto, il rapporto segnala l'arrivo previsto. `vision_preview` campiona anche il movimento quando possibile.
- Per attraversare in un'inquadratura di durata arbitraria usa `phase:"8*p"`. Con `phase:"beat"` scegli invece il conteggio assoluto del brano, che può portare la figura oltre il bordo già all'ingresso. Gli shot già salvati con formule esplicite conservano questo comportamento.
- Per far reagire soltanto i lampioni usa `set.firstPart:2` e `set.lastPart:2` con `wave` sul livello della strada. I muri partono da 10, le finestre da 30, alternando sinistra e destra.

## Dal solco alla scena

Aggiungi `"effect":"unroll"` allo shot di una strada o di un disegno a tratti. `"effect":"rewind"` compie il gesto inverso. La curvatura avvolge le coordinate Z su un cerchio e riduce l'altezza. Anche una figura in movimento segue la piega. La GPU usa le particelle esistenti, con lo stesso ordine e gli stessi colori. Il disegno restituisce un solco stilizzato. Per un disco completo con etichetta usa la sorgente dedicata `disc`.

- Con `"cue":{"at":0.43,"prefer":"kick"}` la metà del gesto cade sul colpo selezionato. Senza cue è al centro dello shot. `timeline[].poseKeys` e `vision_preview` riportano il fotogramma. Quando sostituisci la curva con una personalizzata, controlla il tempo direttamente nella tua regia.
- `set.coil` da 0 a 1 regola la piega, anche con formule, curve o segnali. `coilSpan` è la lunghezza locale per giro, tra 100 e 10000. Vale 1670 per la strada e 1800 altrimenti. Valori più piccoli dell'estensione possono sovrapporre giri.
- `coilTilt` è l'inclinazione finale in gradi, 90 per una vista frontale. `coilSpin` ruota nel piano del solco. `coilShear` da −2 a 2 allunga i tratti verticali intorno al cerchio, 0 per la sola curvatura. Per i disegni sul piano XY conviene mantenere una componente verticale nelle linee.
- Gli altri livelli di particelle ereditano i controlli della piega del soggetto principale. Usa `set.coil:0` su un livello da mantenere indipendente. Verifica gli ingombri durante l'apertura, in particolare i tetti e i bordi vicini alla camera.

**Camera durante la piega.** Se la strada usa `unroll` o `rewind` e non specifichi camera, movimento o curve di camera, Vision stima gli ingombri delle facciate a 36 curvature. La camera `unfold` arretra e sposta il centro insieme alla piega. Al termine recupera la prospettiva immersiva, che può tagliare le facciate laterali. Per tenere ferma la camera scegli `camera:"locked"`. Per un controllo manuale con `unfold`, `motion.distance` è la coppia di distanze di riposo e di massima apertura, `target` e `targetEnd` i due punti di mira. Le misure sono stime della strada a riposo. Verifica gli altri livelli, i parametri animati e i cambi d'angolo in anteprima. I valori espliciti di `set.bright` prevalgono sulla compensazione delle alte luci.

## Geometria e articolazioni

Per creare una superficie senza triangoli intermedi, dai a `particles` una sorgente di questo tipo.

```json
{"project":"studio","name":"superficie","source":{
 "params":{"r":1},"grid":64,
 "parametric":[{"position":["r*cos(tau*u)","r*sin(tau*u)","2*v-1"],
 "part":0,"color":"#ffffff","metal":0.4,"light":1}]}}
```

Definisci da 1 a 64 superfici. Le coordinate `u` e `v` vanno da 0 a 1. Usa fino a 32 parametri numerici e un reticolo `grid` da 8 a 256 per stimare l'area, con massimo 524.288 celle totali. Le normali seguono le derivate locali, `flip:true` inverte il lato illuminato. Il colore accetta anche tre formule RGB tra 0 e 1. Assegna `part` a ogni gruppo che si muove insieme. La densità segue l'area salvo quote `share` esplicite.

**Due pose della stessa superficie.** Per ancorare i punti al materiale, usa le stesse formule, superfici nello stesso ordine, griglia, quote e numero di punti in entrambe le conversioni. Modifica solo un parametro comune, ad esempio `params:{"apertura":0}` nella prima e `params:{"apertura":0.3}` nella seconda. In entrambe imposta `referenceParams:{"apertura":0}` accanto a `params` dentro `source`. Il campionamento usa area, centro e scala della posa di riferimento. Identità delle parti e coordinate `u,v` restano stabili. Posizione e normale seguono la superficie corrente. Un parametro locale della singola superficie prevale su quello comune. Mantieni i punti entro ±900 unità. Con i due RVP ottenuti usa `set.paired:true` nello stesso shot di [visual_score](visual-score.md) o `particle_video`.

Per scegliere i perni leggi `particle_catalog` con `{"project":"studio","file":"assets/superficie.rvp","offset":0,"limit":32}`. Per ogni parte trovi numero di punti, estremi e centro del volume di ingombro. Quel centro è un suggerimento. Il perno reale può trovarsi sul bordo.

In un modello con parti da 0 a 3, la gerarchia di seguito fa seguire alla parte 3 il movimento del gruppo di base. Inserisci il blocco dentro `set` per definire `set.motion`. Il campo `motion` esterno a `set` regola invece la camera.

```json
{"motion":[
 {"name":"base","firstPart":0,"lastPart":2,"pivot":[0,0,0],
  "rotate":[0,"t*30",0],"shift":[0,"20*kick",0]},
 {"firstPart":3,"parent":"base","pivot":[0,80,0],"rotate":[0,0,"30*p"]}
]}
```

Ogni livello modello accetta fino a 32 articolazioni con intervalli inclusivi disgiunti. I perni sono in coordinate di riposo normalizzate. `scale` è positivo, `rotate` usa gradi, `shift` sposta XYZ. Le parti senza istruzioni restano nella posa iniziale rispetto al modello. Questa gerarchia muove gruppi rigidi. Per i pesi delle ossa e le forme correttive usa [rig_pair](rig.md).

Per un GLB animato conserva lo `shot` intero di [rig_pair](rig.md), compreso `set.midPose` quando presente. La posa intermedia recupera la traiettoria che un braccio perde se i punti attraversano il perno in linea retta. Con lo stesso `morph` puoi ancora guidare il gesto dalla partitura.

## Montaggio e partitura

`particle_video` compila da 1 a 128 inquadrature. La prima comincia a zero, le altre usano `from` in secondi, battute o sezioni. `name` alla radice è il video salvato. Dentro `shots` è il titolo dell'inquadratura. Qui gli attacchi sono solo dati di controllo, senza una traccia sonora.

```json
{"project":"studio","name":"montaggio",
 "video":{"size":[1080,1350],"fps":30,"duration":8,
  "music":{"timing":{"hits":{"kick":[1,3,5,7]}}}},
 "shots":[
  {"source":"assets/superficie.rvp","camera":"orbit","environment":"floor",
   "bindings":[{"target":"set.spin","signal":"kick","mode":"speed","base":3,"amp":15}],
   "curves":[{"target":"set.scatter","keys":[[0,0],[0.5,1],[1,0]]}]},
  {"from":4,"environment":"nave","layers":[{"environment":"fog","share":0.2}]}
 ]}
```

- `bindings` collega un segnale a un controllo numerico. `base` imposta il valore di partenza, `amp` il contributo, `range` i limiti. `mode:"speed"` integra una velocità. Per un valore diretto usa `position`. Lega uno o più segnali alla stessa proprietà.
- `curves` usa coppie ordinate di tempo e valore con `easing:"smooth"`, `"linear"` o `"pchip"`. Pchip mantiene lo slancio fra pose nello stesso verso e si ferma alle inversioni. Vedi [Cinema](cinema.md) per kickMotion, luce e inquadratura della posa. `time:"p"` segue il progresso da 0 a 1, incluso l'allineamento `cue`. `time:"t"` usa secondi dall'inizio dell'atto. Una curva sostituisce la base costante.
- `set` identifica il primo livello. Per quelli successivi usa ad esempio `layers.1.set.wave`. Puoi indirizzare anche `camera.distance`, `light.glow` e `marks.size`. Assegna alle variabili in `video.vars` nomi distinti dai segnali musicali.
- La risposta elenca fotogrammi, intervalli, accenti, segnali, avvisi e memoria della geometria. `timeline[].kickHits` conta gli attacchi di cassa tra l’inizio incluso e la fine esclusa dell’inquadratura, tenendo conto di `music.start`. Controlla gli avvisi se un'articolazione non contiene punti alla densità scelta. `modelBytes` è il budget simultaneo, `allModelBytes` il totale dei modelli distinti. `streaming` indica il caricamento a blocchi. Il video resta modificabile con `read`, `patch` e `versions`.

## Vinile ASCII e pavimento musicale

```json
{"project":"studio","source":{"disc":true,"tracks":24,"label":"ROCCIA","subtitle":"VISION"},
 "name":"vinile","count":131072,"mark":"letters","effect":"grooves",
 "set":{"roll":{"speed":"8+15*bass"},"wave":0.6,"groove":0.75},
 "environment":"chamber","share":0.28,"ambient":{"bright":1.8},
 "layers":[{"environment":"floor","share":0.22,"set":{"unison":1.1,"wave":1.35,"track":0}}]}
```

Il vinile ha diametro 900, due facce, spessore, etichetta e foro. La stampa entra nei campioni. La parte 0 è il bordo, da 1 a `tracks` ci sono i solchi, poi etichetta, inchiostro, foro e stroboscopio. Con `firstPart` e `lastPart` limita le deformazioni a un intervallo inclusivo. L'effetto grooves imposta l'intervallo in base a `source.tracks`. Riaprendo un file con un numero di solchi diverso da 24, scrivi `set.lastPart` esplicitamente. Per cambiare la densità ASCII scrivi `marks.cell:[6,8]` alla radice del video. Il segno `letters` disegna caratteri sulla superficie. Il bersaglio `{ "text":"ROCCIA" }` sposta l'intero volume fino a formare la parola.

## Ambienti e macchina da presa

Usa `environment` da solo oppure insieme a `source`. Il limite è di tre mondi nello stesso atto. `ambient` regola il primo ambiente. Aggiungi gli altri con `layers`. Le frazioni `share` riservano particelle a ogni ambiente, il resto va al soggetto. Le ricette si espandono in normali dati modificabili. Un `background` animato è un fondale separato, senza profondità propria.

| Ricetta per environment | Come dirigerla |
|---|---|
| nave, chamber, labyrinth | Sette campate. `form` passa da 0 a 1 a 2. `levels` controlla la ricorsione. Per attraversare l'architettura da sola lascia la camera nativa. Con floor la sala disattiva le sue lastre e la griglia si allinea alla quota del pavimento. |
| floor, net, wires | `unison` solleva tutta la scacchiera sullo stesso attacco, `wave` propaga l'impulso da originX e originZ. `net` tende le lastre in fili, `bend` avvolge la rete in un tunnel. Per una rete frontale usa net. |
| fog, shafts, veil | Bruma bassa, fenditure illuminate e varco per il soggetto. `clearing` lascia leggibile il centro. La composizione della luce è additiva e la nebbia attenua i propri campioni. |
| menger, sierpinski | `form` interpola due frattali con gli stessi indirizzi. `levels` varia la profondità di ricorsione. Per volare lungo il foro usa turn e tilt a zero e sposta la mira in Z. |
| mandelbulb, cathedral, attractor, superformula, chladni, gyroid | Studi geometrici integrati. Mantieni la camera nativa per gli interni cathedral e gyroid. Per chladni la figura segue la battuta o la curva `note` scelta. Nessuna stima automatica della nota. Prova il bulbo a risoluzione ridotta. |
| geo-tree, geo-sea, geo-valley, geo-tower e altre ricette geo- | Catalogo geometrico condiviso. I file prodotti da trace_outline, branch_growth, terrain_mesh e solve_chain possono anche diventare sorgenti e bersagli RVP. I contorni ricevono spessore, i rami diventano tubi e le catene sono campionate in posa. |

Una stanza, il pavimento che diventa rete e una bruma attorno alla camera

```json
{"project":"studio","environment":"nave","ambient":{"form":"2*smooth(0,1,p)","levels":5},
 "layers":[{"environment":"floor","share":0.32,"set":{"net":"smooth(.2,.8,p)","wave":1.25}},
           {"environment":"fog","share":0.16}]}
```

La camera accetta orbit, dolly, crane, dive, locked, vertigo e loop. In `motion` usa `target` e `targetEnd` per la mira, poi distance, turn, tilt, roll e lens come numeri o coppie iniziale e finale. Per vertigo scegli una sola focale iniziale. Le formule risultanti seguono il progresso musicale p. Controlla il passaggio vicino a pareti e pilastri. La camera non evita automaticamente le collisioni.

## Progettazione e simulazione

Con [machine_sim](machine-sim.md) puoi provare un motore e la sua trasmissione, misurare campi e traiettorie, collegare un circuito RLC a un attuatore lineare o preparare il montaggio a fasi di un modello. La ricetta restituisce dati e tracce native senza avviare un render.

Con [design_3d](design-3d.md) controlla misure e vincoli e usa `source:{design:...}` in `particles` o `particle_video`. Per simulare il movimento di scatole e sfere dal progetto verificato usa `rigid.design`.

Per calcolare una caduta una volta sola e conservarla attraverso le camere, usa [rigid](granular.md#un-solo-calcolo-per-le-camere) in `particle_catalog` e poi in `particle_video`. `fracture` dentro `rigid` separa i pezzi al superamento della soglia. Con [rigid.reduce](granular.md#ridurre-i-campioni-delle-pose) puoi ridurre le pose entro tolleranze esplicite dopo la simulazione. Con `particles.partition` assegni le celle a una nuova copia di un RVP esistente. Per frammenti di dimensioni diverse specifica gli stessi [tagli non uniformi](granular.md#tagli-non-uniformi) in `partition.cuts` e `rigid.fracture.cuts`.

## Grani rigidi in caduta

Per stimare gli urti in volo, conservare le pose e sincronizzare il suono, consulta [Grani rigidi](granular.md) e usa `particle_catalog` con la sola opzione `granular`. L'ambiente `granular` di `particle_video` resta disponibile per la sabbia procedurale.

## Fili e corde nel modello esistente

Leggi [Fili](fili.md) con `guide` e `topic:"fili"`. Per un impulso locale fra ancore fisse aggiungi `string` al giunto in `set.motion` per ogni gruppo di parti. Mantieni il disegno originale. Controlla `timeline[].strings` per la risposta della materia e confronta le immagini a camera ferma. Per una corda già piegata o chiusa segui invece il percorso di `wavePath`. Per l'arpa generata usa l'ambiente `strings`.

## Musica e materia

Usa `song` per leggere la partitura locale o `music` per analizzare un file autorizzato. Inserisci `music.file`, `music.timing` e, se presente, `music.voice` nel videoclip. Il solo BPM non genera attacchi. Con la sola mappa temporale puoi fare un provino muto.

- Per far viaggiare un colpo lungo un cavo usa `set.wavePath` con `{"points":[[0,0,0],[100,0,0],[100,0,50],[0,0,50]],"origin":0,"loop":false}`. Specifica 2–128 punti XYZ nello spazio locale della nuvola a riposo, almeno tre per un anello, senza ripetere il primo. `origin` è la frazione di lunghezza da cui parte l'onda. Sugli anelli percorre entrambe le direzioni fino al punto opposto. Attiva `wave` e scegli `waveSpeed` in unità locali al secondo. A 250 il percorso aperto qui sopra dura un secondo. Sostituisce `radial` anche per `strata`. Ogni particella segue il segmento più vicino in 3D alla posa iniziale, anche durante il movimento. Separa fisicamente i rami agli incroci per evitare ambiguità. Incompatibile con `face` e il ritratto integrato.
- Per una corda fissata a un’estremità usa `wavePath.reflection:-1`. Per un'estremità libera scegli `1`. I valori intermedi riducono la prima riflessione, `0` la disattiva. Il fronte riflesso torna alla stessa velocità. Se parti dall'interno, arriva una risposta da ciascun capo. Il capo che emette l'onda è escluso. Il modello considera solo il primo rimbalzo, su percorsi aperti. Per un anello resta attivo il percorso più breve.
- `wavePath.attenuation` (0–12, predefinito 0) smorza l'ampiezza con la distanza totale percorsa, anche al ritorno. Con `0.693147` resta metà ampiezza dopo un percorso intero e un quarto al ritorno. Tieni `wave` bassa quando i fronti si sommano. Lo stesso modello con gli stessi punti guida può riusare i dati GPU anche cambiando origine, smorzamento e riflessione tra due inquadrature.
- `waveTrack` per model e `track` per lattice scelgono 0 cassa, 1 basso, 2 armonia, 3 effetti, 4 rullante. `waveSpeed` su model e `speed` negli ambienti sono in unità al secondo. `radial:1` fa partire l'onda dal centro del modello. `groove` usa le bande dello spettro audio, dalla voce se presente, altrimenti dal mix.
- `scatter`, `ring`, `morph`, `texture` vanno da 0 a 1. Azzerando le deformazioni si ritrova la geometria iniziale. `textureScale` modifica la frequenza del rilievo. Blocca camera, luce, `spin` e `dust` per isolare il movimento. Per confronti pixel per pixel disattiva anche glow e whiteGlow.
- Affida la rotazione a `{"speed":"8+12*bass"}` per integrare la velocità. Un'espressione con il tempo assoluto moltiplicato per un colpo può far tornare indietro la figura.
- Per un nuovo materiale condiviso chiama `particles` con `{"save":"material","name":"rame","preset":{"about":"Rame venato","set":{"texture":0.7,"own":0,"rim":0.45},"colors":{"main":"#efa264"}}}`. Per un effetto usa `save:"effect"`. I nomi sono univoci e le ricette locali stanno in `projects/.particles`. Gli atti salvati conservano una copia dei valori anche dopo modifiche al catalogo.

## Formato e compatibilità

Con `effect:"breath"` la forma risponde alla curva continua `music.timing.signals.voice`. Per una forza diversa usa `set.elastic.drive` con `signal` e `gain`. Quando è presente `drive`, specifica `hit` solo se vuoi anche gli impulsi.

Con `storage` puoi scegliere `raw` per RVP1, `exact` per RVP2 compresso senza perdita o `compact` per RVP2 quantizzato. I due formati compressi preservano l’ordine dei punti e gli ID delle parti.

RVP1 conserva 12 valori float32 per campione, con posizione XYZ, luce, normale XYZ, metallicità, colore RGB e identificatore di parte. La riga è l'identità di riposo. Il file ha un'intestazione di 48 byte con controllo d'integrità e costa 48 byte per punto. Il lato maggiore è normalizzato a 900. Nell'MCP scegli da 100 a 1.000.000 campioni, con 262.144 come valore iniziale. I sottoinsiemi di un file salvato mantengono gli indici. La risoluzione del video determina quanti punti di disegno interrogano la superficie. Il buffer condiviso dei mondi ha un limite prudenziale di 128 MiB. Quando il totale dei modelli supera 48 MiB e il caricamento parziale risparmia spazio, la GPU riceve i modelli delle inquadrature attive, incluse entrambe le parti di una transizione. Riduci `count` o usa uno stacco netto se il picco è troppo alto. Questi dati escludono fotogrammi, buffer di lavoro ed encoder.

Il file salva una posa al secondo `time`, colori e texture campionati. Conserva il modello sorgente per rifare il campionamento, cambiare posa o esportare l'animazione originale. GLB con Draco, Meshopt o KTX2 richiedono una conversione esterna prima dell'importazione. OBJ statici fino a 500.000 triangoli, con MTL e map_Kd locale semplice. Le dipendenze OBJ devono rimanere nell'albero della cartella del file sorgente. STL ASCII o binario usa Z come asse verticale. PLY 1.0 ammette nuvole ASCII o binarie little endian con almeno 100 punti, RGB, normali e identificatori di parte facoltativi. Per PLY con facce o Gaussian splat serve una conversione. Il formato proprietario descrive una posa, senza animazione scheletrica automatica. La scrittura di un pacchetto esistente viene rifiutata. Usa un nome nuovo.

Per una scena nativa, `render as:model` crea un RVP. Per esportare triangoli, usa `as:mesh`. Per compatibilità la presenza dei vecchi parametri espliciti `model` o `detail` con `as:model` seleziona ancora GLB/STL. I videoclip precedenti restano leggibili. In write e patch MCP una scena rasterizzata in pictures o photo richiede `allowFlat3D:true` per confermare la scelta del piano. Le normali immagini e le riprese rimangono disponibili.

### Memoria delle pose

Per una posa RVP il caricatore locale legge le righe nel blocco destinato alla GPU. Con `paired:true` legge la destinazione nello stesso blocco. Se esiste `midPose`, elabora la terza posa in gruppi di 8.192 punti, riusando gli attributi duplicati della seconda. Un blocco temporaneo di posa occupa al massimo 384 KiB. Ogni file viene verificato fino alla fine, anche con un count ridotto. La parte non usata può richiedere un ulteriore blocco di lettura fino a 1 MiB. Il controllo dei materiali e degli ID precede il trasferimento. I modelli generati e le trasformazioni con corrispondenza spaziale possono richiedere copie aggiuntive.

Nel rapporto guarda prima `modelBytes`, lo spazio riservato ai modelli sulla GPU, poi `allModelBytes`, la somma per i modelli distinti. Se `streaming` è attivo, tornare a un'inquadratura già uscita dalla memoria può richiedere una nuova lettura. Il peso dei file, la memoria del processo e lo spazio GPU sono misure diverse.

### Scambiare una posa senza ricampionare

Usa `vision_lod` con `format:"ply"` senza count. Per una coppia esporta separatamente sorgente, destinazione e l'eventuale midPose. Rientra con `asset` senza count e conserva nel montaggio la relazione tra le pose, compreso `paired:true`. Il PLY salva i punti di una posa. Tieni anche la ricetta, gli RVP e il modello d'origine. I livelli ridotti hanno indici nuovi.

Il profilo `comment roccia_rvp 1` usa PLY 1.0 binario little endian con asse Y verticale e 55 byte per vertice. XYZ e normali sono float, RGB visibile è uchar, `part_id` e `rvp_index` sono uint. I float `rvp_light`, `rvp_metal`, `rvp_red`, `rvp_green`, `rvp_blue` conservano i valori da 0 a 1. Una modifica a un canale RGB visibile prevale sul valore di precisione corrispondente. L'importazione riordina per indice univoco da 0 a N−1 e mantiene il sistema di coordinate. Controlla normali unitarie e coordinate entro ±900. Se rimane solo una parte delle estensioni, l'importazione segnala l'errore. Se scompaiono sia il commento sia tutti i campi `rvp_*`, il file viene letto come scansione generica con normalizzazione e riordino.

## Terminale locale

```sh
node visions.js new studio
node visions.js import studio examples/models/corona.glb --count 98304
node visions.js catalog environment
node visions.js particles studio assets/corona.rvp --text ROCCIA
node visions.js inspect studio assets/corona.rvp
node visions.js lod studio assets/corona.rvp --format ply --saveAs scambio
node visions.js particles studio --recipe superficie.json
node visions.js direct studio montaggio montaggio.json
node visions.js check studio montaggio
node visions.js render studio montaggio --as film
```

Per gli ultimi quattro comandi salva le due ricette JSON di geometria e montaggio nei file indicati. Con `import --raw` puoi conservare una copia senza conversione.

Per verificare le funzioni dedicate esegui `npm run test:particles`. Il server locale parla JSON-RPC su stdio con `node mcp/server.js`.

## Coppie parametriche locali

Con due sorgenti inline `{parametric:[...]}`, `particles` e `particle_video` accettano `set.paired:true`
senza conservare pacchetti RVP. Usa la stessa parametrizzazione, ordinamento, conteggio, ID delle parti e
distribuzione dei campioni per le due pose. Fissa le quote o i parametri di riferimento quando cambia la
superficie. Il controllo confronta gli ID punto per punto durante la generazione. Verifica anche la
corrispondenza visiva a metà gesto. Il percorso a tre pose con `midPose` richiede ancora gli RVP.

Per conservare un asset procedurale, salva una ricetta di movimento con i parametri inline e la mappa
dei tempi senza audio. Tieni separati il generatore, la versione della ricetta, le prove numeriche e la
consegna. Un RVP importato senza sorgente riproducibile resta un originale.

## Profili, controlli e regia su due accenti

Con [profile_path](profile-path.md) genera la superficie a sezione variabile e i perni. Verifica gli appoggi assiali con [seat_check](seat-check.md). Per case, giardini, quote e piscine parti da [site_section](site-section.md). Conserva le unità della verifica prima di scalare il modello. Con [motion_phrase](motion-phrase.md) genera curve su due accenti. Per faccette e metalli prova il [materiale studio](studio-light.md).

Per attenuare gli strati posteriori e contenere i riflessi usa [video.occlusion e light.pointShoulder](studio-light.md). Per stimare se una punta sfiora un ostacolo fra due fotogrammi usa [sweep_check](sweep-check.md).
