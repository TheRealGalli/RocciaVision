# Regia MCP locale · 0.7

Per proporre riprese diverse parti da [Particelle in trasformazione](particle-states.md). Con `particle_catalog` passa `ideas` con una breve descrizione e gli ultimi effetti usati. Prova anche le trasformazioni della materia, per esempio da fiamma a pioggia e bagnato.

Per lavorare con Claude o con un altro client MCP avvia `node mcp/director.js` dalla cartella del motore. Usa lo stesso archivio progetti di `node mcp/server.js`. Il profilo director pubblica 27 strumenti. Il server normale conserva gli strumenti specialistici. I processi già aperti caricano le modifiche al riavvio.

Per un client che richiede comando e argomenti separati usa come comando il percorso di Node e come unico argomento il percorso assoluto di `mcp/director.js`. Il programma comunica via stdio. Per impostare una libreria distinta indica una cartella in `VISIONS_HOME`. Nessun servizio di generazione esterno è necessario al motore. Se colleghi un modello remoto, il suo client può inoltrargli richieste, risposte e tavole.

Per scegliere gli stacchi insieme all’autore apri il [Monitor](monitor.md) con `node live/monitor-cli.js --open` o usa `monitor` su `node mcp/server.js`. Controlla la revisione della bozza e verifica con `do:"plan"` prima di passare la ricetta a [av_edit](av-edit.md).

## La prima decisione di regia

Scrivi in una frase il luogo, il gesto e cosa rimane dopo il gesto. Scegli un dettaglio riconoscibile che attraversi le inquadrature. Esempio per una parola che indica il peso di una responsabilità. Una corona sospesa sopra una voragine si inclina, la torsione arriva all’ultima punta dopo l’attacco, il bordo torna orizzontale quando la voce resta sola. Le punte devono rimanere leggibili prima, durante e dopo il colpo.

1. Con `project` verifica il progetto e le risorse. Se serve, usa `song` per un brano autorizzato o `asset` per il materiale locale. Conserva sempre le sorgenti. Non cambiare il progetto musicale.
2. Scegli la geometria. `particles` crea punti da primitive e superfici parametriche. `asset` importa un modello. [scene_set](scene-set.md) costruisce in Blender ed estrae punti, istanze, camera ed eventuali riferimenti. Per un GLB animato usa [rig_pair](rig.md) e conserva lo shot completo, anche quando due pose condividono il file. [motion_rig](motion-rig.md) governa giunti, prese e fibre. Per il rig conserva tutto lo `shot`, inclusi i vincoli. Per cambiare camera durante una presa usa `clock:"sequence"` in `motion_rig` e mantieni identici sorgente e `set.motion` nelle inquadrature consecutive. Verifica gli intervalli in `vision_preview.rigs`. Consulta `particle_catalog` per parti, materiali, ambienti ed effetti.
3. Per sincronizzare motivi e gesti con una versione musicale usa [visual_score](visual-score.md). Il regista o il modello sceglie cosa significa una parola. Il compilatore risolve tempi e segnali disponibili e restituisce `recipe`. Per agenti distinti usa una revisione esplicita di [av_score](av-score.md). Prima di cambiare i tempi rileggi la revisione corrente. Un conflitto richiede una nuova lettura.
4. Per confrontare idee usa `vision_preview`. Guarda la tavola e varia un parametro per volta. Quando il lavoro richiede solo una prova, fermati qui.
5. Per produrre il lavoro scelto passa `project` e i campi di `recipe` a `particle_video`. Controlla `quality` con `forms`, poi `sheet` a risoluzione di lavoro. Per la consegna usa `render`, `job` e `delivery`. Per un montaggio usa [av_edit](av-edit.md) con `camera:"continue"` per i raccordi e `cacheBytes` per il budget. Il limite predefinito è 512 MiB per progetto. Con `cacheBytes:0` il montaggio non usa la cache dei fotogrammi.

## Una prova senza salvare

Ogni chiamata a `vision_preview` richiede un progetto esistente e **uno solo** fra questi ingressi.

| Ingresso | Contenuto |
|---|---|
| `take` | Parametri di `studio_take` senza `mode`, `score` o `project`. Il nome è facoltativo. Supporta `vault`, `rig`, `set` e `model`. |
| `recipe` | Campi di `particle_video` senza `project`. Per il controllo completo indica `direction:"manual"`. Il valore predefinito è `cinema`. |
| `score` | Parametri di `visual_score` senza `project`. Per una revisione esistente usa `score.score` con nome e revisione. |

Esempio MCP che non richiede modelli salvati nel progetto.

```json
{
  "project":"studio",
  "take":{"kind":"vault","count":32768,"duration":4,"recipe":{"bays":12,"storage":"exact"}},
  "side":432,
  "times":[0.3,1.9,2.2,2.7,3.8]
}
```

La risposta contiene il rapporto JSON e una tavola JPEG. Con la CLI `node visions.js vision_preview studio richiesta.json` togli `project` dal JSON. La CLI emette solo il rapporto. Una prova di costruzione avviene in una cartella temporanea rimossa alla fine anche dopo un errore ordinario. La prova non salva lavori, video, tavole o revisioni. Un arresto forzato del processo può lasciare file nel temporaneo di sistema. Per un audio oltre 256 MiB in una costruzione temporanea usa solo la mappa dei tempi. Per ascoltare nel render finale serve il mix. Il comando separato `studio_take` in modalità `proof` salva invece il lavoro e i suoi controlli.

### Leggere la risposta

- Scegli da 1 a 9 tempi in secondi nel video, prima della fine. Se li ometti il motore cerca accenti o cambi di inquadratura. Per una o due transizioni, quando c’è spazio nella tavola, controlla anche il passaggio dall’ultimo fotogramma miscelato al primo della nuova inquadratura. In `particle_video` trovi gli estremi in secondi in `timeline[].transition.start` e `end`. Per uno stacco coincidono. In un montaggio lungo puoi selezionare la zona da verificare indicando `times`. `side` va da 256 a 960. Il lato corto rimane almeno 256 pixel.
- `center` usa coordinate normalizzate da sinistra e dall’alto. `coverage` e `touched` stimano il contrasto rispetto al colore mediano dei bordi. Fondali complessi o particelle sparse possono ingannare la misura. Se due lati opposti restano accesi prova una distanza camera maggiore e ricontrolla.
- `delta` confronta il campione con il precedente nell’ordine richiesto. `clipped` segnala la quota di pixel campionati con almeno un canale sopra 250. Un lampo intenzionale può superare la soglia.
- `frames[].elastic` misura gli spostamenti e il volume. `frames[].fibers` riporta gli errori dei vincoli. Leggi [Materia](materia.md) per i parametri, le unità e i limiti.
- Una tavola a bassa risoluzione serve a giudicare composizione e continuità. Verifica grana, leggibilità dei dettagli, riflessi e sincronismo sul video a risoluzione finale.

## Regolare un set metallico

Se la tavola segnala luci bruciate sul metallo e il profilo scompare, confronta gli stessi tempi con questi controlli in `take.shot`. Il valore di `bright` modula la materia, `gain` il segno e `shoulder` la compressione delle alte luci. Controlla anche le superfici in ombra. Mantieni i controlli artistici già presenti che vuoi conservare.

```json
{
  "set":{"bright":0.67},
  "marks":{"pixels":1,"gain":0.85,"size":0.45},
  "light":{"exposure":0.72,"shoulder":0.66}
}
```

## Regia del gesto e del suono

Per ogni inquadratura scegli un gesto leggibile. Prima mostra il movimento completo, poi avvicina la camera al dettaglio che ne spiega la causa. Mantieni i vincoli nello spazio della parte madre. Controlla l'avvicinamento, il contatto e l'assestamento anche al rallentatore.

Per un film musicale usa una sola mappa per tempi di posa, intensità, riflessi e suoni. Una sequenza di contatti può formare una frase con accenti, risposte e pause. Conserva l'istante di ogni gesto anche quando più gesti condividono un solo suono. Lascia al compositore la scelta del timbro e della densità. Verifica gli attacchi dopo la codifica e guarda il passaggio fra le scene su schermo piccolo.

Archivia coordinate, unità, semi, sorgenti autorizzate, curve, versione della musica e decisioni di montaggio nel progetto privato. Separa i master e i file rigenerabili dal pacchetto del motore. Mantieni gli originali.
