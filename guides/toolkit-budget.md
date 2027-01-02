# Vision · Budget di lavoro

`run(input)` propone lotti di fotogrammi e quantifica memoria, cache e tempo residuo. È una funzione sincrona e ripetibile. Riceve soltanto numeri e strutture JSON, senza accesso a file, processi, hardware o rete. Il chiamante decide se avviare il lavoro.

## Prima prova

Dalla radice del motore privato, con Node.js 20 o successivo, eseguire `node tests/toolkit/test-budget.js`. Per leggere un piano in un modulo ESM usare

```js
import {run,info} from './engine/toolkit/budget.js'

const job = {
  ...info.example, width:1920, height:1080, frames:900,
  poses:2, maxWorkers:1, batchFrames:8, ramMiB:8192,
  availableMiB:1024, reserveMiB:256, observedFrameMs:180
}
const first = run(job)
console.log(first.status, first.plan, first.memory.peakBytes / 1048576)
```

Con questi dati ipotetici il primo intervallo è [0,8), il picco stimato 399,20 MiB e il tempo residuo 162 s. I 180 ms per fotogramma sono un esempio da sostituire con una misura dello stesso lavoro. L'esempio non apre alcun progetto.

## Adattare il lotto successivo

1. Prima di ogni gruppo di lotti rilevare una disponibilità prudente in MiB, lasciando intatte le altre produzioni. Usare il margine effettivamente assegnabile a questo lavoro prima di riallocare i buffer. Evitare di contare due volte la memoria che il processo riusa.
2. Leggere `status`. Con `ready`, dividere `plan.next` in blocchi da al massimo `plan.batchSize`, uno per worker. `start` è incluso, `endExclusive` è escluso. Gli indici partono da zero. Con `paused`, non avviare lavoro. Con `complete`, non ci sono altri frame.
3. Aggiornare `completed` soltanto dopo aver confermato il prefisso contiguo salvato. Passare tempi di fotogrammi completi, rilevati alla stessa risoluzione e concorrenza. Un cambiamento sostanziale delle impostazioni richiede nuove misure.
4. Richiamare la funzione con la disponibilità corrente. Il limite annuncia quando ricontrollare le risorse. Non interrompe un lavoro già avviato.

```js
const {observedFrameMs, ...base} = job
const next = run({...base, completed:8, availableMiB:560,
  recentFrameMs:[182,174,195,181,184,179,191,180,185,900]})
// p90 = 195 ms. Tre frame, indici da 8 a 10 compresi.
```

## Ingressi

Tutti i campi della tabella richiedono numeri interi tranne i tempi e i coefficienti di calibrazione. Sono rifiutati nomi estranei, accessori, valori mancanti nei vettori, stringhe numeriche, NaN e infiniti. 1 MiB equivale a 1.048.576 byte.

| Campi | Intervalli e significato | Predefinito |
|---|---|---|
| `width`, `height` | 1–16.384 pixel ciascuno | obbligatori |
| `frames`, `points` | 1–1.000.000 ciascuno, punti per mondo e posa | obbligatori |
| `completed` | 0–frames, prefisso completato | 0 |
| `worlds`, `poses` | 1–3 ciascuno, mondi simultanei e pose per mondo | 1 ciascuno |
| `samples` | 1–64 passate progressive per frame | 1 |
| `ramMiB` | 512–4.194.304 MiB fisici | 8.192 |
| `availableMiB` | 0–ramMiB, disponibilità attuale | parte intera di ramMiB/8, con avviso |
| `reserveMiB` | 0–ramMiB, margine da preservare | 256 |
| `gpuMiB` | 0 per memoria unificata, altrimenti fino a 1.048.576 MiB dedicati disponibili | 0 |
| `extraMiB` | 0–4.194.304 MiB aggiuntivi per worker | 0 |
| `cacheMiB` | 0–4.194.304 MiB per cache RAM condivisa | 64 |
| `diskMiB` | 0–1.000.000.000 MiB assegnabili alla cache su disco | 0 |
| `maxWorkers`, `batchFrames` | 1–32 worker, 1–256 frame per worker | 1 e 8 |
| `maxBatchMs` | 1–86.400.000 ms per lotto | 2.000 |
| `startupMs`, `batchOverheadMs` | 0–3.600.000 ms di avvio comune o per singolo lotto | 0 ciascuno |
| `observedFrameMs` | 0,001–3.600.000 ms per frame completo | facoltativo |
| `recentFrameMs` | 1–32 tempi negli stessi limiti, alternativo a observedFrameMs | facoltativo |
| `calibration` | oggetto con `pointNs` e `pixelNs` fra 0,001 e 1.000.000 ns, `fixedMs` facoltativo fra 0 e 3.600.000 ms | 8,7 e 11,2 ns, 0 ms |

## Su un'altra macchina

La funzione di calibrazione è separata dal piano e viene eseguita solo su richiesta. Con Node ESM dalla radice del motore

```js
import {calibrate} from './engine/toolkit/budget/calibrate.js'
import {run,info} from './engine/toolkit/budget.js'
const probe = calibrate()
const local = run({...info.example, ramMiB:16384, availableMiB:3072,
  calibration:probe.calibration})
console.log(probe, local.time)
```

Due sonde CPU lavorano su 8.192 elementi sintetici. La prima trasforma e proietta punti da righe Float32, la seconda converte pixel Float32 in RGBA8. Usano 544 KiB di array tipizzati, quattro giri iniziali e sette misure da otto giri. La mediana e la deviazione assoluta mediana sono in ns per elemento. `outliers` conta gli scarti superiori a tre deviazioni assolute mediane. Il carico concorrente e l'ottimizzazione del motore JS possono modificare i tempi. Nessun dato di macchina viene registrato.

Per portare il piano su un altro computer specificare la RAM e il margine reali. Con GPU dedicata specificare anche il suo margine disponibile. Un valore positivo di `gpuMiB` sposta il costo del dispositivo fuori dalla RAM condivisa. Su memoria unificata lasciare 0. Aumentare i worker solo dopo aver verificato il carico e misurato di nuovo il tempo.

## Come leggere le stime

- **Tempo.** Il modello sintetico somma `fixedMs` e i costi per punto e pixel moltiplicati per le passate. I punti includono tutti i mondi e le pose. Il modello non misura shader, complessità delle formule, sincronizzazione, I/O o codifica. `time.source` distingue `reference-js`, `calibration`, `observed` e `observed-p90`. Con osservazioni prevale il valore fornito o il 90° percentile di rango arrotondato in alto. Sotto dieci osservazioni è il massimo e compare un avviso. Il proxy resta visibile per confronto. `serialSeconds` somma i lotti in serie. `idealSeconds` usa la coda più lunga con assegnazione ciclica e avvio comune. La contesa fra worker può aumentare la durata. Evitare di sommare costi già inclusi nelle misure.
- **RAM.** Il tetto è il minore fra disponibilità meno riserva e un quarto della RAM su macchine fino a 8 GiB, metà sulle altre. A 8 GiB o meno opera un solo worker. Il piano ipotizza per ciascuno 192 MiB di processo ed encoder, 1 MiB di lettura, una copia CPU dei modelli, un eventuale blocco di terza posa e `extraMiB`. Il dispositivo usa i modelli residenti più un accumulatore RGBA Float32 da 16 byte/pixel. In memoria unificata anche questa quota entra nel picco RAM. La coda conserva un RGBA8 da 4 byte/pixel per frame attivo. I 192 MiB sono un'ipotesi di piano. Per buffer extra, memoria realmente osservata o altre copie aggiungere margine con `extraMiB`.
- **Modelli.** Dalla [guida alle particelle](particles.md), 48 byte/punto, due pose al massimo residenti e blocco di terza posa da massimo 8.192 punti riusato fra mondi. La soglia prudenziale di 128 MiB vale per i modelli simultanei di ciascun worker. Per mondi diversi usare il numero di punti del maggiore. Includere il picco delle transizioni.
- **Cache.** Prima si riservano i lotti, poi si assegnano soltanto frame interi alla cache RAM residua. Il disco è separato e facoltativo. `rawTotalBytes` e `rawRemainingBytes` sono volumi RGBA8 senza compressione. Il formato del film finale e il suo spazio libero vanno verificati separatamente.
- **Pausa.** Le cause sono elencate in `reasons`. Con `insufficient-ram` attendere margine o usare una prova ridotta. `deficitBytes` misura lo scarto dal tetto operativo. Con `insufficient-dedicated-gpu` ridurre il carico residente. Con `model-over-128-MiB` ridurre punti o mondi simultanei. Con `frame-exceeds-batch-time` verificare la misura o scegliere un intervallo di controllo più lungo. In pausa i tempi totali sono nulli in JSON (`null`), il picco attivo e i lotti sono zero. A lavoro concluso i tempi residui sono zero.

Il modulo pianifica soltanto. Non modifica risoluzione, materiali, particelle, cache, file, processi o priorità.

## Secondo ciclo · Foto e film di solid_studio

Passare `mode:'solid_studio'` a `run` per usare il piano dei solidi. Senza `mode` rimane il contratto delle particelle. I campi dei due modelli sono distinti. I solidi non richiedono `points` e non usano le sonde JS delle particelle.

Esempio con due misure sintetiche di una scena sulla stessa GPU. La prima prova contiene 20.000 campioni, la seconda 80.000 per frame. Il piano ricava 10 ms fissi e 1.000 ns per campione.

```js
import {run} from './engine/toolkit/budget.js'

const result = run({
  mode:'solid_studio', op:'film', backend:'gpu',
  width:100, height:100, frames:48, samples:2, temporal:2, shutter:.5,
  ramMiB:8192, availableMiB:1024, reserveMiB:256,
  diskMiB:128, cacheMiB:64, outputBytes:1000000,
  calibration:[
    {backend:'gpu',width:100,height:100,samples:2,temporal:1,elapsedMs:30},
    {backend:'gpu',width:200,height:100,samples:4,temporal:1,frames:2,elapsedMs:180}
  ]
})
// 40.000 campioni per frame, 50 ms per frame, 2,4 secondi per la sequenza.
```

### Dati e unità

| Campo | Valori |
|---|---|
| `op`, `backend` | Obbligatori. `photo` o `film` e `cpu` o `gpu`. Con selezione automatica pianificare separatamente i due casi. |
| `width`, `height` | 16–4.096 pixel, valori pari per i film. |
| `frames` | 1 per foto, obbligatorio per film da 1 a 18.000. Usare il numero di frame effettivi della sequenza. |
| `samples` | Campioni spaziali per pixel, 1–256, predefinito 4. |
| `temporal`, `shutter` | 1–8 istanti e apertura 0–1, predefiniti 1 e 0,5. Con apertura zero si valuta un solo istante. |
| `calibration` | Da 1 a 16 misure omogenee. Per ciascuna servono backend, width, height, samples, temporal ed elapsedMs da 0,001 a 86.400.000. Opzionali shutter e frames, quest’ultimo vale 1 se omesso. |
| `observedFrameMs`, `recentFrameMs` | Alternativi, prevalgono sulla calibrazione. Singolo valore fra 0,001 e 86.400.000 ms o p90 di 1–32 misure fra 0,001 e 3.600.000 ms. |
| `startupMs`, `encodeFrameMs` | Costi aggiuntivi, da 0 a 86.400.000 ms di avvio e da 0 a 3.600.000 ms per frame da codificare. Predefiniti zero. Solo film per la codifica. |
| `ramMiB`, `availableMiB`, `reserveMiB`, `extraMiB` | Stessi limiti RAM delle particelle. `extraMiB` copre le allocazioni aggiuntive lato processo. |
| `gpuMiB`, `deviceExtraMiB` | Solo GPU. Il primo vale 0 per memoria unificata oppure indica la VRAM dedicata disponibile. Il secondo riserva margine per scena e driver. Entrambi 0–1.048.576 MiB, predefiniti 0. |
| `diskMiB`, `outputBytes` | Spazio libero dopo aver sottratto il margine da preservare, 0–1.000.000.000 MiB. Stima del file finale, da 1 a 10¹⁵ byte interi. Entrambi facoltativi. |
| `cacheMiB`, `reused` | In questa modalità la cache è su disco. Quota di checkpoint da 0 a 1.024 MiB, predefinita 256 per film e 0 per foto. `reused` indica il numero di checkpoint integri per questa revisione, al massimo la capacità della cache, predefinito 0. |
| `batchFrames`, `maxBatchMs` | Intervallo di pianificazione, da 1 a 256 frame e da 1 a 86.400.000 ms. Predefiniti 8 e 2.000. |

### Stimare il tempo

Il carico primario di un fotogramma vale `width × height × samples × effectiveTemporal`. I raggi secondari e il costo della scena incidono sui tempi misurati. Usare prove piccole rappresentative con le stesse geometrie, luci, effetti, dispositivo e tipo di lavoro. Per ogni prova il modulo divide `elapsedMs` per `frames`. Stima il costo unitario con la mediana delle pendenze fra carichi distinti e il costo fisso con la mediana dei residui. Se il fit è indeterminato o non fisico usa la mediana dei costi proporzionali e avvisa. `extrapolated-samples` segnala carichi fuori dall’intervallo misurato.

Se il tempo non è noto e rimangono frame da calcolare, il piano restituisce `paused` e `calibration-required`. Si possono comunque leggere memoria minima e spazio. Un frame più lento di `maxBatchMs` mette in pausa il piano. La previsione temporale resta consultabile.

Con checkpoint, il renderer ricalcola `frames - reused` frame e l’encoder riceve tutti i frame in ordine. Il costo stimato è la somma di avvio, render residuo e codifica dell’intera sequenza. Separare i costi della codifica dalla misura del render per evitare duplicazioni. Con riuso e senza misura della codifica, `time.estimatedSeconds` vale `null`. Con un solo tempo totale disponibile usare `observedFrameMs` per una sequenza equivalente senza riuso e lasciare zero i costi già inclusi. Evitare di estrapolare campioni assenti dai log.

### Memoria e spazio

- Il [renderer](solids.md) prepara un frame alla volta. `plan.batchSize` raggruppa intervalli di pianificazione, con un solo frame attivo. `plan.next` parte da zero anche con riuso perché il flusso di codifica riparte dall’inizio. Il modulo non decide quali indici riutilizzare.
- La quota RAM comprende 192 MiB di base ipotizzati, un RGBA8 di lavoro, la copia per il trattamento fotografico, un RGBA8 per l’encoder nei film, due piani scalari per l’eventuale alone e dodici frame YUV420p per l’anticipazione di x264. Con più istanti si aggiunge un solo accumulatore RGB Float32 da 12 byte/pixel. Aggiungere margine per driver, allineamenti, codec, scene e memoria del processo.
- La stima del [blocco GPU](solids-gpu.md) è `24 × min(pixel, 262144)` byte, al massimo 6 MiB, riusati negli invii successivi. La somma con `deviceExtraMiB` grava una sola volta sulla RAM unificata oppure sul limite dedicato. `device-scene-and-driver-unbudgeted` segnala margine GPU non dichiarato. Il percorso CPU non usa questa quota.
- `diskMiB` indica i MiB ancora liberi, escluso lo spazio già occupato dai checkpoint. Prima si riserva l’output, poi si riduce la quota facoltativa dei [checkpoint](solids-checkpoints.md) a MiB interi. Per applicare il piano usare `cache.suggestedMiB`. Se nemmeno il file finale entra, il piano segnala `insufficient-disk`. Con frame molto piccoli una quota minima di un MiB può implicare più scritture di quelle consentite dallo spazio libero. In tal caso compare `checkpoint-quota-granularity`. Nessun file viene rimosso.
- Senza `diskMiB` lo spazio resta da verificare. Senza `outputBytes` si usa il volume RGBA8 grezzo come riferimento, senza garanzia sulla dimensione PNG o MP4. I byte della cache escludono metadati e file temporanei esterni.

Per verificare entrambe le modalità senza avviare la sonda hardware usare `node --test --test-skip-pattern='^03 ·' tests/toolkit/test-budget.js` su una versione di Node con supporto al filtro.

## Vision 1.0 · Prova leggera su Mac da 8 GiB

Per confrontare una richiesta di solidi con una variante di prova, usare il modulo JS locale `engine/toolkit/budget/limited.js`. L’helper facoltativo `recommendSolid(input)` accetta lo stesso input di `run` per `mode:'solid_studio'`. Il contratto di `run` e l’ingresso del toolkit rimangono invariati. Entrambe le funzioni sono pure. Il coordinatore fornisce le misure del sistema.

```js
import {recommendSolid} from './engine/toolkit/budget/limited.js'

const advice = recommendSolid({
  mode:'solid_studio', op:'film', backend:'gpu',
  width:640, height:360, frames:48, samples:4, temporal:1,
  ramMiB:8192, availableMiB:1024, diskMiB:128, outputBytes:8388608,
  startupMs:500, encodeFrameMs:8,
  calibration:[
    {backend:'gpu',width:320,height:180,samples:2,temporal:1,elapsedMs:40},
    {backend:'gpu',width:640,height:360,samples:2,temporal:1,elapsedMs:100}
  ]
})
console.log(advice.action, advice.previewOnly, advice.input, advice.duration)
```

Le misure sono sintetiche. Con questi valori la previsione è di 9,524 s complessivi, con un picco unificato di 268,305 MiB e circa 39,641 MiB aggiuntivi su disco. La richiesta supera il carico della prova maggiore. Controllare l’avviso `extrapolated-samples` e misurare un fotogramma alla qualità scelta prima di impegnare la macchina. I 5 frame per intervallo richiedono 940 ms a regime. L’avvio di 500 ms viene conteggiato una sola volta nel totale.

### Politica e risultato

- Un worker e un solo frame attivo. Riserva RAM minima di 512 MiB. Per GPU si aggiungono almeno 64 MiB per scena e driver, sulla memoria unificata oppure sulla VRAM dedicata. Se la scena è complessa, aumentare `deviceExtraMiB` e `extraMiB` in base al picco osservato.
- Prima scelta per l’anteprima, lato lungo massimo 640 px, area massima 640 × 360, fino a 4 campioni spaziali e un solo istante. Se il primo piano supera i limiti, seconda scelta fino a 320 × 180 e 2 campioni. Si mantengono orientamento, proporzioni salvo arrotondamento, numero di frame e backend. Si escludono riduzioni sotto i 16 pixel per lato. Se nessuna riduzione è valida, si valuta la richiesta originale.
- Tetto di 1 s per intervallo a regime e di 32 MiB per nuovi checkpoint. Con `reused > 0` si conservano immagine, campionamento e una quota sufficiente per i file già presenti. Un cambio di impostazioni elimina i tempi osservati, il costo specifico di codifica e i byte del file precedente dalla proposta. Rimangono le sonde esplicite della stessa scena per la proiezione.
- `input` contiene la proposta per il pianificatore e `estimate` il risultato di `run(input)`. Se `previewOnly` è vero, usarla solo per una prova separata. Il modulo non sovrascrive una revisione né applica impostazioni. Per il film finale verificare nuovamente la richiesta originale.
- `action` vale `ready` quando la proposta entra nei limiti dichiarati, `measure` se manca il tempo necessario, `check-resources` se mancano le disponibilità RAM o disco e `wait` se resta un vincolo bloccante. Verificare sempre `reasons`, `missing` e `estimate.warnings`.
- `duration` distingue avvio, render residuo e codifica dell’intera sequenza. I valori sono in secondi. Costi facoltativi omessi valgono zero, tranne la codifica necessaria a stimare la ripresa, che rimane sconosciuta. Il totale vale `null` se mancano misure essenziali.
- `resources` mostra il margine RAM e disco in byte. L’allocazione su disco è arrotondata a blocchi di 4 KiB per file, una convenzione di stima. Indicare in `diskMiB` solo i MiB disponibili dopo avere accantonato la riserva del volume, la quota di sicurezza per gli altri processi e gli eventuali costi non modellati. Il renderer controlla separatamente lo spazio prima delle scritture. Per le foto il budget considera l’immagine trattata, il canvas e il PNG in memoria. Per il PNG riserva almeno un RGBA8 grezzo o la dimensione prevista se superiore.

Verifica leggera in sequenza dalla radice privata, escludendo la misura di velocità JS

```sh
/opt/homebrew/bin/node --test --test-concurrency=1 --test-skip-pattern='^03 ·' tests/toolkit/test-budget.js tests/toolkit/test-budget-limited.js
```
