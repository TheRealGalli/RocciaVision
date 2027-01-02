# Vision 1.1 · Regia automatica da un brief

`run(input)` in [direct.js](../engine/studio11/direct.js) restituisce un piano sincrono in memoria. Sceglie un percorso e indica i controlli da fare. Non apre progetti, non cerca file né avvia strumenti. Le fasi contengono indicazioni di regia e nomi di strumenti del server Vision standard. Non sono richieste MCP complete.

## Esempio verificato

```json
{
  "brief":"Film di 6 secondi a 24 fps. Anello di vetro con 48 scintille, senza musica.",
  "assets":[
    {"id":"anello","kind":"solid","revision":3},
    {"id":"luce","kind":"rvp","tags":["scintille"]}
  ]
}
```

Risultato atteso con `mode:"hybrid"`, `objective:"film"`, `status:"planned"`, nessuna domanda e strategia `rvp-layer`. Le 48 scintille possono condividere la scena e le ombre dell’anello. Verifica la revisione 3 nell’inventario e le parti di luce in `particle_catalog`. Usa il percorso RVP realmente restituito per `layer.file`. Controlla che restino almeno 48 posti nei 512 oggetti totali e confronta `layer.added` con il numero richiesto. Per il vetro usa CPU. Il film muto deve avere 144 fotogrammi. La verifica del file è successiva al job.

Per ripetere l’esempio e le prove dalla radice del motore

```sh
node --input-type=module -e "import {run,example} from './engine/studio11/direct.js'; console.log(JSON.stringify(run(example),null,2))"
node tests/studio11/test-direct.js
```

## Ingresso

L’unico campo obbligatorio è `brief`. Sono accettati oggetti JSON semplici, con campi noti e numeri finiti. Un ingresso malformato genera `TypeError`.

| Campo | Valori |
| --- | --- |
| `brief` | 1–2048 unità di testo UTF-16, almeno una lettera latina normalizzabile o una cifra |
| `language` | `it` o `en`. In assenza si stimano le parole caratteristiche, con italiano a parità |
| `project` | ID locale facoltativo, da 1 a 61 caratteri ASCII alfanumerici con trattino o underscore, primo alfanumerico |
| `mode` | `solid`, `particles` o `hybrid` |
| `output` | Un obiettivo tra `film`, `image`, `model`. Se manca, bastano le indicazioni nel testo. In assenza di indizi si propone un’immagine |
| `duration`, `fps`, `size` | 0,01–3600 s, 1–240 fotogrammi/s, coppia di interi da 1 a 16384 px. Sono limiti di ingresso. Le superfici richiedono 16–4096 px per lato, massimo 60 fps e 300 s. Per un film servono lati pari |
| `audio`, `gpu`, `reuse` | Booleani. `gpu:false` impone CPU. `gpu:true` dichiara disponibilità senza imporre il dispositivo. Il riuso è consentito di base |
| `assets` | Massimo 64 candidati con `id` univoco come project e `kind` uguale a `solid` o `rvp`. Facoltativi `revision` intera 1–999999, `available` booleano e `tags` con massimo 12 stringhe da 1 a 48 caratteri |

## Come interpretare il risultato

- `mode` è sempre al primo livello. `objective` indica l’uscita, `constraints` i vincoli riconosciuti, `reasons` le motivazioni. La modalità è provvisoria finché ci sono domande aperte.
- `status:"planned"` consente di esaminare le fasi. `needs-input` lascia solo lo studio preliminare. `blocked` restituisce `conflicts` e `questions` senza fasi da eseguire. Correggi il vincolo e ripeti il brief.
- `reuse.selected` propone fino a un candidato per tipo. Un ID trovato nel testo affermativo precede le corrispondenze sui tag. A parità prevale l’ordine fornito. Sono esclusi gli elementi dichiarati indisponibili. Controlla sempre file, revisione, scala e diritti.
- `layers` distingue il corpo dagli accenti. `compositing.strategy` distingue superfici, parti RVP, campioni RVP convertiti in sfere (`rvp-layer`) e conversione della superficie in una posa RVP per nuvole dense (`solid-to-rvp`). In quest’ultimo caso non si conservano rifrazione, luci e tracce originali.
- `phases` elenca studio, oggetti, eventuale tempo musicale, livelli, composizione, prove, uscita e verifica secondo il percorso. Per il film di superfici con audio, verifica il muto in `out/` con `delivery` prima di `soundtrack`. Controlla il nuovo MP4 e il suo sidecar in `film/` separatamente.

## Limiti

Il riconoscimento è lessicale e deterministico. Gestisce negazioni locali, contrasti come “senza solidi, ma con particelle” e formule come “not only solids but also particles”. Frasi subordinate, doppi sensi, conteggi scritti in lettere e richieste con più uscite possono richiedere riformulazione. Usa una frase per vincolo, valori numerici con unità e campi strutturati per le scelte importanti. Un conteggio superiore a 511 esclude il campionamento diretto attorno a un corpo, anche se la capienza effettiva può essere inferiore.

`scientific` e `limits` segnalano richieste di accuratezza, limiti ottici e requisiti di verifica. Una visualizzazione qualitativa non certifica grandezze fisiche. Il modulo non esegue simulazioni né verifica dati sperimentali, disponibilità della GPU, costi, capienza, licenze o qualità dei file. Per i controlli successivi vedi [Vision](vision-one.md), [livelli RVP](solids-particle-layer.md), [particelle](particles.md) e [controlli prima dell’esportazione](solids-preflight.md).
