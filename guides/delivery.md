# Verifica dell’MP4 finale

Dopo `render` e la conclusione di `job`, chiama `delivery` sul file codificato. Il percorso deve iniziare con `out/` e rimanere nella cartella di uscita del progetto.

```json
{"project":"studio","file":"out/montaggio.mp4","size":[1080,1350],"fps":30,"duration":138,"audio":true,"loop":true}
```

Solo `project` e `file` sono obbligatori. Scegli le dimensioni, la frequenza e la durata del montaggio effettivo. Per un Reel verticale a schermo intero usa `size:[1080,1920]`. Con `audio:true` richiedi la presenza di una traccia sonora. Con `audio:false` richiedi che sia assente. Esamina a parte il mix e la sincronizzazione. Usa `loop:true` quando la copertina deve tornare in chiusura.

## Lettura del rapporto

- `fail` segnala una differenza rispetto ai dati richiesti oppure un film interamente nero. Il confronto ammette 0,005 fps e circa mezzo fotogramma sulla durata. Una decodifica incompleta produce un errore.
- `review` indica passaggi da riguardare. Gli intervalli riportano i secondi dal primo fotogramma, con `to` escluso, e gli indici a partire da zero, con `last` incluso. Ogni categoria mostra fino a otto esempi e conta tutti gli episodi.
- `pass` indica che i controlli eseguiti sono superati. Verifica comunque l’apertura, i raccordi, le lettere e il ritorno alla copertina alla risoluzione di pubblicazione.

`black` individua i fotogrammi quasi neri. `nearFreeze` individua le pause visive di almeno mezzo secondo. `borders` segnala possibili bande nere con un contrasto immediatamente all’interno per almeno un quarto di secondo. `minPixels` arriva fino a otto pixel. `jumps` indica sbalzi di luminosità rispetto al movimento recente. `gaps` registra gli intervalli tra fotogrammi che deviano di oltre un quarto di fotogramma dalla cadenza nominale. `loopDelta` misura la differenza assoluta media tra apertura e chiusura su scala 0–255. Con `loop:true` il valore oltre 2 richiede una verifica.

FFmpeg legge il primo flusso video ordinario e invia tutti i fotogrammi in scala di grigi a 128 × 160, più otto righe o colonne originali per lato ridotte solo in lunghezza. Per una banda larga il salto di luce deve coprire almeno metà del lato. Un singolo soggetto illuminato nel buio può lasciare molto spazio vuoto. Il controllo è locale, senza fotogrammi salvati su disco o dipendenza da ffprobe. I colori a pari luminosità e i dettagli minuti possono sfuggire. Un lampo voluto, un cielo scuro o una pausa artistica possono generare segnalazioni. Per esaminare un passaggio usa `watch` con `from` e `to` vicini al momento segnalato.

## Reel Instagram

Con `render` da CLI o MCP, il profilo si attiva per un film o videoclip completo in qualità `standard` (predefinita) con proporzioni 9∶16, larghezza di almeno 720 pixel, 23–60 fps e durata di 3–900 secondi. Bozze, intervalli con `from` o `to` e master `max` restano separati dal controllo. Da CLI puoi escluderlo con `--instagram off` o richiederlo con `--instagram on` per un film completo compatibile. Le esportazioni complete con lo stesso nome possono sovrascriversi.

```sh
node visions.js render studio montaggio --as film --quality standard
```

Vision campiona la scena a 30 fps e scrive direttamente in `out/montaggio.mp4`. Il video è H.264 High, 1080 × 1920, SDR BT.709, 4∶2∶0, CRF 16 con massimo VBV 11,5 Mbit/s, GOP fino a 60 fotogrammi e indice MP4 in testa. Se c’è audio, usa AAC stereo 48 kHz a 128 kbit/s. Il peso varia con durata e complessità. Controlla gli accenti brevissimi quando il progetto nasce a una frequenza diversa.

### Cosa misura il controllo

Per ogni fotogramma a 30 fps Vision campiona fino a 576 estremi locali di luminanza prima della codifica, distribuiti fra 9 × 16 zone, punti chiari e scuri e due livelli di contrasto. Decodifica l’MP4 e simula una seconda compressione H.264 a 720 × 1280 e 2,5 Mbit/s in memoria. Cerca ogni punto entro un pixel, contando ciascun picco una volta sola. Il rapporto salva misure e tempi, senza immagini o un secondo film.

La coda dei riferimenti usa al massimo 8 MiB di pagine in RAM. Fino a due minuti anche la scena più densa rientra in questo spazio. Per durate superiori Vision può scrivere i soli campioni numerici eccedenti nella cartella temporanea dell’export, fino a circa 52 MiB per 15 minuti. Il file temporaneo viene rimosso alla conclusione o in caso di errore gestito.

- `lost` conta le misure scese sotto il 15% del contrasto originale oppure sotto 8 livelli su 255. `faded` conta le altre scese sotto il 35% oppure sotto 12 livelli.
- `review` segnala più del 2% di punti persi o del 12% attenuati sull’insieme. Basta anche un fotogramma con oltre il 5% di perdite o oltre il 15% contando le attenuazioni a metà. Meno di 24 misure complessive o meno del 20% di fotogrammi misurabili richiedono verifica a vista.
- Una perdita concentrata può richiedere `review` anche quando il resto del fotogramma è nitido. `localizedFrames` conta i fotogrammi in cui, in un’area di 3 × 3 celle della griglia, almeno sei celle hanno più della metà dei propri campioni persi o attenuati. Le celle vuote non contano.
- `matchedContrastRatio` confronta il contrasto dei punti ritrovati con quello di partenza. Ogni contributo è limitato al contrasto originale. Il valore è nullo se non ci sono corrispondenze. Leggerlo insieme a `lost`, perché i punti scomparsi sono esclusi dal rapporto. Un aumento uniforme della luminosità senza saturazione lascia invariato il contrasto locale. Il rapporto è informativo e non modifica le soglie.
- In `job.result.instagram` e nel file `out/montaggio.mp4.instagram.json`, `ranges` indica fino a otto intervalli critici in secondi. `worst` riporta il fotogramma peggiore e, se presente, un esempio di perdita in coordinate 720 × 1280. Esamina i passaggi segnalati, aumenta localmente diametro o contrasto dei punti e ripeti l’export dalla scena. `delivery` confronta l’impronta SHA-256 e il numero di fotogrammi con il rapporto presente e segnala eventuali incongruenze.

`pass` riguarda il campione nella simulazione locale. Testi, riflessi e contorni possono entrare nel campione. Dettagli cromatici a luminosità simile e singole particelle possono sfuggire. Il risultato effettivo su Instagram dipende dalla transcodifica e dalla riproduzione. Nessun caricamento automatico.
