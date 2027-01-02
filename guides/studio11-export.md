# Studio 1.1 · Dalla scena al file

Usa `output` nel codice locale per salvare il risultato del compositore. Un fotogramma produce un PNG in `images/`. Da due fotogrammi in poi ottieni un MP4 H.264 muto in `out/`. Studio usa questa cartella per passare dall’anteprima al film finito. Ogni uscita riceve un nome nuovo. Il nome effettivo è in `path`, relativo al progetto.

## Collegare il compositore

Nell’esempio `renderAt(t)` è la tua funzione di scena. Riceve il tempo in secondi e restituisce il risultato di `compose` alle dimensioni concordate. Il progetto deve già esistere.

```js
import {output} from './engine/studio11/export.js'

async function film(renderAt, signal) {
  const fps = 24
  return output({
    project: 'officina', name: 'Vetro',
    width: 640, height: 360, fps, frames: 48, signal,
    async frame(i) {
      const {rgba} = await renderAt(i / fps)
      return rgba
    }
  })
}
```

Per una foto a un istante preciso imposta `frames: 1` e passa alla funzione di scena il tempo che desideri. Il campo `kind` vale `photo` per il PNG e `film` per il video. La risposta include `bytes`, `width`, `height`, `fps`, `frames` e `seconds`. La foto ha durata zero. Per il film la durata viene letta dagli indici del contenitore.

## Limiti e memoria

- Il nome della scena inizia con una lettera ASCII. Sono ammessi lettere, cifre, trattino e trattino basso, fino a 64 caratteri. I nomi lunghi vengono abbreviati nel file.
- Il PNG ammette lati da 1 a 4096 pixel. Il film richiede lati pari da 16 a 4096 pixel, da 1 a 60 fps e al massimo 18.000 fotogrammi. Serve FFmpeg locale con libx264.
- `frame(i)` riceve un indice da zero e restituisce un `Uint8Array` o `Uint8ClampedArray` di esattamente `width * height * 4` byte RGBA. Il formato video è opaco. Componi lo sfondo prima della consegna. Per un video l’esportatore aspetta la scrittura di un fotogramma prima di chiedere il successivo. Puoi riusare lo stesso buffer alla chiamata seguente.
- La funzione acquisisce il blocco dei lavori pesanti. Evita di chiamarla da un altro lavoro che detiene già il blocco.

## Anteprima e interruzione

Con «Segui modifiche» attivo, Studio può mostrare i fotogrammi ridotti durante il render e aprire il video quando è pronto. Le foto compaiono direttamente nell’archivio. Il film resta valido anche se l’anteprima è disattivata.

Passa un `AbortSignal` e controllalo anche nel produttore per interrompere i suoi calcoli. L’esportatore può smettere di aspettare una promessa, ma il codice sincrono deve restituire il controllo al runtime. Se un fotogramma fallisce o annulli prima della pubblicazione, il file parziale resta escluso dalle uscite definitive. Le versioni precedenti rimangono disponibili.
