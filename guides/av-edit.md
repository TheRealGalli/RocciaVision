# Montaggio su partitura

`av_edit` taglia lavori Vision e riprese locali, con una sola traccia musicale continua. La timeline usa fotogrammi interi. Per cambiare l'angolo di un modello usa il lavoro Vision, così il motore ricalcola prospettiva, occlusioni e luce sulle particelle prima di codificare l'immagine.

## Provare uno stacco

Dalla cartella di Roccia Vision, su un progetto nuovo, usa le tre ricette di esempio.

```sh
node visions.js new banco-tagli
node visions.js studio_take banco-tagli examples/studio-take.json
node visions.js av_score banco-tagli examples/av-score.json
node visions.js av_edit banco-tagli examples/av-edit.json
```

[La ricetta di montaggio](../examples/av-edit.json) prende due angoli dello stesso lavoro `soglia` e la revisione 1 della partitura `main`. Il segnale della cassa muove la materia. L'evento `apri` cade a 2,25 s del brano. Il montaggio inizia a 0,25 s del brano, perciò lo stacco cade al fotogramma 48 a 24 fps. La prova è muta. La partitura di esempio contiene solo dati.

Con `mode: "plan"` leggi la timeline senza generare video. In una copia della ricetta imposta `"mode":"render"`, lascia `"range":[44,52]` e richiama `av_edit` su quella copia. Ottieni gli otto fotogrammi intorno allo stacco. Controlla la continuità del movimento prima di estendere l'intervallo. Per una nuova uscita cambia `name`. Ometti `range` per tutta la sequenza.

Tramite MCP usa lo stesso oggetto con `"project":"banco-tagli"` alla radice. Il comando usa FFmpeg e ffprobe locali. Le opere particellari usano anche WebGPU.

## Inquadrature e tempi

Fissa `name`, `size`, `fps` e da 1 a 128 elementi in `shots`. Ogni elemento sceglie una sorgente e una fine. Esempio misto per chi ha già importato il girato e una versione del brano con [song](roccia-music.md).

```json
{
  "name": "prova-due",
  "mode": "plan",
  "size": [576, 720],
  "fps": 24,
  "music": {
    "file": "assets/mix.wav",
    "timing": "assets/mix.timing.json",
    "version": "v3",
    "start": 0
  },
  "shots": [
    {"clip": "assets/presa.mov", "start": 3.25, "fit": "contain", "until": {"bar": 1}},
    {"work": "corpo", "camera": "orbit", "motion": {"turn": [-18, 30]}, "frames": 48}
  ]
}
```

- `frames` misura la durata locale. Ogni inquadratura comincia dove finisce la precedente. L'inizio è incluso e la fine esclusa, anche per `range`.
- `until` individua una fine assoluta sulla partitura. `{"hit":"kick","index":2}` sceglie il terzo attacco dell'intera mappa. `{"bar":2,"beat":1}` conta da zero a partire da `offset`. `{"section":"ritorno","time":2,"end":true}` usa la fine della seconda occorrenza. Ogni tempo assoluto viene arrotondato una volta sola. `driftMs` indica lo scarto con segno, positivo quando lo stacco segue l'evento.
- `score: {"name":"main","revision":1}` seleziona una revisione di [av_score](av-score.md) in alternativa a `music`. Il motore controlla la catena delle revisioni, gli artefatti registrati e la corrispondenza degli fps. Puoi usare `until: {"event":"apri"}` per un evento pubblicato in quella revisione.
- `music.start` indica il secondo del brano al fotogramma zero. Usa i percorsi restituiti da `song` e indica la versione in `music.version` per controllarla contro `timing.source.version`. Con una sola mappa temporale hai un provino muto. Per gli accenti di voce puoi usare anche `music.voice` come segnale del renderer. L'audio dell'uscita è il mix selezionato. Il suono interno di clip, parlato e film resta escluso.
- Senza `score` o `music`, il primo lavoro con una traccia musicale fornisce mix e punto di ingresso. Per lavori già associati al mix ometti `shots[].start`. Vision calcola il tempo sorgente in modo che lo stesso campione coincida con la stessa posa e rifiuta un ingresso incompatibile. Per lavori muti il tempo sorgente predefinito è zero. Imposta `start` in secondi per proseguire una presa in un altro campo.
- `clip` è il percorso relativo di una ripresa SDR nel progetto. Usa [asset e watch](editing.md) per prepararla. `start` in secondi, `speed` da 0,125 a 8 e `fit` uguale a `cover` (ritaglio centrale) oppure `contain` (bande nere). La conversione degli fps conserva o salta fotogrammi secondo i tempi della ripresa. Per un rallentamento interpolato consulta [editing](editing.md).
- `work` è il nome Vision senza estensione. Per i modelli usa [particle_video](particles.md), anche dopo [motion_rig](motion-rig.md). Mantieni la stessa proporzione del lavoro sorgente per conservare il campo. I film con riprese e foto mantengono le proprie scelte di animazione. Per pannelli, contenuti web, shader personalizzati e film complessi usa una clip già renderizzata.

## Camera e materia

Lasciando fuori `camera` conservi la regia dell'opera. Per un singolo movimento imposta `orbit`, `crane`, `dolly`, `dive`, `vertigo`, `locked` o `loop` con i campi `motion` del [catalogo particellare](particles.md). Una camera definita nel montaggio sostituisce la camera originale per l'inquadratura. I punti seguono ancora la propria animazione.

Per un percorso scegli `"camera":"path"` con 2–8 pose in `path`. Ogni posa contiene un `frame` locale crescente tra 0 e l'ultimo visibile, più valori singoli come `turn`, `tilt`, `roll` in gradi, `distance`, `lens` e `target` XYZ. Le proprietà omesse riprendono i valori di `locked` a ogni posa. L'interpolazione cubica PCHIP mantiene lo slancio e si ferma alle inversioni. Il tempo resta quello dell'intera inquadratura anche in un estratto. Verifica gli ingombri vicino al soggetto e alle pareti.

`bindings` usa il formato di `particle_video`. Con `{"target":"set.wave","signal":"kick","base":0,"amp":0.6}` il colpo avvia un'onda nel primo livello modello. Usa `layers.1.set.wave` per il secondo livello se espone quel controllo. I legami vengono applicati a tutti gli atti della sorgente. Le camere 3D richiedono mondi volumetrici.

### Proseguire la stessa traiettoria

Scrivi una prima camera esplicita, poi usa `"camera":"continue"`. Per ogni tratto servono solo la durata e i valori della posa da raggiungere. In questo esempio la focale rimane costante, l'angolo continua a crescere e il carrello rallenta fino a fermarsi a distanza 1350.

```json
{
  "name": "carrello",
  "mode": "plan",
  "size": [384, 480],
  "fps": 24,
  "cacheBytes": 134217728,
  "shots": [
    {"work": "soglia", "frames": 25, "camera": "dolly",
     "motion": {"turn": [-30, 0], "distance": [1800, 1600]}},
    {"camera": "continue", "frames": 24, "motion": {"turn": 20, "distance": 1350}},
    {"camera": "continue", "frames": 24, "motion": {"turn": 28}}
  ]
}
```

- Le pose cadono agli ultimi fotogrammi visibili, qui 24, 48 e 72. Il primo fotogramma del tratto successivo avanza di un passo. La curva cubica PCHIP usa le pose vicine per mantenere la velocità al raccordo. Questa interpolazione si applica al gruppo intero, anche alle estremità del primo movimento. La camera può partire anche da `path`.
- Per cambiare la mira usa `"motion":{"target":[x,y,z]}` con coordinate numeriche. Ogni tratto `continue` ammette una sola destinazione. Gli angoli percorrono i valori scritti, così 350→370 attraversa lo zero di 20°. Verifica il campo ai cambi di focale e di distanza.
- Sullo stesso lavoro proseguono automaticamente il tempo della materia e i `bindings`. Per rimuovere i legami aggiunti nel montaggio usa `"bindings":[]`. Un `start` diverso dall'istante successivo viene rifiutato. Per ripartire da una posa lontana inizia un nuovo gruppo con una camera esplicita.
- Puoi cambiare `work` al raccordo. La traiettoria resta continua nello spazio di Vision, la geometria passa alla nuova presa con uno stacco netto. Controlla scala e assi dei due modelli. Per trasformare la stessa materia prepara il viaggio dei punti dentro `particle_video`.
- `timeline[].cameraPath` riporta la posa di arrivo. Per evitare che un secondo comando alteri quella curva, i tratti collegati non accettano `bindings` sui campi `camera.*`. Le altre proprietà, compresi i movimenti delle parti, seguono la partitura.

## Uscite e recupero

`render` crea `out/av-edit/<name>/edit.mp4` e `timeline.json`. Il registro conserva ricetta, sorgenti e impronte, versione, intervalli, scarti e durata misurata. La cache in `out/.av-cache/frames-v2` contiene blocchi H.264 indipendenti fino a dieci secondi. Le nuove prove riusano anche frazioni di un blocco e calcolano soltanto i tratti scoperti. Controlla `cache.renderedFrames` e `cache.reusedFrames`. La codifica usa un fotogramma chiave per ogni immagine per poter copiare i tagli senza ricomprimerli. Prevedi più spazio su disco rispetto a una copia di visione compressa. Per un'uscita con audio, controlla il mix AAC dopo l'assemblaggio con [delivery](delivery.md).

### Limite della cache

Il budget predefinito è 512 MiB per progetto. Imposta `cacheBytes` in byte interi fino a 64 GiB. Con zero la prova ignora la cache e lascia intatto il contenuto precedente. Il limite vale per i blocchi video gestiti. Tieni spazio separato per i sorgenti, gli intermedi temporanei, le uscite e le cache della versione 0.6.

Alla fine di un'esportazione il motore conserva i blocchi usati più di recente. Se un blocco è più grande del budget, entra nel montaggio senza essere conservato. Per espellere un blocco controlla cartella, marcatore, identità del file e impronta SHA-256. I collegamenti, i file sostituiti o modificati e gli elementi estranei restano al loro posto. In questi casi lo spazio reale può superare il limite. Con `plan` leggi il budget senza creare o riordinare i blocchi.

| Dato del rapporto | Significato |
|---|---|
| `cacheStorage.limitBytes`, `bytesBefore`, `bytes` | Limite, byte registrati prima e dopo l'esportazione |
| `blocks`, `writtenBytes`, `skippedBlocks` | Blocchi conservati, byte aggiunti e nuovi blocchi esclusi dal budget |
| `evictedBlocks`, `evictedBytes` | Blocchi verificati espulsi e spazio liberato |
| `protectedFiles`, `protectedBytes` | Elementi preservati per sicurezza. Alcuni possono essere già inclusi nei byte registrati |

L'identità dei fotogrammi dipende dai file sorgente, dai parametri effettivi della ripresa, dal renderer e dalla codifica. Le modifiche all'interfaccia, al rapporto di revisione o al nome dell'uscita consentono il riuso. Cambiare una posa può richiedere anche i tratti vicini, perché ne determina la velocità.

### Scambio con Remotion

`remotion` genera nella cartella della nuova uscita un ingresso React `index.jsx` e `public/` con gli intervalli MP4 e l'eventuale mix PCM a 48 kHz già ritagliato. Usa quella cartella come radice in un ambiente Remotion già disponibile, con `index.jsx` come ingresso e composizione `VisionEdit`. Ogni blocco è una `Sequence`, con tempi locali al tratto richiesto. Vision prepara i file senza installare o avviare Remotion. Per cambiare la prospettiva torna alla ricetta 3D.

Limiti di questa versione. Timeline massima di 900 s a 12–60 fps interi. Dimensioni pari da 64 a 4096 per lato entro 8.294.400 pixel. Con particelle valgono i limiti di Vision, lati da 256 a 2160, larghezza multipla di 8 e massimo 3,7 milioni di pixel. Le clip restano bidimensionali. I raccordi di camera richiedono lavori 3D.

Ripeti il collaudo con `node tests/regia/test-av-edit.js` a macchina libera. Crea dati temporanei, confronta i fotogrammi decodificati e misura la posizione di un impulso dopo la compressione.

## Copia di visione

In modalità `render`, con `"review":true`, conserva `edit.mp4` per il montaggio e usa `visione.mp4` per l’ascolto e l’anteprima. La seconda copia ricomprime solo il video, conserva la traccia AAC e controlla i tempi di entrambi i flussi. `copertina.jpg` è il primo fotogramma. `verifica.json` riporta il controllo di consegna, i lampi e la posizione delle discontinuità rispetto agli stacchi. Lo stato `review` resta visibile anche quando gli stacchi sono voluti.
