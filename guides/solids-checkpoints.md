# Riprendere un render di solidi

`engine/solids/checkpoints.js` conserva fotogrammi RGBA8 completi nel progetto privato. Se il render si interrompe, riapri la stessa revisione con lo stesso motore. Invia all’encoder i fotogrammi in ordine, riutilizzando quelli verificati e calcolando gli altri.

```js
import {openCache} from './checkpoints.js'

const cache = openCache(store.dir, {
  scene, backend, rendererVersion, options:pixelOptions
}, {width, height, frames, maxBytes:512*1024*1024})

for (let index = 0; index < frames; index++) {
  let data = await cache.get(index)
  if (data === null) {
    data = (await renderFrame(index)).data
    await cache.put(index, data)
  }
  await encodeFrame(data)
}
await finishAndPublish()
await cache.clear()
```

`store.dir` deve essere la cartella assoluta già verificata dal motore. La chiave comprende dimensioni, numero di fotogrammi, versione del formato e tutti i valori JSON del secondo argomento. Passa la scena normalizzata completa di tracce, seme e frequenza, il backend **effettivo** e ogni opzione che cambia i pixel. Aggiorna `rendererVersion` quando cambia il calcolo. Se passi da GPU a CPU, riapri la cache con il nuovo backend. Non inserire segnali, funzioni o oggetti di sistema. L’ordine delle proprietà JSON è irrilevante, quello degli elementi negli array conta.

- `get(index)` restituisce una nuova `Uint8ClampedArray` oppure `null`. Indici a partire da zero.
- `put(index,data)` accetta RGBA8 da `Uint8ClampedArray` o `Uint8Array`. Un esito `false` permette di proseguire il render senza salvare il checkpoint.
- `clear()` rimuove soltanto i checkpoint riconosciuti per la chiave corrente. Chiamalo dopo la pubblicazione riuscita. In caso di interruzione lascia i fotogrammi al loro posto.

## Limiti

Il comando `solid_studio` usa 256 MiB per progetto e accetta `cacheMiB` da 0 a 1024. Il valore 0 disattiva la cache. La chiamata interna diretta a `openCache` usa per conto suo 512 MiB se non indichi la quota, fino a 64 GiB. Conta i byte delle immagini grezze. I metadati del filesystem e i file estranei sono esclusi. Con 640 × 360 pixel ogni fotogramma occupa 921.600 byte. Le due quote da 256 e 512 MiB ne contengono rispettivamente 291 e 582. Con `maxBytes:0` la cache rimane disattivata.

Il modulo elimina prima i checkpoint più vecchi delle altre chiavi. Se la sequenza corrente riempie la quota, conserva quanto salvato e salta le nuove scritture. L’indice ha un limite di 18.000 fotogrammi per progetto. Una quota ridotta si applica al tentativo di scrittura successivo. Per la stessa sequenza vengono scartati prima gli indici più alti, anche dopo aver riaperto il progetto. Se lo spazio torna disponibile durante il render, le pose successive possono occupare gli spazi rimasti liberi. La ripresa riutilizza le pose integre e ricalcola quelle mancanti. La codifica del film riparte sempre da zero.

La cartella privata `.solids-checkpoints-v1` usa file con digest SHA-256 e associazione all’inode. File alterati o collegati vengono ignorati in lettura. Su filesystem privi di hard link la scrittura può fallire. Una sola scrittura per progetto può essere attiva. Il film ha un unico budget di cinque secondi di attesa sul blocco, condiviso tra le scritture e la pulizia. Esaurito il budget, Vision continua il film e può ancora leggere i fotogrammi integri. Il comando di arresto interrompe anche questa attesa. Se due file validi dichiarano lo stesso indice oppure un file ha più collegamenti, Vision li lascia intatti, ne conteggia i byte e salta quell’indice. Gli altri fotogrammi restano disponibili. Alla prima nuova scrittura il modulo recupera le prenotazioni di processi terminati quando il sistema ne conferma l’assenza. Riuso del PID, cambi di cartella o permessi possono impedire il recupero. Il marcatore e la cartella temporanea vuota restano disponibili per altri render.

La cache è locale e sacrificabile. Il digest rileva corruzioni e scambi accidentali. Il progetto e la sua directory di origine devono restare sotto il controllo dell’utente. Il modulo non garantisce persistenza dopo un guasto del disco.

## Spazio sul disco

Prima di creare nuovi checkpoint, il render legge lo spazio disponibile all'utente sul volume del progetto. Per il film e le altre attività cerca di lasciare libero l'1% della capacità totale, fino a 512 MiB. Il controllo si aggiorna durante le scritture, al più tardi dopo un secondo o circa 8 MiB pianificati. Se un fotogramma supera questa quantità il controllo si ripete per il successivo. Sotto soglia la lettura rimane attiva e il contatore `checkpoints.lowSpace` indica quante nuove scritture sono state saltate. Le operazioni restano facoltative e il limite di cache configurato continua a valere.

Il margine non riserva fisicamente lo spazio né garantisce che l'MP4 entri sul disco. Altri processi possono consumare spazio. Se il sistema non fornisce misure utilizzabili, resta la sola quota. Il controllo riguarda il percorso di esportazione del film, non le chiamate dirette a `openCache`.

## Prova locale

`node tests/solids/test-checkpoints.js` usa solo un progetto sintetico temporaneo nella cartella dei test.

## Cambio di versione del render

La chiave dei fotogrammi comprende la versione del calcolo dei pixel. La versione 4 aggiorna i riflessi diretti su metallo e il filtro per gli aloni in movimento. Un render interrotto con la versione 3 riparte dal primo fotogramma per mantenere uniforme il film. Conserva la versione di partenza se devi riprendere esattamente il lavoro dopo un aggiornamento.

Per i cilindri sulla CPU la versione 5 corregge le normali delle basi. La versione 6 riguarda i film con tracce animate, più di un campione temporale e otturatore aperto. Allinea i campioni ai tagli esatti delle tracce. Le altre sequenze conservano la propria chiave precedente.
