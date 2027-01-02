# Revisione del film durante il render

`createReview` usa il rilevatore di continuità in `engine/toolkit/continuity.js` sui fotogrammi RGBA8 inviati al codificatore. L’analisi lavora in memoria, conserva la cadenza originale e riporta gli indici dei primi eventi da ispezionare.

## Collegamento

```js
import {createReview} from './engine/solids/review.js'

const review = createReview(width, height, fps, frames)
for (let index = 0; index < frames; index++) {
  const {data} = await getFrame(index)
  await encoder.write(data)
  review.add(index, data)
}
await encoder.finish()
const summary = review.finish()
```

`getFrame` rappresenta la funzione che recupera il render corrente, anche dalla cache. Passa gli stessi byte consegnati al codificatore dopo la correzione fotografica. `add` e `finish` sono sincroni. Appena `add` ritorna puoi riutilizzare il buffer. La revisione ignora l’alpha, come il percorso di esportazione del film opaco.

- Larghezza e altezza devono essere interi tra 1 e 4096. Per esportare restano validi i vincoli del codificatore.
- La frequenza è compresa fra 1 e 60 fotogrammi al secondo, anche frazionaria. Il numero di fotogrammi è intero, da 1 a 18000.
- Ogni ingresso deve contenere esattamente quattro byte per pixel nell’ordine RGBA, in una `Uint8Array`, una `Uint8ClampedArray` o un `Buffer`. Gli indici partono da zero, senza salti o ripetizioni.
- `finish()` segnala con un errore le sequenze incomplete. Puoi poi aggiungere i fotogrammi mancanti. A sequenza conclusa, ulteriori chiamate a `finish()` restituiscono la stessa sintesi.

## Cosa controllare

Per trovare un evento dividi il suo indice per `fps`. Per esempio, un lampo segnalato al fotogramma 32 a 25 fps inizia a 1,28 s. Guarda anche i fotogrammi prima e dopo. Un taglio deciso in regia o una pausa intenzionale possono produrre una segnalazione corretta.

| Campo | Significato |
|---|---|
| `sampling` | Dimensioni originali e della griglia RGB8, numero di prelievi per cella e passo temporale, sempre 1. |
| `limits` | Condizioni che restringono ciò che puoi dedurre dai risultati. |
| `cuts` | Transizioni con forte variazione di struttura o colore. |
| `exposureJumps` | Salti di luminosità media, distinti dai tagli e dai lampi riconosciuti. |
| `flashes` | Cambiamenti brevi con ritorno sugli stessi campioni entro 0,16 s. |
| `duplicates`, `static` | Numero di coppie consecutive uguali sulla griglia, e indicazione di una sequenza interamente ferma. |
| `freezes` | Intervalli uguali di almeno due immagini e 0,5 s. `longestFrames` indica la durata massima in fotogrammi. |
| `exposure` | Minimo, massimo e media della luminosità codificata fra 0 e 1, con quote massime di nero e bianco puri. |
| `regions` | Picco della luminosità media codificata in ogni zona, con fotogramma e tempo in secondi. |
| `motion` | Attività media e di picco sulle transizioni confrontabili. `shifts` comprende gli spostamenti globali e il numero di quelli ambigui. |
| `gridSeams` | Indizi di bordi periodici ogni otto celle della griglia ridotta. Verifica quanti sono rimasti isolati in `pixelSeams.gridOnly`. |
| `pixelSeams` | Controllo indipendente delle discontinuità tra pixel adiacenti del render originale. `measurable` indica se almeno un periodo è misurabile. |

Per ogni gruppo di eventi `count` indica il totale. `first` riporta fino a quattro indici iniziali, tutti riferiti alla sequenza completa. I valori decimali calcolati sono arrotondati a cinque cifre dopo la virgola. Con un solo fotogramma `static` è `null`. Senza transizioni confrontabili anche le due misure di attività sono `null`.

## Dove cade il picco di esposizione

`regions.grid` contiene il numero di colonne e righe. Di norma è `[3,3]`. Se la griglia di campionamento ha meno di tre celle su un asse, usa una zona per cella su quell’asse. L’ordine in `regions.peaks` parte in alto a sinistra, procede verso destra e continua sulla riga successiva. Nella griglia 3 × 3, `regions.peaks[4]` è il centro.

Ogni voce riporta il massimo della media di zona fra i fotogrammi (`value`, da 0 a 1), l’indice del primo fotogramma che lo raggiunge (`frame`, da zero) e il suo inizio (`seconds`). I massimi di zone diverse possono cadere in istanti diversi. Anche una zona sempre nera restituisce il fotogramma zero.

La metrica `mean-luma-RGB8` usa le celle RGB8 già disponibili, assegnate alle zone in base al loro centro. Per ogni zona calcola la media di (0,2126 R + 0,7152 G + 0,0722 B) / 255 sui codici dopo la trasformazione fotografica e prima della compressione. Questa misura descrive il segnale di uscita. Per valutare la luce lineare HDR prima della trasformazione usa lo shader o il provino di illuminazione. La griglia segue lo schermo e include lo sfondo. Un oggetto che si sposta può cambiare zona. I valori da soli non identificano materiali, saturazione del sensore o riflessi puntiformi. Per controllare una zona apri il fotogramma indicato e guarda anche quelli vicini.

Prova dedicata con `node tests/solids/test-region-meter.js`.

## Campionamento e limiti

Il lato maggiore della griglia arriva a 24 celle, con l’altro proporzionale e arrotondato. Per ogni asse ridotto si prelevano i punti a un quarto e tre quarti di ciascuna cella. Sugli assi a risoluzione piena si usa il centro del pixel. La media RGB arrotondata di questi prelievi rappresenta la cella. Su 1920 × 1080 il risultato è una griglia 24 × 14 da quattro prelievi per cella. La revisione può perdere dettagli piccoli, movimenti deboli o lampi localizzati. Una ripetizione esatta sulla griglia non garantisce che l’intera immagine sia identica.

Il rilevatore esamina 32 passaggi alla volta, un fotogramma di raccordo e fino a nove immagini successive. Se un lampo supera il confine si include il suo ritorno e si riparte da lì. Un fermo immagine che attraversa più finestre viene contato una sola volta. Il limite è di 42 griglie, al massimo 72576 valori RGB prima degli array temporanei del rilevatore. La memoria di lavoro resta indipendente dalla durata del film. La sintesi JSON occupa meno di 2 KB.

## Controllare i bordi sul render

Se una curva o una variazione graduale della luce cade sul confine fra due celle, la griglia ridotta può segnalare un bordo. Per ogni fotogramma, anche singolo, `pixelSeams` confronta invece pixel adiacenti su un massimo di 32 righe e 32 colonne equidistanti. Cerca ripetizioni a 4, 8, 16 e 32 pixel a partire dall’origine dell’immagine. Per ogni direzione servono almeno due confini interni alla distanza scelta. L’analisi riusa una sola linea di memoria da 32 KiB e conserva un valore logico per fotogramma nella finestra.

Il controllo misura l’eccesso di contrasto medio fra i confini periodici e le altre coppie adiacenti. `peak` è il massimo eccesso positivo sull’intera sequenza. Per segnalare un fotogramma devono raggiungere la soglia 0,04 sia l’eccesso medio sia almeno due confini dello stesso periodo e direzione. Ogni fotogramma viene contato una volta, anche con più periodi rilevati.

Per distinguere le due misure leggi `pixelSeams.gridOnly.count`. Se coincide con `gridSeams.count`, nessuna segnalazione della griglia trova riscontro sulle linee campionate negli stessi fotogrammi. Il controllo sui pixel può anche segnalare fotogrammi sfuggiti alla griglia. Due rilevamenti nello stesso fotogramma possono riguardare zone diverse. Un motivo regolare intenzionale può superare la soglia e un difetto locale può cadere fra le linee campionate.

La revisione osserva il segnale prima della compressione. Per giudicare artefatti del codec devi guardare l’uscita decodificata. A frequenze inferiori a 6,25 fps o con meno di tre immagini non è possibile verificare un ritorno entro 0,16 s. L’assenza di lampi segnalati non certifica la sicurezza del contenuto.

Esegui `node tests/solids/test-review.js` dalla radice del motore per confrontare la revisione con il rilevatore su sequenze sintetiche, inclusi lampi ai confini delle finestre e una sequenza di 18000 fotogrammi da un pixel in memoria.

## Estremi RGB su tutti i pixel

Nella risposta del film e nella ricevuta, `review.endpoints` controlla ogni fotogramma dopo il trattamento fotografico, prima della compressione, inclusi quelli ripresi dalla cache. Per ogni misura restituisce il primo massimo con `frame` da zero, `seconds`, `count` e `fraction`. Se il fenomeno è assente il valore è `null`.

- `blackPixels` e `whitePixels` contano rispettivamente il nero e il bianco puri.
- `clippedPixels` conta una sola volta ogni pixel che contiene almeno un canale a 0 o 255. `clippedChannels` conta i singoli canali estremi e calcola la frazione su tre volte i pixel.
- `low` e `high` distinguono gli estremi per canale R, G e B. Ogni picco può riferirsi a un momento diverso.

Controlla la posa all’istante del picco con `preview`. Sfondo nero e colori pieni possono essere scelte volute. Un picco isolato su un metallo può essere un riflesso. Per decidere se ridurre l’esposizione, confronta il materiale alla stessa posa con `compare` e `against.grade`.
