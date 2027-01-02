# Vision 1.1 · Visibilità e livelli di dettaglio

`engine/studio11/lod.js` espone `run(input)` ed `example`. Il selettore sincrono sceglie un indice per ciascun ID rispettando un tetto complessivo di triangoli. Non genera geometrie e non conserva stato tra chiamate. Usa la base prospettica e le verifiche di camera già presenti nei moduli locali dei solidi.

## Esempio

```json
{
  "camera":{"eye":[0,1,6],"target":[0,1,0],"up":[0,1,0],"fov":50},
  "size":[1280,720],
  "near":0.1,
  "far":100,
  "triangleBudget":4500,
  "hysteresis":0.1,
  "levels":[
    {"minPixels":0,"triangles":120},
    {"minPixels":60,"triangles":900},
    {"minPixels":180,"triangles":3600}
  ],
  "objects":[
    {"id":"body","center":[0,1,0],"radius":1},
    {"id":"ring","center":[2,1,-2],"radius":0.5},
    {"id":"back","center":[0,1,10],"radius":1}
  ]
}
```

La selezione restituisce `{"body":2,"ring":1,"back":null}` in `levels`. I due oggetti visibili consumano 3.600 e 900 triangoli. Il terzo è dietro la camera. Per conservare l’isteresi in una sequenza passare gli indici effettivi del fotogramma precedente.

```js
import {run,example} from './engine/studio11/lod.js'

const first = run(example)
const next = run({
  ...example,
  camera:{...example.camera,eye:[0,1,6.1]},
  previous:first.levels
})
console.log(next.levels, next.estimates)
```

## Ingresso JSON

| Campo | Valori |
|---|---|
| `camera` | `eye`, `target`, `up` sono vettori XYZ di tre numeri finiti entro ±1.000.000. Sistema destro, convenzione +Y in alto. `fov` verticale da 1 a 175 gradi. Vista e verticale devono essere non nulle e non parallele. |
| `size` | [larghezza, altezza] in pixel, interi da 1 a 16.384. Sono ammessi in alternativa i due campi `width` e `height`. |
| `near`, `far` | Distanze positive lungo l’asse di vista nelle stesse unità di centri e raggi. `near` da 0,000001 a 1.000.000, predefinito 0,01. `far` maggiore di `near` e fino a 1.000.000.000. Se omesso, nessun taglio lontano. |
| `triangleBudget` | Intero obbligatorio da 0 a 10¹² per l’intero fotogramma. |
| `objects` | Da 0 a 4.096 sfere. Ogni oggetto richiede `id`, `center` XYZ in spazio mondo entro ±1.000.000 e `radius` da 10⁻⁹ a 1.000.000. Includere nel raggio la scala e tutte le parti del modello. |
| `id` | Stringa univoca di 1–64 caratteri ASCII. Inizia con lettera o cifra, poi ammette anche punto, trattino e trattino basso. |
| `levels` | Tabella comune o specifica del singolo oggetto. Quella locale sostituisce la comune. Ogni oggetto deve avere una tabella applicabile. |
| `hysteresis` | Frazione da 0 a 0,5, predefinita 0,1. |
| `previous` | Mappa facoltativa di massimo 4.096 ID a indice intero da 0 a 15 o `null`. Per gli ID presenti l’indice deve esistere nella tabella corrente. Gli ID usciti di scena vengono ignorati. Azzerare lo stato al cambio di tabella o di inquadratura. |

Ogni tabella contiene da 1 a 16 righe ordinate dal livello più economico a quello più dettagliato. Gli indici partono da zero. `minPixels` è il diametro minimo proiettato, tra 0 e 1.000.000 pixel. La prima soglia è zero. `triangles` è il costo totale del livello, intero da 1 a 1.000.000.000. Entrambe le colonne crescono strettamente. Campi estranei e valori non finiti generano un errore.

## Calcolo e limiti

1. Il selettore confronta la sfera con i piani della camera, includendo il raggio lungo le normali. Conserva le tangenze. Vicino agli angoli può mantenere una sfera che non produce pixel. Non verifica l’occlusione da parte di altri oggetti.
2. Una sfera che interseca il piano vicino ed è ancora candidata riceve come stima la diagonale dello schermo e richiede il massimo livello. Questo vale anche con il centro dietro l’occhio. Il budget resta vincolante.
3. Per una sfera davanti al piano vicino, il diametro è l’asse maggiore dell’ellisse prospettica, limitato alla diagonale dello schermo. Con centro camera `(x,y,z)`, profondità positiva `z`, raggio `r`, focale verticale in pixel `f` e `d = (z-r)(z+r)`, vale `2 f r sqrt(x²+y²+d) / d`. Include l’ingrandimento fuori asse. Non misura la sola porzione ritagliata dal bordo.
4. Senza livello precedente valgono le soglie nominali. Con isteresi 0,1 su una soglia di 100 pixel il livello superiore entra a 110 pixel e resta attivo fino a 90 inclusi. Il valore `null` riparte dalla soglia nominale.
5. Il selettore assegna prima le rappresentazioni minime. Hanno precedenza le intersezioni con il piano vicino, poi il diametro con un vantaggio pari all’isteresi per gli oggetti già disegnati. Valuta poi gli incrementi in ordine di rapporto fra diametro e soglia effettiva, sempre con precedenza alle intersezioni vicine. A parità decide l’ID in ordine lessicografico. Ogni incremento richiede il livello precedente e deve entrare nel residuo. È una scelta deterministica, senza garanzia di ottimo globale.

## Risultato

- `levels` associa ogni ID all’indice selezionato o a `null` se non va disegnato. Si può passare direttamente a `previous`.
- `objects` mantiene l’ordine ricevuto. Ogni riga riporta `id`, `visible`, `nearIntersection`, `depth`, `diameterPx`, `desiredLevel`, `level`, `triangles` e `status`. Gli stati sono `culled` per esclusione geometrica, `skipped` per costo minimo non coperto, `reduced` per livello ridotto dal budget e `selected` per il livello richiesto. Per decidere il disegno usare `level !== null`, perché zero è un livello valido.
- `estimates` contiene i conteggi `visible`, `culled`, `drawn`, `skipped` e `reduced`. `minimumTriangles` copre le basi di tutti i candidati, `requestedTriangles` i livelli desiderati, `triangles` il consumo effettivo, `triangleBudget` il tetto e `remainingTriangles` il residuo.

Per N oggetti e L livelli il costo massimo è O(NL log(NL)) con memoria O(NL). La stima dipende dai costi dichiarati. Non include ombre, riflessi, passate aggiuntive o costi di trasferimento.

Verifica locale dalla radice del motore con `node tests/studio11/test-lod.js`.
