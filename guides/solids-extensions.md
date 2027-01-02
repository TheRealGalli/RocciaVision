# Estensioni locali per i solidi

Un progetto può definire una scena riutilizzabile in `extensions/<id>.json`. L’estensione dichiara i valori che l’AI può cambiare. Il resto della scena rimane uguale. Ogni richiesta legge la versione del file presente in quel momento. Conserva una copia del JSON insieme ai parametri della prova se vuoi ripeterla dopo altre modifiche.

## Prova un anello

Nel progetto crea `extensions/orbita.json` con questo contenuto.

```json
{
  "schema": "roccia.solids.extension/1",
  "title": "Orbita",
  "description": "Anello metallico con diametro e tinta regolabili",
  "params": {
    "tint": {"type": "color", "default": "#deb821"},
    "diameter": {"type": "number", "min": 0.2, "max": 5, "default": 1, "description": "Diametro esterno in unità mondo"}
  },
  "scene": {
    "schema": "roccia.solids/1",
    "materials": {
      "gold": {"color": {"$param": "tint"}, "metalness": 0.85, "roughness": 0.26}
    },
    "objects": [
      {
        "id": "ring",
        "shape": "torus",
        "size": [{"$param": "diameter"}, 0.08, {"$param": "diameter"}],
        "material": "gold"
      }
    ]
  }
}
```

Le due occorrenze di `diameter` mantengono uguali i diametri X e Z. Il diametro del tubo resta 0,08. La soglia inferiore di 0,2 garantisce che l'anello conservi il foro.

## API Node

L'applicazione seleziona il progetto e passa la sua radice assoluta fidata come `dir`. Da un modulo ESM alla radice del motore usa le funzioni sincrone seguenti.

```js
import {catalogExtensions, expandExtension} from './engine/solids/extensions.js'

const available = catalogExtensions(dir)
const scene = expandExtension(dir, 'orbita', {diameter: 1.8, tint: '#b6c1ca'})
```

Il catalogo restituisce un elenco ordinato per ID. Ogni voce contiene `id`, `title`, `description` e `params`. Una definizione non valida produce una voce con `id` ed `error` e lascia utilizzabili le altre. Se manca la cartella, l’elenco è vuoto. L’espansione restituisce una scena `roccia.solids/1` normalizzata e immutabile, pronta per il motore. Non scrive file e non avvia il render.

## Crinale, una borraccia da personalizzare

Per provare una composizione completa copia [solid-bottle.json](../examples/solid-bottle.json) in `extensions/bottle.json` nel progetto scelto. Se il nome è già occupato, scegline uno nuovo e usa lo stesso ID nella chiamata. Il file è un modello da espandere prima di passarlo al renderer.

```js
const teal = expandExtension(dir, 'bottle')
const clay = expandExtension(dir, 'bottle', {
  body: '#9f4335', cap: '#231b21', accent: '#c9dfef',
  finish: 0.4, loop: 0.76, backdrop: '#efddd1', samples: 1
})
```

La prima variante ha smalto opaco verde petrolio e dettagli dorati. La seconda usa terracotta e finiture argentate. Il colore `accent` si applica insieme alla maniglia, al sigillo e ai profili metallici. Con `finish` più alto lo smalto diventa più opaco. Il diametro esterno `loop` varia da 0,64 a 0,78 unità mondo.

I 48 solidi comprendono le 24 coste del tappo e il rilievo frontale. Per un confronto rapido inquadra la stessa posa con `sceneAt(teal, 2)` e `sceneAt(clay, 2)` da `engine/solids/motion.js`. In quattro secondi la camera passa da sinistra a destra e ritorna al punto di partenza. La scena è uno studio estetico degli esterni. Filettatura, capacità interna e tenuta richiedono una progettazione dedicata.

## Come dichiarare i valori

Ogni parametro ha un `type`, un `default` obbligatorio ed eventualmente una `description` di massimo 160 caratteri. Si può omettere `params` per una scena fissa. Il titolo facoltativo arriva a 96 caratteri e la descrizione della scena a 240.

| Tipo | Valore consentito |
| --- | --- |
| `number` | Numero finito |
| `integer` | Intero |
| `vec3` | Tre numeri finiti, ad esempio `[0, 1, 0]` |
| `color` | Colore sRGB `#rrggbb` |
| `enum` | Una delle 1–32 stringhe distinte dichiarate in `values`, ad esempio `["smooth", "linear"]` |

Per i tipi numerici, `min` e `max` sono facoltativi e inclusivi. Per un vettore valgono per ciascuna componente. I nomi dei parametri e le opzioni di un elenco seguono le regole degli ID della scena.

Il segnaposto `{"$param":"nome"}` occupa un intero valore JSON. Può trovarsi anche dentro una chiave di animazione, ad esempio come secondo elemento di `[1, {"$param":"position"}]`. Le chiavi degli oggetti rimangono fisse. Nessuna interpolazione nelle stringhe, esecuzione di codice o importazione esterna. Sono errori i parametri sconosciuti, inutilizzati o di tipo errato. Il motore controlla prima la scena con i valori iniziali e poi quella richiesta, inclusi materiali, forme e animazione.

## Limiti

Usa un ID da 1 a 61 caratteri ASCII. Inizia con una lettera o cifra e prosegui con lettere, cifre, trattini o underscore. L'applicazione aggiunge l'estensione `.json`. Il lettore accetta file regolari senza collegamenti simbolici o fisici. Mantieni stabile la directory di progetto durante la lettura.

La definizione UTF-8 e la scena espansa compatta hanno ciascuna un limite di 512 KiB. La scena supporta fino a 32 livelli di annidamento e ogni estensione fino a 64 parametri. Il catalogo ammette 64 definizioni, 4 MiB complessivi di letture e 4.096 voci nella cartella. Per controllare una singola definizione si può sempre usare `expandExtension`.

## Dalla revisione a una famiglia di varianti con MCP

Puoi partire da una scena già riuscita e scegliere cosa lasciare modificabile. Per esempio, chiedi all’AI «Conserva l’inquadratura e il movimento. Fammi provare diametri e finiture diverse sullo stesso anello». Il modello rimane nel progetto locale. Il file è un JSON portabile con la scena completa e i parametri. Per riusarlo altrove basta lo stesso JSON in `extensions/` del progetto di destinazione.

Per la prova crea un progetto vuoto con `project` e `{"name":"atelier"}`. Invia queste richieste una alla volta a `solid_studio`. Con la CLI salva ogni richiesta separatamente e usa `node visions.js solid richiesta.json`. Usa il numero di revisione effettivo ottenuto da `save`.

<!-- template-workflow -->
```json
{"op":"save","project":"atelier","name":"studio","scene":{"size":[320,240],"samples":8,"materials":{"gold":{"color":"#d4ad61","metalness":0.92,"roughness":0.21}},"objects":[{"id":"ring","shape":"torus","size":[2,0.17,2],"rotation":[55,0,0],"material":"gold"}],"tracks":[{"path":"objects.ring.rotation","keys":[[0,[55,0,0]],[2,[55,110,0]]]}]}}
```

```json
{"op":"template","project":"atelier","name":"studio","revision":1,"template":{"id":"anello","title":"Anello","bindings":{"diametro":{"paths":["objects.ring.size.x","objects.ring.size.z"],"min":0.5,"max":3},"tinta":{"path":"materials.gold.color"},"finitura":{"path":"materials.gold.roughness","min":0.1,"max":0.8}}}}
```

```json
{"op":"extensions","project":"atelier","compact":true}
```

```json
{"op":"extensions","project":"atelier","extension":"anello"}
```

```json
{"op":"preview","project":"atelier","extension":"anello","seconds":0.4,"params":{"diametro":2.4,"tinta":"#acd1ed","finitura":0.36}}
```

```json
{"op":"save","project":"atelier","name":"ghiaccio","extension":"anello","params":{"diametro":2.4,"tinta":"#acd1ed","finitura":0.36}}
```
<!-- /template-workflow -->

Ora puoi esportare `ghiaccio` come foto, film o modello con la sua revisione. Restano disponibili la scena iniziale `studio` e il modello parametrico `extensions/anello.json`. Il nome del file segue l’ID. Un ID già occupato richiede un nome nuovo. Se ometti la revisione, Vision usa l’ultima disponibile e ne indica il numero nel risultato. Le modifiche successive della scena sorgente non si propagano al modello.

### Scelta dei parametri

- `bindings` contiene da 1 a 64 parametri. Usa `path` per un singolo campo oppure `paths` per collegarne fino a 64 con lo stesso valore iniziale. Il totale massimo è 512 percorsi. Puoi indicare `description`, `min` e `max`. Tipo e valore iniziale derivano dalla revisione. Il motore verifica che i valori iniziali ricostruiscano la scena prima di salvare.
- Sono disponibili `ambient`, `exposure`, `background`, i campi di `camera` e delle luci (per esempio `lights.0.power`), i campi dei materiali e, per gli oggetti, `center`, `size`, `rotation` e `round` sulle scatole. Usa gli ID per oggetti e materiali. A un vettore puoi aggiungere `.x`, `.y` o `.z`.
- Evita due parametri per lo stesso campo, un vettore insieme a uno dei suoi assi e i campi già animati da una traccia. Per esporre un valore di una chiave animata prepara la definizione JSON direttamente. Le combinazioni devono comunque rispettare i vincoli della scena, anche quando i singoli valori sono negli intervalli.
- `compact:true` restituisce ID, titolo e numero di parametri. Indica `extension` per leggere la scheda di un solo modello. Il catalogo completo rimane disponibile omettendo entrambi i campi. La creazione rispetta le quote del catalogo e lascia i file esistenti intatti. Un errore di scrittura concorrente richiede di rileggere il catalogo prima di riprovare.

## Confronta le varianti

Dopo aver salvato le due scene di atelier, invia a `solid_studio` questa richiesta. Con la CLI usa `node visions.js solid confronto.json`.

```json
{"op":"compare","project":"atelier","name":"studio","revision":1,"against":{"name":"ghiaccio","revision":1},"seconds":0.4}
```

A sinistra trovi la scena A. A destra vedi B, indicata da `against.name`. Puoi usare due revisioni della stessa scena. Se ometti una revisione viene scelta l’ultima per quella scena. Entrambe devono essere nello stesso progetto, avere lo stesso rapporto fra i lati e includere l’istante richiesto. Per impostazione iniziale si usa il secondo zero.

La camera di A vale per entrambe. Se `camerasDiffer` è vero, ripeti con `cameraMode:"original"` per verificare anche la regia. Il confronto usa un solo istante, lo stesso dispositivo e il seme di A. Sceglie la risoluzione più piccola, con lato lungo al massimo 384 pixel, e il minore dei due conteggi di campioni, al massimo due. Per confrontare due trattamenti imposta `grade` per entrambi e `against.grade` per sostituirlo interamente su B.

Il PNG include le due immagini senza ridimensionamenti ulteriori. `a.origin` e `b.origin` indicano dove iniziano nel PNG. `difference` misura gli scarti sui canali RGB da 0 a 255 prima di aggiungere le intestazioni. `mae` è l’errore assoluto medio, `rmse` la radice della media dei quadrati. `bounds` racchiude i pixel cambiati e `peakRegion` indica la cella con maggiore scarto medio su una griglia 3 × 3. Le coordinate partono da zero in alto a sinistra nella singola immagine. Un valore maggiore indica più cambiamento. Per scegliere la variante verifica anche una foto alle dimensioni finali. Il confronto lascia invariati i file e l’anteprima dal vivo.
