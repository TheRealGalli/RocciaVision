# Prima di esportare una foto o un film

Con `solid_studio` usa `op: "preflight"` per valutare la scena alle dimensioni finali. La risposta contiene entrambi i preventivi, `photo` e `film`. Il controllo legge le risorse disponibili, verifica le pose e calcola il lavoro. Lascia intatti il progetto e le impostazioni. Non avvia il render, FFmpeg o la GPU.

## Prova senza progetto

```json
{"op":"preflight","scene":{"size":[1920,1080],"duration":2.05,"fps":30,"samples":8,"objects":[{"id":"sfera"}]},"temporal":4,"shutter":0.5,"cacheMiB":64,"backend":"cpu"}
```

Per questa inquadratura fissa, `film.frames` vale 62 e `film.primaryRays` vale 4.114.022.400. Con `temporal: 1` basta un quarto dei raggi. La scena è immobile e la stessa posa verrebbe calcolata quattro volte. Nella quota di 64 MiB entrano otto fotogrammi RGBA8.

## Prova su una revisione

Sostituisci i tre identificativi con quelli restituiti da `save`. Passa le impostazioni che userai nell’esportazione. `seconds` sceglie l'istante della foto. Il preventivo del film copre tutta la scena.

```json
{"op":"preflight","project":"officina","name":"orbita","revision":1,"seconds":0.5,"backend":"auto","temporal":2,"shutter":0.5,"cacheMiB":256}
```

1. **Correggi gli impedimenti** in `photo.blockers` o `film.blockers`. Per `film-needs-even-size` prova le dimensioni pari in `suggestedSize` e ripeti il controllo. Per `invalid-pose` leggi `poseError` e correggi la traiettoria della camera. Il film verifica anche gli istanti di esposizione fra due fotogrammi. La foto verifica solo i propri campioni.
2. **Controlla il dispositivo.** `webgpu.moduleResolved` indica se Node trova il modulo opzionale. L’adattatore rimane `untested`. L'avvio effettivo può ancora fallire per l'hardware, i componenti nativi o i driver. Con `backend: "auto"` Vision può ripiegare sulla CPU. `VISIONS_GPU=0` disabilita WebGPU. Se un materiale ha `transmission` positiva, scegli `cpu` o `auto`. La richiesta esplicita `gpu` viene rifiutata in questi casi.
3. **Valuta il peso.** `primaryRays` conta pixel × campioni spaziali × campioni temporali effettivi × fotogrammi, prima del riuso. A otturatore chiuso conta un solo campione temporale. Ombre, riflessi, vetro e complessità geometrica aggiungono lavoro. Per stimare i secondi usa una misura reale dello stesso dispositivo in [budget](toolkit-budget.md).
4. **Rivedi i dettagli.** `quality` controlla fino a tre pose del film. Se compare `quality.detail`, aggiungi alla richiesta proposta la stessa sorgente e il backend desiderato. Il confronto usa un ritaglio alla risoluzione originale. Per parti sottili che superano il limite di 256 campioni, avvicina la camera o aumenta lo spessore. Per altri istanti usa [inspect](solids-contacts.md). `compare-temporal-samples` invita a provare una seconda esposizione se il movimento è a scatti. `check-soft-shadows-or-focus` suggerisce un confronto per ombre morbide o sfocatura.

## Come leggere le misure locali

- `host.parallelism` indica il parallelismo logico disponibile a Node. La previsione assume una sola esportazione attiva. `ramMiB` tiene conto dell'eventuale limite del processo. `availableMiB` è un'istantanea da `process.availableMemory` o, nelle versioni che ne sono prive, dalla RAM libera del sistema.
- `memory.minimumBytes` è una stima del modello del toolkit. `usableBytes` applica una riserva di 256 MiB e un tetto prudenziale di un quarto della RAM fino a 8 GiB, poi della metà. Se `deficitBytes` è positivo, riduci la risoluzione, chiudi altri lavori pesanti e riprova. Driver, altri programmi e picchi dell'encoder possono cambiare il risultato.
- `host.disk` usa lo spazio disponibile all'utente sul volume del progetto, della radice dei progetti o, se la cartella standard ancora manca, del motore. `location` indica il livello controllato. Se il volume è sconosciuto il campo è nullo. La riserva è l’1% del volume arrotondato in MiB fino a 512 MiB.
- `rawBytes` è il peso della sequenza RGBA8 grezza. La dimensione effettiva compressa PNG o MP4 dipende dal contenuto. `film.cache.capacity` conta i fotogrammi che entrano nella quota configurata. `allocatedBytes` include l'arrotondamento ai blocchi del volume. `suggestedMiB` consiglia una quota intera lasciando spazio al riferimento grezzo e alla riserva. Se lo spazio è ignoto la proposta è nulla. Con zero rinunci ai [checkpoint](solids-checkpoints.md). Il preventivo ignora i checkpoint già presenti. Un avviso sullo spazio grezzo è prudenziale.
