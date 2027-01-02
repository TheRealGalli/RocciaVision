# Path · riferimenti lungo una spezzata 3D

`engine/studio11/path.js` esporta `run(input)` e la ricetta `example`. Il calcolo è sincrono, deterministico e in memoria. Tutti i punti e i raggi usano la stessa unità di lunghezza scelta dal chiamante. Il sistema XYZ è destro con Y verso l'alto.

## Esempio di anello a sezione variabile

```json
{
  "points": [[0,0,0],[3,0,0],[3,2,1],[0,2,0]],
  "closed": true,
  "count": 32,
  "repeat": 8,
  "up": [0,1,0],
  "sections": [[0.1,0.2],[0.2,0.25],[0.15,0.2],[0.1,0.15]]
}
```

Dalla cartella del motore puoi ottenere i riferimenti e leggere la posa della terza ripetizione.

```js
import {run, example} from './engine/studio11/path.js'
const path = run(example)
const third = path.repetitions.frames[2]
const [radiusN, radiusB] = path.repetitions.sections[2]
```

## Ingresso

| Campo | Valori e significato |
|---|---|
| `points` | Obbligatorio. Da 2 a 1024 punti [x,y,z] ordinati. Almeno 3 per un anello. |
| `closed` | Booleano, normalmente false. Con true aggiunge il tratto dall'ultimo al primo punto. |
| `count` | Numero intero di riferimenti, normalmente 64. Minimo 2 per linea aperta o 3 per anello, massimo 4096. |
| `up` | Direzione preferita per la prima normale, normalmente [0,1,0]. |
| `radius` | Raggio costante, oppure coppia [rN,rB] di semiassi. Valore iniziale 1. |
| `sections` | Alternativa a `radius`. Un raggio o una coppia [rN,rB] per ciascun punto di ingresso. I due semiassi variano linearmente lungo ogni tratto, compreso quello di ritorno. |
| `repeat` | Facoltativo, da 1 a 1024 ripetizioni equidistanti. Il numero di ripetizioni è indipendente da `count`. |

Per una linea aperta entrambi gli estremi sono inclusi. Una ripetizione singola usa il punto iniziale. Per un anello chiuso l'ultimo campione si trova un passo prima del primo. È possibile ripetere esplicitamente il primo punto in fondo all'ingresso se le due sezioni coincidono. Il modulo elimina la copia finale.

## Risultato e giunzioni

- `closed`, `length` e `lengths` descrivono la chiusura, la lunghezza totale e le lunghezze dei singoli segmenti.
- `count`, `spacing`, `distances`, `frames` e `sections` descrivono i campioni. La distanza è misurata **lungo il percorso**, a partire da zero. La corda fra due campioni può essere più corta del passo quando fra loro c'è una svolta.
- Ogni elemento di `frames` contiene `position`, `tangent`, `normal` e `binormal`, ciascuno con tre coordinate. I tre assi sono ortonormali. Il prodotto vettoriale tangente × normale dà la binormale. La sezione corrispondente è sempre una coppia di raggi. Un punto dell'ellisse ad angolo a in radianti si ottiene con `position + rN cos(a) normal + rB sin(a) binormal`.
- `repetitions` compare solo se richiesto. Contiene i propri `count`, `spacing`, `distances`, `frames` e `sections`. Le ripetizioni seguono la spezzata originale anche quando la griglia principale è rada.
- `joins` contiene un record per vertice interno, inclusa l'origine negli anelli. `index` parte da zero. Ogni record riporta `distance`, `incoming`, `outgoing`, `angleDeg` (zero sul rettilineo), `section` e `frame`. La tangente al vertice è la bisettrice delle direzioni unitarie entrante e uscente. Agli estremi aperti vale la direzione del segmento adiacente.
- Per conservare gli spigoli in una successiva costruzione geometrica, unisci gli elementi di `joins` ai campioni in ordine di distanza. Mantieni una sola sezione quando le distanze coincidono entro `8 * Number.EPSILON * length`. In un anello collega l'ultima sezione alla prima. L'esempio ha tre giunzioni fuori griglia.
- `diagnostics` contiene `closureTwistRad`, `residualRad`, `unsampledJoins` e `warnings`. I due angoli sono in radianti. Le linee aperte riportano zero per entrambi.

## Trasporto e limiti

Il primo riferimento usa la proiezione di `up` sul piano normale alla tangente. Se quasi parallelo, il modulo sceglie l'asse cartesiano meno allineato e lo segnala. Trasporta la normale mediante la rotazione minima a ogni cambio di direzione, attraversando anche i vertici fra due campioni. Su un anello calcola la rotazione residua dopo un giro e distribuisce la correzione con segno in proporzione alla distanza percorsa. Il verso positivo segue la mano destra attorno alla tangente. L'esempio richiede circa 0,2950564 radianti di correzione totale.

Si accettano solo dati JSON finiti e campi previsti. Coordinate e componenti di `up` entro ±1e6, norma di `up` almeno 1e-12, raggi fra 1e-9 e 1e6. Un tratto deve misurare almeno 1e-9 e superare 64 volte la precisione relativa di macchina moltiplicata per la lunghezza totale. I punti consecutivi coincidenti e le inversioni con norma della somma delle direzioni unitarie pari o inferiore a 1e-8 sono rifiutati. Le svolte oltre 150° producono un avviso.

I riferimenti descrivono una spezzata con sezioni orientate. Il modulo non arrotonda le curve, non corregge le intersezioni fra sezioni, non genera triangoli e non verifica il volume risultante.

Prove locali con `/opt/homebrew/bin/node tests/studio11/test-path.js`.
