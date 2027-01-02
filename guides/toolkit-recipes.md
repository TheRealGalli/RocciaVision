# Ricette locali per scene 3D

Usa `run(input)` da `engine/toolkit/recipes.js` in Node ESM. La funzione è sincrona, lavora in memoria e restituisce dati JSON. La ricetta descrive una scena. Il coordinatore sceglie separatamente come utilizzarla. Nessuna istruzione della ricetta può caricare codice, aprire file, contattare servizi, avviare strumenti o produrre render.

## Esempio · fila di colonne

```json
{
  "op": "expand",
  "recipe": {
    "schema": "vision.recipe/2",
    "id": "portico",
    "params": {
      "columns": {"type":"integer","min":1,"max":8,"default":3},
      "height": {"type":"number","min":1,"max":6,"default":3},
      "finish": {"type":"enum","choices":["iron","marble"],"default":"iron"},
      "roof": {"type":"boolean","default":true}
    },
    "variants": {
      "wide": {"columns":5,"finish":"marble"},
      "open": {"roof":false}
    },
    "scene": {
      "objects": [
        {"id":"column","shape":"cylinder","center":[-4,0,0],"size":[0.4,{"$param":"height"},0.4],
         "material":{"$param":"finish"},"repeat":{"count":{"$param":"columns"},"step":[2,0,0]}},
        {"id":"beam","shape":"box","center":[0,{"$param":"height","scale":0.5,"offset":0.1},0],"size":[9,0.2,0.6],"enabled":{"$param":"roof"}}
      ],
      "camera":{"eye":[0,3,12],"target":[0,0,0],"up":[0,1,0],"fov":42},
      "lights":[{"position":[2,6,3],"color":"#fff3c4","power":8,"radius":0.4}]
    }
  },
  "variant":"wide",
  "values":{"finish":"iron"}
}
```

La scena contiene cinque colonne da X = −4 a X = 4 e una trave. La finitura esplicita `iron` prevale su `marble` della variante. La quota Y della trave è metà dell’altezza delle colonne più 0,1. Portando l’altezza a 6, il suo centro sale da 1,6 a 3,1.

## Operazioni

| Richiesta | Risultato |
|---|---|
| `{op:"validate",recipe}` | Controlla schema, valori predefiniti e tutte le varianti. Riporta `valid`, schema corrente, ID, specifiche dei parametri, nomi delle varianti e numero di oggetti predefiniti. |
| `{op:"expand",recipe,variant?,values?,renderer?}` | Predefinita. Riporta `{schema:"vision.scene/1",id,variant,values,scene}`. Senza variante, `variant` vale `null`. |
| `{op:"migrate",recipe}` | Restituisce `{from,to,recipe}`. In `vision.recipe/1` i campi `objects`, `camera` e `lights` sono alla radice. La v2 li raccoglie in `scene`. La migrazione è pura e ripetibile, aggiunge le mappe mancanti e ordina le scelte. |
| `{op:"diff",before,after,cases?}` | Confronta due ricette normalizzate nella direzione precedente → nuova. Riporta `{compatible,changes}`, con `path`, `kind` e `breaking` per ogni differenza. |
| `{op:"planUpdate",before,after,cases}` | Verifica da una a otto personalizzazioni salvate. Restituisce il confronto, gli schemi `from` e `to`, lo stato complessivo e i risultati per caso. Opera solo in memoria. |

Il confronto considera incompatibili rinomina della ricetta, rimozioni di parametri e varianti, cambi di tipo, restrizioni dei domini, rimozione di modelli, modifiche a forma, attivazione o ripetizione, eliminazione della camera e riduzione delle luci. Le modifiche ai valori predefiniti, ai contenuti delle varianti, all’ordine e alle quote sono segnalate. Compatibilità dell’interfaccia dichiarata e identità visiva sono verifiche distinte. Per controllare una configurazione specifica, espandila con gli stessi valori prima e dopo.

Il passaggio tra `enabled: true` e il campo omesso lascia invariata l’attivazione. Analogamente, togliere `lights: []` mantiene a zero il numero di luci dichiarate. In entrambe le direzioni il confronto segnala la modifica con `breaking: false`. Nei casi espansi la presenza di una lista vuota cambia i dati della scena, quindi `lightsChanged` vale `true` e `identical` vale `false`.

## Confrontare configurazioni reali

Per controllare la continuità degli ID, aggiungi da uno a otto casi già validi sulla ricetta precedente. Questa prova usa l’esempio minimo esportato dal modulo. Abbassare una ripetizione cambia la scena anche se il dominio degli input rimane identico.

```js
import { info, run } from './engine/toolkit/recipes.js'

const before = info.example.recipe
const after = structuredClone(before)
after.variants.long.count = 2
const report = run({
  op: 'diff', before, after,
  cases: [{}, { variant: 'long' }, { variant: 'long', values: { count: 8 } }]
})
```

Il secondo caso perde quattro ID, da `post-3` a `post-6`. Il primo e il terzo mantengono la stessa scena. Ogni caso valido riporta `identical` per i dati della scena, cambi di camera e luci, conteggi e fino a 16 ID per categoria di oggetti aggiunti, rimossi, modificati o con forma diversa. Se il caso è invalido già in partenza, la richiesta fallisce. Quando la nuova versione lo rifiuta, il caso riporta `error`. Rifiuto, perdita di ID e cambio di forma rendono incompatibile il caso e quindi il confronto complessivo. I campioni verificano solo le configurazioni indicate.

## Aggiornare una ricetta personalizzata

Usa come `before` la ricetta precedente e come `after` la candidata. Entrambe vengono normalizzate in memoria. `from` indica lo schema di partenza e `to` quello normalizzato di destinazione. In `cases` passa le scelte salvate, con la variante e i soli valori espliciti. Includi `{}` per provare anche i valori predefiniti. Copiare l’intera mappa restituita da `expand` renderebbe espliciti anche i valori ereditati.

Nell’esempio la vecchia variante produce sei montanti. L’aggiornamento ne prevede due. Una personalizzazione ne richiede cinque e resta invariata.

```js
import { info, run } from './engine/toolkit/recipes.js'

const { scene, ...header } = info.example.recipe
const before = { ...header, schema: 'vision.recipe/1', ...scene }
const after = run({ op: 'migrate', recipe: before }).recipe
after.variants.long.count = 2
const cases = [{ variant: 'long' }, { variant: 'long', values: { count: 5 } }]
const plan = run({ op: 'planUpdate', before, after, cases })
const retry = run({ op: 'planUpdate', before, after, cases: [plan.cases[0].preserve, cases[1]] })
```

Il primo caso perde quattro ID. Il piano riporta `blocked` e propone `preserve` con variante `long` e valore esplicito `count: 6`. Il secondo caso riporta `keep`. La seconda prova con la proposta restituisce `keep` per entrambi. Nessuna prova salva o sostituisce una ricetta.

| Stato | Significato per il caso |
|---|---|
| `keep` | La scena e tutti i precedenti valori risolti sono invariati. |
| `review` | La selezione è accettata, ma cambiano dati della scena o valori precedenti. |
| `blocked` | La candidata rifiuta la selezione, perde ID o cambia la forma di un oggetto esistente. |

Lo stato complessivo è `blocked` anche in presenza di un’incompatibilità strutturale rilevata da `diff`, a prescindere dai campioni. Altrimenti prevale lo stato più restrittivo dei casi. Ogni caso riporta `index` e la scelta originale in `selection`. Un rifiuto della candidata produce `error` e il confronto continua. Un caso già invalido in partenza interrompe la richiesta.

Per una selezione accettata, `changedValues` elenca i nomi dei parametri precedenti con valore cambiato o assente. Solo se l’ID della ricetta è invariato e ci sono valori cambiati, il piano prova a fissarli in modo esplicito. Restituisce `preserve` soltanto dopo aver riprodotto esattamente i dati della scena e i valori precedenti, conservando variante e scelte esplicite. Usare la proposta solo se presente e ricontrollarla con `planUpdate`. La verifica riguarda i casi forniti. Per la compatibilità con il renderer usare separatamente `expand` con `renderer`.

## Regole di compilazione

- Identificatori di 1–48 caratteri ASCII. Prima una lettera, poi lettere, numeri, trattini o underscore. Sono riservati i nomi del prototipo di Object e `prototype`.
- Fino a 32 parametri. `number` e `integer` richiedono `min`, `max` inclusivi. `boolean` richiede un valore logico. `enum` richiede `choices` con 1–32 identificatori o colori esadecimali distinti. Ogni definizione richiede `default`.
- Fino a 16 varianti, ciascuna una mappa di valori concreti. Precedenza crescente da default a variante a `values`. Il riferimento `{"$param":"nome"}` sostituisce un solo scalare compatibile. Per i campi numerici continui sono disponibili anche `scale` e `offset` numerici costanti. Il risultato è il valore moltiplicato per la scala più lo scarto. Si verificano entrambi gli estremi. Il conteggio delle copie accetta solo quantità intere dirette. Niente riferimenti negli ID, codice o varianti ricorsive.
- 1–64 modelli di oggetto, con `id`, `shape` tra box, sphere, cylinder, capsule e torus, `center` XYZ e `size` positiva lungo i tre assi. Unità di scena coerenti, +Y alto, rotazione Euler XYZ in gradi predefinita a zero, `material` predefinito a `default`. `enabled` vale true se omesso. Almeno un oggetto deve restare attivo.
- `repeat` facoltativo con `count` intero 1–64 e `step` XYZ. Alla copia i, partendo da zero, il centro è quello iniziale più i volte il passo. Primo ID invariato, poi suffissi `-2`, `-3` e così via. Si riservano anche gli ID dei gruppi disabilitati e delle copie fino al massimo dichiarato. Limite complessivo di 256 ID. Le coordinate traslate si verificano per il conteggio risolto in ciascuna configurazione, anche quando il medesimo parametro controlla il passo. Per verificare altre combinazioni oltre ai valori predefiniti e alle varianti, passarle a `expand` tramite `values`.
- Camera facoltativa con eye, target e up XYZ, direzione e verticale indipendenti, fov verticale strettamente fra 0 e 180 gradi. Fino a 16 luci con position XYZ, color `#rrggbb`, power e radius non negativi.
- Valori numerici finiti entro ±10⁹. Input ordinario JSON, al massimo 20.000 valori, profondità 16, 256 voci per contenitore, 128 caratteri per stringa, 64 per chiave e 262.144 unità UTF-16 complessive incluse chiavi e indici. I campi inattesi provocano un errore. In caso di errore correggi il campo indicato e ripeti la richiesta.

## Compatibilità con il renderer di solidi

Solo `expand` accetta `renderer` nella richiesta, accanto a `recipe`. Senza questa opzione, intervalli, risposta e gestione delle varianti restano quelli del formato originario. Il controllo riguarda la configurazione effettiva dopo le sostituzioni. Una variante disattivata può essere valida per la ricetta e incompatibile con il renderer. Provare separatamente tutte le configurazioni necessarie.

| Modalità | Comportamento |
|---|---|
| `renderer: { mode: 'check' }` | Conserva la scena espansa e aggiunge il rapporto `renderer`. Se fornita, la tavolozza compare in `scene.materials`. Usare il rapporto prima di passare la scena al renderer. |
| `renderer: { mode: 'strict' }` | Restituisce in `scene` il risultato immutabile di `normalizeScene`, con schema `roccia.solids/1` e valori predefiniti nativi. Se incompatibile, solleva un errore con rapporto in `error.renderer` per i chiamanti JS diretti. |

L’involucro della risposta conserva `vision.scene/1`. Per il renderer usa solo `result.scene`. Entrambe le modalità operano sui dati senza produrre immagini. Il controllo precede eventuali modifiche esterne come la sovrascrittura dei materiali nella base della scena.

Il rapporto espone `compatible`, `incompatibleIds` in ordine di espansione, `issues` con percorso, messaggio e ID quando pertinente, e il conteggio `omitted`. I dettagli si fermano a 64, gli ID includono tutti gli oggetti interessati. Per un errore solo di camera o di luce la lista ID può essere vuota anche se la scena è incompatibile. Un errore di sintassi della ricetta o delle opzioni interrompe la richiesta in entrambe le modalità.

### Migrare e controllare una scena

Una maniglia con due anelli usa un materiale esplicito. La prima verifica indica i due anelli perché il diametro esterno è esattamente il doppio del diametro del tubo. La seconda prova riduce il tubo conservando gli ID.

```js
import { run } from './engine/toolkit/recipes.js'

const legacy = {
  schema: 'vision.recipe/1', id: 'rail',
  params: { tube: { type: 'number', min: 0.01, max: 0.06, default: 0.06 } },
  variants: { slim: { tube: 0.02 } },
  objects: [
    { id: 'handle', shape: 'capsule', size: [0.05, 0.8, 0.05],
      center: [0, 0, 0], material: 'brass' },
    { id: 'ring', shape: 'torus', size: [0.12, { $param: 'tube' }, 0.12],
      center: [0, -0.3, 0], repeat: { count: 2, step: [0, 0.6, 0] }, material: 'brass' }
  ],
  camera: { eye: [1, 0.5, 2], target: [0, 0, 0], up: [0, 1, 0], fov: 40 },
  lights: [{ position: [1, 2, 1], color: '#fff2e4', power: 12, radius: 0.3 }]
}
const { recipe } = run({ op: 'migrate', recipe: legacy })
const materials = { brass: { color: '#b48f50', roughness: 0.3, metalness: 0.85 } }
const probe = run({ op: 'expand', recipe, renderer: { mode: 'check', materials } })
// probe.renderer.incompatibleIds = ['ring', 'ring-2']
const ready = run({ op: 'expand', recipe, variant: 'slim', renderer: { mode: 'strict', materials } })
// ready.scene.schema = 'roccia.solids/1'
```

### Limiti nativi applicati all’espansione

- Fornisci in `renderer.materials` fino a 64 definizioni locali con identificatori validi per le ricette. I campi facoltativi sono `color` esadecimale, `roughness` e `metalness` fra 0 e 1, `emission` fra 0 e 100.000. Solo `default` è disponibile automaticamente. Per il portico della guida fornisci ad esempio `{iron:{metalness:0.9},marble:{color:'#eceae3'}}`. Un materiale mancante viene segnalato per ogni oggetto che lo usa.
- Coordinate e rotazioni entro ±10⁶, dimensioni da 10⁻⁴ a 10⁶. Per una capsula X = Z ≤ Y. Per un toro X = Z > 2Y. I controlli usano i valori risolti senza correzioni automatiche.
- FOV verticale da 1 a 175 gradi, distanza occhio-bersaglio almeno 10⁻⁵, lunghezza di up almeno 10⁻⁶ e seno dell’angolo con la direzione di vista maggiore di 10⁻⁶. Potenza delle luci fino a 10⁸, raggio fino a 10⁶.
- `diff` confronta contratti e scene dichiarative. Un confronto compatibile può includere una dimensione che il renderer rifiuta. Il controllo esplicito con `normalizeScene` copre questa distinzione.

## Prova locale

Dalla radice del motore esegui `node tests/toolkit/test-recipes.js`. L’esempio minimo riproducibile è anche in `info.example`.
