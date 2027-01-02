# Filmati dei solidi

`engine/solids/encode.js` riceve fotogrammi RGBA8 completi già illuminati e composti su uno sfondo. Il canale alfa viene ignorato. L’encoder produce un MP4 muto H.264 High con CRF 16, fotogrammi YUV 4:2:0, conversione dal campo RGB completo al campo video BT.709 e indice Fast Start in testa. Usa FFmpeg con libx264 e segue la ricerca di Vision tramite `ffmpegPath()`.

La funzione interna `openEncoder(file, {width, height, fps, signal})` richiede un nome MP4 assoluto ancora libero in una directory temporanea privata scelta dal chiamante. Il percorso deve provenire dal motore. Le due dimensioni devono essere pari tra 16 e 4096 pixel. La frequenza è compresa tra 1 e 60 fotogrammi al secondo.

Attendi ogni `write(data)` prima di riutilizzare il buffer o preparare il successivo. Sono ammessi Uint8ClampedArray, Uint8Array e Buffer di esattamente quattro byte per pixel in ordine RGBA, dalla riga superiore. Chiama `finish()` dopo almeno un fotogramma. Il risultato contiene file, width, height, fps, frames, seconds, bytes e container. Il chiamante può quindi pubblicare il file completato nel progetto.

```js
const encoder = await openEncoder(scratchMP4, {width, height, fps, signal})
try {
  for await (const {data} of frames) await encoder.write(data)
  return await encoder.finish()
} finally {
  await encoder.abort()
}
```

Durante un errore o un annullamento il motore chiude il processo e rimuove il file temporaneo. Dopo la conclusione regolare `abort()` conserva il risultato. Il test locale `node tests/solids/test-encode.js` controlla anche i colori dopo la decodifica e, quando è installato FFprobe, i metadati.

## Verifica del file finale

Dopo la chiusura di FFmpeg e prima della pubblicazione, Vision legge dal file temporaneo gli indici del film. Verifica una sola traccia video AVC, dimensioni, numero e durata dei campioni, indice prima dei dati, posizione dei blocchi e copertura dei dati. Se il controllo fallisce il film resta escluso dall’archivio e i checkpoint disponibili restano riutilizzabili. La verifica fa parte del motore e funziona anche senza FFprobe.

`result.container` nella ricevuta riporta `frames`, `width`, `height` e `seconds` misurati sull’indice MP4. Il campo principale `seconds` mantiene la durata del piano, calcolata come numero di fotogrammi diviso per la frequenza richiesta. Per la verifica degli orologi è tollerato uno scarto massimo di un fotogramma. Il conteggio dei campioni deve coincidere esattamente.

Il controllo è specifico per l’uscita locale con un solo blocco dati, massimo 18.000 fotogrammi e 2 MiB di metadati in moov. La verifica degli indici può rilevare un file troncato. Per verificare ogni immagine del flusso H.264 serve anche la decodifica.
