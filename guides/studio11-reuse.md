# Vision 1.1 · Riutilizzare un gruppo di istanze

`run(input)` in `engine/studio11/reuse.js` estrae un modulo in memoria. Se passi anche `target`, aggiunge il modulo a una copia della destinazione. Il risultato contiene `scene`, pronta per un altro riuso, e `remap`, la corrispondenza tra identificatori originali e nuovi. Al gestore dell’archivio passa solo `result.scene`. Lettura e salvataggio spettano al chiamante.

## Esempio

Estrai il braccio con il suo perno. Il fondale rimane nella sorgente.

```json
{
  "scene": {
    "meshes": {
      "asta": {"type":"box","size":[2,0.1,0.1]},
      "sfera": {"type":"sphere","radius":0.1},
      "piano": {"type":"box","size":[4,4,0.1]}
    },
    "materials": {
      "ferro": {"color":"#b2bdc7"},
      "blu": {"color":"#003366"}
    },
    "instances": [
      {"id":"braccio","mesh":"asta","material":"ferro"},
      {"id":"perno","mesh":"sfera","material":"ferro","parent":"braccio","position":[1,0,0]},
      {"id":"fondale","mesh":"piano","material":"blu"}
    ]
  },
  "ids": ["braccio"],
  "includeChildren": true,
  "prefix": "sx-"
}
```

Le istanze ottenute si chiamano `sx-braccio` e `sx-perno`. Il genitore del perno è `sx-braccio`. Entrambe condividono il solo materiale `sx-ferro`. La mappa `remap.materials.ferro` vale `"sx-ferro"`.

Per montare due copie nello stesso spazio, usa prefissi distinti. Qui `input` è il JSON sopra.

```js
import { run } from './engine/studio11/reuse.js'

const left = run(input)
const pair = run({ ...input, target: left.scene, prefix: 'dx-' })
const rightPin = pair.remap.instances.perno
```

Le copie hanno inizialmente la stessa posa. Il prefisso cambia solo i nomi e i riferimenti. Il modulo esporta anche `example` per una prova diretta con `run(example)`.

## Schema

| Campo | Regola |
| --- | --- |
| `scene` | Obbligatorio. Oggetto con esattamente `meshes`, `materials` e `instances`. |
| `target` | Scena facoltativa dello stesso formato. Mantiene ordine, istanze e risorse esistenti, anche inutilizzate. |
| `ids` | Elenco facoltativo di 1–4096 ID di istanze distinte della sorgente. Se omesso seleziona tutte le istanze. |
| `includeChildren` | Booleano, di base `false`. Se attivo estende la selezione a tutti i discendenti delle istanze richieste. |
| `prefix` | Stringa facoltativa, di base vuota. Fino a 32 caratteri. Si concatena direttamente agli ID importati nelle tre tabelle. Includi il separatore desiderato. |

`meshes` e `materials` associano un ID a un oggetto JSON descrittore. `instances` è un elenco di oggetti con `id`, `mesh`, `material` e, per i figli, `parent`. Ometti `parent` sulle radici. Ogni riferimento deve risolversi nella scena di origine, anche per i rami esclusi. La validazione copre entrambe le scene e rifiuta cicli, genitori mancanti e ID duplicati.

Gli antenati entrano sempre nella selezione per conservare le trasformazioni locali. Se scegli solo il perno, ottieni anche il braccio. Gli altri figli del braccio restano esclusi. Le istanze mantengono l’ordine della sorgente anche quando un figlio precede il genitore. Ogni mesh o materiale referenziato è copiato una sola volta per ID.

`remap.instances`, `remap.meshes` e `remap.materials` contengono solo gli ID importati, inclusi gli antenati. Una collisione nella stessa tabella genera un `TypeError` anche per descrittori uguali. Ripeti con un altro prefisso. Gli input rimangono invariati anche in caso di errore.

## Limiti

- ID distinti per maiuscole e minuscole, con lettera ASCII iniziale seguita da lettere ASCII, cifre, trattino o sottolineatura. Massimo 64 caratteri anche dopo il prefisso. Il prefisso non vuoto segue la stessa sintassi. Sono escluse le chiavi proprie di `Object.prototype` e `prototype` a ogni livello.
- Massimo 4096 voci per tabella in ciascuna scena, risultato compreso. La richiesta completa ammette 250000 valori JSON, profondità 24 con radice a zero, 4000000 unità UTF-16 tra chiavi e stringhe, 65536 per singola stringa o chiave. I riferimenti ripetuti contano per ogni occorrenza. I limiti dell’archivio sul file serializzato restano separati.
- Solo dati JSON finiti, array densi e oggetti semplici. I tre collegamenti interpretati sono `mesh`, `material` e `parent` di un’istanza. I descrittori e gli altri campi sono copiati integralmente. Verifica separatamente geometria, trasformazioni, riferimenti personalizzati, texture e file esterni. Il modulo non carica risorse e non calcola la posa globale.

Prova locale dalla radice del motore con `node tests/studio11/test-reuse.js`.
