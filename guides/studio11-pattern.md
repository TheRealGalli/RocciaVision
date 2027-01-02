# Vision 1.1 · Serie di parti e montaggio progressivo

Descrivi una volta una parte e usa `patterns` per disporne più copie in una fila o attorno a un asse. Ogni copia ha una posa indipendente e usa la stessa geometria e lo stesso materiale. L’esempio genera cinque alette e otto viti. Le viti scendono ruotando una alla volta.

```json
{
  "patterns": [
    {
      "id":"fin", "type":"linear", "mesh":"blade", "material":"aluminium", "count":5,
      "position":[-0.2,0,0], "step":[0.1,0,0],
      "motion":{"start":0,"end":0.3,"offset":[0,0.2,0],"stagger":0.07}
    },
    {
      "id":"bolt", "type":"ring", "mesh":"screw", "material":"brass", "count":8,
      "axis":"y", "radius":0.36, "orient":true,
      "motion":{"start":0.6,"end":1,"offset":[0,0.12,0],"spin":[0,360,0],"stagger":0.05}
    }
  ]
}
```

Per una prova in memoria chiama `run(example)` da `engine/studio11/pattern.js`. Ricevi il totale, il tempo finale del montaggio in secondi, le prime 16 istanze al massimo e il numero omesso. Qui il montaggio termina a 1,35 s. Per un render aggiungi `patterns` alla scena e definisci i riferimenti in `meshes` e `materials`.

## Posizioni e angoli

Le coordinate sono in metri e gli angoli in gradi, nel sistema locale del `parent` facoltativo. `rotation` applica le rotazioni X, Y, Z in ordine. `scale` è un vettore XYZ positivo. In assenza di valori si usano posizione e rotazione nulle e scala unitaria.

- `linear` parte da `position` e aggiunge `step` a ogni copia. Con più copie usa uno spostamento diverso da zero.
- `ring` ha centro in `position`, raggio `radius` positivo e asse `axis` tra `x`, `y` e `z`. L’asse predefinito è Y. Si parte da +X, oppure da +Y per l’asse X. Il verso positivo segue la mano destra. Attorno a Y un quarto di giro porta da +X a −Z.
- `startAngle` parte da zero. Con `sweep` di 360° o −360° il cerchio si chiude senza ripetere il primo punto. Con un arco più breve e almeno due copie si includono entrambi gli estremi. Per un semicerchio inverso usa `"sweep":-180`. Con `orient:true` la parte ruota insieme al raggio, altrimenti mantiene la rotazione iniziale.

## Tempo e limiti

`motion.start` e `motion.end` delimitano il movimento della prima copia. Ogni copia successiva aggiunge `stagger` secondi a entrambi i tempi. Il valore predefinito è zero. `offset` sposta la parte all’inizio lungo gli assi del genitore e `spin` aggiunge una rotazione locale iniziale. Entrambi si annullano progressivamente entro la fine. La traiettoria è prescritta e richiede una verifica separata delle collisioni.

Per usare le pose direttamente in Node, con una scena già definita, espandi una volta e valuta ogni istante sulla stessa lista.

```js
import {expand} from './engine/studio11/pattern.js'
import {poses} from './engine/studio11/transforms.js'
const parts = expand(scene.patterns, 16384 - scene.instances.length)
const all = scene.instances.concat(parts)
const frame = poses(all, 0.8)
```

Il limite è 16.384 istanze totali. Ogni serie ha un ID unico che inizia con una lettera ASCII, seguito da lettere, cifre, trattini o underscore. Riserva spazio per il suffisso numerico nel limite di 64 caratteri. Gli ID generati, per esempio `bolt_1`, devono essere distinti dagli altri ID della scena. `poses` controlla duplicati, genitori mancanti e cicli sull’insieme completo.
