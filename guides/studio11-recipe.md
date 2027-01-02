# Vision Studio 1.1 · Varianti di scena

Per confrontare una finitura o un’inquadratura, parti da una scena JSON e chiedi una variante indicando gli ID. Una richiesta possibile è «Inclina il mozzo di 25 gradi, porta i perni a dieci e avvicina la camera. Fammi vedere la variante prima di salvarla».

```js
import {edit, example} from './engine/studio11/recipe.js'

const variante = edit(example.scene, [
  {id: 'hub', set: {rotation: [25, 0, 0]}},
  {pattern: 'pins', set: {count: 10}},
  {material: 'paint', set: {color: '#ffd580', roughness: 0.24}},
  {camera: true, set: {eye: [0.6, 1.4, 2.4]}}
])
```

`edit(scene, changes)` restituisce una copia indipendente in memoria. `run({scene, changes})` restituisce `{scene, applied}`, dove `applied` conta le operazioni. Il modulo non legge file e non salva revisioni. Per conservare la variante, passala all’archivio dopo l’anteprima.

## Scegli un solo destinatario per operazione

| Selettore | Proprietà ammesse in `set` |
| --- | --- |
| `id` di un’istanza esplicita | `position`, `rotation`, `scale`, `mesh`, `material`, `motion`, `joint` |
| `pattern` di una serie | Le stesse proprietà dell’istanza salvo `joint`, più `count`. Per `linear` usa `step`. Per `ring` usa `radius`, `axis`, `startAngle`, `sweep`, `orient` |
| `material` condiviso | `color` in formato `#rrggbb`, `metalness`, `roughness` e `brushed` da 0 a 1, `emission` da 0 a 100000, `anisotropy` da −1 a 1 e `brushAxis` non nullo |
| `camera: true` | `eye`, `target`, `up`, `fov` verticale da 1 a 175 gradi, per la camera statica |

Usa metri, secondi e gradi. Ogni proprietà viene sostituita per intero, inclusi i vettori XYZ e le strutture `motion` e `joint`. Per cambiare la finitura di un solo pezzo assegna all’istanza un materiale già presente. Cambiare il materiale condiviso modifica tutti i pezzi che lo usano. I perni generati restano descritti dalla serie compatta. L’eventuale traccia animata della camera resta invariata.

## Controlli e limiti

Fornisci una scena valida con `meshes`, `materials` e `instances`. Gli ID iniziano con una lettera ASCII, ammettono lettere, cifre, trattini e trattini bassi e arrivano a 64 caratteri. Chiavi riservate, riferimenti mancanti, proprietà sconosciute nelle operazioni e scritture ripetute sulla stessa proprietà interrompono l’intero gruppo. La verifica della posa iniziale comprende la gerarchia e le serie espanse. La geometria delle mesh, le collisioni e i fotogrammi successivi richiedono controlli separati.

Sono ammesse da 1 a 256 operazioni con 16.384 valori e 65.536 unità UTF-16 di testo in totale. La scena in ingresso ammette 1.000.000 di valori e 8.388.608 unità UTF-16 di testo, chiavi incluse. Profondità massima 48, fino a 16.384 chiavi per oggetto e 16.384 istanze dopo l’espansione. L’archivio ha un proprio limite in byte.

Prova locale con `node tests/studio11/test-recipe.js`.
