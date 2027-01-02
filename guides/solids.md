# Solidi locali · una scena, tre uscite

Per fotografie di prodotto e inquadrature di oggetti costruiti da codice, usa `solid_studio`. Nel profilo compatto chiama `vision_run` con `tool` uguale a `solid_studio` e la richiesta in `args`. Le versioni sono JSON locali. Per modelli e videoclip in particelle scegli `model`, controlla i gruppi con `particle_catalog` e componi con `particle_video`. Il percorso superfici produce una foto o un film muto. La musica rimane nel progetto Audio.

## Prova in un progetto nuovo

Chiama `project` con `{"name":"officina"}`. Invia separatamente questi argomenti a `solid_studio`. Con la CLI salva ogni oggetto come file e usa `node visions.js solid richiesta.json`. La CLI attende l’esportazione. Il server restituisce un ID per ogni uscita. Attendi il completamento con `job` e `{"id":"ID_RICEVUTO","wait":20}` prima di avviare la successiva.

```json
{"op":"preview","example":"orbit","seconds":0.5}
```

```json
{"op":"save","project":"officina","name":"orbita","example":"orbit"}
```

```json
{"op":"photo","project":"officina","name":"orbita","revision":1,"grade":{"contrast":0.1,"vignette":0.25}}
```

```json
{"op":"model","project":"officina","name":"orbita","revision":1,"points":60000}
```

```json
{"op":"film","project":"officina","name":"orbita","revision":1,"temporal":2,"shutter":0.5}
```

Usa il numero effettivo restituito da save. La scena dimostrativa ha 72 solidi e un movimento cinematico di 2 secondi. Il movimento è definito con chiavi. Per misure dinamiche usa gli strumenti fisici dedicati.

## Titoli nell’archivio

Puoi dare un titolo breve a ogni uscita di `model`, `photo` e `film` aggiungendo `"label":{"title":"Orbita · Luce radente","description":"Seconda prova con il bordo illuminato"}` alla richiesta. L'etichetta segue il percorso effettivo dopo la pubblicazione locale del file. Una nuova revisione riceve un percorso distinto. Se il titolo non si può registrare, il file rimane disponibile e `warnings` lo segnala.

Per aggiornare un titolo o una descrizione in un secondo momento usa `op: "label"` con il percorso esatto restituito dal motore o già presente nell'archivio del progetto. Anche i film consegnati in `film/` e i banner in `film/banner/` possono ricevere titoli. L'esempio presuppone che il modello indicato esista.

```json
{"op":"label","project":"officina","file":"assets/orbita-v000001.rvp","label":{"title":"Orbita · Modello completo"}}
```

Le modifiche riguardano solo `studio-archive.json`. Restano intatti il nome del progetto, gli altri titoli, i campi omessi e i media. Usa testo semplice, massimo 120 caratteri per titolo e 320 per descrizione. Il limite complessivo è di 512 voci e 128 KiB. Se il file è incompleto, sconosciuto o in uso, rileggilo prima di riprovare. I file delle anteprime live sono gestiti da Vision.

## Costruisci e modifica

Per `validate`, `inspect`, `preview`, `detail` e `save` scegli una sorgente.

- `example` uguale a `orbit`, una [scena](solids-schema.md) in `scene` o un progetto composto con `build`.
- `extension` con eventuali `params` per un [modello parametrico locale](solids-extensions.md). Con `template` scegli quali parametri variare in futuro. Per il catalogo usa `extensions` con `compact:true`, per i parametri aggiungi il solo ID in `extension` e ometti `compact`.
- `edit` per modificare una revisione per ID. Usa `list` con `project` per i nomi delle scene e aggiungi `name` per le revisioni. Con `read` e `revision` recuperi la `scene` completa per aggiungere o togliere oggetti. Conserva gli ID e verifica l’anteprima prima di salvare.

```json
{"op":"preview","build":{"base":{"objects":[{"id":"pin","shape":"cylinder","size":[0.8,1.3,0.8]}]},"lighting":{"bounds":{"min":[-0.4,-0.65,-0.4],"max":[0.4,0.65,0.4]},"camera":{"eye":[3,2,5],"target":[0,0,0],"up":[0,1,0],"fov":38},"material":"metal","color":"#d6aa67","contrast":4}}}
```

Dentro build passa gli input delle aree. `base` contiene le proprietà della scena. Puoi sostituire gli oggetti con `assembly` (assiemi convertiti in metri con idMap) oppure `recipes` (op expand). `lighting` sostituisce le luci calcolandole dai propri bounds e dalla camera di riferimento. `camera` e `sync` convertono i campioni in tracce. L’asse verticale della camera è fisso. Un segnale generico reaction richiede una destinazione concreta. Le chiavi esistenti in conflitto vengono segnalate. Leggi [assiemi](solids-assembly.md), [tempo](solids-timing.md) e [movimento](solids-motion.md).

## Correggi un dettaglio della scena

Dopo aver salvato Orbit, cambia i campioni. Ripeti la richiesta con `op` uguale a `detail` per vedere un ritaglio 1:1, poi con `save` per tenere la modifica.

```json
{"op":"validate","project":"officina","name":"orbita","edit":{"revision":1,"set":{"samples":8}}}
```

La base obbligatoria è `edit.revision`. Anche se un’altra chat salva nel frattempo, la modifica parte da quella versione. `save` restituisce `basedOn` e la nuova `revision`. Se `unchanged` è vero restituisce la revisione di partenza senza duplicarla. Per esportare specifica il numero restituito come `revision` al posto di `edit`.

- In `set` usa percorsi di campi statici come `materials.gold.color`, `lights.0.power`, `camera.eye.y` e `objects.ID.center`. Puoi anche impostare `samples`, `seed`, `size`, `fps` e `duration`.
- In `edit.tracks` invia tutte le chiavi per ciascun `path` modificato. Se ometti `ease`, resta la curva precedente. Le [tracce nuove](solids-motion.md) partono da `linear`. Per bloccare un valore animato usa insieme `removeTracks` e `set`, per esempio `{"revision":3,"removeTracks":["exposure"],"set":{"exposure":0.4}}` se esiste quella traccia. Massimo 64 voci per gruppo.
- Con `validate`, `impact` stima cosa rigenerare a parità di impostazioni di esportazione. Scegli `seconds` nella nuova durata. Nella coda aggiunta, `newTime` indica che manca una posa precedente a quel tempo e si consiglia di rigenerare foto e modello. Per foto e film imposta `temporal` e `shutter`. Gli intervalli di `regenerate` partono da zero ed escludono l’estremo destro. `[6,7]` indica il solo settimo fotogramma. Dopo 32 intervalli controlla `truncated`. La stima serve a decidere cosa esportare. La cache di ripresa rimane separata per revisione.

## Modifiche nel profilo compatto

Usa `vision_run` con `tool` uguale a `solid_studio` e la richiesta in `args`. Per provare un altro valore nella stessa sessione usa `base` con la `ref` ricevuta ed `edits` con `[{"path":"/edit/set/samples","value":24}]`. Questa scorciatoia varia gli argomenti temporanei. Solo `op` uguale a `save` registra la revisione.

## Controlla prima di spendere tempo

`validate` riepiloga dimensioni, durata in fotogrammi e compatibilità del formato. Passa gli stessi `temporal` e `shutter` previsti per il film per trovare anche gli errori della camera tra i fotogrammi. Il controllo si ripete automaticamente prima del render del film. `inspect` campiona da 1 a 32 pose per i [margini e le possibili interferenze](solids-contacts.md). L’anteprima è limitata a 384 px, 2 campioni spaziali e 2 temporali. Il server restituisce una JPEG, la CLI un PNG in data URL. Per una fotografia alza samples nella scena e salva una nuova versione. Le [regolazioni foto](solids-photo.md) lavorano dopo la mappatura tonale. Le cinque primitive hanno superfici opache, ombre morbide e un rimbalzo speculare. Mancano rifrazione e luce diffusa indiretta.

`backend` può essere auto, cpu o gpu. Auto prova [WebGPU](solids-gpu.md), ripiega su [CPU](solids-cpu.md) all’avvio e indica il motivo. Una volta avviato il film il dispositivo resta fisso. Per foto e modello scegli seconds nella durata. Per foto e film usa temporal da 1 a 8 e shutter da 0 a 1. I campioni temporali sono mediati in luce lineare dopo la mappatura tonale. Per un video scegli dimensioni pari e FFmpeg disponibile. Il costo cresce con pixel × samples × temporal × fotogrammi.

## Quando il video segue un brano

Usa [build con la mappa AV](solids-build.md). Con `build.sync.local` uguale a `true` e la risposta di `av_score.verify` puoi usare una revisione del progetto senza ricopiarne i dati in chat. Senza `base.duration` la durata segue l'estratto verificato. Il film resta muto. Controlla `warnings` nelle risposte di `validate`, `inspect`, `preview`, `detail` e `save`. Una coda voluta può mantenere l'ultima posa. Se il movimento dovrebbe continuare, ricontrolla la pagina di campionamento e la durata prima di chiedere il render.

## Riprendi e verifica

`job` con stop true interrompe il processo. Rilancia la stessa revisione con le stesse impostazioni per riusare i [fotogrammi integri](solids-checkpoints.md) entro cacheMiB (256 di default per progetto, 0 disattiva). Il lavoro completato elimina la propria cache. Lo stato locale del film passa dall’anteprima al file pronto. La [verifica di continuità](solids-review.md) analizza piccole griglie prima della compressione. Per capire dove cambiano le luci, cerca `review.regions.peaks` nel risultato o in `receipt`. La griglia riporta il primo picco medio di ciascuna zona in ordine di lettura, con il fotogramma e i secondi. Controlla anche il file finale con delivery.

Se lo spazio sul volume scende, il film ha precedenza sui nuovi salvataggi temporanei. In quel caso `checkpoints.lowSpace` conta i fotogrammi esclusi dalla cache per questo motivo. I fotogrammi disponibili restano utilizzabili alla ripresa.

Se un processo si interrompe durante la pubblicazione, una scena o una ricevuta già collegata al suo nome definitivo resta leggibile anche quando esiste ancora la copia temporanea interna dello stesso file. I file non pubblicati e i collegamenti esterni restano esclusi. Vision lascia intatti i residui di un arresto forzato.

I risultati appaiono in images, assets o out. Ogni uscita ha una numerazione indipendente. `receipt` con project, name e l’eventuale exportNumber (receipt.revision nell’esito) restituisce la ricevuta della singola uscita, con revisione sorgente, impronta, impostazioni e risultato. Se omesso, apre la più recente. Per un [RVP](solids-cloud.md) cerca il nome della parte con `result.partIds[id - 1]`, dove id è il numero di particle_catalog. Conserva la scena per materiali, animazione e impostazioni che il modello di punti non trasporta.

## Controlli mirati

Con `detail` verifichi [i dettagli alla risoluzione di uscita](solids-photo.md) cambiando istante o campionamento sullo stesso ritaglio. Con `compare` confronti [due revisioni](solids-extensions.md) alla stessa posa temporale e ricevi un PNG affiancato. Dopo un film, [review.endpoints](solids-review.md) individua i fotogrammi con più pixel ai limiti della gamma RGB.

Se `inspect` restituisce `sampling`, controlla i dettagli che rischiano di scomparire fra una posa e l’altra. Se presente, `sampling.examples[0].detail` contiene il ritaglio da provare con la stessa sorgente. `trySamples` suggerisce un primo valore di `samples` da provare sulla scena alla risoluzione finale. Con `inspect` aggiungi `sweep:true` per rilevare i contatti anche tra fotogrammi nelle traiettorie lineari di sfere e centro ottico. Verifica le esclusioni in `sweep.excluded` e il limite in `sweep.truncated`. Usa `occlusion:true` per stimare quali oggetti si vedono, quali appaiono coperti e quali sono troppo piccoli per trarre conclusioni dai campioni. Per una verifica visiva richiedi una preview a quel tempo. Nella verifica del film, una discontinuità nella griglia ridotta può corrispondere al disegno stesso. Consulta anche il controllo sui pixel originali.

Quando chiedi uno stop, `stopping` indica che il processo sta annullando il lavoro e chiudendo i file. Aspetta `stopped` prima di riprendere. Se l'uscita è già stata pubblicata il processo può restituire `done`.
