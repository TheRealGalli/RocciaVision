# Fotografia dei solidi

Usa `processPhoto` sulla fotografia già sviluppata in sRGB. Per correggere una luce bruciata nel render conviene partire dall’esposizione della scena e rifare la ripresa. Dopo la conversione in RGBA8 puoi ancora regolare i toni e contenere nuovi tagli alle alte luci, ma il dettaglio che manca in un bianco uniforme è già perso.

## Prova su un fotogramma

In questo esempio `frame` è il risultato di `renderCPU` o `renderGPU`. L’immagine originale resta disponibile per il confronto.

```js
import { processPhoto, validatePhoto } from './engine/solids/photo.js'

const grade = validatePhoto({
  exposure: 0.12, temperature: 0.14, tint: 0.03,
  contrast: 0.16, shadows: 0.12, highlights: -0.08,
  saturation: 0.96, rolloff: 0.38, vignette: 0.22,
  halation: 0.07, grain: 0.08, seed: 701
})
const result = processPhoto(frame.data, frame.width, frame.height, grade)
const { visible, inputClippedPixels, clippedPixels } = result.metrics
const percent = count => visible ? 100 * count / visible : 0
const comparison = { before: percent(inputClippedPixels), after: percent(clippedPixels) }
```

Il risultato contiene `data`, `width`, `height` e `metrics`. Il trattamento è sincrono. Passa una `Uint8Array`, un `Buffer` oppure una `Uint8ClampedArray` di esattamente quattro byte per pixel nell’ordine RGBA, da sinistra a destra e dall’alto in basso. L’alpha deve essere separato dal colore. La larghezza e l’altezza sono interi tra 1 e 4096. Il risultato è sempre una nuova `Uint8ClampedArray`. Senza regolazioni ogni byte rimane identico. Il canale alpha e i colori nascosti dei pixel completamente trasparenti sono preservati in ogni modalità.

## Regolazioni

`validatePhoto(options)` restituisce una nuova configurazione completa. Le opzioni sono numeri finiti. Proprietà sconosciute, stringhe numeriche, campi fuori intervallo e valori non validi generano un errore. Anche `processPhoto` verifica le opzioni.

| Opzione | Intervallo | Neutro | Effetto |
|---|---|---|---|
| `temperature` | −1…1 | 0 | Raffredda verso il blu o riscalda verso l’ambra. È una scala relativa. |
| `tint` | −1…1 | 0 | Dal verde al magenta. Il bilanciamento mantiene la luminanza del grigio prima del taglio. |
| `shadows` | −1…1 | 0 | Chiude o apre soprattutto le ombre. |
| `highlights` | −1…1 | 0 | Attenua o rinforza soprattutto le luci. |
| `contrast` | −1…1 | 0 | Riduce o aumenta il contrasto attorno al grigio lineare del 18%. |
| `exposure` | −5…5 | 0 | Stop dopo la curva tonale. +1 raddoppia la luce lineare. |
| `saturation` | 0…2 | 1 | Da monocromatico a saturo. La spinta si arresta prima che un canale diventi negativo. |
| `halation` | 0…1 | 0 | Alone caldo attorno alle sorgenti luminose, con contributo proporzionale all’alpha della sorgente. |
| `vignette` | 0…1 | 0 | Oscuramento progressivo verso gli angoli. |
| `rolloff` | 0…1 | 0 | Raccordo morbido delle alte luci sui tre canali insieme. Inizia a 1 − 0,5 × valore in luce lineare. |
| `grain` | 0…1 | 0 | Grana monocromatica triangolare, massima sui mezzi toni, dopo la codifica sRGB. |
| `seed` | 0…4294967295 | 1 | Intero. Stesso seme e dimensioni mantengono il disegno della grana nella stessa posizione. |

Per una serie di fotografie mantieni le regolazioni e il seme fissi. Se vuoi che la grana cambi a ogni fotogramma usa `seed: (701 + frameIndex) >>> 0`. L’alone introduce un colore caldo anche dopo una desaturazione completa. Lascialo a zero per un bianco e nero rigoroso.

## Leggere il controllo del risultato

Le metriche includono solo i pixel con alpha maggiore di zero. Ogni pixel visibile pesa uno, anche se semitrasparente.

- `visible` conta i pixel visibili. `meanLuma` è la media della luminanza lineare d’uscita secondo i pesi Rec. 709, da 0 a 1. Vale zero su un’immagine interamente trasparente.
- `blackPixels` e `whitePixels` contano rispettivamente i pixel con tutti i canali a 0 e a 255.
- `inputClippedPixels` e `clippedPixels` contano i pixel con almeno un canale RGB a 0 o 255 prima e dopo il trattamento. `clippedChannels` conta i singoli canali d’uscita a un estremo.

Questi contatori indicano gli estremi digitali. Un fondale nero e un rosso puro possono alzare il conteggio anche in un’immagine ben esposta. Valuta il confronto insieme all’anteprima. La compressione delle luci non agisce sui neri e la grana può riportare un canale all’estremo.

## Memoria e verifica

Oltre al risultato, il calcolo usa piccole tabelle e, solo per gli aloni, due mappe scalari da al massimo 512 × 512 float, in totale 2 MiB. La sfocatura gaussiana è separabile e il ricampionamento è bilineare. Gli aloni di sorgenti più piccole di una cella sono approssimati. Un solo fotogramma RGBA8 da 4096 × 4096 occupa 64 MiB. Elabora un fotogramma alla volta per limitare la memoria durante un film.

Esegui `node tests/solids/test-photo.js` dalla radice del motore per verificare identità, curve, colore, trasparenze, grana, aloni e valori limite con immagini sintetiche in memoria.

## Prova un dettaglio prima del render

Puoi chiedere a Claude di controllare quanto cambia il bordo di un gioiello passando da 4 a 16 campioni per pixel. Con `solid_studio` usa questa prova in memoria.

```json
{"op":"detail","example":"orbit","region":{"x":220,"y":265,"width":96,"height":96},"seconds":0.35,"testSamples":16}
```

Per una scena salvata sostituisci `example` con `project`, `name` e la revisione desiderata. Le coordinate intere partono da zero in alto a sinistra nell’immagine finale. Senza `region` Vision centra la prova. CPU e GPU tracciano solo i raggi del rettangolo alla risoluzione originale, mantenendo proiezione e sequenza casuale di ciascun pixel. In questa prova si considera un solo istante, con le luci e l’esposizione della scena, prima di grana, vignettatura, aloni e altre correzioni fotografiche.

Il PNG mostra a sinistra la versione A con i campioni della scena, al centro B con i campioni richiesti e a destra la differenza assoluta di ogni canale moltiplicata per quattro. La lente ingrandisce di un fattore intero `zoom`. Le metriche `difference` usano i valori RGB originali, prima dell’ingrandimento. `fullBounds` indica il rettangolo dei pixel cambiati nelle coordinate dell’immagine completa. Se il bordo cambia molto, aumenta i campioni nella scena, salva una nuova revisione e ricontrolla lo stesso punto.

- `testSamples` accetta da 1 a 256 campioni diversi da A. Di solito B usa il doppio dei campioni, fino a 256. Se A ha già 256 campioni, B ne usa 128.
- In alternativa indica `testSeed`, un intero da 0 a 4294967295 diverso dal seme della scena. Serve a misurare quanto cambia l’immagine a parità di campioni. Uno scarto nullo può ancora nascondere un filo che nessuno dei due reticoli intercetta. Per questo caso usa anche `inspect` e varia `testSamples`.
- Il lato massimo è di 192 pixel. Per ogni lato del confronto moltiplica i campioni spaziali per quelli temporali effettivi. La somma dei due prodotti moltiplicata per l’area deve restare entro 294.912 raggi primari. Riduci il rettangolo per esaminare materiali complessi o campionamenti elevati.

## Prova il movimento sullo stesso dettaglio

Scegli una sola variazione per B fra `testSamples`, `testSeed`, `testSeconds` e `testTemporal`. Per confrontare due tempi indica in `seconds` l’istante A e in `testSeconds` l’istante B, entrambi nella durata della scena. Per verificare due fotogrammi precisi dividi ciascun indice per i fotogrammi al secondo, partendo dall’indice zero.

Per controllare il mosso senza calcolare il film, confronta il centro dell’esposizione con una posa che integra quattro istanti. Questo esempio usa la scena Orbit e un otturatore aperto per la durata di un fotogramma.

```json
{"op":"detail","example":"orbit","region":{"x":220,"y":265,"width":96,"height":96},"seconds":0.35,"temporal":1,"testTemporal":4,"shutter":1}
```

`temporal` e `testTemporal` accettano da 1 a 8 campioni e devono essere diversi quando chiedi questa prova. `shutter` è la frazione del tempo di un fotogramma, di base 0,5. Con zero si campiona solo il centro e non si può variare il numero di campioni temporali. `a.times` e `b.times` elencano gli istanti effettivi, inclusi quelli limitati al bordo del film. Il terzo pannello evidenzia il cambiamento, che può provenire anche dalle luci o dai materiali animati.
