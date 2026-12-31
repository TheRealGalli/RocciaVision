# Particelle in trasformazione

Se la richiesta lascia libertà, fai una prima scelta con `particle_catalog`. Considera che cosa cambia durante la ripresa. Per esempio, un bagliore nasce sulla superficie, il fuoco sale, la pioggia arriva di lato, la fiamma si spegne e le gocce restano sul corpo. Puoi provare l’insieme in un unico gesto con `quench`.

## Dalla frase a una proposta

```json
{
 "ideas":{
  "brief":"Si accende, arriva un acquazzone e si spegne",
  "recent":["discharge","blizzard","embers"],
  "seed":87,
  "count":3,
  "forModel":true,
  "signals":["scoreDrums","attackFlux"]
 }
}
```

Usa `ideas` da solo, senza indicare progetto o file. Ogni proposta contiene un identificativo, un motivo, la ripresa modificabile in `shot` e i segnali utilizzati. In questo esempio scegli la prima proposta, aggiungi il modello disponibile come `source` alla ripresa e inseriscila in `shots` di `particle_video`. Controlla prima con `vision_preview` il primo istante, l’incrocio degli effetti e l’ultima posa. Per una prova senza oggetto ometti `forModel`. Si ottiene l’ambiente in movimento. I parametri di superficie richiedono un modello.

Anche la CLI legge la stessa richiesta. Usa `node visions.js catalog --ideas '{"brief":"pioggia","count":1,"seed":5}'` oppure `node visions.js catalog --controls rain`. Per `--arcAnchors` e `--rainMetres` passa il rispettivo oggetto JSON. Separa queste opzioni dalla ricerca per categoria.

Con il server MCP puoi partire da `{"ideas":{}}`. Se ometti sia `seed` sia `recent`, le proposte ruotano fra chiamate consecutive. Il processo tiene in memoria fino a 64 identificativi di suggerimenti, separando le proposte con modello da quelle di solo ambiente. Al riavvio questa memoria riparte vuota. Nessuna frase o cartella viene archiviata. Per riprodurre la scelta conserva i valori `seed` e `recent` restituiti e usali insieme alla stessa richiesta. Le chiamate con un seme esplicito o una lista propria restano indipendenti dalla memoria. Inserisci in `recent` gli identificativi davvero usati, dal più recente, fino a 64.

La selezione evita le ripetizioni e favorisce famiglie diverse. Una richiesta esplicita ha priorità sullo storico. Vengono riconosciute parole e frasi in italiano e inglese. Verifica le proposte quando la frase è ambigua o contiene negazioni. Se le esclusioni sono incompatibili con la quantità chiesta, il risultato può avere meno elementi. La funzione diretta `particleCatalog` rimane senza memoria.

## Una serie in una richiesta

```json
{"ideas":{"count":10,"seconds":12,"forModel":true,"camera":"auto",
  "assembly":{"from":0.74,"to":0.97,"series":{"index":0,"every":3,"advance":true}}}}
```

Scegli `count` da 1 a 10. Su dieci proposte libere, la regia automatica riserva tre movimenti di camera. Con `advance:true` il motore assegna posizioni consecutive alle proposte della chiamata. Se la prima posizione è zero, cambia gesto dopo le prime tre, sei e nove. Se stai scegliendo tra più alternative per la stessa posizione, ometti `advance`. In entrambi i casi conta gli utilizzi effettivi per la successiva richiesta. Una richiesta vincolata può avere meno di dieci risposte compatibili.

Nelle decine libere il selettore distribuisce le varianti dello stesso ambiente su più richieste, con particolare attenzione alle prime tre posizioni. Per i getti d’acqua può cambiare anche la traiettoria fra arco, ventaglio e velo di cascata. Chiedi la forma desiderata per tenerla fissa. Con lo storico pieno, l’ordine dei 64 identificativi entra anche nella scelta del seme dell’ambiente. La stessa richiesta completa, storico e seme inclusi, rimane riproducibile. Una storia modificata a mano, esclusioni o soggetti espliciti possono ridurre la varietà.

Le proposte sono indipendenti. Il numero di movimenti vale se non hai chiesto espressamente la camera ferma o un movimento particolare. Per un ingresso della materia scandito da un unico colpo, imposta anche `assembly.onCue` e una `cue.at` coerente con il termine della ricomposizione. Per una chiusura con il solo modello scegli esplicitamente «solo il modello si materializza».

## Regia dalla chat

Il catalogo propone 36 idee in rotazione. A queste si aggiunge `surface` per lavorare solo sulla materia del modello. Per un contatto scegli `forModel:true`, controlla i campi prodotti e aggiungi la sorgente al momento della prova. Queste richieste mantengono lo stesso significato in regia manuale e in `cinema`.

| Richiesta | Cosa verificare nella proposta |
|---|---|
| Le gocce scendono sulla superficie | `set.wetFlow:"gravity"`, scie orientate dalla pendenza su una posa fissa |
| Pendoli a specchio | `mirrorPendulums`, masse in coppia e perni fissi |
| Bagna il modello senza pioggia | `surface`, con `wet` e `autoVeil:false` |
| Fai piovere senza bagnare il modello | Le gocce attraversano l’ambiente. La superficie resta asciutta. |
| Pioggia sullo sfondo, staccata dal modello | Il volume arretra lungo Z rispetto al raggio `ideas.radius` del soggetto centrato. La prospettiva può sovrapporre i due strati. |
| Pioggia verticale che colpisce la geometria | Il parametro `relief` attiva il calcolo della superficie esposta. |
| La neve si deposita sulla parte superiore del modello | `snowSettle` limita la crescita della brina. I fiocchi sono uno strato indipendente. |
| Neve e pioggia insieme | I due strati rimangono attivi. Per un passaggio progressivo chiedi «dalla neve alla pioggia» o «prima pioggia, poi neve». |
| La fiamma a sinistra scioglie la brina sul modello | `heatSource.flame` collega alla fiamma il calore, la fusione e l’evaporazione. |
| Piove, fulmine senza ramificazioni | Lo strato della scarica ha `branches:0`. |
| Disgelo senza neve né vapore | Si muove solo il materiale del modello. Serve una sorgente. |

Negli ambienti senza soggetto, fumo, vapore e fiamme possono essere già visibili nel primo fotogramma. Per chiedere una partenza da zero aggiungi «dal buio» alla descrizione. Le ricette dirette mantengono le proprie curve di intensità.

Un modello che deve restare fisso può essere inquadrato con la camera in movimento. Per una forma che si ricompone preferisci una curva di stato indipendente. L’effetto di contatto richiede che la geometria di riferimento rimanga ferma.

## Ripartizione dei punti

Se vuoi conservare la copertura di una nuvola nei passaggi fra ambiente, materia e posa finale, scegli `"pointOrder":"balanced"` in `video`. Per esempio, a 320 × 400 un modello, una raffica al 27% e una fascia orbitale al 21% usano rispettivamente 66.560, 34.560 e 26.880 indici prima della proiezione. In `report.timeline[i].layerPoints` leggi i conteggi nello stesso ordine di `worlds`. Il totale corrisponde alla larghezza per l'altezza. La modalità predefinita `random` conserva la distribuzione storica.

Per ciascun livello modello, ogni giro completo visita una volta tutte le righe disponibili nella nuvola caricata. Con meno indici si ottiene un sottoinsieme distribuito su tutta la nuvola. Per mantenere la corrispondenza punto per punto conserva risoluzione, ordine dei livelli, quote, sorgente e numero di righe. Durante una trasformazione imposta `set.dust` a zero sul modello per usare tutti i suoi indici. Questo parametro è indipendente dall’ambiente `dust`. I filtri per parte, la visibilità, i titoli, le occlusioni e i segni possono ridurre il numero di punti visibili. Le lettere usano il punto al centro della loro cella, perciò le loro quote sono statistiche.

## Punti luminosi in movimento

Per le riprese lente di una nuvola luminosa si possono combinare tre opzioni indipendenti in `video`.

```json
{"pointFilter":"quadratic","shutter":0.48,"staticGrain":true}
```

- Il filtro `quadratic` distribuisce il flusso di ciascun punto brillante su un massimo di nove pixel. L’impronta cambia più dolcemente al passaggio da un pixel al successivo. Sui punti deboli ritorna gradualmente alla distribuzione precedente. La resa può risultare più morbida e luminosa e il calcolo costa di più. Con occlusione, per una copertura continua mantieni `threshold` entro 0,25. Il filtro predefinito è `linear`.
- `shutter` indica la frazione di fotogramma precedente che entra nella posa, fra 0 e 1. Il valore abituale è 0,6. A zero si usa un solo istante. Gli stacchi netti escludono la posa precedente. Un picco isolato associato al fotogramma resta visibile lungo tutta la sua esposizione.
- `staticGrain:true` fissa il disegno della grana sullo schermo. La grana resta presente. Per i segni orientati, l’uso esplicito di `shutter` o del filtro quadratico allinea la lettura del tempo alla posa corrente e alla precedente.

## Idee e controlli

Per una prova ravvicinata scegli `effect` su `drenchMacro` o `freezeMacro`. Puoi anche impostare `set.coating` su `macro` insieme a `wet` o `frost`. Con il profilo predefinito `natural` i riflessi restano più tenui. Il profilo cambia il contrasto delle scie e degli aghi di ghiaccio, lasciando intatte la quantità di acqua, la deposizione di brina e la velocità di fusione. Il catalogo propone il profilo più marcato con parole come «primo piano» se il modello ha uno di questi stati. Per le proprietà di una superficie usa `particle_catalog` con `{"controls":"model"}`.

Anche corde e pendoli possono condividere la scena con pioggia o neve. Per esempio «pendoli a specchio con pioggia sullo sfondo» dispone il volume di pioggia dietro l’intero ingombro del pendolo. Le gocce non urtano fili e sfere. La separazione è calcolata sui parametri proposti. Controllala di nuovo se cambi scala, inclinazione o posizione.

Il tessuto e il cristallo possono ricevere un secondo ambiente. Con «tessuto sotto la pioggia senza spruzzi» il tessuto ondeggia, cade la pioggia e i cerchi al suolo restano visibili. È un abbinamento di due strati. L’acqua non rimbalza sulla stoffa. Una richiesta di bagnato sul soggetto agisce sul modello fornito in `source`. Per bloccare le pieghe usa «tessuto senza vento né impulsi musicali».

| Idea | Cosa cambia | Punto di regia |
|---|---|---|
| `pendulums` | Le masse oscillano con periodi diversi e si riallineano | Osserva di tre quarti i perni fermi e il ritorno delle sfere |
| `strings` | Un pizzico si propaga e rimbalza fra estremi fissi | Scegli arpa, treccia o ventaglio e un canale musicale |
| `caustics` | La luce attraverso le onde si addensa sul fondo | Prova un’inquadratura obliqua o il solo fondale |
| `nodalPlate` | Un letto di grani si dispone lungo le linee nodali della piastra | Osserva il disegno dall’alto, poi avvicinati ai rimbalzi |
| `jet` | Un getto descrive un arco, ricade e si divide in spruzzi e schiuma | Segui la stessa pulsazione dall’ugello alla vasca |
| `vortexRing` | Due anelli di fumo si sorpassano oppure un singolo anello ricircola | Inquadra a tre quarti il passaggio dell’anello interno |
| `fabric` | La gravità tende il tessuto e un impulso scende fino all'orlo | Osserva da tre quarti il ritardo fra bordo fisso e lembo |
| `crystal` | I sei bracci si ramificano e si illuminano dai nodi | Tieni obliqui i tre assi e segui le nuove punte |
| `ripples` | Una goccia solleva una corona o due onde si incontrano | Inquadra dall'alto la cresta che si propaga |
| `rainBasin` | Quattro flussi di pioggia producono onde sui rispettivi punti di contatto | Mantieni il bacino e la pioggia nello stesso riferimento |
| `leaves` | Le foglie ruotano, si piegano e seguono la raffica | Riserva spazio in profondità per i vortici |
| `sand` | I granelli attraversano la gola e si posano sul cono | Inquadra insieme l’uscita e il versante |
| `ignition` | La scarica anticipa il fuoco | Mantieni leggibile la base della fiamma |
| `rainToSnow` | La pioggia si trasforma in neve | Il velo d’acqua lascia il posto alla brina |
| `snowToRain` | La neve lascia il posto alla pioggia | Osserva il passaggio dalla brina all’acqua |
| `boil` | Le bolle si aprono e il vapore sale | Inquadra insieme superficie e pennacchio |
| `thunderstorm` | La scarica illumina la pioggia | Verifica il lampo e le gocce a terra |
| `fireRing` | Due fronti si incontrano su una corona | Tieni l’anello fermo e segui l’accensione |
| `shelter` | La pioggia incontra un disco o una tettoia | Mostra sia il bordo sia il piano riparato |
| `smoke` | Un filo di fumo sale e si disperde | Lascia spazio al pennacchio |
| `bubbles` | Le bolle si appiattiscono e si aprono | Porta a fuoco la superficie |
| `ferrofluid` | Uno o due poli richiamano punte di liquido | Riprendi da circa 20 gradi sopra il piano |
| `wildfire` | La fiamma cresce e il corpo si scalda | Segui la direzione del vento nella parte alta |
| `embers` | Le braci si raffreddano | Mantieni spazio per le ultime scintille |
| `quench` | La pioggia estingue il fuoco e bagna il modello | Il calo di calore avviene dopo il primo ingresso della pioggia |
| `drizzle` | Pioviggine e umidità leggera | Inclina la camera per vedere i cerchi |
| `downpour` | L’acqua aumenta e il materiale si bagna | Controlla il riflesso radente |
| `squall` | Una raffica inclina la pioggia | Lascia spazio al lato sottovento |
| `blizzard` | La neve si infittisce e la brina avanza | Conserva la lettura del bordo del modello |
| `thaw` | La brina si ritira, restano acqua e vapore | Controlla anche il passaggio intermedio |
| `dust` | La polvere si solleva da un piano e si rideposita | Guarda l'attacco e la ricaduta di lato |
| `orbital` | I corpi accelerano vicino al centro di attrazione | Lascia spazio alle scie e al soggetto centrale |
| `discharge` | Una scarica si dirama mentre il materiale si scalda | Inquadra entrambe le estremità |
| `aurora` | Filamenti elettrici lenti e ricomposizione | La figura appare dentro il campo |
| `ink` | L’inchiostro scende e il soggetto si raccoglie | Segui i vortici dall’alto |
| `steam` | Il vapore sale e condensa sul corpo | Cerca il riflesso mentre il vapore si dirada |

Per montare a mano, gli ambienti nativi si chiamano `flame`, `rain`, `snow`, `plume`, `arc`, `bubbles`, `ferrofluid`, `wind`, `granular`, `ripples`, `fabric`, `crystal`, `dustBed`, `orbital`, `vortexRing`, `jet`, `nodalPlate`, `strings`, `caustics` e `pendulums`. Usa `environment` per scegliere il mondo e `ambient` per i suoi parametri. Con un soggetto, `share` riserva una frazione degli indici all’ambiente. Per aggiungere altri mondi usa `layers`, con `set` e `share` per ognuno. Sono ammessi al massimo tre mondi totali, compreso il soggetto. La somma delle quote esplicite deve lasciare una frazione libera di almeno 0,005.

Il modello ha quattro controlli continui da zero a uno, disponibili anche per singole parti tramite `firstPart` e `lastPart`. Gli effetti di catalogo sono esempi modificabili.

| Controllo in set | Predefinito | Effetto |
|---|---:|---|
| `wet` | 0 | `drench` scurisce la base e aggiunge film d’acqua e gocce |
| `frost` | 0 | `freeze` cristallizza la superficie, `thaw` la riporta al bagnato |
| `heat` | 0 | `incandescence` scalda e raffredda senza rompere le parti |
| `assemble` | 1 | `materialize` ricompone le stesse particelle con un fronte progressivo |

Le idee con due ambienti coordinano i tempi dei rispettivi controlli. La scarica non rileva da sola una collisione con il combustibile. La fusione, l'ebollizione e lo spegnimento si dirigono con curve temporali.

## Tenere separati ambiente e superficie

Un solo ambiente può agire su stati diversi. Per esempio, con questa richiesta la pioggia continua, il soggetto si asciuga e la brina resta visibile.

```json
{"ideas":{"brief":"pioggia","count":1,"forModel":true,"states":{"wet":"fall","frost":"hold","heat":"off"}}}
```

Per ogni chiave di `states` scegli `rise` per passare da zero a uno, `fall` per il percorso opposto, `hold` per mantenere uno o `off` per escludere l’intervento. Con `assemble:"off"` resta il modello completo. Le indicazioni esplicite hanno priorità sui singoli stati dedotti dalla frase. `surface:"preserve"` esclude tutte le trasformazioni. `surface:"dry"` esclude il bagnato. Una richiesta esplicita incompatibile produce un errore. Per regolare la curva in dettaglio, modifica `shot.set` nella proposta ricevuta. I valori sono una scelta di regia. La fisica dell'ambiente non impone da sola la trasformazione della superficie.

Le nuove proposte usano `mark:"pixel"` per evitare che la regia cinema sostituisca le gocce con lettere. Il segno resta modificabile nella ripresa.

## Colature sulla materia

```json
{"ideas":{"brief":"Pioggia sul modello in primo piano","forModel":true,"wetFlow":"gravity","relief":{"resolution":128},"count":1}}
```

Per una ripresa senza pioggia, chiedi «gocce che scendono sulla superficie». Per un oggetto già bagnato sotto un riparo, aggiungi `states.wet:"fall"` o `"hold"`. Aggiungi la nuvola in `source`. Il controllo della singola ripresa è `set.wetFlow:"gravity"`. Richiede una posa ferma con normali valide. Le gocce seguono la componente della gravità lungo la superficie anche dopo aver inclinato il modello. In piano le scie si arrestano, sulla verticale la velocità raggiunge 80 unità di riposo al secondo. L’effetto è ottico. Conserva gli indici e la quantità locale. La redistribuzione di acqua fra punti vicini è esclusa. Le riprese prive dell’opzione conservano la risposta precedente.

## Calore e acqua locali

Usa `effect:"heatFront"` o `effect:"localShower"` su una sorgente di particelle. Il primo fa avanzare il calore da sinistra e lo ritira zona per zona. Il secondo bagna una porzione e la lascia asciugare. Entrambi modificano solo il modello. Se vuoi rendere visibili fiamme o gocce in aria, aggiungi il relativo ambiente. Per impostazione predefinita, `set.heatSource.from` e `set.wetSource.from` misurano i secondi dallo zero del video. Usa la stessa origine numerica nelle riprese successive per seguire lo stesso impulso da più camere.

### Ritardare l’acqua o il calore fino alla ripresa o a un accento

In `particle_video`, imposta `sourceTiming` sulla ripresa. La scelta vale per tutti i livelli con `wetSource` e con `heatSource` radiale. La sorgente parte all’origine scelta più il suo `from` in secondi. Il valore può essere negativo per anticipare l’ingresso.

| Origine | Risultato con una ripresa a 8 s e una sorgente con `from:0.25` |
| --- | --- |
| Campo omesso | 0,25 s dal via del video. La materia conserva le trasformazioni già avvenute. |
| `"shot"` | 8,25 s, anche se la dissolvenza comincia prima. |
| `"cue"` | 12,263 s con un accento a 12,013 s. La camera può raggiungere la posa a 12 s. |

Per partire esattamente sul colpo imposta `from:0` nella sorgente. Il seguente frammento di ripresa si applica al modello presente in `source`.

```json
{"sourceTiming":"cue","cue":{"at":0.5,"prefer":"scoreHit","window":0.6},
 "set":{"wet":1,"wetSource":{"from":0,"duration":1.5},
        "heat":1,"heatSource":{"from":0.7,"phaseChange":true}}}
```

Qui il getto parte sul colpo e il calore 0,7 s dopo. Il tempo di propagazione si somma a ogni lancio. La prima goccia e il primo distacco di vapore dipendono anche da distanza, esposizione e dose. In assenza dell’evento richiesto la modalità `cue` segnala l’errore. I ritagli della musica sono già applicati.

Controlla in `report.timeline[].sourceTiming` l’origine `time`, il riferimento di camera `snap` se presente e gli `emitters` per livello. `from` è il lancio in secondi video assoluti. Per l'acqua, `stop` chiude l’emissione. `coolBy` e `homeBy` indicano limiti superiori per raffreddamento e rientro. Queste sorgenti usano i secondi del video anche quando rallenta un ambiente. Per il fuoco usa `heatSource.flame` con il proprio orologio. Per accoppiare la scarica al calore usa `arcAnchors.strike` da solo. Le ricette compilate conservano gli orari risolti.

Per regolare il fronte usa ad esempio

```json
{"set":{"heat":1,"heatSource":{"center":[-320,0,180],"radius":1160,"speed":390,"from":0.25,"rise":0.36,"hold":0.55,"cooldown":1.28,"attenuation":0.14,"track":0,"pulse":0.28}}}
```

`center` e `radius` usano le coordinate di riposo del modello. Ogni punto riceve il calore dopo la distanza dal centro divisa per `speed`, in unità locali al secondo. Il fronte può attraversare spazi vuoti. `rise`, `hold` e `cooldown` misurano le tre fasi in secondi. `attenuation` riduce la risposta con la distanza. `pulse` tra 0 e 0,4 aggiunge la risposta al canale musicale `track`, secondo la numerazione descritta in Liquidi. Il valore di base è zero. Con `heat:0` il contributo è nullo in ogni punto.

### Sciogliere e asciugare una zona

Usa `effect:"meltToDrops"` per sciogliere la brina e lasciare gocce, `effect:"meltAndDry"` per arrivare al materiale asciutto. La trasformazione dipende dall'esposizione al calore accumulata nel punto. Il ritorno all'indietro ricostruisce la stessa sequenza. La fase di raffreddamento da sola non rigenera il ghiaccio.

```json
{"set":{"heat":1,"frost":1,"wet":0,"heatSource":{"center":[-320,0,180],"radius":1160,"speed":390,"from":0.25,"rise":0.36,"hold":0.55,"cooldown":1.28,"phaseChange":true}}}
```

Con `phaseChange:true` usa valori costanti tra zero e uno per `heat`, `frost` e `wet`. Per lasciare acqua nella configurazione mostrata prova `heat:0.31`. `wet:0` esclude l'acqua esterna. La brina visibile può ancora lasciare una pellicola d'acqua durante lo scioglimento. Una nuova pioggia locale tramite `wetSource` può bagnare le zone dopo il raffreddamento. L'eventuale `pulse` modula la luce. Le soglie sono artistiche e non hanno unità di temperatura. Senza questa opzione restano indipendenti i controlli di ghiaccio, bagnato e incandescenza.

## Musica e continuità

Usa la mappa completa fornita da Music, comprese le liste degli eventi in `hits`. Se devi ridurre `timing.signals`, conserva almeno la lista `requiredSignals` di ogni proposta scelta. La lista breve `signals` riguarda le formule e i picchi espliciti. Per esempio, una fontana e le sue onde possono avere `signals:[]` e dipendere comunque da `scoreVoice` in `worldTracks.kick`. Anche un segnale che determina soltanto il punto culminante della camera è importante.

Copia `shot` in `particle_video` mantenendo `cue`, `layers` e l’eventuale `strikeTiming`. Con `visual_score` puoi invece assegnare `music.worldMotion` a una sequenza in cui la regia sceglie gli accenti. Se hai più riprese nello stesso video, unisci le liste di `framePeaks` senza doppioni, poi verifica che ogni canale fisico abbia un solo segnale e una sola scelta di inerzia. `worldTracks` e `worldMotion` valgono per tutto il video. Se le corde richiedono la batteria filtrata e la pioggia richiede la voce diretta, puoi instradare le corde con `ambient.track:3` su `effects`, lasciando `kick` alla pioggia. Mantieni i canali condivisi fra livelli collegati come getto e onde.

```json
{"worldTracks":{"effects":"scoreDrums","kick":"scoreVoice"},"worldMotion":["effects"],"framePeaks":["attackFlux"]}
```

Per vapore emesso dal corpo, neve depositata, calore da una fiamma e pioggia con rilievo, `cinema` muove la camera e mantiene la posa usata per il contatto. Una trasformazione esplicita incompatibile viene rifiutata. Un avviso alla transizione segnala se una variazione di quote o dell’ordine dei livelli può cambiare i punti del modello mentre il calore persiste o il vapore è in volo. Per conservare gli stessi indici fissa anche la risoluzione e `pointOrder`. L’avviso sul vapore stima una finestra di volo, senza misurare quanti punti sono visibili. Il controllo riguarda due riprese nello stesso video.

Passa in `ideas.signals` esclusivamente i nomi presenti in `timing.signals`. Per esempio `scoreDrums` sostiene il fuoco e `attackFlux` la pioggia. La risposta moltiplica l’intensità e lascia a zero una fiamma spenta. Con nomi assenti o non riconosciuti rimane la traiettoria di base. La ripresa restituita contiene formule esplicite. Conserva la mappa temporale usata quando provi il risultato. Gli effetti funzionano anche senza il motore musicale installato.

Per ricomporre una forma senza rotazione, imposta `effect:"materialize"`, camera bloccata e un’unica sorgente. Verifica che la regia scelta non aggiunga altri movimenti. Usa `direction:"manual"` se serve un’inquadratura immobile. Il numero di indici di particella dipende dalla risoluzione. Con un singolo modello `assemble` sposta gli stessi indici nello spazio. Una parte può diventare invisibile per prospettiva o occlusione. Conserva risoluzione, numero di livelli e quote se desideri continuità. Il campionamento di una nuvola può riutilizzare la stessa riga per più indici.

## Pioggia al riparo

Per fermare la pioggia su un ostacolo imposta una sfera fissa nello spazio locale di `rain`. La sfera resta invisibile. Il raggio è zero per impostazione iniziale. Su una ripresa con un solo ambiente usa ad esempio

```json
{
 "environment":"downpour",
 "ambient":{"sphereX":0,"sphereY":150,"sphereZ":0,"sphereRadius":320,"floorY":-395,"wind":170}
}
```

Per una pioggia in un livello aggiuntivo, inserisci gli stessi valori nel suo `set`. Le coordinate si riferiscono al centro, con Y verso l’alto. Usa un fattore esplicito in metri per unità locale se abbini un mondo metrico. Per convertire in metri moltiplica per lo stesso fattore le posizioni relative, le velocità e le accelerazioni. Il tempo resta in secondi.

Le gocce seguono una parabola fino al contatto. Si vedono spruzzi, piccole gocce che scivolano e un riparo spostato dal vento. Conserva centro, raggio e traiettoria durante la ripresa. I contatti radenti incerti possono proseguire verso il piano e le gocce che nascono dentro la sfera restano invisibili. Il volume è indipendente dalla forma e dal materiale del soggetto. Per tenere asciutto anche il soggetto evita `wet` oppure richiedi `surface:"dry"` nelle idee.

## Limiti

Con le impostazioni di base pioggia e neve incontrano il piano orizzontale locale `floorY`. Tieni fissi i parametri della traiettoria e anima l’intensità. L’accumulo di fiocchi sul piano è temporaneo. Umidità, brina e calore seguono le curve della regia. La goccia di superficie segue la verticale locale del modello. Lo spegnimento `quench` coordina i tempi dei livelli. Per il contatto su una nuvola fissa e il calore trasmesso da una fiamma usa le opzioni descritte sotto. Il motore non misura la massa d’acqua trattenuta. La brina può essere riavvolta con lo stesso avanzamento. I ritratti procedurali speciali hanno controlli dedicati.

## Superfici parametriche

Se una curva chiusa mostra file regolari di punti o bande sulla superficie, prova `sampling:"stratified"` alla radice di `source`. Il campionamento ripartisce i punti secondo l’area e usa una sequenza distinta all’interno di ogni cella del reticolo. La distribuzione rimane ripetibile cambiando il numero di punti e il prefisso già calcolato conserva le stesse righe. Le ricette senza questa opzione usano il metodo `legacy`.

```json
{
 "source":{
  "sampling":"stratified",
  "parametric":[{"position":["cos(tau*u)*sin(pi*v)*355","-cos(pi*v)*355","-sin(tau*u)*sin(pi*v)*355"]}]
 },
 "count":65536,
 "effect":"drench",
 "camera":"locked"
}
```

Per pose abbinate usa lo stesso metodo, la stessa griglia e la stessa parametrizzazione in entrambi gli stati. Se la deformazione cambia l'area, imposta anche `referenceParams` sulla posa di arrivo con i valori iniziali dei parametri. Il controllo degli identificativi di parte da solo non rileva gli scambi fra punti della stessa parte. La modifica si applica alla creazione della nuvola. I file RVP già scritti conservano le proprie righe.

## Una fiamma scalda il modello

Con `particle_catalog` prova una richiesta di questo tipo.

```json
{
 "ideas":{
  "brief":"La fiamma a sinistra scioglie la brina sul modello",
  "forModel":true, "seed":52, "count":1,
  "flameHeat":{"side":"left","inertia":0.36,"power":0.72,"phaseChange":true}
 }
}
```

`inertia` va da 0,04 a 30 secondi e regola il ritardo termico. `power` è il guadagno termico positivo fino a uno. Sposta l’emettitore con `side` fra `left`, `center` e `right`. Per una configurazione manuale consulta `controls:"torch"` e aggiungi la sorgente a `examples.flameHeat`. Sul livello modello usa `set.heatSource:{flame:true,inertia:0.36,phaseChange:true}` insieme a `heat` e a una quantità iniziale di `frost` o `wet`. Senza cambio di fase si può animare anche il guadagno `heat`.

La colonna calda segue posizione, scala, orientamento, vento e intensità del fuoco. Alla riduzione dell’intensità il modello si raffredda con ritardo. Il calore accumulato determina quanta brina fonde e quanta acqua evapora, anche a seguito di più impulsi. Le quantità iniziali e il guadagno devono essere numerici con `phaseChange:true`. Puoi usare la maschera `snowSettle` per la brina iniziale. L’apporto continuo tramite `wetSource` è incompatibile con questa modalità.

Il calcolo approssima il volume medio caldo in quattro fasce di intensità. Non comprende conduzione fra particelle, ombre termiche o collisioni con singole scintille. Funziona in una ripresa offline, con una fiamma a geometria fissa e uno o due modelli immobili. È disponibile anche un anello orizzontale già acceso, con `frontSpeed:0` e `ringTilt:0`. Le altre accensioni ad anello conservano le curve indipendenti. Con il valore abituale `clock:"shot"` il campo riparte all’inizio di ogni atto, transizione in entrata inclusa.

Per conservare il calore accumulato fra due riprese, aggiungi `clock:"sequence"` a `ideas.flameHeat` oppure a `set.heatSource` su ogni modello interessato. Cambia pure camera e intensità del fuoco. Conserva sorgente, numero di punti, parti visibili, posizione relativa, geometria e parametri fisici. Il motore segnala le incompatibilità e indica in `timeline[].flameHeat[].first` l’indice iniziale del gruppo. Durante una dissolvenza si interpola la potenza delle due fiamme prima di aggiornare la dose. Con `phase:"T"` sulla fiamma puoi mantenere anche la fase visiva. Per iniziare una nuova storia termica usa `clock:"shot"`.

Per studiare il contatto fra tre strati, prova «Pioggia che colpisce il modello mentre la fiamma scalda solo il lato sinistro». Con `forModel:true`, il catalogo usa un modello fisso, una fiamma e pioggia verticale con `relief`. Puoi anche combinare `ideas.relief` e `ideas.flameHeat` esplicitamente. Il calore è locale e le gocce raggiungono il primo ostacolo. Le due risposte sono indipendenti. Non si simula l’evaporazione dell’acqua in arrivo o lo spegnimento da parte di singole gocce. Per una fusione secondo la dose termica usa una quantità iniziale di acqua e brina con `phaseChange:true` e rinuncia al deposito continuo. La pioggia separata sullo sfondo può rimanere attiva.

Per spegnere la sorgente porta a zero `intensity`. I parametri ottici `light` ed `emission` a zero occultano la fiamma lasciando attivo il riscaldamento. Per impulsi di un solo campione a 60 Hz usa `music.framePeaks` sul segnale che controlla il combustibile. Senza questa opzione l’integrazione fisica può rilevare picchi fra due pose visibili.

## La piastra vibrante

Con `{"ideas":{"brief":"Figure di Chladni a reticolo","signals":["scoreDrums","scoreMusic"],"camera":"guided","count":1}}` il catalogo sceglie una piastra quadrata. I grani si spostano verso zone dove la vibrazione è minima. `nodalCross`, `nodalLace` e `nodalRose` producono rispettivamente croci, reticoli e anelli. Con un soggetto la vista diventa più obliqua per lasciare visibile la superficie. Per esaminare solo il disegno usa la vista dall’alto senza soggetto. Il mondo si chiama `nodalPlate`. Il precedente `chladni` resta disponibile.

`tiles`, `harmonic` e `polarity` selezionano una coppia di modi di vibrazione. Mantienili fissi con lato, seme e geometria. `start` indica il secondo iniziale nell’orologio di simulazione `T`. Per le nuove proposte il catalogo imposta `ambient.start` su `"T-t"`, l’ingresso della ripresa. Per proseguire una sola migrazione da camere successive usa lo stesso valore numerico in tutte. `duration` imposta la durata complessiva. Con `band:0` i grani finiscono direttamente sulle linee nodali. L’intensità dell’impulso al distacco governa il salto. `echo` misura il ritardo dal centro all’angolo, `pulse:0` spegne la risposta musicale. Tieni `frequency` sotto la metà della frequenza video. Gli spostamenti verso i nodi seguono un modello analitico del modo stazionario. I salti sono balistici rispetto al piano, senza collisioni con altri grani o modelli.

## Getto, sfioratore e fontana

`aqueductJet`, `weirSheet` e `fanFountain` usano il mondo `jet`. La direzione del getto è X, la gravità punta verso Y negativo e la larghezza si estende lungo Z. `lead` prolunga il corso prima del bordo, `speed` e `lift` regolano la velocità di uscita, `fan` la dispersione laterale. `splash:0` mantiene la schiuma sulla superficie. Per togliere anche quella imposta `foam:0`.

Ogni particella conserva il segnale di emissione durante la caduta e il rimbalzo. Per ritrovare quel segnale agli stacchi mantieni invariati geometria e orologio `T`. `controls:"weirSheet"` restituisce in `localBounds` quota, punto di uscita, punto di arrivo centrale e ritardo stimato. Il piano di riposo della vasca resta fisso. Il getto non collide con modelli aggiuntivi.

Per far partire le onde dal punto di arrivo chiedi per esempio `{"ideas":{"brief":"Fontana con onde","count":1,"signals":["scoreDrums"]}}`. I due strati usano lo stesso orologio. I tempi di alimentazione, volo e propagazione radiale si sommano. Il motore risale all’istante di emissione dell’impulso tenendo conto dei rallentamenti. Copia `worldTracks` e `worldMotion` della proposta in `video.music` se vuoi usare il segnale suggerito.

Per comporre a mano usa un solo `jet` e un solo `ripples` con `jetLink:1`, `sources:1`, `rainLink:0`, `interval:0`. Mantieni `floorY`, trasformazioni e `clock:"T"` uguali sui due livelli. Servono un getto continuo di geometria fissa, luce e intensità positive costanti e una vasca che contenga la traiettoria e gli spruzzi. L’onda nasce dal centro della traiettoria media. La componente regolare esiste anche senza accenti. Il parametro `accent` del bacino modula la risposta musicale. La soluzione non simula l’interazione di ogni goccia con la superficie.

## Pioggia su una nuvola 3D

Usa questa proposta di `particle_catalog` per far rimbalzare la pioggia su un modello. Aggiungi la tua `source` alla ripresa scelta. Per mantenere asciutta la superficie chiedi anche `"surface":"dry"`. I contatti e gli spruzzi restano visibili.

```json
{
  "ideas":{
    "brief":"Pioggia battente sul modello in primo piano",
    "forModel":true, "seed":15, "count":1, "camera":"guided",
    "relief":{"resolution":128,"coat":true}
  }
}
```

Per impostarlo direttamente in `particle_video`, scegli `effect:"still"` e `material:"original"`, `set:{spin:0,dust:0,wet:"smooth(.1,.77,p)"}` e `environment:"downpour"` con `ambient:{wind:0,windZ:0,relief:{}}`. Un solo strato di pioggia verticale proietta i punti di un modello fermo su una griglia orizzontale. La camera può muoversi. Sono ammesse traslazioni, rotazioni e scala costanti del modello. Mantieni fisso il campo della pioggia nelle coordinate del mondo. Evita deformazioni, cambi di posa, sfera e bacino collegato. Anima l’intensità e gli stati della superficie.

Per ogni cella vale la quota più alta. Gli spruzzi seguono la normale locale. Una tettoia può anticipare l’impatto. Con `coat:true`, predefinito, il bagnato esterno agisce soltanto sulle parti esposte. L’inviluppo `wet` controlla la quantità, anche quando la pioggia si ferma. Una diminuzione di `wet` con `coat:false` permette di asciugare una superficie già bagnata sotto il tetto. Usa questa seconda impostazione anche per combinare gli impatti con una sorgente di acqua indipendente `wetSource`. La fusione del ghiaccio resta separata.

- `resolution` è il lato della griglia da 32 a 256 celle. Con 128 la mappa occupa 262.224 byte oltre ai punti.
- `radius` è il raggio di copertura di un punto. `tolerance` controlla la distanza verticale oltre la quale una faccia si considera coperta. I valori sono positivi e in unità mondo. La tolleranza predefinita è 8.
- Le nuvole rade possono lasciare vuoti. Allargare il raggio può chiudere piccoli fori reali. Il raggio automatico limita i controlli a 32 milioni. I valori usati si trovano in `report.timeline[i].rainRelief`.
- Il live protegge i modelli in transizione e in coda. Per i nuovi atti usa ad esempio `count:262144` con mappa 128, riducendolo se la memoria è già occupata. Un inserimento troppo grande viene rifiutato prima di sovrascrivere l’atto in corso.

## Brina sui punti esposti

Usa `set.snowSettle` su un modello immobile con normali orientate. Per esempio, con `effect:"still"` applica queste impostazioni a `set`.

```json
{
  "spin":0, "dust":0, "frost":"smooth(.1,.8,p)",
  "snowSettle":{"resolution":128,"slope":58,"strength":1,
    "roof":{"x":-160,"y":400,"radius":150,"depth":300}}
}
```

La brina segue l’orientamento della superficie. I ripiani superiori riparano quelli inferiori. La pendenza limite `slope` va da 1 a 60 gradi rispetto all’orizzontale. La maschera pesa 4 byte per campione con arrotondamento a gruppi di quattro. `strength` è compreso fra zero e uno. `roof` è facoltativo e usa la stessa geometria di un tetto della pioggia, con `radius` e `depth` come semidimensioni. Ometti la profondità per un disco. La maschera agisce sul ghiaccio prima della fusione. Il movimento dei fiocchi nell’ambiente resta indipendente. Per un disgelo sulla sola nuvola chiedi «disgelo senza neve né vapore» con `forModel:true`. La proposta usa `shot.autoVeil:false` per mantenere soltanto il modello anche nella regia `cinema`. Il rallentamento dell’ambiente viene omesso quando non ci sono strati a cui applicarlo.

## Anelli di fumo

Scegli `leapfrogRings` per due anelli che si scambiano di posto, `jetRings` per due anelli più rapidi o `smokeHalo` per un solo nucleo che ricircola. Il mondo `vortexRing` risponde agli impulsi con un’onda che percorre l’anello nelle due direzioni. `period` regola il ciclo di due sorpassi, `circulation` il ricircolo della sezione e `echo` il tempo fino al lato opposto. Con parametri fissi il trasporto analitico conserva il volume. Non comprende la diffusione del gas né le collisioni con un modello. Consulta `localBounds` in `particle_catalog` con `controls:"smokeHalo"` per verificare lo spazio disponibile. `rise` sposta l’intera coppia di una distanza pari a velocità per tempo.

## Meteo esterno e materiali al riparo

Con `{"ideas":{"brief":"Fai piovere ma senza bagnare il modello","forModel":true,"count":1}}` la ricetta usa la pioggia senza impartire il comando `wet`. Puoi dare la stessa indicazione esplicitamente con `surface:"dry"`. Usa `surface:"preserve"` per evitare anche i comandi di brina, calore e ricomposizione. Il valore predefinito `auto` segue le parole riconosciute nella frase. Se `forModel` è falso, la proposta descrive soltanto i livelli ambientali. La modalità asciutta mantiene il materiale asciutto. Non crea un tetto che intercetti la traiettoria delle gocce.

## Attacchi più brevi di un fotogramma

Quando il risultato cita `framePeaks`, copia quel campo in `video.music.framePeaks` insieme alla mappa temporale. Usa per esempio `["attackFlux"]` solo se la mappa contiene quel segnale a 60 Hz. Il motore raccoglie il valore massimo dei campioni che cominciano nel fotogramma, considerando l’offset dell’estratto. L’inizio è incluso e il termine è escluso. Una finestra senza campioni restituisce zero. Le due esposizioni dello stesso fotogramma leggono lo stesso picco. I segnali continui seguono invece il tempo di ciascuna esposizione. L’integrazione di una velocità conserva la propria cronologia a 120 Hz anche quando si torna indietro.

È un’opzione per tabelle non negative a 60 Hz e ammette fino a 32 nomi distinti. Evita di applicarla agli inviluppi continui come `scoreDrive` e `scorePulse`. Per quelli rimane l’interpolazione lineare. La lettura non ricostruisce la posizione del picco all’interno dell’intervallo di 1/60 s. Una lista di eventi vuota non oscura più una tabella omonima. Se ci sono eventi effettivi con lo stesso nome, tieni separati gli eventi e i picchi.

## Acqua che scende dal bordo del riparo

Chiedi `{"ideas":{"brief":"La pioggia sgocciola dalla tettoia","count":1}}` o «Rain dripping off an umbrella» per un disco. Con `shelter` puoi impostare `ambient.runoff` a 900. Il valore è la velocità media di scorrimento sulla copertura in unità locali al secondo. A zero rimane il solo impatto sul tetto. Valori positivi ammessi fra 120 e 6000. Anche `rainMetres` accetta `runoff` in m/s, ad esempio 1,8 con `frame.scale` pari a 0,002.

Il punto d’impatto viene ricostruito dall’identificativo della goccia. L’acqua raggiunge radialmente il bordo del disco o del rettangolo, si trattiene per 55–155 ms e cade sotto gravità. Durante la ricaduta la componente del vento che spingerebbe il getto sotto il bordo viene rimossa. L’ultimo contatto al suolo ascolta il suono di quell’istante. La copertura e il piano devono restare fermi. La modalità richiede una tettoia senza `sphereRadius`, `relief` o `ripples.rainLink`.

Il 24% degli indici è riservato allo scolo. Su tetti molto estesi, con alte frequenze di caduta e deflusso molto lento, le gocce che si sovrappongono ricevono meno campioni. Per conservare la continuità del flusso, lascia fissa `intensity` e modula `light`. Lo scolo raggiunge il suolo e lascia invariata la maschera termica e di bagnato del modello.

## Vapore che parte dal materiale

Usa `{"ideas":{"brief":"Vapore che sale dal modello bagnato","forModel":true,"count":1}}` oppure `{"ideas":{"forModel":true,"vapor":0.18,"count":1}}`. Aggiungi la sorgente della nuvola. L’idea usa `sourceTiming:"shot"`. Il calore parte 0,25 s dopo l’ingresso. Per continuare lo stesso evento da un’altra camera togli il campo e fissa lo stesso `heatSource.from` assoluto. Come effetto riutilizzabile puoi scegliere `surfaceSteam`. Per impostare a mano il percorso del calore usa un modello fermo e inserisci in `set` valori come questi.

```json
{"spin":0,"dust":0,"voice":0,"wave":0,"wet":1,"heat":1,"heatSource":{
  "center":[-212,0,180],"radius":398,"speed":390,"from":0.25,
  "rise":0.36,"hold":0.55,"cooldown":1.28,"attenuation":0.74,
  "phaseChange":true,"vapor":0.22
}}
```

La quota `vapor` fra zero e 0,25 è moltiplicata per l’acqua iniziale `wet`. È un limite statistico sui punti che possono lasciare la superficie. L’effettiva emissione dipende dalla dose locale di calore. La risposta di ogni punto è deterministica. Il vapore sale lungo Y, sfuma e lo stesso indice torna alla superficie durante la fase invisibile. Il volo, rientro compreso, dura 0,84–1,26 s. Se non c’è acqua iniziale, il calore è insufficiente o il punto si trova fuori dal raggio, resta sulla superficie.

Il calcolo usa una sorgente radiale in posa di riposo con `phaseChange:true`. Sono esclusi il calore dinamico di una fiamma, `wetSource` e la deposizione continua del rilievo. La sola brina che fonde non genera queste particelle. Per una massa di vapore separata dal modello resta disponibile l’ambiente `steam`.

## Riparo e asciugatura locale

`ideas` riconosce «pioggia sulla tettoia» e «pioggia sotto un ombrello». La proposta `shelter` intercetta le gocce con un rettangolo oppure un disco. Con `ambient.roofRadius` positivo, usa `roofDepth:0` per il disco e `roofDepth` positivo per un rettangolo. I due valori del rettangolo sono **mezze misure**. Il centro è in `roofX`, `roofY`, `roofZ`. Le onde si fermano al bordo. Se usi anche una sfera, la prima superficie incontrata riceve la pioggia.

Per bagnare solo una parte del modello, un impulso di durata finita in `set.wetSource` modula `set.wet`. L'esempio imposta lo stesso riparo nella pioggia e nel sistema locale di un soggetto fermo e centrato. Aggiungi la tua sorgente 3D alla ripresa.

```json
{
 "environment":"rain",
 "ambient":{"floorY":-450,"height":1500,"wind":560,"windZ":-140,"speed":1100,"gravity":1900,
            "roofX":-150,"roofY":400,"roofZ":0,"roofRadius":180,"roofDepth":130},
 "set":{"spin":0,"wet":1,
        "wetSource":{"center":[-360,1050,90],"radius":1100,"wind":[560,-140],"speed":1100,
                     "gravity":1900,"from":0,"duration":1.5,"soak":0.085,"halfLife":1.75,
                     "shelter":{"center":[-150,400,0],"radius":180,"depth":130}}}
}
```

`from` è riferito allo zero del video. La pioggia visibile ha un controllo di intensità indipendente. `duration` descrive la durata dell'emissione locale in secondi. Il bagnato arriva dopo il tempo di caduta, cresce con la durata dell'esposizione e dipende dall'orientamento della superficie. `soak` controlla la velocità di assorbimento. `halfLife` è il tempo di dimezzamento sul piano orizzontale. L'acqua defluisce più rapidamente su una parete.

La maschera usa la traiettoria nominale e considera le coordinate di riposo della nuvola, su una scala di riferimento di 900 unità. Le gocce visibili hanno velocità leggermente diverse in base alla massa. Il bordo è quindi approssimato. Ruotando il modello, la zona riparata gli resta solidale. Le auto-occlusioni del soggetto e gli scambi tra corpi indipendenti richiedono un calcolo ulteriore.

## Faville trascinate dal vento

Con `{"ideas":{"brief":"Faville incandescenti al vento","count":1}}` la chat sceglie le braci. Con una richiesta elettrica sceglie la scarica. Una fiamma esplicita, anche ad anello, mantiene la propria forma. Per le varianti con trasporto delle scintille regola `ambient.emberDrag` su `flame`.

`emberDrag:0` conserva il moto iniziale delle faville. Un valore positivo fra 0,02 e 3 indica il tempo medio di adattamento alla corrente in secondi della simulazione. Prova 0,28 per le braci, 0,23 per le fiamme. Con `wind:220` e `windAngle:0` la spinta tende verso +X. Ogni nuova favilla ha una traiettoria distinta anche quando parte dallo stesso punto. La spinta ascendente si attenua con il raffreddamento, la gravità riporta la particella verso il piano e la scia eredita l’impulso del lancio.

Mantieni fissi vento, turbolenza, dimensioni e raffreddamento durante il volo per conservare la traiettoria. La valutazione diretta usa i parametri del campione corrente. La sorgente termica della superficie resta il corpo della fiamma. Le singole faville non accendono i punti che incontrano.

Con `sparksOnly:1` si vedono soltanto le faville. La fiamma e il fumo sono esclusi. `sparks` e `intensity` controllano ancora la luce. Questo strato non può trasmettere calore al modello come una fiamma. Puoi abbinarlo a un calore radiale indipendente, come nella richiesta «Vapore dal modello bagnato con scintille al vento».

## Fuoco ad anello

Con «anello di fuoco» scegli `fireRing`. Una corona inclinata emette gas che salgono lungo Y. `ringRadius` stabilisce il raggio, `width` lo spessore complessivo e `ringTilt` l'inclinazione in gradi. Imposta `frontAngle`, `frontStart` e `frontSpeed` per far partire due fronti nei due sensi. La velocità è in unità locali al secondo. A velocità zero l'anello è già acceso. `burnTime` positivo limita il tempo di combustione di ogni tratto. Per propagare gli accenti imposta `pulseSpeed` e `pulseLoss`. Con `phase` a velocità uno, la cassa segue la particella durante il volo.

## Movimento e rallentamento della camera

Le idee accettano `camera` con valori `auto`, `guided` e `locked`. Con `auto` e testo neutro, una proposta su tre contiene un movimento. Con `guided` ogni famiglia ha un percorso in tre tratti, con raccordi C2 e un rallentamento al cambio di stato. Una richiesta esplicita di camera ferma ha precedenza. La base della camera resta `locked` in tutti i casi. Le curve modificano la posizione reale, la mira e la distanza di fuoco.

```json
{"ideas":{"brief":"pioggia con carrellata laterale","camera":"guided","seconds":8,"radius":470,"forModel":true,"seed":35,"count":1}}
```

Usa `seconds` pari alla durata effettiva della singola ripresa e avanzamento lineare per rispettare i limiti di velocità. Il valore iniziale è 6. Per inquadrare il soggetto imposta `radius` come raggio della sfera centrata che contiene tutte le sue pose, 450 se omesso. Controlla separatamente le estremità di bagliori, particelle disperse e ambiente. Il calcolo della camera non ne conosce l'ingombro.

## Conoscere i controlli reali

Chiama `particle_catalog` con `{"controls":"rain"}`, `{"controls":"shelter"}` o `{"controls":"model"}`. Il risultato descrive i parametri del modulo e i valori iniziali effettivi. Quando una ricetta cambia un valore, `native` conserva la base. Per il modello trovi esempi di sorgente locale e ricomposizione. Usa `controls` da solo. I risultati si possono consultare senza aprire un progetto.

Con `recent` in ordine dal più recente, una ricerca libera privilegia prima gli effetti ancora da provare. Dopo il primo giro il selettore alterna fino a dieci idee meno recenti e dà precedenza a quelle rimaste indietro. Tiene conto anche delle scelte già fatte nella stessa richiesta. Varia la famiglia e cerca di evitare le coppie già usate. Il catalogo non salva la cronologia. Passa fino a 64 identificativi delle proposte realmente scelte. Il seme permette di ripetere una scelta con lo stesso storico. Una richiesta esplicita di un effetto prevale sull'ordine casuale. Il selettore riconosce istruzioni specifiche come «neve senza brina», «fiamme senza vento», «pioggia fuori fuoco» e «bolle piccole, niente macro». Controlla la ripresa restituita nei casi ambigui.

## Ricomposizione senza rotazione

Per chiudere la ricomposizione su un accento puoi chiedere

~~~json
{"ideas":{"brief":"Alla fine ricomponi il modello","forModel":true,"count":1,
          "signals":["attackFlux"],"cue":{"prefer":"attackFlux","window":0.4},
          "assembly":{"mode":"shell","from":0.55,"to":0.85,"onCue":true}}}
~~~

Con `onCue:true` la forma raggiunge la posa finale quando il progresso della ripresa arriva a `to`. L’eventuale `cue.at` deve coincidere con `to`, che deve essere minore di 1. Se indichi soltanto `cue.at`, diventa anche la frazione di arrivo. Passa `framePeaks` restituito dal catalogo a `video.music` per assegnare un attacco di un campione al fotogramma corretto anche con taglio audio. In assenza di un accento nella finestra di ricerca, il gesto mantiene la sua durata nominale. L’esposizione può comprendere un residuo della posa precedente. Usa `shutter:0` se ti serve una posa istantanea.

Per cambiare famiglia ogni tre utilizzi puoi mantenere un indice esplicito, anche fra sessioni diverse. La richiesta seguente prepara il primo gesto con il solo modello e vista frontale, senza rotazione automatica.

~~~json
{"ideas":{"brief":"Outro, solo il modello si materializza","forModel":true,"count":1,
          "assembly":{"mode":"auto","series":{"index":0,"every":3}}}}
~~~

Conta da zero gli utilizzi effettivi. Le tre posizioni 0, 1 e 2 usano lo stesso tipo di movimento, poi cambia la famiglia. La sequenza attraversa intreccio, tensione superficiale, guscio, frammenti, salita e fusione di gocce. Il seme generale della proposta può cambiare a ogni uso. Per mantenere identiche anche le variazioni interne, fissa `assembly.seed`. Di norma le alternative condividono lo stesso `index`. Se scegli una serie di proposte consecutive, abilita `advance:true` per numerarle a partire da `index`. Serve `mode:"auto"`, e un gesto indicato espressamente nella frase ha priorità. Per un ciclo regolare mantieni le stesse esclusioni. Con una camera guidata esplicita puoi muovere la vista mentre i punti si dispongono.

Per far scegliere alla chat fra sei ricomposizioni chiedi, per esempio

~~~json
{
  "ideas": {
    "brief": "Foglie nella brezza, alla fine ricomponi il modello",
    "forModel": true,
    "assembly": {"mode": "auto", "from": 0.62, "to": 0.94},
    "camera": "locked"
  }
}
~~~

`from` e `to` sono frazioni del progresso della ripresa, con `0 <= from < to <= 1`. Il catalogo imposta `shot.set.assemble` e `shot.set.assembly`. Mantieni la stessa sorgente e lo stesso numero di punti per tutta la ripresa. Con `states.assemble` su `fall` inverti il gesto. Il controllo è incompatibile con `surface` su `preserve` e con una forma fissa o disattivata. Le indicazioni esplicite sul tipo di ricomposizione prevalgono sulla rotazione automatica. Per eliminare i movimenti di camera scegli `camera` su `locked`.

Con `effect` su `materializeDrops` o con `assembly.mode` su `coalesce`, coppie di gocce si incontrano, si fondono e richiamano i punti verso la forma. Il volume geometrico della coppia resta costante fino alla fusione. Il modello di arrivo può avere un altro volume. I punti sono campioni, perciò le due metà possono contenerne quantità diverse. Le coppie sono definite localmente sulla forma di riposo e non calcolano urti fra gruppi. Usa `stagger:0` per sincronizzare tutte le fusioni e `stagger:0.3` per distribuirle nel tempo.

Per simulare la tensione superficiale scegli `materializeCapillary` o `assembly.mode` su `capillary`. Il collo tra le gocce si allarga, il volume si conserva durante l'unione e la superficie oscilla prima dell'assestamento. Le coppie occupano celle inclinate con piccole variazioni di posizione. Prova `span` a 0,82 e `stagger` a 0,26. Il riflesso della pellicola segue le normali delle calotte. Alla fine restano solo le normali del materiale di arrivo. In prospettiva due gocce possono sovrapporsi.

Usa `materializeRise` per alzare i punti da una superficie, `materializeWeave` per farli uscire da una trama, `materializeShell` per richiamarli da un guscio. `materialize` mantiene l'arrivo da una nuvola libera. Camera, moto del soggetto e colore restano sotto il controllo di chi dirige. Senza ambiente esplicito, la regia automatica mantiene tutti gli indici a disposizione del modello.

```json
{"effect":"materializeWeave","set":{"assembly":{"mode":"weave","seed":42,"span":1,"stagger":0.43}}}
```

Per portare il gesto su un altro materiale usa `set.assemble` come avanzamento 0–1 e `set.assembly` per la forma iniziale. I modi sono `rise`, `weave`, `shell`, `shards`, `coalesce` e `capillary`. `span` scala la sorgente da 0,25 a 1,6. `stagger` distribuisce le partenze fino a 0,66. Il raccordo alla posa finale ha velocità e accelerazione relative nulle. A parità di modello e soggetto fermo, il tempo inverso ripercorre il tragitto. Un posizionamento già animato può continuare a muoversi.

Con `effect:"materializeShards"` la ricomposizione avviene in scaglie coese. I punti di ogni frammento ruotano intorno allo stesso asse e anche le normali seguono il movimento. L'identità dei gruppi dipende dalle coordinate di riposo e dal seme. Le scaglie possono attraversarsi in volo. Inizia con `spin:0`, `dust:0` e verifica il margine all'apertura. Per un modello di taglia 900 prova una distanza iniziale di 2800 con lente 1350.

## Liquidi

Per gli anelli d'acqua prova `singleDrop`, `wavePair` e `pond`. La superficie di `ripples` è orientata sul piano XZ. Fino a quattro punti di caduta fanno partire pacchetti d'onda che si sommano. Le gocce secondarie ricadono sulla superficie in movimento. I bordi possono tagliare le onde. Una superficie tranquilla richiede `amplitude:0` e `splash:0`.

Prova `{"ideas":{"brief":"pioggia sullo stagno","count":1}}` per un collegamento diretto con `rain`. Il bacino con `rainLink:1` e `sources:4` segue i primi quattro flussi della pioggia. `rainLink` è l'indice iniziale da 1 a 29. Ogni flusso segue l'ultimo impatto sul piano. Occorre la stessa ripresa con i due livelli e la stessa trasformazione fissa. Mantieni identici `seed`, `floorY`, `width`, `depth`, `height`, `speed`, `gravity` e `intensity`. Lascia a zero i raggi degli ostacoli. Per il ritmo usa `light` sui due livelli. I parametri incompatibili producono un errore in fase di preparazione.


Le varianti `risingBubbles`, `bubbleClose` ed `effervescence` simulano la risalita di membrane. Mantieni i controlli di moto fissi e anima `clock` in secondi. Usa `pulse:0` se vuoi bloccare anche la risposta sonora. La deformazione conserva il volume fino al contatto con la superficie. L’apertura, la corona e le onde sono ricostruite analiticamente. Le singole bolle possono attraversarsi e il bordo luminoso non rifrange il resto della scena.

Le varianti `magneticPool`, `magneticPulse` e `magneticPair` sollevano punte sul fluido. Il controllo `field` a zero riporta la superficie a riposo. La forma equilibra il volume in celle fisse e non scambia massa tra celle. `pulse`, `speed` e `relax` governano risposta, ritardo e rilascio del segnale. La scelta `track` usa 0 per cassa, 1 per basso, 2 per armonia, 3 per effetti e 4 per rullante.

## Guida musicale degli effetti

Con `ideas.drive` scegli quale controllo continuo attraversa il mondo fisico. Per esempio, con `{"ideas":{"brief":"Fontana con onde","count":1,"signals":["scoreVoice","scoreDrums"],"drive":"scoreVoice"}}` l’inviluppo vocale entra nel getto e successivamente raggiunge il bacino. Indica soltanto segnali disponibili nella mappa. Il controllo scelto guida la propagazione, mentre i parametri luminosi possono usare altri segnali. Per le mappe di mix il catalogo considera anche `lowEnergy` ed `energy` se mancano gli inviluppi di partitura. `attackFlux` è riservato ai picchi di fotogramma. Su un modello privo di ambiente usa la ricomposizione con accento o i controlli di superficie.

Per comandare dall'esterno anche l'impulso che attraversa la materia, copia l'eventuale suggerimento `worldTracks` dalla proposta in `video.music.worldTracks`. È facoltativo e vale per tutta la ripresa video. I canali possibili sono `kick`, `bass`, `harmony`, `effects`, `snare`. I nomi associati devono indicare inviluppi continui già disponibili in `timing.signals`, con valori 0–1. I nomi degli eventi originali e i valori usati nelle espressioni rimangono invariati. Lascia libero un canale per conservare la risposta precedente.

```json
{"worldTracks":{"kick":"scoreDrums","bass":"scoreBass"},"framePeaks":["attackFlux"]}
```

Usa soltanto i campi presenti nella mappa selezionata. Il frammento illustra il caso con entrambi i tipi di segnale disponibili. Le mappe di soli picchi restano separate dal ritardo continuo. Per legare l’istante del gesto al fotogramma che riceve un picco, specifica `cue.prefer:"attackFlux"` e `music.framePeaks:["attackFlux"]`. In `visual_score` usa `signal:"attackFlux"` nella voce di regia. I ritagli conservano l’origine temporale assoluta della traccia.

### Rendere più morbido l'impulso

Quando una proposta suggerisce `worldMotion`, copia quel campo in `video.music` se desideri smussare i movimenti bruschi del canale. Per esempio `{"worldTracks":{"kick":"scoreDrums"},"worldMotion":["kick"]}` usa il segnale della batteria per un impulso con inerzia. Il filtro opera sui campioni a 60 Hz. Tutti i mondi che leggono il canale nella stessa sequenza ricevono l'impulso smussato, inclusi gli usi luminosi. Le espressioni, i tempi di sincronizzazione e l'audio originale conservano i propri ingressi. Provalo sul vento, sul vapore o sulla neve. Per un lampo preciso o un ferrofluido con inerzia già impostata controlla il ritardo aggiuntivo. Ometti la lista per il comportamento originale.

## Scarica fra due punti

Passa ad `arcAnchors` in `particle_catalog` due punti XYZ distinti. Copia `shot` in `particle_video`. La camera si posiziona di lato per vedere entrambe le punte anche se il canale corre lungo Z. `bounds` racchiude il canale e le ramificazioni. Il raggio del modello fisso si indica separatamente con `radius`, assunto pari a 450 unità di scena.

```json
{"arcAnchors":{
  "from":[-900,0,0],"to":[300,0,0],"speed":2400,
  "forModel":true,"radius":650,"branches":5,"seed":31,
  "strike":{"at":0.503,"decay":0.15,"heat":{"radius":240,"speed":960}}
}}
```

Con `forModel:true` aggiungi la sorgente del modello fermo. Per il calore seleziona come `to` un punto reale della nuvola in posa di riposo. Il centro della sorgente termica è lo stesso punto. Se sposti, scali o ruoti il modello, devi convertire il centro nelle sue coordinate locali. Il motore assume il contatto che hai specificato. Non rileva collisioni o conducibilità dei materiali.

Il canale dell’esempio impiega mezzo secondo. La testa parte a 0,503 s e il calore nasce a 1,003 s, arrotondato per eccesso alla precisione del render. Una zona a 120 unità dal centro attende altri 0,125 s. Il raggio 240 delimita la zona raggiungibile. `propagation` restituisce lancio, arrivo, termine massimo della luce del canale e, con calore, termine massimo del raffreddamento. Le punte metalliche restano presenti. Per nasconderle imposta `electrodes:0`. La luce viaggia lungo l’asse della scarica e poi lungo i singoli rami. La curva deformata può essere più lunga del percorso usato per il tempo.

- Senza `strike` il canale è continuo e reagisce al primo segnale del mondo, normalmente il kick. Con `strike` si genera un solo fronte all’istante video assoluto `at` scelto, ad esempio un colpo della batteria già riportato sul tempo del video. La durata locale `decay` va da 0,06 a 10 s. Il lancio usa il tempo video anche se la camera è rallentata.
- Senza `speed` il transito dura circa 0,614 s. Con `speed` il ritardo ammesso è da 1/60 a 20 s. `frame` segue le convenzioni di `rainMetres` qui sotto. Se presente, esprimi punti, raggi e velocità in metri e m/s. La risposta, le distanze predefinite e i controlli nella ripresa sono sempre in unità di scena.
- `strike.heat` è facoltativo. Con `{}` il calore ha intensità 0,82, raggio 240 e velocità 960. Accetta anche `amount`, `rise`, `hold`, `cooldown`, `attenuation` e `phaseChange`. Per disgelo o evaporazione imposta sulla superficie una quantità iniziale fissa di `frost` o `wet`. Il riscaldamento è una risposta locale al singolo evento e si può ricalcolare saltando tra fotogrammi.

### Far coincidere l’arrivo con un evento musicale

```json
{"arcAnchors":{
  "from":[-900,0,0],"to":[100,0,0],"speed":2000,"forModel":true,
  "strike":{"cue":{"prefer":"scoreHit","at":0.5,"window":1},
    "align":"arrival","heat":{"vapor":0.18}}
}}
```

Conserva `cue` e `strikeTiming` quando copi la ripresa. La proprietà `at` **dentro** `cue` indica la posizione relativa cercata nella ripresa. Con `align:"arrival"` l’arco parte in anticipo perché il contatto avvenga sull’evento. Con `"launch"`, valore predefinito, il canale comincia in quell’istante. Puoi usare in alternativa `strike.at` numerico in secondi video assoluti. Il compilatore segnala un accento assente, un lancio precedente all’inizio della ripresa o la mancanza di un campione utile dopo l’arrivo. Se il lampo può cadere interamente fra le esposizioni, compare un avviso. Allunga `strikeDecay`, alza la frequenza dei fotogrammi o aumenta l’apertura `shutter`. Lo strumento conserva il tempo scelto. Con ramificazioni la durata massima della luce è una stima prudente.

`report.timeline[i].strikeTiming` distingue il tempo dell’evento `time` dal fotogramma di riferimento `snap`. La fisica usa `time` anche con ritagli. La camera può usare `snap`. Con `attackFlux` aggiungi `"framePeaks":["attackFlux"]` in `video.music`. Per un’onda continua scegli invece il canale in `worldTracks`.

Nell’esempio il ramo termico prepara il modello bagnato. `vapor` attiva il trasferimento di stato con intensità predefinita 0,93, mantenimento di 0,6 s e raffreddamento di 1,05 s. Per un contatto reale nella posa di riposo scegli il terminale su una parte visibile. Prima di chiudere la ripresa controlla `channelEnd`, `coolBy` e `homeBy`. L’ultimo indica un limite prudente per il rientro di tutti i campioni. Se una dissolvenza o uno stacco interferiscono, il rapporto lo segnala.

## Pioggia in metri

Passa `rainMetres` da solo a `particle_catalog` per ottenere una ripresa con misure coerenti fra l'ambiente e la maschera del soggetto. Il fattore `frame.scale` è obbligatorio ed esprime metri per unità locale. L'esempio ha una tettoia larga un metro, profonda 80 cm, con centro a 60 cm di altezza.

```json
{
 "rainMetres":{
  "frame":{"scale":0.002,"position":[0,0,0],"yaw":0},
  "roof":{"center":[0,0.6,0],"width":1,"depth":0.8},
  "wind":[0.18,-0.05],
  "wetSource":{"duration":1.5,"radius":1}
 }
}
```

Prendi il campo `shot` e leggi `warnings`. Se specifichi `wetSource`, aggiungi una `source` immobile a quel campo. Senza `wetSource` il risultato mostra soltanto il meteo. Le coordinate sono XYZ con Y verso l'alto. L'origine `frame.position` è in metri e `frame.yaw` in radianti. Sono supportati riferimenti verticali fissi. Le dimensioni del rettangolo sono intere lungo gli assi locali X e Z. Per un disco usa `radius` al posto di entrambe. Una `sphere` con `center` e `radius` intercetta le gocce visibili e non entra nella maschera di bagnato. Nessun ostacolo viene ricavato da un RVP.

Puoi impostare `floorY`, `height`, `width` e `depth` in metri, `speed` e `wind:[vx,vz]` in metri al secondo e `gravity` in metri al secondo quadrato. I parametri omessi ereditano i valori locali di `rain`. Per `model` usa `position` e `size` in metri. La maschera dipende dalla posa di riposo e dalla traiettoria nominale. Le gocce di massa differente possono arrivare da lati opposti del bordo.

## Vento e materiali granulari

Le varianti `leafBreeze`, `leafGust` e `leafVortex` muovono gruppi di punti a forma di foglia. `response` regola il ritardo al vento, `gust` la raffica, `vortex` la rotazione in profondità e `flutter` la torsione. Gli estremi del campo sfumano per consentire il ricircolo. Con `driftTime` cambia il tempo della simulazione e anche dell'impulso interno. Per mantenere il ritmo della traccia durante un rallentamento puoi tenere `pulse:0` e legare `bright` al segnale diretto.

Le varianti `fineSand`, `amberSurge` e `spiralSand` effettuano un travaso singolo. Ogni grano conserva il proprio indice attraverso discesa, caduta, scorrimento e riposo. `duration` misura lo svuotamento. Per l'arrivo degli ultimi granelli considera anche il volo e `slide`. Usa `flowTime` in secondi per fermare, rallentare o invertire. Mantieni fissa la geometria. Il cono è una superficie ideale e i granelli possono sovrapporsi durante una frana. La musica può illuminare la materia senza spostare ciò che si è già depositato.

## Regia e accento

### Tessuto e crescita dei cristalli

`silkPanel`, `heavyCurtain` e `wovenBanner` sono varianti del mondo `fabric`. La presa è sul lato superiore. La superficie si piega lungo una direzione alla volta con archi raccordati, conservando le lunghezze nel modello geometrico. `gravity` e `wind` sono accelerazioni locali, `speed` è la velocità dell’onda all’orlo e `bias` ne inclina il fronte. Per eliminare la spinta del vento porta a zero `wind`, `gust` e `flutter`. Con `pulse:0` togli anche la piega musicale. Per ammorbidire l’impulso prova `video.music.worldMotion` con `["kick"]`. Il tessuto non collide con altri corpi. Con un modello, le idee del catalogo riducono la luce del pannello e riservano più luminosità alla forma. Per separare uno strato opaco dallo sfondo prova `video.occlusion` con `strength:0.84` e `depth:8`. Valuta la copertura anche vicino ai bordi e tra i punti radi.

Nel mondo `crystal` le varianti `crystalCrown`, `crystalFern` e `crystalStar` differiscono per spessore, ramificazione e simmetria. `duration` regola la crescita da 0,5 a 90 secondi. `initial` definisce la parte già formata, `levels` e `tiers` la struttura. Per mostrare il ritiro usa ad esempio `{"duration":5,"clock":"5-t"}`. `pulse` e `speed` regolano la propagazione della luce lungo i rami. La crescita geometrica è riproducibile in entrambe le direzioni. Non calcola il trasferimento di calore o il contatto con un modello.

### Rallentamento fisico

Per le fiamme il ritardo segue l’età della particella. Con `slowMotion` attivo e una velocità di fase costante positiva fra 0,0001 e 10.000, il motore risale all’istante di emissione del gas. Sull’anello `pulseSpeed` mantiene la propria unità per secondo musicale. Con una pausa, un’inversione o una formula variabile, il motore conserva il ritardo basato sull’età e lo segnala fra gli avvisi. Imposta `beat:0` per scorrere in silenzio. Anche gli altri ambienti segnalano eventuali orologi personalizzati che mantengono il proprio tempo musicale durante il raccordo.

Per rallentare la materia usa `ideas.slowMotion` oppure `slowMotion` direttamente sulla ripresa. Per esempio, con un colpo di cassa nella mappa puoi chiedere

~~~json
{
  "ideas": {
    "brief": "Piove sullo stagno senza vento",
    "camera": "guided",
    "seconds": 6,
    "cue": {"at": 0.5, "prefer": "kick", "window": 1.25},
    "slowMotion": {"rate": 0.32, "before": 1.5, "after": 1.5},
    "count": 1
  }
}
~~~

Il tempo della simulazione ritrova il tempo del video sul colpo e ai due estremi del raccordo. Con queste impostazioni, se c’è spazio, la velocità scende al 32% sull’accento e sale al massimo al 134,816% nelle zone di recupero. Vicino ai bordi il motore limita l’accelerazione e riduce la profondità. `rate` va da 0,1 a 1. `before` e `after` sono durate positive in secondi. Se manca il colpo chiesto con `cue`, la simulazione prosegue a velocità normale. Senza `cue` puoi scegliere un punto della ripresa con `slowMotion.at` fra 0 e 1, estremi esclusi. Il valore predefinito è 0,5.

Il controllo riguarda gli orologi degli ambienti fisici in una ripresa di durata finita. Restano autonomi la traccia, la camera, le curve generiche, gli stati del soggetto e le sorgenti di calore e umidità. Per un bacino collegato, volo e impatto usano lo stesso orologio. I ritardi musicali in secondi di simulazione sono ricondotti al tempo della traccia. Per mantenere quel rapporto usa gli orologi predefiniti. Una formula di velocità personalizzata ha un’integrazione a 120 Hz e può alterare la relazione fra la fase e il ritardo. In `report.timeline` controlla `slowMotion.worlds`, `enabled`, `at`, `minimum`, `maximum` e `slowFrames`. `cameraTiming` descrive separatamente il percorso della camera.

Per una singola goccia imposta `environment` a `singleDrop` e `ambient` a `{"interval":2,"splash":0,"dropLight":0.92}`. La goccia cade ogni due secondi e l’onda si propaga senza spruzzi. `interval` è facoltativo e vale per ciascuna sorgente indipendente. Il valore zero usa la cadenza naturale, il massimo è 30 secondi e il minimo fisico è il tempo di volo più 60 ms. In `rainBasin` decide la pioggia. Per la sola pioggia `contactLight` regola il riflesso e gli anelli indipendentemente dagli spruzzi. Un valore negativo per `dropLight` o `contactLight` eredita `splash`.

## Impronta sulla polvere

`{"ideas":{"brief":"Carrellata orbitale su un’impronta nella polvere che si riassorbe","count":1}}` seleziona `dustPress`. Per un’impronta permanente chiedi che rimanga. Specifica uno scivolamento per una spinta laterale. Il contatto è circolare e prescritto, anche con una nuvola in scena. Con un altro oggetto occorre allinearne il punto inferiore e i tempi di affondo.

Nel mondo `dustBed`, `pressRadius:0` mantiene la raffica e un valore positivo seleziona la pressione. Prova questi valori nelle opzioni `ambient` di una ripresa con `environment:"dustPress"`.

```json
{"pressRadius":180,"pressDepth":36,"pressAt":0.375,"pressTime":0.235,
 "pressHold":0.15,"pressRelease":0.36,"pressMemory":0.74,"pressRim":0.8,
 "pressSlipX":21,"pressSlipZ":-8,"pressFriction":0.45}
```

La quota scende in 235 ms, resta al massimo per 150 ms e recupera in 360 ms. `pressMemory:0` riporta ogni grano alla posizione di partenza. Con 1 il segno rimane intero. `pressRim` indica la quota di volume della cavità che forma il bordo nel profilo continuo. Per mantenere il bordo sul letto lascia spazio fino a 1,8 raggi dal centro `pressX`, `pressZ`. La profondità è limitata a 0,24 raggi. La componente tangenziale è limitata sia dall’attrito che dal raggio. Per un appoggio su una sfera centrata il vincolo sufficiente sul raggio della sfera è `pressRadius² / (6 × pressDepth)` alla massima discesa, con il fondo della sfera sulla superficie della cavità.

`pressAt` usa il tempo della simulazione, compreso l’eventuale rallentamento. Le nuove idee di impronte impostano una formula come `"T-t+0.68"`, con l’attacco 0,68 secondi fisici dopo l’ingresso. Per seguire la stessa impronta su un cambio di camera usa un istante assoluto identico in entrambe le riprese. Per sincronizzare il massimo con un evento sottrai `pressTime` al tempo fisico desiderato. Il suono può variare la luce. La profondità programmata è indipendente dai picchi della batteria.

## Pendoli accordati

```json
{"ideas":{"brief":"Pendoli a specchio","count":1,"seconds":12,"camera":"guided","signals":["scoreMusic","scoreDrums"],"drive":"scoreDrums"}}
```

`wavePendulums` produce una cascata da un lato, `mirrorPendulums` la apre dal centro, `bellPendulums` fa oscillare in fase cinque masse grandi. Con «un pendolo» rimane una sola sfera. La distanza fra perno e centro della sfera è proporzionale all’inverso del quadrato delle oscillazioni per periodo. Ciascuna coppia di fili conserva la lunghezza durante il movimento.

Con `pulse:0` le tre configurazioni ripetono la posa in 15, 12 e 11 secondi fisici rispettivamente. Una camera mobile, i rallentamenti e gli accenti possono cambiare il fotogramma finale. Per una verifica del ritorno scegli la camera fissa e il moto libero. Con `idle:0` l’escursione dipende dalla musica. `sweep` regola il tempo fra il primo e l’ultimo impulso. Invertine il segno per cambiare verso. Il filtro del mondo ha otto campioni a 60 Hz. Il massimo della risposta a un impulso isolato cade circa 67 ms dopo l’arrivo. Il segnale modula l’ampiezza, senza calcolare urti o trasferire energia fra le masse. `controls:"wavePendulums"` restituisce limiti geometrici e frequenza di ciascuna corsia.

## Corde tese

Prova `{"ideas":{"brief":"Corde a ventaglio","count":1,"signals":["scoreVoice"],"drive":"scoreVoice"}}`. Utilizza i collegamenti musicali restituiti sotto `worldTracks` e `worldMotion` in `video.music`. Ogni onda parte da `pluck`, fra 0,08 e 0,92 della lunghezza, e cambia segno a ogni estremità fissa. Il sistema calcola due andate e ritorni attenuati. `speed` è la velocità lungo la corda, `damping` lo smorzamento, `sweep` il ritardo fra la prima e l’ultima corda. Con un numero negativo l’ordine si inverte.

- `harpStrings` ha nove corde tra due testate, una delle quali inclinata.
- `braidString` mostra tre trefoli di una sola corda. Usa `weave` per il raggio di avvolgimento e `twists` per le spire.
- `fanStrings` apre quindici corde nello spazio e le eccita in successione.

Con `idle:0` rimane il solo segnale musicale. Con `pulse:0` rimane il pizzico autonomo, regolabile con `period` e `idle`. A zero entrambi, le corde rimangono a riposo. Il segnale ritardato viene letto un campione a 60 Hz più tardi per evitare anticipi. Durante il volo dell’onda mantieni costanti disposizione e velocità. Le corde sono indipendenti e non producono audio.

## Luce sotto la superficie

`waterLight`, `broadLight` e `lightBands` sono tre configurazioni di `caustics`. Raggi verticali attraversano una superficie che somma tre onde. La rifrazione secondo la legge di Snell fa convergere i punti sul fondale. Il parametro `ior` vale 1,333 per l’acqua. A 1 la luce procede diritta. A parità di illuminazione, con `rays:0`, `skin:0`, `extinction:0` e `pulse:0`, il fondo resta fermo sia con indice 1 sia con onde di ampiezza nulla.

Imposta `heading` per la direzione, `crossing` per il peso delle onde trasversali e `wavelength` per la scala. `skin` controlla il riflesso superficiale, `rays` i punti nel volume e `extinction` l’attenuazione. Il segnale di luce percorre X in `echo` secondi. Le onde sono indipendenti dagli impatti del mondo `ripples`. Il piano riceve la luce concentrata. Un modello aggiunto non riceve la proiezione delle caustiche.

## Polvere e orbite

L'ambiente `dust` usa il mondo nativo `dustBed`. Il nome `dust` resta disponibile per i mondi personalizzati. Con `dustSweep` una raffica solleva i punti del piano. `chalkDust` li tiene sospesi più a lungo e `groundGust` li trascina vicino al suolo. Imposta `passes` a 1 per un solo deposito, a 2 per il ritorno alle posizioni di partenza e a 0 per alternare le direzioni. Con `clock:"T"`, le nuove idee a passaggi finiti impostano `ambient.gustAt` su `"T-t"` e partono nella loro inquadratura. I colpi musicali sono letti al momento del sollevamento. Per continuare la raffica oltre un taglio assegna lo stesso `gustAt` numerico alle due riprese. Le ricette manuali partono da zero. Con un orologio locale `t` usa tempi locali anche per `gustAt` e `pressAt`. Lascia almeno `sweep + flight` secondi per la prima ricaduta e aggiungi `rest` per ogni pausa. `floorY` indica un piano locale. La polvere può attraversare un modello sovrapposto. La cassa alla partenza modula la quota e la luce. Con `wind` e `curl` a zero rimane il solo sollevamento verticale.

In `orbital` i punti descrivono orbite ellittiche intorno a una massa fissa. `keplerBelt` dispone i corpi in fasce, `cometPaths` accentua le scie, `polarSwarm` distribuisce le inclinazioni. Prova `{"controls":"cometPaths"}` in `particle_catalog`. In `localBounds`, `clearRadius` è il raggio libero al centro e `outerRadius` l'ingombro massimo. Le misure si riferiscono ai parametri del preset prima delle trasformazioni del livello. Con `ideas.forModel` indica in `radius` il raggio del soggetto centrato. Il catalogo allarga le fasce e regola la camera. Se sposti il fuoco o ridimensioni il soggetto controlla di nuovo gli ingombri. Il modello trascura urti, attrazione reciproca e reazione della massa centrale.

Usa l'orologio assoluto `T` per mantenere la fase fra riprese. Per ripartire dall'inizio della ripresa imposta `clock` su `t`. Per entrambi gli ambienti, muovi il tempo lasciando costanti i parametri fisici. Cambiare l'eccentricità o la velocità del vento durante il volo ricalcola le posizioni anche per i punti già in movimento.

## Camera guidata

In `auto` la storia recente varia le pose oltre ai soggetti. Ogni terna completa contiene normalmente una camera in movimento. I comandi espliciti hanno precedenza. Per due traiettorie guidate adiacenti con `cameraTiming` in regia manuale, controlla gli avvisi di `particle_video`. Una dissolvenza breve fra due punti di vista lontani può accelerare molto la camera. Il controllo segnala le variazioni più forti senza correggere le scelte dell’autore. Per attenuarle allunga la dissolvenza, avvicina le pose di raccordo o scegli un taglio. Il controllo esclude la regia `cinema`, i tagli netti e i percorsi che non riconosce.

Per proseguire una piega o un impulso attraverso uno stacco netto conserva identici i livelli, il loro ordine, la quota di particelle, il seme, i parametri numerici e l'orologio assoluto `T`. Puoi cambiare camera. Sono ammessi `fabric`, `bubbles`, `plume`, `rain`, `ripples`, `dustBed`, `jet`, `nodalPlate`, `vortexRing`, `orbital`, `strings`, `caustics` e `pendulums` insieme o da soli. Su corde, caustiche e pendoli è ammessa anche la stessa formula di `intensity` se non usa il tempo locale `t` o il progresso `p`. A parità di configurazione il motore può risalire fino a tre rallentamenti precedenti ancora raggiungibili dal segnale. In caso di superamento torna al tempo locale di ciascuna ripresa e segnala il gruppo negli avvisi. Con dissolvenze, modelli aggiuntivi o formule variabili il raccordo dei ritardi resta locale.

```json
{"ideas":{"brief":"raffica di foglie","camera":"guided","seconds":6,"radius":450,"cue":{"at":0.5,"window":2,"prefer":"kick","easing":"c2"}}}
```

Con `ideas.cue` la proposta per `particle_video` include `shot.cue` e, per la camera guidata, `shot.cameraTiming`. In mancanza di `at` il catalogo propone il centro del rallentamento o il centro della ripresa fissa. Il catalogo propone `c2` per la continuità dell'accelerazione. Un `cue` scritto direttamente nel video conserva il raccordo cubico se ometti `easing`.

Quando la mappa musicale è disponibile, il compilatore individua il fotogramma, limita la velocità dei singoli assi con i tempi reali e mantiene la posa sull'accento. Usa quattordici riferimenti fermi per accentuare il rallentamento solo se migliorano insieme media e picco. Con raggio zero rimane il solo limite sugli assi. Cerca in `report.timeline` il campo `cameraTiming`. `rate` è l'intervallo della velocità relativa del progresso temporale. `changed` indica una modifica del percorso, `damped` un ulteriore rallentamento e `slowFrames` la durata della parte centrale in fotogrammi. Togli `cameraTiming` quando sostituisci la camera o le sue curve. La misura riguarda una ripresa isolata. Ricontrolla con l'anteprima il movimento del soggetto, la sfocatura di movimento e ogni sovrapposizione fra camere.
