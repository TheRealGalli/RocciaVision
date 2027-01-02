# Vision · Bordi e mosso

Per una fotografia con contorni netti, prova `ss=2` a parità di inquadratura. Calcola la scena al doppio della larghezza e dell’altezza, poi riducila con `downsample`. Ogni pixel finale integra quattro pixel della scena. Con `ss=3` ne integra nove. Se una parte sottile scompare, confronta le due prove. Anche una griglia fitta può perdere dettagli più piccoli dello spazio tra i campioni.

Per un film con mosso, valuta la camera e i soggetti in più istanti distribuiti lungo l’esposizione. Mantieni fissa la durata del film. Un otturatore da 180° a 24 fps copre 1/48 di secondo. Con quattro campioni, raccogli le pose al centro di quattro intervalli uguali. Usa un nuovo accumulatore per ogni fotogramma e chiudilo prima di passare al successivo. Evita di attraversare un taglio tra due scene.

## Prova in memoria

Dalla radice del motore, questo esempio Node confronta due disposizioni di pixel bianchi e neri in una finestra di 2 × 2 pixel.

```js
import {downsample,accumulate,example,run} from './engine/studio11/finish.js'

const {width,height,factor,frames}=example
const exposure=accumulate(width,height)
for(const bytes of frames) {
  const rgba=Uint8Array.from(bytes)
  exposure.add(downsample(rgba,width,height,factor))
}
const pixel=exposure.finish()
console.log([...pixel])        // [188,188,188,255]
console.log(run(example).rgba) // [188,188,188,255]
```

A metà intensità luminosa il grigio sRGB ha valore 188. Una media diretta dei byte lo renderebbe troppo scuro. Il filtro decodifica i canali in luce lineare, li pesa per la copertura alfa e li riconverte in sRGB. Un pixel completamente trasparente contribuisce soltanto alla copertura media. Il passaggio di riduzione e quello temporale lavorano dopo la conversione fotografica di `compose`. Ciascuno restituisce RGBA8, quindi valori HDR già persi e dettagli bruciati restano irrecuperabili.

## Uso e limiti

- `downsample(rgba,width,height,factor)` richiede le dimensioni **finali** e un fattore intero 1, 2 o 3. L’ingresso misura `width*factor` per `height*factor`. Il fattore 1 restituisce una copia esatta. Gli altri fattori applicano la media dell’area di ogni pixel, senza aumentare nitidezza o contrasto.
- `accumulate(width,height)` accetta da 1 a 8 chiamate `add(rgba)` a peso uniforme, tutte alla risoluzione finale. Ogni ingresso può essere riutilizzato subito. `finish()` restituisce un `Uint8Array`. Richiamarlo restituisce lo stesso buffer. Aggiungere altre pose dopo la chiusura genera un errore.
- Per entrambe le funzioni usa `Uint8Array` o `Uint8ClampedArray` RGBA8 con alfa diretto, quattro byte per pixel, righe contigue a partire dall’angolo superiore sinistro. Entrambi i lati in ingresso devono essere tra 1 e 4096 pixel, per un massimo di 9 milioni di pixel. Ad esempio 1920 × 1080 con fattore 2 richiede 3840 × 2160 in ingresso. Con fattore 3 si supera il limite.
- La riduzione conserva solo il buffer di uscita oltre all’ingresso. La somma temporale usa 16 byte per pixel finale, più 4 per l’uscita alla chiusura. A 1920 × 1080 sono circa 31,6 MiB e 7,9 MiB. Aggiungi a parte la memoria della scena e dei buffer richiesti dal rendering. Una prova con fattore 2 e quattro pose richiede sedici campioni spaziali e temporali per pixel.
- La diagnostica JSON `run({width,height,factor,frames})` accetta al massimo 16 × 16 pixel finali. Ogni elemento di `frames` è un elenco piatto dei byte di una posa alla risoluzione di ingresso. La risposta contiene le dimensioni, i campioni spaziali e temporali e i byte del risultato in `rgba`.
