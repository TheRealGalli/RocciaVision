# Grani rigidi in caduta

Per una cascata decorativa di sabbia usa `particle_video` con `environment:"granular"`. Per sapere **quali pezzi si toccano e quando**, prova il solutore CPU con `particle_catalog` e la sola proprietà `granular`. Ogni grano conserva un ID, una posizione e un orientamento. Per rifinire una scena riprendi gli ID, le dimensioni, le forme e i tempi della regia originale. Le capsule sono un’approssimazione della nuvola. Verifica gli ingombri visivamente e misura gli scarti.

## Prova MCP

La prova è in memoria. Due grani sferici arrivano da direzioni opposte e si urtano in volo. Dimensioni, velocità e gravità devono avere unità coerenti. Qui le distanze sono in metri e la massa in chilogrammi.

```json
{"granular":{"hz":240,"steps":120,"every":30,"gravity":[0,-9.81,0],"floor":null,
 "bodies":[
   {"id":"A","radius":0.05,"position":[-0.15,1,0],"velocity":[0.5,0,0],"restitution":0.6},
   {"id":"B","radius":0.05,"position":[0.15,1,0],"velocity":[-0.5,0,0],"restitution":0.6}
 ]}}
```

Leggi `events` per l’urto verso 0,2 s. A e B invertono la velocità orizzontale, la gravità continua ad agire su entrambe. In `frames` verifica la rotazione con contatti decentrati. Controlla in parallelo `contacts:false` usando gli stessi dati iniziali. Confronta la posa di uno stesso ID dopo l’urto. La prova restituisce dati fisici. Per applicare il movimento alle parti di un video usa il blocco `rigid` descritto più avanti.

- `steps` è il numero di passi, `hz` la frequenza e `every` l’intervallo in passi tra le pose. Il risultato include inizio e fine. Senza `every` ottieni le sole pose estreme.
- L’anteprima MCP ammette 32 corpi, 2400 passi, 96 pose di singoli corpi in totale e 32 KiB di risposta. Per contenere il lavoro, `n² × (1 + steps × maxSubsteps) × iterations` non deve superare 3 milioni. Con `linearCCD:true` usa `maxSubsteps + 4` nel calcolo. La lista conserva i primi 32 urti e avvisa se è incompleta. `diagnostics.impacts` registra il conteggio completo.
- `diagnostics.limitedTicks` deve essere zero. Se si raggiunge il tetto dei sottopassi, aumenta `hz` o `maxSubsteps` e ripeti. Confronta tempi, traiettorie e `maxPenetration` a frequenza raddoppiata. L’ultima misura è la massima sovrapposizione rilevata prima della correzione, nelle unità del modello. Controlla i contatti radenti con una ripresa ravvicinata.

## Geometria e movimento

- Ogni corpo richiede `position` XYZ del baricentro e `radius` positivo. `id` può essere un intero o una stringa univoca. Il valore automatico è l’indice in `bodies`. `length` è la lunghezza totale, punte comprese. Con il diametro o omettendola, il grano è sferico. Con una lunghezza maggiore è una capsula con asse locale `axis`, normalmente Y. La lunghezza del segmento centrale vale `length - 2 × radius`.
- `rotation` è un quaternione XYZW normalizzato. `velocity` è una terna di velocità lineare per secondo. `angularVelocity` è una terna di velocità angolare in radianti al secondo nello spazio del mondo. `mass` vale 1 di base. L'inerzia scalare `inertia` ha unità massa × lunghezza². Per una sfera uniforme si calcola con 0,4 × massa × raggio². Per capsule viene aggiunta un’approssimazione isotropa del contributo del segmento. Se hai le misure del materiale usa il momento medio ricavato dal modello.
- `release` è il secondo di rilascio, zero se omesso. Prima di quel momento il corpo rimane vincolato e trasferisce ai vicini solo la velocità cinematica esplicita, `heldVelocity` e `heldAngularVelocity`, di base nulle. L’API locale permette di aggiornare la posa trattenuta e le sue velocità prima di ciascun passo. Il motore conserva le velocità di lancio separate. Un supporto mosso dall’autore può cedere energia al sistema.
- `gravity` è l’accelerazione XYZ per secondo quadrato. Il valore standard è `[0,-9.81,0]`. Il piano orizzontale è a `floor:0`. Usa `floor:null` per il volo libero o la gravità orientata diversamente.
- `restitution` da 0 a 1 regola il rimbalzo, con valore iniziale 0,25. Per due grani si usa il coefficiente più basso. `friction` da 0 a 4 regola il limite dell’impulso tangenziale, con 0,45 iniziale e media geometrica nella coppia. La correzione della sovrapposizione agisce sulle posizioni. Le velocità cambiano per gravità e impulsi.
- `hz` è un intero da 1 a 10000, 240 di base. `iterations` da 1 a 32, inizialmente 4. `maxSubsteps` da 1 a 512, inizialmente 64. I sottopassi adattivi limitano la distanza per passo stimata da velocità e rotazione. La ricerca usa intervalli sovrapposti seguiti dalla distanza fra i segmenti delle capsule. È una simulazione discreta. Restano possibili contatti mancati con accelerazioni brusche, pose esterne spostate istantaneamente o velocità estreme.
- `substepFrame:"world"` usa le velocità assolute per scegliere i sottopassi ed è il valore iniziale. Con `substepFrame:"relative"` il motore sottrae il punto medio delle velocità estreme di ciascun asse prima di stimare i sottopassi. Così una velocità comune non aumenta da sola il lavoro richiesto. Posizioni, velocità e punti di contatto restano nel riferimento originale. Questa opzione vale per `granular` e `rigid` con `floor:null` e soli corpi 3D liberi da subito, senza `fixed`, `track`, `planar` o rilascio ritardato. Rotazione e gravità entrano ancora nella stima. Confronta `diagnostics.maxSubsteps`, `limitedTicks` e l’ora del contatto, specialmente se l’energia è vicina alla soglia di rottura.


## Urti rapidi in traslazione

Con un passo lungo una sfera può passare da un lato all’altro di una lastra senza toccarla in nessuna posa campionata. Per cercare il primo contatto all’interno del passo attiva `linearCCD:true` in `granular` o `rigid`. Il [confronto in due richieste AI](ai.md#ritrovare-un-urto-rapido) cambia solo questa opzione.

Usa fino a 32 sfere o scatole, inclusi gli eventuali frammenti, con `floor:null` e contatti attivi. Servono corpi liberi da subito o appoggi fermi. Escludi capsule, rilascio ritardato, guide, molle e vincolo planare. Il controllo si applica a due sfere, a una sfera contro una scatola e a due scatole. Le scatole possono essere inclinate, purché l’orientamento resti costante durante il tratto. Entrambi i corpi possono traslare.

Con un appoggio `fixed:true` imposta `gravity:[0,0,0]`. Se tutti i corpi cadono liberamente sotto la stessa gravità, l’accelerazione comune si annulla nel moto relativo. L’impatto viene localizzato lungo la traiettoria nel mondo, inclusa la caduta. Le soglie automatiche di velocità di impatto e rimbalzo sono zero in questa modalità. Puoi alzarle con `minImpactSpeed` e `bounceThreshold`. Per dimensionare i sottopassi sul moto relativo usa `substepFrame:"relative"`.

Per due scatole il motore usa gli stessi intervalli di sovrapposizione delle proiezioni di [explode.path](design-3d.md#esploso-di-montaggio). Verifica le normali delle facce e le direzioni perpendicolari alle coppie di spigoli. In un urto isolato, centrale e perpendicolare tra facce parallele, l’impulso risultante passa per i baricentri mobili. Lo stesso vale se tutta la faccia mobile poggia su una parete fissa più grande. Per un appoggio parziale o un urto decentrato il calcolo mantiene i bracci dei singoli contatti. Controlla la sensibilità a `iterations`. Il punto riportato rappresenta il contatto, senza una misura della distribuzione delle pressioni.

Il solutore avanza fino a poco dentro la prima finestra di contatto, applica gli impulsi abituali e ricalcola la traiettoria per il tempo restante. Una tangenza senza avvicinamento non richiede un impulso. In `rigid` le curve delle particelle conservano la posa al cambio di direzione anche con riduzione attiva. Le pose di `granular.frames` rimangono sulla griglia scelta. Il danno si decide alla fine del passo. In `exchange`, `sampleTime` indica ancora il termine del passo fisico.

- `diagnostics.linearCCD.splits` conta le suddivisioni aggiunte. Il massimo è quattro per passo oltre ai sottopassi ordinari. `diagnostics.maxSubsteps` include quelle effettive. `limitedTicks` continua a riferirsi al limite ordinario.
- `skipped` conta i confronti lasciati al metodo discreto con una scatola in rotazione, anche se comincia a girare dopo un colpo. Una coppia può essere contata più volte.
- `exhausted` conta i passi in cui sarebbe servita un’ulteriore suddivisione. Da quel punto fino alla fine del passo resta attivo il metodo discreto. Aumenta la frequenza e confronta gli esiti. Contatti multipli, sovrapposizioni iniziali, raggi minuscoli rispetto alle coordinate e urti quasi tangenti richiedono attenzione.

**Prova di rottura.** Una sfera da 1 kg, raggio 0,125 m e centro a X = −3 m, si avvicina a 20 m/s a una lastra libera di 3 kg, spessore 0,25 m, centrata in zero. Urto centrale senza attrito, restituzione 0,5. A 10 Hz con un solo sottopasso ordinario, il metodo discreto salta l’urto. Con la ricerca continua si misurano 0,1375 s, impulso 22,5 N·s e perdita cinetica 112,5 J. Una soglia di 100 J consente il distacco a 0,2 s. A 120 J la lastra rimane integra. Le soglie sono dati di prova. Per applicazioni reali servono misure sul materiale e sulla geometria.

**Due scatole.** Una massa di 2 kg a +21 m/s urta in asse una lastra di 6 kg a −3 m/s con gioco iniziale di 3,375 m. Restituzione 0,25 e attrito nullo. La velocità relativa di 24 m/s porta al primo contatto dopo 0,140625 s. La massa ridotta è 1,5 kg. Si ottengono impulso 45 N·s, velocità finali −1,5 e +4,5 m/s e perdita di energia cinetica 405 J prima dell’eventuale separazione. Per cambiare solo la velocità in una seconda prova vedi [l’esempio AI](ai.md#confrontare-due-velocità-di-impatto).

## Scatole con spigoli e appoggi mobili

- Un corpo con `size` XYZ al posto di `radius` è una scatola rigida. Tocca con facce, spigoli e vertici, si ribalta, rotola e si ferma in piano. Si può mescolare con sfere e capsule. Usa `iterations` da 10 in su per pile e appoggi.
- `fixed:true` crea un appoggio che non cade. `track` contiene righe `[secondi,x,y,z]` e lo muove. Anche sfere e capsule accettano `fixed`, `track` e `kicks`. Per rilasciare un corpo in movimento usa `track` con `release` positivo, ometti `fixed` e assegna `velocity` per il lancio. La velocità della traiettoria agisce sui contatti finché il corpo resta trattenuto. Evita inversioni di direzione nello stesso passo. `spring:{"hz":6,"damping":0.3}` lo fa cedere sotto il colpo e tornare, con la sua `mass`.
- Quando un appoggio a molla urta un corpo libero, l'impulso tiene conto di entrambe le masse. La sola correzione numerica della sovrapposizione sposta il corpo libero. In questo modo la correzione evita di caricare la molla. La compressione fisica continua con la velocità ricevuta nell'urto. Per urti multipli, molle contrapposte o pilotate, verifica il risultato a frequenza più alta.

- `kicks` contiene spinte istantanee `{"time":0.5,"velocity":[1,2,0],"angularVelocity":[0,0,-3]}` sommate al moto, applicate al primo passo da quel tempo in poi. `planar:true` tiene il corpo nel suo piano XY e lo fa girare solo attorno a Z.

Da Node, `rigidBeat(recipe,{body,hits,from,rest})` in `engine/core/rigid-beat.js` cerca le spinte più piccole che portano ogni urto sul colpo scelto. `hits` è una lista `{time,on}` con l'ID dell'appoggio. Restituisce la ricetta completa di `kicks` e lo scarto di ogni urto, dopo averla rieseguita dall'inizio per conferma. Più `tries` e `beam` danno soluzioni migliori in più tempo, un altro `seed` dà un'altra discesa. `rigidTracks(recipe,{seconds,at,parts})` trasforma le pose in curve per `music.timing.signals` e in giunti per `set.motion`, a riposo nella posa finale. Verifica con `node tests/particles/test-rigid-box.js`.

## Un solo calcolo per le camere

Passa a `particle_catalog` solo `rigid` per misurare gli urti senza scrivere. Usa poi lo stesso blocco alla radice di `particle_video`, con `project`, `name` e `shots`. La sorgente omessa crea i solidi 3D con le dimensioni fisiche iniziali. Con un modello già diviso assegna `source` al suo RVP. Il comando produce una regia modificabile. Per vedere un provino senza salvarla, i profili con `vision_preview` accettano la stessa ricetta in `recipe` senza project e name.

```json
{"rigid":{"seconds":1,"units":240,
 "bodies":[{"id":"box","size":[1,1,1],"position":[0,1,0],"mass":1}],
 "fracture":{"body":"box","grid":[2,2,1],"energy":0.1}}}
```

Per una ripresa su due camere, con taglio al mezzo secondo, aggiungi allo stesso livello di `rigid` questi campi.

```json
{"project":"studio","name":"urto","video":{"duration":1,"fps":30},
 "shots":[{"count":16384},{"from":0.5,"count":16384,"motion":{"turn":30,"tilt":12}}]}
```

- Il tempo `at` è l'inizio della simulazione in secondi video, zero di base. `seconds` è la durata simulata, in sua assenza vale la durata residua del video. Nel catalogo serve sempre. Le pose restano ferme prima e dopo. Il film dura almeno un secondo.
- `units` indica quante unità del modello vale un'unità del simulatore. `origin` è la posizione XYZ dello zero fisico nel modello. Di base valgono 1 e [0,0,0]. A riposo i solidi generati devono rientrare fra −900 e 900 su ogni asse. Con metri, kg e secondi l'energia è espressa in joule.
- Ogni corpo può indicare `color` in esadecimale e `part` come ID del modello. Senza ID la prima parte disponibile viene assegnata automaticamente. Con `part:null` un collisore agisce senza essere disegnato. Per la scatola che si rompe ometti `part` e usa `fracture.firstPart`. Il piano fisico non aggiunge una superficie visibile.
- La simulazione guida il primo modello di ogni ripresa. Per intercalare una ripresa indipendente usa `rigid:false` nella singola ripresa. Il tempo continua a scorrere. Evita altri movimenti sullo stesso oggetto. `set.motion` è riservato. Sono disponibili regia manuale e cinema. Per i solidi il motore sceglie di base tagli netti e camera ferma.
- `hz` controlla la fisica. `rigid.fps` sceglie la frequenza delle pose da 1 a 480, con un numero intero di passi fra due campioni. Di base è 60 Hz a 240 passi al secondo. Il motore conserva anche il passo del distacco, i primi otto urti e gli arrivi richiesti. La posizione è interpolata linearmente, l'orientamento segue l'arco breve fra quaternioni. Evita mezzo giro o più fra due campioni. L'ultimo passo intero determina la posa finale.
- Nel film salvato ogni giunto rimanda con un indice a `rigidTracks`. La stessa tabella serve tutte le camere. Il rapporto restituisce ID, numero di pose, urti, distacchi e avvisi. La mappa dei tempi del brano resta intatta. Conserva la ricetta breve per modificare materiali, forze o misure e ricalcolare.
- Fino a 32 corpi iniziali, 32 parti visibili in movimento, 100000 passi e 10000 pose complessive, inclusi gli urti. Il conteggio prudenziale somma per ogni passo il quadrato del numero dei corpi moltiplicato per sottopassi e iterazioni, fino a 30 milioni. Resta il limite del progetto di due milioni di caratteri. Per ridurre le pose usa `rigid.fps` o `seconds`. Ridurre `hz` cambia la fisica.

## Confrontare velocità di lancio

Aggiungi `compare` dentro `rigid` per provare da 2 a 12 valori sullo stesso assieme. `body` identifica un corpo mobile per ID o nome del pezzo in `design`. `axis` sceglie una componente di `velocity` nel sistema del mondo, `x`, `y` o `z`. Le altre due restano invariate. Ogni prova riparte dalla geometria iniziale, con lo stesso carico e senza danno ereditato dalle altre righe. Usa le unità fisiche del simulatore, con `design` sempre m/s anche per quote in mm. Un corpo `planar` può variare X o Y. La ricerca `beat` va eseguita a parte.

Prova in `particle_catalog` con metri, kg e secondi. Una sfera di 2 kg si avvicina a una lastra di 6 kg che si muove verso +Z. Entrambi i corpi sono liberi. La soglia di 100 J è un parametro illustrativo.

```json
{"rigid":{"seconds":0.3,"hz":100,"gravity":[0,0,0],"floor":null,"linearCCD":true,
 "bodies":[{"id":"sfera","radius":0.125,"mass":2,"position":[0,0,2.5],"friction":0,"restitution":0.5},
 {"id":"lastra","size":[1,1,0.25],"mass":6,"position":[0,0,0],"velocity":[0,0,2],"friction":0,"restitution":0.5}],
 "fracture":{"body":"lastra","grid":[2,1,1],"energy":100,"accumulate":true,"separation":0},
 "compare":{"body":"sfera","axis":"z","values":[-10,-8,-14,6],"apply":2}}}
```

| Velocità Z della sfera (m/s) | Primo urto (s) | Impulso (N·s) | Picco (J) | Residuo (J) | Distacco (s) |
| --- | --- | --- | --- | --- | --- |
| −10 | 0,1875 | 27 | 81 | 19 | — |
| −8 | 0,225 | 22,5 | 56,25 | 43,75 | — |
| −14 | 0,140625 | 36 | 144 | 0 | 0,15 |
| 6 | — | — | 0 | 100 | — |

La distanza iniziale fra le superfici è 2,25 m. Nella terza riga la velocità di avvicinamento è 16 m/s, la massa ridotta è 2 × 6 / (2 + 6) = 1,5 kg e la restituzione è 0,5. Si ottengono un impulso di 1,5 × 1,5 × 16 = 36 N·s e una perdita cinetica di ½ × 1,5 × (16² − 8²) = 144 J. Il taglio assorbe 100 J. Il distacco avviene a fine passo. Passando a 200 e 400 Hz, l’urto rimane a 0,140625 s e il distacco passa a 0,145 e 0,1425 s.

- `compare.rows` conserva l’ordine dei valori. `impacts` conta gli urti della scena. `first` riporta il primo urto globale anche con `eventLimit:0`. Può riguardare altri corpi. Vale `null` in assenza di urti. `time` e `detachedAt` includono `at`. L’impulso è espresso nelle unità del simulatore anche se si richiede `exchange`.
- `breaks` conta i distacchi, `detachedAt` indica il primo o vale `null`. `peak` misura il massimo lavoro stimato di un singolo colpo, `remaining` il lavoro residuo del modello di danno. Entrambi valgono `null` senza `fracture`. Con gruppi può esserci distacco parziale con residuo positivo. Più urti possono cambiare ordine al variare della velocità. Le righe non determinano una soglia generale.
- Controlla `limitedTicks`, `skipped` ed `exhausted` su ogni riga. Gli ultimi due contatori si riferiscono a `linearCCD` e valgono zero anche quando è disattivato. Ripeti a frequenza maggiore prima di interpretare un urto mancato.
- `apply` è un indice da zero, di base 0. Solo la riga applicata produce le pose, i controlli sulla riproduzione, la sorgente e il rapporto completo per il video. Per riprenderla senza la serie, sostituisci la componente di `velocity` nella ricetta e togli `compare`. Vedi anche [la selezione dal riferimento AI](ai.md#serie-di-velocità-iniziali).
- I valori duplicati condividono il calcolo. Fino a 100000 passi in totale sui valori distinti e 30 milioni di unità di lavoro per i nuovi calcoli della richiesta. Per ricette piccole il processo può conservare l’ultima tabella e una sola simulazione completa. Cambiare scelta può richiedere il calcolo delle pose della nuova variante.

### Bilancio di ogni lancio

Se la ricetta contiene `fracture`, puoi leggere il [bilancio del lavoro](#bilancio-del-lavoro-di-frattura) di tutte le varianti con `compare.workInfo:true`. Nell’esempio della sfera e della lastra sostituisci solo `compare` con questo oggetto.

```json
{"body":"sfera","axis":"z","values":[-10,-8,-14,6],"apply":2,"workInfo":true}
```

Leggi `compare.rows[i].workInfo`. Qui `separation` nella ricetta è zero. I 44 J eccedenti la soglia nella terza prova sono dissipati. Con `fracture.separation:0.25` tornerebbero 11 J al moto dei frammenti e ne resterebbero dissipati 33.

| Velocità Z | Lavoro disponibile | Assorbito | Restituito al moto | Dissipato |
|---:|---:|---:|---:|---:|
| −10 | 81 | 81 | 0 | 0 |
| −8 | 56,25 | 56,25 | 0 | 0 |
| −14 | 144 | 100 | 0 | 44 |
| 6 | 0 | 0 | 0 | 0 |

- `rigid.workInfo:true` richiede il bilancio della sola variante scelta. Puoi usare le due opzioni insieme. In quel caso il bilancio in cima al rapporto coincide con quello della riga `apply`.
- I valori in tabella usano metri, kg e secondi per ipotesi. Per ottenere la dicitura `unit:"SI"` usa `rigid.design` o fornisci entrambe le scale in `exchange`. Altrimenti `unit:"solver"` indica le unità della simulazione. La conversione riguarda i bilanci. I campi `peak`, `remaining` e `first.impulse` della riga restano nelle unità del solutore.
- `row.skipped` conta le coppie escluse dal rilevamento continuo per rotazione. `row.workInfo.skipped` misura invece il lavoro disponibile scartato dopo un distacco nello stesso passo.
- Se la tabella e la simulazione scelta sono ancora in memoria, chiedere i bilanci o cambiare le scale di scambio riusa i calcoli. Per confrontare solo due grandezze puoi leggere le colonne `/value` e `/workInfo/dissipated` di `/compare/rows` col profilo AI.

### Lanci in unità SI

Nell’esempio della sfera e della lastra aggiungi `"exchange":{"metresPerUnit":0.5,"kilogramsPerUnit":3}` dentro `rigid` e `"si":true` dentro `compare`. Stai attribuendo scale fisiche diverse agli stessi numeri. Se parti invece da `rigid.design`, basta `compare.si:true`. Il progetto converte già le dimensioni in metri, anche per parti quotate in mm o cm.

Ogni riga conserva le misure del simulatore e aggiunge `si`. Per il lancio −14 la sfera si muove a −7 m/s sull’asse Z e la lastra a +1 m/s. La velocità relativa normale al primo contatto è 8 m/s. Con massa ridotta di 4,5 kg e restituzione 0,5 si ottengono un impulso di 54 N·s e una perdita cinetica di 108 J. La soglia del modello vale ora 75 J.

| Campo in `compare.rows[i].si` | Lancio −14 | Lancio +6 |
| --- | ---: | ---: |
| `valueMps` | −7 | 3 |
| `firstSpeedMps` | 8 | `null` |
| `firstImpulseNs` | 54 | `null` |
| `peakJ` | 108 | 0 |
| `remainingJ` | 0 | 75 |

I tempi restano in secondi. Il primo urto riguarda l’intera scena e può coinvolgere altri corpi. Entrambi i valori di contatto restano disponibili con `eventLimit:0`. In assenza di urti sono `null`. Senza `fracture` sono invece `peakJ` e `remainingJ` a valere `null`. Il picco e il residuo descrivono il modello di danno. Per il bilancio cumulativo aggiungi separatamente `compare.workInfo:true`.

Indicando con L i metri per unità e M i kg per unità, i fattori sono L per le velocità, ML per l’impulso e ML² per le energie. La vista richiede entrambe le scale per una scena con `bodies`. `units` e `origin` della visualizzazione non le sostituiscono. A parità di ricetta fisica e di indice applicato, la conversione usa la tabella e la simulazione ancora in memoria.

## Frequenza delle pose in rotazione

Quando una parte visibile rischia di ruotare di mezzo giro fra due pose, il rapporto aggiunge `sampling`. Il valore `peakRadPerSec` misura la massima velocità angolare usata nei sottopassi. Un impulso frenato subito dopo la rotazione conta. Una velocità impostata per un rilascio futuro resta esclusa. È una stima prudenziale a partire dal picco, anche se dura una frazione di passo.

- `recommendedFps` è la minima frequenza compatibile con lo stesso `hz` che tiene il picco sotto mezzo giro per intervallo e rispetta il limite delle pose. Copia il valore intero o decimale senza arrotondarlo in `rigid.fps`. A 120 Hz con 80 rad/s e 20 pose/s la proposta è 30 pose/s. Gli fps del video restano indipendenti.
- `sampling.poses` conta in anticipo tutte le parti mobili, comprese le celle ancora unite, la posa iniziale, gli urti conservati, i distacchi, gli arrivi a tempo e il passo finale. Il rapporto finale può contare meno pose dopo condivisione delle tracce, soste e riduzione.
- Se manca una frequenza applicabile, `reason` vale `hz` quando serve cambiare passo fisico o rallentare, `speed` quando persino 480 pose/s sono insufficienti, `poses` quando serve ridurre durata o parti mobili. Dopo un cambio di `hz` ricontrolla gli urti. La precisione delle collisioni si valuta separatamente da quella della riproduzione.
- Se il rischio emerge al primo passo, il motore può registrare la griglia suggerita durante la stessa simulazione, fino a 1024 pose preventive. Il riuso locale richiede che la frequenza proposta rimanga valida e che la ricetta fisica e gli urti da conservare coincidano. Le funzioni di movimento Node sono escluse. Se la seconda griglia manca, la nuova richiesta ripete la simulazione.

## Rottura e danno

La scatola ha un unico collisore fino alla rottura. La griglia `grid` divide i suoi assi locali in 2–32 celle complessive. La numerazione comincia da `firstPart` (zero di base), con X che varia più velocemente, poi Y e Z. Per `planar:true` usa una sola cella in profondità. La scatola deve essere mobile, con inerzia uniforme. Una sola scatola frangibile per simulazione.

Il simulatore confronta `energy` con una stima del lavoro perso all'urto. Per una coppia isolata usa il minore fra la perdita di energia cinetica relativa e la somma del lavoro normale stimato punto per punto, con gli impulsi, le velocità di avvicinamento e il rimbalzo di ciascun sottopasso. Per più colpi collegati vedi il [bilancio per passo](#bilancio-per-passo). Con la ricetta precedente il primo urto cade al passo 77, circa 0,321 s. Impostando `energy:100` la stessa caduta lascia il cubo unito. Confronta `damage.peak`, `absorbed`, `remaining` e `hits` prima di cambiare soglia.

Per far dipendere la soglia dalle dimensioni, scegli `energyPerArea` al posto di `energy`. Con metri e kg il valore è in J/m² di interfaccia. Ogni piano di taglio conta una sola volta. Per una scatola di 2 × 3 × 4 m con griglia `[3,2,1]`, i due tagli lungo X e uno lungo Y richiedono 2 × 12 + 8 = 32 m². Con `energyPerArea:0.5` la soglia è 16 J. Il rapporto `damage` fornisce `area`, `energyPerArea` e `threshold` anche prima della rottura. Il valore è un parametro da calibrare sulla simulazione. Infittire la griglia aumenta anche il lavoro richiesto.

Con `accumulate:true` i colpi distinti sommano il danno. Un contatto mantenuto fra due passi non genera un altro colpo. La soglia `minImpactSpeed` filtra anche gli urti che possono causare rottura. Quando la soglia è raggiunta i pezzi ereditano massa, orientamento, velocità e rotazione. `separation` fra 0 e 1 assegna alla separazione una frazione dell'eccedenza dell'ultimo colpo. Il valore iniziale 0,25 è una scelta artistica. Da quel passo in avanti i pezzi urtano fra loro e contro gli altri corpi. Le spinte future sul genitore cessano, come indica `cancelledKicks`.

La direzione delle crepe è prestabilita. Urti simultanei, appoggi in moto e tempi fra sottopassi sono approssimati. La simulazione serve alla regia. Non certifica la resistenza di materiali o strutture. Per la polvere decorativa resta disponibile `impact`.

## Dalle quote alla caduta

Puoi inserire in `rigid.design` una ricetta verificata da `design_3d`. Misure in m, cm o mm, poi posizioni, velocità, gravità e masse fisiche in metri, secondi e kg. Il motore ricava scala, origine, orientamenti e nomi dalle parti risolte. Ometti `units`, `origin` e `bodies`. I vincoli stabiliscono la posa iniziale. Dichiara gli appoggi fermi in `properties`. Con `density` in kg/m³ nella parte di progetto il risolutore usa la massa da volume e densità. Per ciascuna parte scegli una sola fonte fra `density` e `properties.nome.mass`. Omettendole entrambe la massa è 1 kg. Sono accettate scatole e sfere. Anche le sfere accettano `fixed`, `track` e `kicks`. Le proprietà `spring` e `planar` sono riservate alle scatole.

```json
{"rigid":{"seconds":0.2,"floor":null,"exchange":{},
 "design":{"unit":"mm","parts":[
  {"name":"base","size":[150,20,150],"at":[0,10,0]},
  {"name":"blocco","size":[50,50,50],"at":[0,95,0]}]},
 "properties":{"base":{"fixed":true},"blocco":{"mass":0.3}}}}
```

Per seguire gli eventi in altre applicazioni, usa `exchange:{"metresPerUnit":1,"kilogramsPerUnit":1}` con una simulazione espressa in metri e kg. Per `design` basta `exchange:{}`. Il formato `vision-rigid-events-1` distingue ora video, tempo locale, passo e ritardo di campionamento. Il punto è in metri, l'origine facoltativa di exchange è in metri, la normale va da B verso A. Energia e impulso in unità SI richiedono anche la scala di massa. Il rapporto conserva di base otto urti, oltre all'eventuale distacco. Controlla `truncated` e `totalImpacts`. Imposta `rigid.eventLimit` fra 0 e 256. Con zero ottieni il conteggio e l'eventuale rottura senza la lista. Sotto otto le pose restano identiche alla configurazione di base. Oltre otto il motore conserva anche il passo di ogni urto aggiuntivo richiesto, sempre entro il limite di pose.

## Arrivo su un colpo

Dentro `rigid` aggiungi `beat:{"body":"box","hits":[{"time":0.7,"on":null}]}`. I secondi partono dall'inizio della simulazione. `on:null` indica il pavimento. Altrimenti scrivi l'ID del supporto. Con una partitura in `video.music.timing` usa, in alternativa, `beat:{"body":"box","track":"kick","supports":[null]}`. Vengono scelti i primi colpi udibili distinti dopo la partenza, sottraendo `music.start` e `rigid.at`. Il catalogo autonomo usa i tempi espliciti. Leggi `beat.landings` per tempo video desiderato, tempo effettivo e scarto, `beat.kicks` per le spinte aggiunte in secondi locali.

La caduta semplice sul piano usa il calcolo balistico e una verifica del risultato. Le combinazioni complesse usano una ricerca limitata, fino a 16 corpi e 16 arrivi. La ricerca si svolge in un thread Node dedicato e può richiedere tempo. Per velocizzare i cambi di camera il processo mantiene l’ultima simulazione fino a 4096 pose e una ricetta di 65536 caratteri. Le modifiche ai tempi usati o alle proprietà fisiche invalidano il riuso. Con la frattura è ammesso un solo arrivo sul corpo che si rompe, senza posa finale imposta. Il motore ricontrolla la traiettoria e segnala uno scarto incompatibile.

## Dividere un modello esistente

Con `particles` usa un nome nuovo e la geometria di riposo della scatola. La richiesta seguente richiede una nuvola esistente in cui la parte 7 sia centrata a [0,240,0] e larga 240 unità per lato.

```json
{"project":"studio","name":"celle","partition":{"file":"assets/originale.rvp",
 "part":7,"position":[0,1,0],"size":[1,1,1],"units":240,"grid":[2,2,1],"firstPart":10}}
```

Il nuovo RVP `exact` conserva ordine e attributi decodificati dei punti. Cambiano solo gli ID della parte selezionata. Ogni cella deve contenere almeno un punto e l'intervallo degli ID deve essere libero. Usa lo `shot` restituito, la stessa scala, posizione, rotazione XYZW e griglia e `fracture.firstPart:10`. Controlla `minCount` prima di ridurre il numero di punti. La compilazione si ferma se manca una parte in movimento nel prefisso attivo. I modelli importati conservano le superfici esistenti, incluse eventuali cavità. Solo i solidi generati direttamente creano anche le facce di taglio.

Per riusare una simulazione già controllata dal catalogo passa `partition:{file,part,rigid}` a `particles` con `project` e un nuovo `name`. Copia in `rigid` l'ingresso di `particle_catalog`, anche se usa `design`. Il motore recupera posizione iniziale, rotazione, dimensioni, scala, origine, tagli e primo ID direttamente dalla ricetta. `part` indica la parte da sostituire nel file originale. Ometti tutti gli altri campi della partizione. Questa operazione controlla la geometria a riposo e scrive una copia. Non esegue la simulazione né la ricerca degli urti. Usa poi la stessa ricetta in `particle_video` con lo `shot` restituito.

## Tagli non uniformi

Se conosci già i punti deboli del blocco, usa `cuts` al posto di `grid`. Le tre liste seguono gli assi locali X, Y, Z anche quando il blocco è ruotato. Ogni numero è la distanza dalla faccia negativa divisa per la lunghezza su quell'asse. Inserisci frazioni strettamente crescenti fra 0 e 1. Una lista vuota lascia intatto quell'asse. Con `planar:true` la terza lista deve essere vuota.

```json
{"rigid":{"seconds":0.34,"units":100,
 "bodies":[{"id":"block","position":[0,1,0],"size":[1,1,1],"mass":4}],
 "fracture":{"body":"block","cuts":[[0.2,0.65],[],[0.5]],"energyPerArea":0.1,"firstPart":10}}}
```

Qui due tagli lungo X e uno lungo Z generano sei frammenti. Il rapporto `fracture.masses` elenca le masse nell'ordine degli ID dal 10 al 15, pari a 0,4, 0,9 e 0,7 kg per ciascuno dei due strati se la massa è in kg. Ogni frammento eredita la densità del blocco e ha inerzia calcolata dalle sue dimensioni. Il lavoro di rottura dipende dall'area dei tre piani completi. Spostarli senza cambiarne il numero cambia la distribuzione della massa, lasciando invariata la soglia.

Per una nuvola esistente usa le stesse `cuts` in `particles.partition` con la posa originale. Sui piani interni il punto appartiene alla cella dal lato positivo. Evita celle più sottili della precisione del file o prive di campioni. Come per `grid` servono da 2 a 32 celle. Di base la frattura avviene in un unico distacco. I tagli sono piani prestabiliti e attraversano tutto il blocco.

## Danno fra celle

Per capire dove si concentra il lavoro perso durante un colpo usa `fracture.bonds`. Con la modalità predefinita `mode:"all"` il rapporto è diagnostico. La traiettoria e la soglia globale per il distacco rimangono invariate.

```json
{"rigid":{"seconds":0.06,"hz":100,"gravity":[0,0,0],"floor":null,
 "bodies":[{"id":"pad","size":[1,1,1],"mass":4,"position":[0,0,0],"rotation":[0,1,0,1]},
           {"radius":0.1,"position":[0,0.64,0.25],"velocity":[0,-1,0]}],
 "fracture":{"body":"pad","firstPart":10,"cuts":[[0.2,0.8],[],[]],
             "energyPerArea":0.3,"bonds":{"radius":0.1,"detail":true}}}}
```

La sfera urta un blocco ruotato. Ogni faccia di contatto fra due celle ha una quota della soglia proporzionale alla sua area. Nell'esempio ciascuna può assorbire 0,3 J. Il primo urto dissipa circa 0,351 J. Il calcolo assegna 0,3 J alla faccia fra 10 e 11 e i restanti 0,051 J a quella fra 11 e 12. Il blocco fisico rimane intero.

- `radius` è una distanza positiva nelle unità del solutore. Aumentarla rende più uniforme la distribuzione. Il peso di una faccia è la sua area divisa per la somma dei quadrati di raggio e distanza dal punto d'urto al rettangolo. Il lavoro in eccesso si ridistribuisce sulle facce ancora disponibili. Di norma vale il punto rappresentativo del solutore, quello con impulso normale maggiore al primo contatto.
- `damage.bonds` riporta il numero di facce `count`, quante hanno raggiunto la quota `exhausted`, il numero di gruppi ancora collegati attraverso le altre facce `components` e la somma `absorbed`. Con `detail:true` aggiunge le singole `faces` e i gruppi di ID `groups`. Con `accumulate:true` continua dai danni precedenti, altrimenti descrive il colpo più forte in modalità `all` e l’ultimo valutato in modalità `groups`.
- I gruppi descrivono le connessioni residue del modello di danno. Fino alla soglia globale un unico collisore gestisce il movimento. La ripartizione è una stima per l'animazione e non calcola la propagazione delle cricche o le tensioni interne.

## Danno distribuito su più punti

Con `fracture.bonds.distributed:true` il lavoro di un impatto si ripartisce fra i punti che il solutore ha effettivamente risolto. Per ciascuno il peso è metà dell’impulso normale per la differenza fra velocità di avvicinamento e velocità di rimbalzo obiettivo. Sono usati solo i contributi positivi sopra la soglia di velocità. Il limite di energia si applica al colpo prima di ripartirlo. Ogni punto distribuisce la sua quota secondo area e distanza. Il motore somma le quote prima di verificare le capacità delle facce.

```json
{"rigid":{"seconds":0.04,"hz":100,"gravity":[0,0,0],"iterations":32,
 "bodies":[{"id":"pad","size":[1,1,1],"mass":4,"position":[0,0.535,0],
            "velocity":[0,-1,0],"friction":0,"restitution":0.25}],
 "fracture":{"body":"pad","cuts":[[0.2,0.8],[],[]],"energyPerArea":1.5,
             "bonds":{"radius":0.1,"distributed":true,"detail":true}}}}
```

Con metri e kg il cubo arriva sul pavimento a 1 m/s e rimbalza a 0,25 m/s. Perde 1,875 J. I quattro vertici distribuiscono 0,9375 J su ciascuno dei due piani. Ripeti senza `distributed` per confrontare la stima dal solo vertice rappresentativo. In questa prova un piano assorbe 1,5 J e l’altro 0,375 J. In modalità `all` il moto è identico. Con `mode:"groups"` la ripartizione può cambiare il primo distacco e il moto successivo.

- `damage.bonds.distribution` conta gli urti valutati in `hits`, i punti utilizzati in `points`, gli urti con più punti in `multiPointHits` e il massimo per urto in `maxPoints`. Oltre 64 contributi nello stesso evento, inclusi i sottopassi, si usa il solo punto rappresentativo con l’intero lavoro disponibile. `fallbackHits` conta queste sostituzioni.
- Un urto resta un solo evento anche se ha quattro punti. `damage.peak`, `breaks[].contributors` e l’impronta di contatto restano riferiti ai colpi. Un contatto assiale ridotto dal solutore a un punto in `linearCCD` resta singolo.
- È una stima discreta sensibile al passo e alle iterazioni del solutore. Non ricostruisce la pressione reale sulla superficie. Per confrontare varianti mantieni uguali frequenza e iterazioni e ripeti con risoluzione maggiore.

## Resistenza diversa fra gli strati

Per confrontare giunzioni con capacità di assorbimento diverse usa `planeEnergyPerArea` insieme a `bonds.radius`. Scegli una sola delle tre leggi di rottura.

| Campo in `fracture` | Dato da fornire |
| --- | --- |
| `energy` | Lavoro totale per il distacco completo |
| `energyPerArea` | Lavoro per unità di area, uguale su tutti i tagli |
| `planeEnergyPerArea` | Tre liste per gli assi locali X, Y, Z, con un valore positivo per piano di taglio |

Le liste seguono l’ordine di `cuts` dalla faccia negativa a quella positiva. Con `grid` ogni lista ha un valore in meno del numero di celle lungo l’asse. Per un asse senza tagli scrivi `[]`. Con `design` le soglie per area sono in J/m² anche se le quote sono in mm. Con `bodies` restano nelle unità fisiche del simulatore. Ogni piano pesa per la sua intera sezione una volta sola. I tagli sugli altri assi dividono questa sezione fra più facce. La capacità di ciascuna faccia è la sua area per il valore del piano.

La prova seguente usa metri, kg e secondi. Una scatola di 4 kg ruotata di 90° intorno a Y riceve due urti. Le due interfacce hanno area di 1 m² ciascuna. Le capacità di 0,20 e 0,38 J sono ipotesi per la prova.

```json
{"rigid":{"seconds":0.25,"hz":100,"fps":25,"gravity":[0,0,0],"floor":null,"units":100,
 "bodies":[{"id":"pad","size":[1,1,1],"mass":4,"position":[0,0,0],"rotation":[0,1,0,1],"friction":0},
           {"id":"first","radius":0.1,"position":[0,0.64,0.25],"velocity":[0,-1,0],"friction":0},
           {"id":"second","radius":0.1,"position":[0,0.8,-0.4],"velocity":[0,-1,0],"friction":0}],
 "fracture":{"body":"pad","firstPart":10,"cuts":[[0.2,0.8],[],[]],
             "planeEnergyPerArea":[[0.2,0.38],[],[]],"bonds":{"radius":0.1,"detail":"planes"},
             "mode":"groups","progressive":true,"accumulate":true},
 "exchange":{"metresPerUnit":1,"kilogramsPerUnit":1},"groupInfo":{"after":1}}}
```

Con entrambe le configurazioni, il primo colpo fornisce circa 0,348837 J e la soglia totale è 0,58 J. A 100 Hz cambia la sequenza dei distacchi.

| Valori lungo X | Primo distacco | Stato dopo il primo distacco |
| --- | --- | --- |
| `[0.2,0.38]` | 0,04 s | Si separa 10. Fra 11 e 12 restano circa 0,231163 J. Il secondo distacco avviene a 0,22 s. |
| `[0.38,0.2]` | 0,22 s | Il primo colpo lascia il blocco unito. Il secondo libera le tre celle insieme. |

A 200 Hz si ottengono gli stessi tempi. A 400 Hz nel primo caso i distacchi avvengono a 0,0425 e 0,2175 s, nel secondo a 0,2175 s. L’ordine è stabile in queste prove. Gli istanti risentono del passo e del controllo discreto del contatto.

- Leggi il profilo in `damage.planeEnergyPerArea` e la capacità totale in `damage.threshold`. Con `bonds.detail:"planes"` leggi in `damage.bonds.planes` una riga per piano. `axis` e `index` identificano la posizione nella lista da zero. `faces` ed `exhausted` contano le facce e quelle esaurite. `area`, `energyPerArea`, `capacity`, `absorbed` e `remaining` descrivono il bilancio finale.
- Con `detail:true` trovi anche le singole facce in `damage.bonds.faces`, con `axis` e `plane`, e la lista dei gruppi. Senza dettaglio rimangono i totali. Le tre letture possono riusare la stessa simulazione. `groupInfo.after` seleziona un momento per il bilancio dei gruppi. La tabella dei piani resta riferita alla fine della simulazione.
- In `mode:"all"` il cedimento di una parte delle interfacce è solo diagnostico. Per muovere i gruppi separatamente usa i tagli su un solo asse e `mode:"groups"`. La densità resta uniforme. Il modello non ricava le energie di adesione dalla densità o dal modulo elastico e non stima la propagazione di una cricca.
- Per cambiare una sola interfaccia da un riferimento locale vedi [Resistenza per piano di taglio](ai.md#resistenza-per-piano-di-taglio).

## Distacco di gruppi

Se il blocco ha tagli su un solo asse locale, puoi trasformare i gruppi residui in corpi rigidi indipendenti. Scegli `mode:"groups"` in `fracture` e dichiara `bonds.radius`. Il raggio è un parametro della distribuzione del lavoro da calibrare per l'animazione.

```json
{"rigid":{"seconds":0.32,"hz":100,"units":100,"gravity":[0,0,0],"floor":null,
 "bodies":[{"id":"pad","size":[1,1,1],"mass":4,"position":[0,0,0],"rotation":[0,1,0,1]},
           {"radius":0.1,"position":[0,0.64,0.25],"velocity":[0,-1,0]},
           {"id":"side","radius":0.1,"position":[0,0.8,-0.4],"velocity":[0,-1,0]}],
 "fracture":{"mode":"groups","body":"pad","firstPart":10,"cuts":[[0.2,0.8],[],[]],
             "energyPerArea":0.3,"bonds":{"radius":0.1}}}}
```

Qui il primo urto stacca la cella 10 a 0,04 s. Le parti 11 e 12 condividono un collisore da 3,2 kg e una trasformazione comune, anche fra campioni. A 0,22 s la seconda sfera colpisce la parte 12 e imprime una rotazione all'intero gruppo. Il rapporto conserva l'ID del materiale colpito. Le posizioni delle altre parti del modello restano espresse nella posa di riposo.

- `breaks[0].partial:true` segnala che si è esaurita solo una parte delle interfacce. `groups` elenca gli ID di ogni blocco risultante, anche nello scambio metrico. `threshold` resta l'energia necessaria a rompere tutte le interfacce. Un distacco parziale usa tutto il lavoro del colpo per il danno. L'impulso aggiuntivo di separazione è nullo.
- Con `accumulate:true` i colpi precedenti contribuiscono al danno. Altrimenti ogni urto viene esaminato singolarmente e si conserva la distribuzione dell'ultimo colpo. `damage.peak` rimane il massimo osservato.
- Di base è previsto un solo cambiamento della geometria di collisione. Dopo il primo distacco i gruppi si muovono e si urtano senza ulteriori divisioni. Se un urto esaurisce tutte le interfacce insieme, la separazione completa segue le regole ordinarie. Per tagli su più assi resta disponibile `mode:"all"`.

### Distacchi successivi

Per continuare a rompere i gruppi, sostituisci solo il valore di `fracture` nella ricetta precedente con questo oggetto.

```json
{"mode":"groups","body":"pad","firstPart":10,"cuts":[[0.2,0.8],[],[]],
 "energyPerArea":0.29,"bonds":{"radius":0.1},"accumulate":true,"progressive":true}
```

Al passo 4 restano i gruppi `[[10],[11,12]]`. Al passo 22 il secondo colpo su `fragment-12` apre l'ultima interfaccia. In unità SI il lavoro disponibile è circa 0,245 J e il danno aggiuntivo circa 0,229 J. Con `energyPerArea:0.3` il secondo colpo lascia circa 0,004 J da assorbire e le parti 11 e 12 restano unite.

- `progressive:true` richiede `mode:"groups"`, `accumulate:true`, un solo asse di taglio e `bonds.radius`. A ogni rottura il motore ricostruisce solo i collisori del gruppo colpito e conserva la dinamica degli altri.
- In tutte le modalità, anche senza distacco, le parti solidali condividono una sola posa a ogni campione. Una rotazione fra due campioni mantiene chiusa la giunzione. Quando un gruppo si divide, i figli ereditano il moto fino alla posa del distacco. Da lì il lettore interpola in linea retta il centro di massa di ogni nuovo gruppo e ruota la materia intorno a quel centro. La riduzione protegge le pose dei frammenti fino all'ultimo distacco.
- Dopo il primo distacco, i nuovi colpi di altri oggetti o del pavimento possono danneggiare solo le facce ancora unite del gruppo colpito. L'eccedenza si dissipa. Gli urti fra pezzi dello stesso oggetto continuano a cambiare il moto senza aggiungere danno. I contatti persistenti sono esclusi. Un gruppo può dividersi una volta per passo. Gruppi distinti possono rompersi nello stesso passo, in ordine di tempo e poi di ID iniziale.
- Ogni elemento successivo di `breaks` contiene la cella colpita in `body`, il gruppo prima della divisione in `sourceParts`, il lavoro del colpo in `energy`, la quota assorbita in `absorbed` e la nuova partizione completa in `groups`. `remainingBefore` è riferito all'intero oggetto. `partial:true` indica che restano interfacce unite. Con lo scambio metrico e la massa dichiarata, `absorbedJ` misura la quota aggiuntiva in joule. Anche con `eventLimit:0` restano disponibili tutti i distacchi.
- Da Node, `createBreakWorld` aggiorna sul posto le pose delle celle. Se conservi la storia del moto, copia i valori al momento del campionamento, per esempio con `body.position.slice()`.


## Massa e danno per gruppo

Con `fracture.mode:"groups"` aggiungi `groupInfo` a `rigid` per ottenere il bilancio di un solo istante. Il rapporto è facoltativo e non richiede `bonds.detail`.

| Richiesta | Stato osservato |
| --- | --- |
| `groupInfo:true` | Fine della simulazione, compresi i colpi che non aprono nuove interfacce |
| `groupInfo:{after:0}` | Prima di qualsiasi impatto |
| `groupInfo:{after:1}` | Subito dopo la prima divisione |
| `groupInfo:{after:1,geometry:true}` | Stesso istante, con ingombri, centri locali e inerzie |
| `groupInfo:{geometry:true}` | Geometria e bilancio finali |

`after` conta i distacchi, non i singoli urti. Il massimo è il numero di righe di `breaks`. Se due gruppi si spezzano nello stesso passo, i due stati hanno lo stesso `tick` ma numeri di distacco diversi. Il bilancio segue l'ordine degli eventi. La posa geometrica è aggiornata alla fine del passo. `damage` e `damage.bonds` rimangono riferiti allo stato finale.

Ogni riga di `groupInfo.groups` mostra gli ID materiali in `parts`, la massa e i dati delle sole interfacce interne ancora unite. `faces` è il numero, `area` la superficie totale, `capacity` la quota della soglia iniziale, `absorbed` il lavoro utilizzato e `remaining` il residuo. Un frammento singolo non ha più interfacce interne. `opened` conta una sola volta ogni interfaccia aperta. Per ricostruire il danno totale somma `opened.absorbed` e i valori `absorbed` dei gruppi superstiti. Il lavoro residuo non esprime un carico ammissibile e non predice la forza del prossimo urto.

Con `geometry:true`, `size` e `localCenter` sono riferiti agli assi e al centro del blocco a riposo. `inertia` riporta i momenti di inerzia di massa intorno al centro del singolo gruppo, in ordine X, Y, Z locale. I gruppi sono scatole omogenee contigue. La posizione nel video si legge dalle tracce di movimento.

- `unit:"SI"` indica kg, m, m², J e kg·m². Vale con `rigid.design` o dichiarando sia `metresPerUnit` sia `kilogramsPerUnit` in `exchange`. Altrimenti `unit:"solver"` mantiene tutte le misure nelle unità della simulazione, anche se è nota la sola scala di lunghezza. La scala di visualizzazione `rigid.units` non modifica questi valori.
- `massSource` distingue massa esplicita (`mass`), densità di progetto (`density`) e massa convenzionale di una unità (`default`). In quest'ultimo caso inserisci la massa o la densità misurata prima di interpretare i dati fisici.

**Prova con un gruppo superstite.** Riprendi “Distacchi successivi” con `energyPerArea:0.3` ed entrambe le scale di scambio pari a 1. Al passo 4 la parte 10 pesa 0,8 kg e le parti 11 e 12 insieme pesano 3,2 kg. Questo secondo gruppo misura 0,8 × 1 × 1 m con centro locale a +0,1 m lungo X. La sua interfaccia conserva circa 0,24894 J. Al passo 32 è ancora unito ma restano solo 0,00405 J. Se abbassi la soglia per area a 0,29 J/m² si separa già al passo 22.

## Urti simultanei sulla stessa parte

Con `progressive:true`, più corpi possono colpire lo stesso gruppo nello stesso sottopasso. Il motore combina i lavori sui diversi punti prima di decidere quali legami cedere. Una riga di `breaks` descrive un solo cambio di geometria. Se più urti contribuiscono, `contributors` elenca la cella o il corpo colpito, l'altro corpo in `on` e la quota di lavoro disponibile in `energy`. Il totale è `breaks[i].energy`. Punto, normale, impulso e coppia principali sono quelli del contributo maggiore. A quasi parità prevale il primo punto nelle coordinate locali. Il conteggio `damage.hits` include ciascun contributo e `damage.peak` misura il massimo singolo.

```json
{"rigid":{"seconds":0.01,"hz":100,"iterations":12,"floor":null,"gravity":[0,0,0],"eventLimit":0,
 "exchange":{"metresPerUnit":1,"kilogramsPerUnit":1},
 "bodies":[{"id":"left","radius":0.1,"position":[-0.25,0.61,0],"velocity":[0,-1,0],"restitution":0,"friction":0},
           {"id":"block","size":[1,1,1],"mass":4,"position":[0,0,0],"restitution":0,"friction":0},
           {"id":"right","radius":0.1,"position":[0.25,0.61,0],"velocity":[0,-1,0],"restitution":0,"friction":0}],
 "fracture":{"body":"block","firstPart":10,"grid":[4,1,1],"mode":"groups","progressive":true,
             "accumulate":true,"energyPerArea":0.3,"bonds":{"radius":0.01,"detail":true}}}}
```

Qui due sfere trasferiscono circa 1/3 J ciascuna. Le due facce esterne assorbono 0,3 J ciascuna e quella centrale circa 0,0667 J. Restano i gruppi `[[10],[11,12],[13]]`. Con `eventLimit:0` puoi ancora leggere `exchange.breaks[0].contributors`, con `energyJ` per ogni coppia se la scala di massa è dichiarata.

## Bilancio per passo

Con `progressive:true` il motore distingue il ritorno di un corpo dopo almeno un sottopasso senza contatto esterno con la parte frangibile. Il ritorno ha un proprio evento, punto, impulso e tempo. Due spinte senza interruzione condividono invece l'evento. Senza la modalità progressiva gli eventi restano accorpati per coppia nell'intero passo. In entrambi i casi il calcolo del lavoro usa le velocità dei singoli contatti prima di sommare gli impulsi. Moltiplicare l'impulso totale di un evento per la prima velocità può quindi dare un valore diverso.

Per i colpi collegati da un corpo dinamico il motore limita la somma dei lavori alla perdita cinetica stimata fra inizio e fine passo, includendo la rotazione e contando ogni corpo una sola volta. Il limite viene ripartito in proporzione al lavoro stimato. Nella modalità progressiva si usa direttamente la somma dei lavori normali del gruppo, perché un terzo corpo può trasferire quantità di moto fra due collisioni. Nelle altre modalità resta anche il limite di perdita relativa per coppia. Se gli appoggi impongono velocità diverse resta la stima per coppia. Il bilancio è approssimato se intervengono molle, vincoli in moto o altri contatti esterni.

**Prova di ricontatto.** Due sfere da 2 kg con raggio 8 mm colpiscono un cubo da 1 kg, lato 1 m. I centri iniziali lungo X sono −0,514, 0 e 0,511 m e le velocità sono +0,5, −0,5 e −0,1 m/s. Le altre componenti sono nulle. Con restituzione 0,25, attrito e gravità nulli, senza pavimento, a 10 Hz il passo contiene 16 sottopassi. La sfera sinistra tocca a 6,25 ms, quella destra a 25 ms e la sinistra ritorna a 62,5 ms. Si ottiene la stessa perdita di 0,375039 J circa ripetendo a 160 Hz. Con una sola interfaccia centrale, accumulo e modalità progressiva, una soglia di 0,38 J lascia il cubo unito. Con 0,374 J il terzo urto causa la rottura. Il tempo del distacco geometrico rimane la fine del passo, 100 ms a 10 Hz. Aumenta `hz` per ridurre il ritardo e confronta i risultati. Si tratta di una stima per la regia con tagli prestabiliti.

## Bilancio del lavoro di frattura

Con `fracture` aggiungi `workInfo:true` a `rigid` per leggere il bilancio finale. La stessa simulazione può servire sia per le pose sia per il bilancio, anche con `eventLimit:0`. Se usi `compare` la lettura riguarda il lancio selezionato. Con `groupInfo.after` puoi ispezionare uno stato precedente dei gruppi mentre `workInfo` resta riferito all’intera simulazione.

```json
{"rigid":{"seconds":0.13,"hz":100,"iterations":32,"gravity":[0,0,0],
 "bodies":[{"id":"pad","size":[1,1,1],"mass":4,"position":[0,0.535,0],
            "velocity":[0,-1,0],"friction":0,"restitution":0.25,
            "kicks":[{"time":0.08,"velocity":[0,-0.75,0]}]}],
 "fracture":{"body":"pad","grid":[2,1,1],"energy":2,"separation":0.4,"accumulate":true},
 "exchange":{"metresPerUnit":1,"kilogramsPerUnit":1},"workInfo":true}}
```

Nel primo rimbalzo il cubo da 4 kg passa da 1 m/s in discesa a 0,25 m/s in salita. La perdita è 1,875 J. La spinta a 0,08 s lo rimanda verso il piano a 0,5 m/s. Il secondo urto aggiunge 0,46875 J. La quota residua per raggiungere la soglia è 0,125 J. Dei 0,34375 J eccedenti, il 40% torna al moto relativo dei pezzi.

| Grandezza in `workInfo` | Esempio in J | Significato |
|---|---:|---|
| `normal` | 2,34375 | Stima sui punti di contatto degli urti ammessi dai filtri |
| `limited` | 0 | Quota esclusa dai limiti di energia cinetica della coppia o del gruppo di corpi |
| `available` | 2,34375 | Lavoro rimasto dopo i limiti |
| `absorbed` | 2 | Danno conservato dal modello a fine simulazione |
| `separation` | 0,1375 | Energia restituita alla separazione dei pezzi |
| `dissipated` | 0,20625 | Lavoro disponibile che non resta nel danno né ritorna al moto |
| `skipped` | 0 | Parte di `dissipated` già calcolata per colpi sul gruppo che si è diviso nello stesso passo |

Controlla `normal ≈ limited + available` e `available ≈ absorbed + separation + dissipated`. Evita di sommare una seconda volta `skipped`. Dopo un primo distacco i colpi successivi nello stesso passo sulla geometria superata non possono produrre altro danno. I colpi filtrati a monte, per esempio quelli sotto soglia di velocità, restano fuori dal bilancio.

- `eligible` conta gli eventi considerati prima del limite cinetico. `hits` coincide con `damage.hits` e conta i soli colpi a energia positiva effettivamente valutati. Un contatto elastico può contribuire solo a `eligible`.
- `mode` spiega quanto lavoro resta nel danno. Con `accumulate:true` vale `cumulative`. Senza accumulo vale `peak` per il massimo in modalità `all` oppure `last` per l’ultimo colpo valutato in modalità `groups`. Il lavoro dei colpi scartati da queste due regole confluisce in `dissipated`.
- Con `design` o entrambe le scale di `exchange`, `unit:"SI"` indica joule. Negli altri casi `unit:"solver"` conserva le unità della simulazione. La sola scala grafica `units` non cambia il risultato. Una massa omessa può valere per convenzione una unità, quindi verifica masse e densità prima di interpretare i valori.
- È una stima sui contatti di frattura. Non comprende il bilancio di tutto il sistema, il calore misurato o il lavoro esterno delle spinte. Controlla la convergenza al variare delle iterazioni e della frequenza.

## Riprodurre il movimento in un altro programma

Da Node puoi passare il risultato di `rigidScene` a `rigidMotion`. Il documento JSON `vision-rigid-motion-1` contiene le pose, gli ID delle parti e la conversione di coordinate. Il lettore in `engine/core/rigid-player.js` dipende solo dalla matematica delle pose. Può essere importato da un client web. Il programma ospite fornisce la geometria a riposo e l'orologio.

```js
import {rigidScene} from './engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from './engine/core/rigid-player.js'
const scene=await rigidScene({seconds:1,units:200,bodies:[
  {part:7,position:[0,1,0],size:[1,1,1]}
]})
const player=createRigidPlayer(rigidMotion(scene))
const rows=player.sample(.25)
const center=player.transform(7,[0,200,0])
const rest=player.transform(7,center,undefined,{inverse:true})
```

`sample` usa secondi video assoluti anche tornando indietro. Ogni parte occupa dodici numeri consecutivi, tre righe della matrice affine a partire da `12*player.slot(part)`. Il buffer cambia al campionamento successivo. Copialo se lo devi conservare. `transform` accetta anche `direction:true` per trasformare una direzione senza spostarla. Per esportare le pose dalla CLI usa `node visions.js rigid fisica.json --motion`. Conservale in locale con il modello che ha gli stessi ID. I contatti metrici sono disponibili separatamente in `report.exchange`. L'adattatore Game che importa direttamente le riprese segnala le simulazioni incompatibili.

Per trasferire una sola copia delle traiettorie condivise usa `node visions.js rigid fisica.json --motion --compact` o `rigidMotion(scene,{compact:true})`. Lo stesso `createRigidPlayer` accetta entrambi i formati. Mantieni `--motion` da solo per lettori che conoscono solo la prima versione.

- Nel formato `vision-rigid-motion-2` ogni parte mobile indica con `track` l'indice, da zero, nella tabella `tracks`. Una parte ferma omette il campo. Ogni traccia contiene `fps` e `poses` e usa il tempo iniziale `at` del documento. Se presente, `clock` punta a una lista di tempi relativi in `clocks`. Senza `clock` la distanza fra pose è `1/fps` secondi.
- Per i frammenti in rotazione il campo facoltativo `pivots` indica quando cambia il centro di massa. Nella versione 1 si trova nella parte accanto a `track`. Nella versione 2 è una tabella del documento parallela a `tracks`, con `null` per le tracce senza correzione. Ciascuna riga di una lista è `[secondi, dx, dy, dz]`. Il tempo è relativo ad `at` e coincide con la posa che inizia il nuovo intervallo. Il vettore va dall'origine comune al centro del gruppo nel modello a riposo. I lettori precedenti ignorano il campo e conservano le pose ai nodi. Usa il lettore aggiornato per il moto fra i nodi dopo il distacco.
- A parità di pose, tempi e centri di rotazione la tabella conserva una sola curva e il lettore interpola la matrice una sola volta per campione. Non viene introdotta una tolleranza. L'opzione separata `reduce`, quando richiesta, interviene prima della costruzione della tabella. Sui movimenti brevi senza parti solidali il formato compatto può anche essere più grande.
- Chiedi `rigid.motionInfo:true` a `particle_catalog` per ispezionare la tabella senza richiedere le pose. Nel rapporto `motionInfo.tracks[i]` elenca gli ID numerici delle parti assegnate alla traccia compatta i. `still` contiene le parti senza traccia, `poses` conta le pose nella tabella, `expandedPoses` le conta per parte mobile e `clocks` conta le liste di tempi irregolari. Da Node usa `rigidMotionInfo(scene)`. Le curve identiche possono appartenere a corpi distinti. Leggi `breaks` per sapere quando si sono fisicamente separati.


## Ridurre i campioni delle pose

Per alleggerire le traiettorie salvate puoi aggiungere `reduce` a `rigid` nel catalogo, nel video o nella CLI. Senza questa opzione il campionamento rimane quello abituale.

```json
{"rigid":{"seconds":1,"units":100,
 "bodies":[{"id":"ball","radius":0.1,"position":[0,1.1,0],"velocity":[0.2,0,0]}],
 "reduce":{"positionTolerance":0.25,"angleTolerance":0.001}}}
```

- Dichiara entrambe le tolleranze. `positionTolerance` è in unità del modello dopo la scala. Qui 0,25 equivale a 2,5 mm se la fisica è in metri. `angleTolerance` è in radianti fra zero e π.
- Il motore conserva gli estremi delle tracce, gli inizi e le fini delle soste, gli urti campionati, gli arrivi a tempo e il distacco. I frammenti restano sincronizzati con tutte le pose originali fino alla rottura. Il calcolo fisico resta invariato, compreso il limite iniziale di 10000 pose.
- Il lettore verifica ogni tempo originale. Lo scarto spaziale considera sia il centro trasformato sia la traslazione della matrice. La verifica riguarda i campioni originali. Una punta lontana dal centro può spostarsi di più a causa della rotazione. Fra i campioni il movimento resta interpolato.
- `maxChecks` limita i confronti nell'intera scena, fra 0 e 160000, con 160000 di base. Se il budget finisce o il JSON non si riduce, la traccia interessata resta invariata.
- Nel rapporto confronta `reduction.beforePoses` con `poses`, `reduction.beforeBytes` con `reduction.afterBytes` e verifica `maxPosition`, `maxAngle`, `checks` e `budgetSkipped` dentro `reduction`. I byte misurano il JSON compatto delle singole tracce, escluso il resto del progetto. Per cambiare tolleranze nella stessa sessione il motore riutilizza la simulazione originale quando è ancora in memoria. Per richieste identiche conserva anche un solo risultato di riduzione fino a 2048 pose.

## Impronta di un urto su un corpo in moto

Inserisci `contactWet` in `rigid` per ricavare una sola impronta da un urto reale della simulazione. La stessa ricetta serve a `particle_catalog` e `particle_video`. Prova una sfera in rotazione.

```json
{"rigid":{"seconds":0.24,"units":100,"hz":100,"gravity":[0,0,0],
 "bodies":[{"id":"ball","position":[0,0.2,0],"velocity":[0,-1,0],"radius":0.1,
  "angularVelocity":[0,0,5],"friction":0}],
 "contactWet":{"body":"ball","event":0,"radius":0.02,"depth":0.01}}}
```

`event` è l'indice, da zero, nella lista `events` del rapporto. Per un urto successivo al limite alza `eventLimit`. Scegli come `body` un corpo visibile dell'urto. Il pavimento implicito è escluso. `radius` e `depth` usano le unità fisiche del risolutore, quindi metri se si usa `design`. `attack`, `halfLife` e `strength` seguono le [regole del contatto](particles.md#bagnato-da-un-contatto).

Il rapporto `contact.contactWet` contiene ID di parte, punto e normale a riposo e inizio in secondi video assoluti. Il calcolo usa la rotazione al sottopasso dell'impatto, anche se il primo campione delle pose è successivo all'urto. Per un corpo frangibile l'impronta resta nella cella che contiene il contatto, anche con tagli non uniformi. Per un RVP il collisore approssima la superficie e il prefisso di punti deve includere la parte. Il video applica la stessa impronta attraverso gli stacchi. `set.wet` vale 1 inizialmente ed è regolabile per ripresa. Lascia liberi `set.wetSource` e `set.contactWet`.

## Riutilizzare il calcolo di un urto

Nello stesso processo puoi partire da `eventLimit:0` e poi passare a `eventLimit:1` per esaminare il primo urto. Puoi cambiare il lato dell'impronta, le proprietà di `contactWet`, la conversione `exchange`, il dettaglio `fracture.bonds.detail`, la lettura `groupInfo` e le tolleranze di `reduce`. Il motore conserva le posizioni di contatto di entrambi i lati visibili al sottopasso esatto. Ogni risposta ha una propria copia dei risultati.

- Da 0 a 8 urti richiesti le pose protette sono le stesse. Sopra 8 il motore ripete il calcolo se cambia il numero di urti da conservare. Anche con una lettura breve, `diagnostics.impacts` conta tutti gli urti. Un'impronta richiede un indice presente nella lista restituita.
- Resta in memoria una sola simulazione con al massimo 4096 pose e una chiave di ingresso fino a 65536 caratteri JSON. Cambiando la fisica o il campionamento si ripete la simulazione. Due invocazioni separate della CLI usano processi diversi. Le traiettorie fornite da funzioni Node vengono ricalcolate.
- Da Node, confronta `rigidCacheInfo()` da `engine/rigid-scene.js` prima e dopo le richieste. `runs` conta gli avvii del ciclo fisico e `hits` le risposte completate da una simulazione memorizzata. I contatori sono cumulativi per processo. La convalida dei parametri resta attiva. Le richieste con la stessa geometria di progetto possono riutilizzare anche la soluzione delle quote e dei vincoli.

## Suono e verifica

In `events`, `a` e `b` sono gli ID. Il pavimento ha `b:null`. `time` è il tempo simulato in secondi. `point` è il punto di contatto, `normal` la normale da B verso A. `speed` è la velocità relativa di avvicinamento lungo la normale. `impulse` è la somma degli impulsi normali registrati per quella coppia nel passo. Conserva il tempo dell’impatto quando selezioni i suoni. Usa il punto proiettato per il panorama e confronta l'impulso con la distribuzione dell'intera sequenza per regolare l’intensità.

`minImpactSpeed` filtra gli urti registrati e quelli utilizzabili per la frattura. La risposta fisica di contatto resta attiva. `bounceThreshold` disattiva il rimbalzo per i contatti lenti. I valori iniziali sono rispettivamente 1,1 e 1,5 volte il modulo della gravità diviso per `hz`. Se cambi scala, regola anche queste soglie. Per evitare un suono continuo sui contatti in appoggio scegli una soglia superiore alla velocità accumulata in un passo.

## Terminale locale

Per il rapporto fisico usa `node visions.js rigid fisica.json` con il solo oggetto interno di `rigid`. Per leggere pose e contatti dei grani esegui `node visions.js granular grani.json` dalla cartella Vision. Il file contiene l’oggetto **interno** dell’esempio, senza la chiave esterna `granular`. Il comando restituisce JSON sul terminale. Sono ammessi al massimo 100000 passi, 250000 pose di singoli corpi e i primi 50000 eventi. Per una produzione lunga usa l'API e conserva direttamente le pose e gli urti che ti servono.

```js
import {createGranular} from './engine/core/granular.js'
const world=createGranular({hz:480,floor:null,gravity:[0,0,-68],bodies:[
  {id:8,position:[0,0,0],radius:.26,length:.84,axis:[1,0,0],mass:.12,release:.3},
  {id:9,position:[.15,0,-1.3],radius:.24,mass:.08,release:.55}
]})
for(let i=0;i<480;i++){
  world.step()
  for(const event of world.events)console.log(event)
  if(world.tick%8===0)console.log(world.time,world.bodies.map(b=>[b.id,b.position.slice(),b.rotation.slice()]))
}
```

L’API conserva ordine e identità dei corpi. `world.events` e `world.stats` riguardano il solo passo appena concluso. Copia i dati da conservare prima di avanzare. Il solutore opera su CPU e si carica solo quando richiesto. Per valutare il costo ripeti con `contacts:false`, controllando allo stesso tempo variazione delle traiettorie, `stats.candidates`, `stats.maxPenetration` e `stats.limited`.
