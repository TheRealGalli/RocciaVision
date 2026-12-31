# Regia locale · Roccia Vision 0.6

Apri **Apri Roccia Vision.command** sul Mac. Si apre una pagina locale. Tieni aperto il Terminale durante il lavoro e chiudilo con Ctrl+C al termine. Puoi anche usare `node visions.js studio --open`. La porta e l’indirizzo privato cambiano a ogni avvio. Solo chi usa questo computer e conosce l’indirizzo della sessione può accedere alle anteprime. La regia funziona senza un account cloud.

Per lavorare tramite modello leggi [Regia MCP 0.7](regia-mcp.md). `vision_preview` restituisce una tavola temporanea direttamente al client. `studio_take` in modalità `proof` salva la presa completa.

## Il primo minuto

1. Apri **Soglia** fra le prese. Se il progetto di studio privato è assente, scegli una prova muta oppure importa una versione già renderizzata da Roccia Audio.
2. Ascolta il tratto. Sopra la linea trovi i colpi di cassa, sotto il rullante. Puoi cliccare per ascoltare da un punto. Il segno rosso indica l’accento. Il tempo del video è relativo all’estratto. Inizio e fine sono tempi del brano.
3. Scegli un modello e apri **Geometria e movimento**. Per Soglia prova 12 campate invece di 18 e porta **Esponente** da 5 a 2 per arrotondare la volta. Il provino ha sei fotogrammi. La presa precedente rimane disponibile.
4. Per un set apri **Meridiana** o **Orbita**. Controlla prima RGB, profondità, normali e maschere. Scarica **Blender** per modificare la scena, oppure **Riferimenti AI** per alimentare un altro strumento. La regia produce i file in locale. Non parte alcun invio.
5. Con **Crea MP4** generi una nuova presa. Per montare apri la prima presa, scegli **Montaggio** e aggiungila. Il primo taglio è proposto sull’accento. Apri un’altra presa dello stesso progetto e con lo stesso inizio, aggiungila e imposta la fine esclusa, in fotogrammi. Puoi cambiare camera per singolo intervallo. Con **Monta MP4** ottieni master, copia di visione, copertina e rapporto di verifica.

La pagina raccoglie i lavori della regia in `projects/regia-*` e lo studio privato `projects/studio-06`. L’importazione di un mix crea un nuovo progetto con copie locali. I lavori precedenti creati manualmente restano accessibili dalla CLI e dal server MCP. Il browser accetta anche file GLB autonomi, STL, PLY e RVP fino a 32 MB. Scegli **Importa modello 3D**, seleziona il file e prepara il provino. L’importazione conservativa usa lo stesso percorso di `asset`. Un file importato con un’altra colonna sonora va selezionato di nuovo.

## Una presa da CLI o MCP

Per il server privato avvia `node mcp/server.js`. Per ogni chiamata MCP aggiungi `project` alla ricetta JSON. Nel terminale passa lo stesso progetto come secondo argomento. Ogni nuova presa richiede un nome libero. Per ripetere una prova cambia il nome.

```sh
node visions.js new prova-regia
node visions.js studio_take prova-regia examples/studio-take.json
node visions.js av_score prova-regia examples/av-score.json
node visions.js av_edit prova-regia examples/av-edit.json
```

Questi esempi funzionano senza il motore musicale. Il primo crea una goccia a due pose. La partitura di prova ha attacchi sintetici senza musica. L’ultimo comando prepara un montaggio di otto fotogrammi intorno allo stacco. Per produrre il film modifica una copia dell’ultima ricetta con `"mode":"render"` e togli `range`. Per aggiungere la copia leggera e i controlli usa `"review":true`.

Per un brano esistente usa prima `song` con la cartella del brano in `Roccia Audio/progetti/` e una versione precisa. Leggi i percorsi restituiti e le sezioni del mix. Per studiare movimenti prima del render musicale usa [la partitura](av-score.md). Esempio di richiesta `studio_take` dopo avere importato una versione v6 come `mix`, con una sezione `piena` interna all’estratto.

```json
{
 "name":"arco-01","kind":"vault","mode":"proof",
 "size":[576,720],"fps":30,"duration":14.1176,"count":131072,
 "music":{"version":"v6","timing":"assets/mix.timing.json","file":"assets/mix.wav","start":49.4118},
 "cue":"piena","recipe":{"power":5,"bays":18,"accent":"#ff2138"},
 "shot":{"mark":"letters","marks":{"size":0.55,"pixels":0.87,"gain":2.4}}
}
```

| Parametro | Comportamento |
|---|---|
| `mode` | `plan` controlla intervallo, file, dimensioni e budget senza scrivere. La validazione completa della geometria avviene in `proof` o `render`. |
| `kind` | `vault` mantiene gli stessi punti durante il passaggio da superficie chiusa a corridoio. `rig` usa [motion_rig](motion-rig.md). `set` usa [scene_set](scene-set.md). `model` legge `file` nel formato RVP del progetto. |
| `recipe` | Parametri del costruttore scelto. Il nome, la densità e, per i set, la durata e il formato della presa hanno precedenza. Le chiavi della camera e i pass vengono adattati alla durata. |
| `cue` | Sezione o `auto`. La modalità automatica cerca il rientro della cassa dopo una pausa, privilegiando la zona centrale. Senza eventi adatti usa metà presa. Per Soglia dirige il passaggio. Per i rig e i set l’accento resta un riferimento per il montaggio. Le chiavi proprie restano valide. |
| `shot` | Parametri di [particle_video](particles.md), inclusi `bindings`, `curves` e `light`. Scegliendo una camera diversa si sostituiscono le curve di regia della camera. Per conservare la proiezione Blender lascia **Di scena**. |
| `forms` | Studio di silhouette, vincoli e gesto per il controllo di qualità. Per i soggetti nuovi compila [forme](forme.md). |
| `score` | Con musica salva una revisione e un evento `apertura` (oppure `accento` se la presa si chiama apertura). Usa `false` per omettere il registro. |
| `maxFrames` | Budget della presa. Default 3.600. La pagina limita le prove a 60 secondi. I set ammettono al massimo 900 frame e 1.280 pixel per lato. |

La presa contiene l’opera modificabile nella cartella del progetto, i modelli in `assets` e la regia con tavola, ricetta e controlli in `out/<nome>-studio`. Se un lavoro si interrompe resta una diagnosi. Puoi riprovare con un nome libero. L’anteprima è ridotta. Prima di scegliere la versione finale controlla in scala reale il soggetto, la continuità, le lettere e l’accento.

## Un agente o una squadra

| Chi lavora | Compito e consegna |
|---|---|
| Regia | Sceglie brano, versione, offset, fps e durata. Crea una sola partitura per la timeline comune, controlla il budget e distribuisce nome e revisione. |
| Musica | Usa `studio_av_score` nel motore musicale per esportare, leggere e rispondere. Una richiesta accettata registra una decisione. Una nuova versione del brano richiede una nuova partitura. |
| Animazione e set | Usano `motion_rig`, `scene_set` o `asset`, controllano `particle_catalog`, poi compongono con `particle_video`. Possono usare `studio_take` con `score:false` e pubblicare gli artefatti nella partitura comune con `av_score`. |
| Montaggio e verifica | Verificano la revisione, tagliano su eventi con [av_edit](av-edit.md), misurano il file e riguardano ogni stacco. |

Con un solo agente esegui le stesse operazioni in sequenza. Con più agenti assegna nomi e corsie distinti. Ogni scrittura indica `actor`, `role` ed `expectedRevision`. Se la revisione è cambiata leggi il nuovo stato prima di unire le decisioni. Per una verifica usa `{"action":"verify","name":"main"}`. Regia, Blender e montaggio condividono un blocco di sistema con i render musicali. Il blocco impedisce le sovrapposizioni pesanti, senza garantire un ordine di arrivo. Puoi leggere la partitura durante un render.

## Scelta della catena di lavoro

Conserva i modelli GLB originali insieme alle animazioni e ai materiali. Usa RVP durante il montaggio. Scegli PLY per scambiare le nuvole con altri strumenti. Per il PLY Roccia conserva le proprietà aggiuntive e l’ordine dei punti in caso di rientro. Per cambiare l’inquadratura in modo sostanziale rigenera il campionamento del set. Una posa Blender statica non sostituisce un rig.

Blender, Vision e FFmpeg coprono la produzione locale collaudata. L’esportazione Remotion produce sorgenti e media per chi ha già quel flusso. I riferimenti per la generazione esterna includono le viste e le coordinate di camera. Il formato di profondità e quello delle normali devono essere adattati al modello scelto. Prima di usare un servizio esterno confronta un’inquadratura breve sulla stessa camera e valuta se conserva i contatti, il colore, il gesto e i tempi. La regia non dipende da uno specifico modello linguistico.

## Verifiche

`npm run test:regia` prova i comandi e l’interfaccia HTTP in cartelle temporanee. `ROCCIA_TEST_BLENDER=1 node tests/regia/test-scene-set.js` usa anche Blender. `npm run test:ponte` richiede il motore musicale adiacente con il suo ambiente Python. `npm run check:package` verifica il pacchetto privato. Il profilo ridotto `mcp/visual.js` resta separato.
