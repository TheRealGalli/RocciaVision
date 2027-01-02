# Diteggiatura per un rig ad arco

`engine/studio11/fingering.js` espone `run(input)` ed `example`. Il calcolo è locale, deterministico e in memoria. Trasforma impulsi numerici già disponibili in punti di contatto per il rig di una mano e di un arco. L'esercizio sintetico contiene tre contatti. Il modulo non legge progetti, genera musica o crea file.

```js
import {run, example} from './engine/studio11/fingering.js'
const plan = run(example)
const {frog, tip, fingerContact} = plan.pose
```

## Ingresso

Passa da 1 a 256 elementi in `events`, in ordine temporale, monofonici, entro 3600 secondi. Ogni evento ha `time` in secondi, `duration` di almeno 0,01 secondi e `pitch` intero da 36 a 81 in semitoni. Sono facoltativi i vincoli `string` (0–3), `finger` (0 a vuoto, 1–4 dall'indice al mignolo) e `direction` (+1 lungo l'asse dell'arco, −1 in verso opposto). La direzione iniziale vale +1 e si alterna se omessa.

| Campo globale | Intervallo | Valore iniziale |
| --- | --- | --- |
| scaleLength | 0,50–0,80 m | 0,69 |
| reach | 0,01–0,16 m | 0,11 |
| maxShiftSpeed | 0–3 m/s | 0,8 |
| vibrato | 0–0,003 m | 0 |
| time | 0–3600 s | omesso |

`time` globale richiede una posa puntuale. Un intervallo include l'inizio ed esclude la fine, con tolleranza 1e-10 s. Nelle pause `pose` vale null. Se omesso, il risultato contiene solo il piano. Dati non validi o vincoli impossibili interrompono il calcolo con errore. L'indice segnalato parte da zero.

## Geometria e vincoli

Gli assi sono destrorsi con Y in alto, origine al centro del ponticello. Le quattro corde sintetiche parallele hanno valori a vuoto 36, 43, 50, 57, passo 16 mm e sezione disposta su un arco di raggio 66 mm. Per ciascuna, `strings` riporta `nut`, `bridge`, `bowContact` a 65 mm dal ponte e la tangente unitaria `bowAxis`. Le coordinate sono in metri. Lo scarto `stop` è tra 0 e 24 semitoni. La quota sopra il ponte è `scaleLength * 2 ** (-stop / 12)`.

Per ogni evento `position` indica il semitono di riferimento dell'indice. Le quattro dita coprono quattro passi consecutivi. `handPosition` è il riferimento longitudinale sull'asse centrale. `span` è la distanza lungo Y tra indice e contatto nominale, limitata da `reach`. `fingerContact` è null sulla corda a vuoto. In quel caso la mano è libera di preparare la posizione successiva.

La programmazione dinamica valuta la frase intera. Il costo somma spostamento longitudinale in metri, 0,004 per cambio di posizione, 0,012 per corda attraversata, 0,001 per numero del dito e 0,0002 per posizione a ciascun evento. `maxShiftSpeed` limita la distanza divisa per il tempo fra due attacchi. `stats` restituisce metri percorsi, cambi di posizione, cambi di corda e costo totale. Il modello stima la fattibilità lungo la tastiera. Restano da risolvere sul rig anatomia, collisioni, tempi di rilascio, transizioni tra corde e continuità del braccio.

## Arco ed espressione

`bowStart` e `bowEnd` sono gli scostamenti del centro dell'arco rispetto al contatto lungo `bowAxis`. Eventi consecutivi con lo stesso verso condividono la corsa. Lo scorrimento massimo è 0,6 m/s lungo l'asse, con 0,62 m fra `frog` e `tip` e 0,06 m di margine minimo per estremità. `pose` restituisce gli estremi e i contatti attivi al tempo richiesto. Il vibrato agisce solo sulla quota del dito, a 5 Hz con inviluppo sinusoidale al quadrato e ampiezza ridotta al margine di estensione residuo. Le coordinate in `events` restano nominali.

Esegui `node tests/studio11/test-fingering.js` per controllare geometria, pianificazione anticipata, limiti, arco e validazione degli ingressi.
