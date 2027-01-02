# Studio 1.1 · Costruire parti in 3D

Usa un descrittore per ogni geometria distinta della scena. Le istanze possono condividere la stessa geometria e avere materiali, pose o movimenti diversi. Le misure sono in metri. Le primitive sono centrate nell’origine locale. L’asse verticale è Y.

## Una ghiera con bordi raccordati

```json
{"type":"ring","radius":0.042,"innerRadius":0.032,"height":0.006,"round":0.0007,"bevelSegments":3,"segments":48}
```

La ghiera ha diametro esterno di 84 mm, foro da 64 mm e spessore assiale di 6 mm. Il raccordo da 0,7 mm interessa i quattro spigoli circolari. Per i primi provini riduci `segments` a 24 e `bevelSegments` a 2. Aumenta il primo valore se il contorno è poligonale e il secondo se nelle riprese ravvicinate vedi discontinuità sui bordi.

| Tipo | Campi necessari | Forma |
| --- | --- | --- |
| `box` | `size: [x,y,z]` | Scatola piena. Le dimensioni indicano gli ingombri totali. |
| `cylinder` | `radius`, `height` | Cilindro pieno con basi orizzontali. |
| `ring` | `radius`, `innerRadius`, `height` | Cilindro cavo con pareti interna ed esterna e facce anulari. |
| `sphere` | `radius` | Sfera con un vertice per polo. |
| `sweep` | `points`, `radius` | Tubo circolare lungo una spezzata. |
| `mesh` | `positions`, `indices` | Triangoli definiti esplicitamente. |

Per scatola, cilindro e ghiera usa `round` per il raggio di raccordo. Con zero o campo omesso gli spigoli sono netti. Scegli un valore inferiore a metà del lato più piccolo della scatola. Per i cilindri resta sotto il raggio e sotto metà altezza. Per una ghiera resta anche sotto metà della differenza dei raggi. Il parametro `bevelSegments` accetta da 1 a 16, con valore iniziale 3.

Per le superfici circolari `segments` accetta un intero da 3 a 256. Il valore iniziale è 32 per cilindri, ghiere e sfere, 12 per i tubi. Le lunghezze e i raggi positivi ammessi sono compresi tra 0,00000001 e 1.000.000 m.

## Un condotto di ritorno

```json
{"type":"sweep","points":[[0,0.32,0],[0.4,0.28,0.1],[0.48,0,-0.04],[0.36,-0.22,0.12],[-0.34,-0.24,0],[-0.46,0.06,-0.18],[-0.3,0.28,0.1]],"closed":true,"radius":0.042,"segments":16}
```

Qui le sette sezioni formano un ciclo con 112 vertici e 224 triangoli. La sezione si orienta lungo la bisettrice dei segmenti adiacenti. Una rotazione minima trasporta gli assi della sezione. Su un ciclo tridimensionale lo scarto di rotazione al ritorno viene distribuito lungo l’intera lunghezza. L’ultimo tratto usa direttamente i vertici della prima sezione.

- Fornisci da 2 a 4.096 punti `[x,y,z]` per un percorso aperto. Le due estremità hanno tappi piani, con normali separate.
- Per chiudere il ciclo usa `closed: true` e almeno tre punti distinti. Puoi ripetere una volta il punto iniziale in coda. La ripetizione rientra nel limite di 4.096.
- Lascia almeno 0,00000001 m tra punti consecutivi. Evita inversioni immediate. Se compare `folded sweep`, riduci il raggio o disegna curve più ampie. Per una curva sinuosa genera prima i punti lungo l’arco. Il motore conserva le posizioni fornite.
- Il controllo della faccia rileva pieghe locali. Segmenti distanti della stessa traiettoria possono ancora intersecarsi. Verifica gli ingombri separatamente.

## Triangoli propri

```json
{"type":"mesh","positions":[0,0,0,1,0,0,0,1,0],"indices":[0,1,2]}
```

Usa liste piatte. Ogni terna di coordinate è un vertice e ogni terna di indici a partire da zero è un triangolo in senso antiorario visto dall’esterno. Il triangolo dell’esempio guarda verso +Z. Con `normals` fornisci una terna non nulla per vertice. Le normali vengono ridotte a lunghezza unitaria. Se ometti il campo il motore combina le normali delle facce adiacenti pesandole per area. Per uno spigolo netto duplica i vertici lungo il bordo. Evita vertici isolati, orientamenti opposti sullo stesso vertice e triangoli degeneri.

## Verifica numerica

Da Node nella cartella del motore usa il modulo ESM.

```js
import {makeMesh, run, example} from './engine/studio11/geometry.js'
const report = run(example)
const {positions, indices, normals} = makeMesh(example)
```

`run` restituisce `type`, `vertices`, `triangles`, `bounds.min`, `bounds.max` e `area` in metri quadrati. Le misure descrivono i triangoli prima delle trasformazioni delle istanze. Le coordinate dei punti forniti sono limitate a ±1.000.000 m. Per singola geometria sono ammessi fino a 65.536 vertici e 131.072 triangoli, compresi tappi e vertici duplicati. Se superi il limite riduci il numero di punti o di segmenti.

Per ripetere le verifiche di orientamento, volume, chiusura e continuità del percorso, esegui `node tests/studio11/test-geometry.js`.
