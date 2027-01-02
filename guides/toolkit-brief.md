# Brief · dal vincolo alle chiamate Vision

`run(input)` in [brief.js](../engine/toolkit/brief.js) calcola un piano in memoria. Non cerca file, non scrive nel progetto e non avvia gli strumenti elencati. I nomi si riferiscono al server Vision generale con il catalogo completo. Per eseguire il piano servono le autorizzazioni sui file e la verifica delle risposte intermedie.

## Prova locale

Dalla radice del motore, senza server o GPU, esegui

```sh
node --input-type=module -e "import {run,info} from './engine/toolkit/brief.js'; console.log(JSON.stringify(run(info.example),null,2))"
node tests/toolkit/test-brief.js
```

La prima chiamata usa questo caso sintetico.

```json
{
  "project":"studio","subject":"supporto curvo","output":"hybrid","duration":4,
  "source":{"kind":"profile","unit":"mm","points":[[0,0,0],[0,30,0],[22,52,8]],"radii":[4,3,1]}
}
```

Risultato atteso con 120 fotogrammi a 30 fps. Il profilo genera due sezioni, con ID 0 e 1. Il piano riusa un solo RVP e una sola regia per un PNG al fotogramma zero e un MP4. I due render sono separati e sequenziali. Il riferimento a un output indica quale risposta attendere, non certifica l’esistenza del file.

## Come leggere la risposta

- `status: "planned"` indica che i vincoli **dichiarati** sono compatibili. Controlla comunque `warnings` e ogni `pipeline[].check`. Una risorsa omessa resta da verificare.
- `needs-input` lascia la scelta della sorgente aperta. Verifica le corrispondenze locali di `references`. Gli esempi non sono percorsi scoperti.
- `blocked` restituisce in `blockers` codici, cause e azioni correttive. Rimangono solo i passi compatibili. Senza FFmpeg un ibrido muto può ancora dare modello e PNG. Se era richiesto l’audio, il piano non lo sostituisce con un film muto.
- `pipeline` è ordinata. Ogni voce contiene `id`, `tool`, `args`, `check` ed eventualmente `bind`. Prima di chiamare lo strumento copia i valori indicati da `bind` dentro `args`. Le chiavi sono percorsi con indici a base zero. Per esempio `{"shots.0.source":"catalog.file"}` richiede di assegnare alla prima inquadratura il file restituito dal catalogo. Non inviare direttamente i modelli incompleti, non valutare espressioni. Se un campo manca interrompi il passaggio.
- `outputs` distingue il campo della risposta `from` dalla cartella d’archivio `folder`. Verifica `job.state`. Per i render a particelle leggi `result.files[0]` sotto `out/`. Per i solidi leggi `result.file` della singola esportazione. Dopo approvazione conserva immagini in `images/`, film in `film/` e RVP in `assets/`. Scegli una revisione nuova prima di ogni modifica. Il nome del PNG è arrotondato al centesimo di secondo.
- Ogni alternativa calcolata espone costi e blocchi residui. Copia l’input, applica `changes`, elimina le chiavi elencate in `remove`, quindi richiama `run`. Il provino a cadenza ridotta riposiziona la copertina sul fotogramma più vicino disponibile.
- `budget.pixelFrames` è larghezza × altezza × fotogrammi del film. Non misura memoria, secondi di calcolo o qualità. `points` è il limite richiesto per il campionamento. Un RVP esistente resta intatto e il suo conteggio reale va letto in `particle_catalog`.

## Dati ammessi

Per `source.kind:"solid"` valgono le opzioni e i limiti della sezione [Solidi](#solidi). Le tabelle seguenti descrivono il percorso a particelle e Pennino.

| Campo | Valori |
|---|---|
| `project`, `subject` | ID di 1–61 caratteri alfanumerici ASCII, trattino o underscore, primo alfanumerico. Parole chiave di 1–100 caratteri con almeno una lettera latina normalizzabile in ASCII o una cifra |
| `output` | `model` RVP, `image` PNG, `film` MP4, `hybrid` tutti e tre |
| `revision`, `count` | Interi 1–999999 e 100–1000000. Predefiniti 1 e 65536. Nessun count per Pennino |
| `target`, `size` | `generic` o `post` 1080×1350, `reel` 1080×1920. Dimensioni esplicite [larghezza, altezza] da 256 a 2160 px, larghezza multipla di 8, altezza pari, massimo 3.700.000 pixel |
| `duration`, `fps`, `camera` | Solo film e ibridi. 1–900 s, 12–60 fps interi, `orbit` o `locked`. Predefiniti 6 s, 30 fps e orbit |
| `imageSize`, `stillFrame` | Solo ibridi. Stessi limiti di size. Indice da 0 a round(duration × fps) − 1. Se cambia il quadro si crea una seconda regia con lo stesso RVP e gli stessi tempi |
| `constraints` | `gpu` e `ffmpeg` booleani. `maxPixels` per quadro, `maxFrames` per film e `maxPoints` per campionamento, interi 1–1000000000 |
| `audio` | Solo film e ibridi. `path` assoluto della cartella Audio, `version` intera 1–999999, `mixReady` booleano. `signal` facoltativo tra kick, snare, energy, bass. Predefinito kick |

Solo oggetti JSON semplici, massimo 512 valori inclusi contenitori, profondità 6, 24 campi per oggetto, 128 elementi per array, 512 caratteri per stringa. I valori invalidi generano un errore, senza correzioni implicite alle dimensioni.

| `source.kind` | Dati e controllo |
|---|---|
| `rvp` | `file` come `assets/ruota.rvp`. Verifica il file già nel progetto senza reimportarlo |
| `import` | `path` locale assoluto di GLB, OBJ, STL, PLY o .geo.json. Mantieni il nome restituito da asset |
| `profile` | `points` con 2–33 stazioni XYZ, asse Y alto, `unit` mm, cm o m, `radii` numerici o coppie di semiassi. Il calcolo usa [profile_path](profile-path.md) e segnala le curvature da verificare |
| `text`, `disc` | `text` richiede una scritta di 1–64 caratteri. `disc` genera il disco nativo senza altri parametri |
| `drawing` | Solo image. `points` contiene 2–128 punti [x,y] in pixel all’interno della tavola. Un solo tratto Pennino, largo 4 px. Il provino è disponibile anche senza WebGPU |

## Due vincoli da riprodurre

```json
{"project":"studio","subject":"arco","output":"image","size":[640,360],"source":{"kind":"drawing","points":[[80,200],[300,70],[550,200]]},"constraints":{"gpu":false}}
```

Il piano si ferma dopo `pennino_prova`. Il PNG finale richiede la fase video nativa.

```json
{"project":"studio","subject":"ruota","output":"hybrid","source":{"kind":"rvp","file":"assets/ruota.rvp"},"duration":4,"fps":30,"stillFrame":119,"constraints":{"maxFrames":60}}
```

Il codice FRAMES impedisce il film da 120 fotogrammi. La variante da 15 fps conserva 4 s e porta la copertina al fotogramma 59. Controlla gli accenti sulla nuova griglia.

## Sincronizzazione e consegna

Con audio, usa il mix approvato nella stessa versione del progetto Audio. Verifica versione, durata e presenza del segnale prima di collegare la risposta `music` di `song` a `video.music`. La rotazione segue il segnale. Con kick, snare o energy verifica un accento vicino a metà inquadratura con `cue_sheet`. Il basso controlla la velocità in continuo. In assenza di mix il piano espone il blocco MIX.

Per i nuovi film consulta [forme](forme.md), studia sagoma e vincoli e aggiungi lo studio reale a `quality`. Il piano propone una sola inquadratura di prova. Leggi `quality.issues`, esamina i fotogrammi, confronta l’aggancio visivo e approva il provino prima di renderizzare. `delivery` controlla il file MP4 locale. La presenza dell’audio non dimostra l’allineamento audiovisivo. Verifica anche il risultato dal portale con la cartella Roccia MCP aperta.

## Controllo dello studio prima del film

Il campo facoltativo `forms` per film e ibridi viene confrontato in memoria con il registro usato da `quality`. Inserisci solo dichiarazioni basate sul soggetto studiato. Per esempio, a un brief con un supporto misurato puoi allegare

```json
{
  "film":"studio-supporto",
  "family":"cerniera telescopica",
  "mechanical":true,
  "parts":[{"name":"leva","parent":"base","pivot":[0,0,0],"motion":"piega","limit":"15 gradi","material":"rame"}],
  "scenes":[{"silhouette":"doppio gomito","motion":"apertura","origin":"perno","return":"sede","detail":"giunto"}]
}
```

Sono ammesse da 1 a 16 scene. Con `mechanical:true` servono da 1 a 32 parti con nomi distinti e perni XYZ, Y in alto, componenti entro ±1.000.000. I valori sono descrittivi e non animano automaticamente i perni. `FORM_REUSE` e `FORM_SPIN` fermano la produzione dopo l’analisi del modello. Una dichiarazione valida viene passata a `quality` senza alterare il registro. L’assenza di dichiarazioni genera un richiamo a preparare lo studio prima del film.

Se il limite di fotogrammi e quello di pixel sono entrambi insufficienti, cerca fra le alternative quella con `output` invariato e `status:"planned"`. Esempio verificato con film 1920×1080 e copertina 1080×1920, 6 s, 30 fps, fotogramma 179, massimo 600.000 pixel e 90 fotogrammi. La variante riduce i due quadri, mantiene i 6 s a 15 fps e usa il fotogramma 89.

## Solidi

Per pianificare una scena di superfici con [solid_studio](solids.md) passa a `vision_toolkit` l’area `brief` e uno dei seguenti oggetti come `input`. In JavaScript usa `const piano = await run(input)`. Solo il ramo `solid` restituisce una Promise. Gli altri percorsi mantengono il ritorno sincrono.

### Una scena animata e tre uscite

```json
{
  "project":"officina","subject":"perno","output":"hybrid","revision":2,
  "stillFrame":15,"constraints":{"gpu":false},
  "source":{
    "kind":"solid","name":"perno","grade":{"contrast":0.1},"temporal":2,
    "scene":{
      "size":[640,360],"duration":1.25,"fps":30,"samples":2,
      "objects":[{"id":"pin","shape":"box","size":[0.5,1,1]}],
      "tracks":[{"path":"objects.pin.rotation","keys":[[0,[0,0,0]],[1,[0,45,0]]]}]
    }
  }
}
```

Il piano ha 18 passaggi. Modello e foto usano la posa a 0,5 s. Il film muto dura 38 fotogrammi, quindi la verifica del file attende 38/30 s. La CPU è esplicita per provino, foto e film. Il costo teorico delle due uscite di superficie è 35.942.400 campioni, escluso il provino. Con `constraints.ffmpeg:false` il piano si blocca per il film e offre le varianti RVP e PNG. Scegli l’uscita, applica `changes` e `remove` e ripeti il calcolo prima di procedere.

## Costruzione con luci di prodotto

```json
{
  "project":"officina","subject":"perno","output":"hybrid","revision":2,
  "size":[320,240],"stillFrame":15,"constraints":{"gpu":false},
  "source":{"kind":"solid","build":{
    "base":{"objects":[{"id":"pin","shape":"cylinder","size":[0.8,1.3,0.8]}]},
    "lighting":{
      "bounds":{"min":[-0.4,-0.65,-0.4],"max":[0.4,0.65,0.4]},
      "camera":{"eye":[3,2,5],"target":[0,0,0],"up":[0,1,0],"fov":38},
      "material":"metal","color":"#d6aa67","contrast":4
    }
  }}
}
```

Con i valori predefiniti la scena è statica per tutti i 60 fotogrammi. Per una fotografia scegli `output:"image"`. Per un movimento aggiungi tracce oppure `build.camera` o `build.sync` con destinazioni presenti. `build.assembly` e `build.recipes` si escludono a vicenda. Per una ricetta serve `op:"expand"` senza `base.objects`.

## Dal piano alla verifica

1. Conferma il progetto prima di eseguire `project`, che può crearlo. In `solid_studio` usa `list` per controllare la cronologia. Per modificare una scena esistente apri la revisione scelta con `read` e passa la scena aggiornata come `source.scene`.
2. `validate`, `inspect`, `preview` e `save` ricevono la stessa sorgente. Verifica gli ID, le pose con inquadratura incompleta e la camera interna a un oggetto. I possibili contatti sono stime geometriche su pose campionate. Una camera degenere rilevata blocca il provino. L’ispezione non garantisce la validità di ogni istante.
3. Approva il provino prima di `save`. Se il brief riporta revisione 2 e `save.revision` vale 7, usa **7** per `read` e tutte le esportazioni. Non dedurre il numero da `list`. Confronta la scena riletta con quella approvata.
4. Avvia un’uscita per volta con `model`, `photo` o `film`. Interroga `job` con il suo ID e `wait:20` finché lo stato è `running`. Prosegui solo con `done`, `result.revision` coerente e `result.file` presente. Se `result.receipt.revision` vale 41, passa `exportNumber:41` a `receipt`. Verifica operazione, file, revisione sorgente e impronta `sceneSha256`. Se manca il riferimento, interrompi la verifica senza aprire la ricevuta più recente.
5. Sul file RVP in `assets/` usa `particle_catalog` e confronta `partIds[id - 1]`. Apri il PNG in `images/` a grandezza reale. Per l’MP4 verifica `result.review` e passa il file effettivo in `out/` a `delivery` con `audio:false`. `film/` indica la destinazione d’archivio dopo l’approvazione. Il piano non sposta file. Per un video musicale crea un secondo brief a particelle con il file RVP verificato e il mix approvato.

### Limiti dei solidi

- Usa `project`, `subject`, `output`, facoltativamente `revision` e `constraints` come sopra. In `source` specifica `kind:"solid"` e una sola tra `scene` e `build`. `name` segue i limiti di project e vale `solido` se omesso. Niente percorsi, template esterni o allegati audio.
- `size`, `fps` e `duration` al livello principale completano `scene` o `build.base` senza sovrascrivere valori diversi. Lati 16–4096 px, entrambi pari per MP4, 1–60 fps e 0,01–300 s. Il motore prevede 1–512 oggetti e 1–256 campioni spaziali. Il numero di fotogrammi è almeno uno e arrotonda durata × fps.
- Scegli `stillFrame` a base zero oppure `source.seconds` tra zero e la durata, altrimenti si usa il tempo zero. Per modello e ibrido `count` vale 30.000 di base, fra il maggiore di 100 e numero di solidi e un milione.
- In `source` usa `steps` 1–32, `backend` auto/cpu/gpu, [grade](solids-photo.md), `temporal` 1–8 e `shutter` 0–1. Per film e ibrido `cacheMiB` è tra 0 e 1024, di base 256. Con otturatore zero si usa un solo campione temporale.
- `source` fino a 256 KiB. Per `source.scene` o `source.build` sono ammessi 24.000 valori inclusi contenitori, profondità 16 dalla radice, 2.048 elementi per array e 512 campi per oggetto. Restano i limiti specifici dei singoli compilatori.

### Prova dei dettagli nei piani per solidi

Se `inspect` segnala parti sottili per un’immagine o un film, il piano propone prima di `save` una sola operazione `detail` sul primo rischio verificabile con più campioni. Osserva il ritaglio. Se la parte appare solo con più campioni, modifica `samples` nella scena e ripeti il piano. I suggerimenti ulteriori rimangono in `sampling.examples`. La prova è in memoria e non genera una versione. Il budget delle uscite esclude le prove intermedie.

Se il piano include una mappa AV controlla gli avvisi di `build` anche in `warnings` del piano, in particolare la durata e la griglia parziale. Per controllare una transizione tra due pose o confrontare due impostazioni di mosso usa le [prove sul movimento](solids-photo.md).

## Eseguire il piano con un client MCP

`run(input)` e l’area `brief` di `vision_toolkit` restano strumenti di pianificazione. Per passare dal piano alle chiamate usa l’esportazione JavaScript `executeSolid(input, {call, approve, maxPolls})` con il client già collegato al server MCP standard di Vision. Non è un nuovo comando MCP. La funzione ricompila il brief originale, accetta solo un piano `solid` con stato `planned` e risolve i riferimenti `bind` dalle risposte.

Questa funzione di esempio richiede il client e la funzione di revisione del chiamante. Il primo comando `project` può creare la cartella indicata. Scegli il progetto prima di avviarla.

```js
import {executeSolid} from './engine/toolkit/brief.js'

export async function fotoPerno(client, approvaProvino) {
  const input = {
    project:'officina', subject:'perno', output:'image', revision:2,
    source:{
      kind:'solid', name:'perno', seconds:0.25, backend:'cpu',
      scene:{size:[320,240], objects:[{id:'pin',shape:'cylinder',size:[0.8,1.3,0.8]}]}
    }
  }
  return executeSolid(input, {
    call: request => client.callTool(request),
    approve: approvaProvino,
    maxPolls: 180
  })
}
```

- `call` riceve `{name,arguments}` e restituisce il risultato standard di `tools/call`, con `content` e l’eventuale `isError`. Per una risposta JSON-RPC grezza restituisci il campo `result`. I metadati sono nel primo blocco di testo.
- `approve` riceve `{project,name,history,validation,inspection,warnings,preview,detail}`. Mostra `preview.image` (JPEG) ed eventualmente `detail.image` (PNG), ciascuno con `mimeType` e `data` in base64. Leggi anche `preview.meta` e l’eventuale `detail.meta`. Solo il valore booleano `true`, anche asincrono, autorizza a proseguire con `save`. Nessun job è associato ai provini.
- Nell’esempio verificato con risposte simulate, `save` restituisce la revisione **7**. Il piano rilegge quella scena, ne confronta l’impronta e invia `photo` con `revision:7`. La risposta fornisce `job:"j-photo"`. Le tre richieste `job` con `{"id":"j-photo","wait":20}` ricevono in ordine `running`, `running`, `done`. Il risultato indica `images/perno-v000008.png` e `receipt.revision:43`. Il piano richiede `receipt` con `exportNumber:43` e verifica che la ricevuta riporti la scena 7. Sono valori di prova, da ricavare sempre dalle risposte.
- Il risultato finale espone `revision`, `sceneFile`, `outputs` e, per il film, `delivery`. Ogni uscita indica `kind`, `file`, `folder`, `job`, `exportNumber` e la ricevuta completa. `status:"done"` indica che la sequenza tecnica è terminata. Con `status:"review"` esamina gli avvisi di `delivery` prima della consegna. Resta necessaria la verifica visiva.
- Il limite di attesa vale per ogni job, da 1 a 10.000 interrogazioni, 180 di base. Si ripete soltanto l’interrogazione di un job ancora `running`. Il catalogo avanza per pagine di 128 parti. Errori MCP, arresti, dati mancanti, revisioni discordanti o verifica finale fallita interrompono la sequenza. Il superamento del limite lascia il job attivo e riporta il suo ID. Controlla il job e le revisioni già salvate prima di riprovare. Non avvengono cancellazioni o riavvii automatici.

Per riprodurre le prove senza server, progetti o render, dalla radice del motore esegui

```sh
node --test --test-concurrency=1 tests/toolkit/test-brief.js tests/toolkit/test-brief-solid.js
```
