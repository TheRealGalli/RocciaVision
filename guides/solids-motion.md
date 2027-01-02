# Solidi in movimento

Le tracce di una scena `roccia.solids/1` descrivono valori assoluti nel tempo. Puoi passare direttamente al fotogramma desiderato e ottenere la stessa posa anche dopo una ricerca all’indietro.

## Un giro e un cambio di luce

```json
{
  "duration": 2,
  "fps": 30,
  "objects": [
    {"id": "piastra", "shape": "box", "size": [2, 0.3, 1], "round": 0.08}
  ],
  "tracks": [
    {"path": "objects.piastra.rotation", "keys": [[0,[0,0,0]], [2,[0,360,0]]]},
    {"path": "camera.eye", "ease": "smooth", "keys": [[0,[3,2,5]], [2,[1,1,4]]]},
    {"path": "lights.0.color", "keys": [[0,"#ff9944"], [2,"#8acfff"]]},
    {"path": "exposure", "ease": "hold", "keys": [[0,0], [1,0.5], [1.5,0]]}
  ]
}
```

Ogni chiave contiene `[secondi, valore]`. L’istante zero apre la scena. A 30 fps il fotogramma 15 si campiona a 0,5 s. Una ripresa di 2 s contiene 60 fotogrammi, da 0 a 59. Per un ciclo continuo puoi usare 2 s come chiave di chiusura senza duplicare l’inizio.

- `linear` è il valore predefinito. Ogni intervallo mantiene una velocità costante per componente.
- `smooth` interpola con la curva cubica `u²(3−2u)`, dove `u` è la frazione di tempo trascorsa nel tratto. Rallenta fino a fermarsi a ogni chiave. Sceglila per un avvicinamento della camera. Per un albero che deve girare senza pause, usa `linear`.
- `hold` tiene il valore fino alla chiave successiva. Al suo istante esatto entra il nuovo valore.

Una chiave sola rende costante quel canale. Prima della prima chiave e dopo l’ultima rimane il valore più vicino. I colori sono stringhe sRGB `#rrggbb`. L’interpolazione avviene in luce lineare e il risultato torna a 8 bit per canale. Fra nero e bianco a metà ottieni `#bcbcbc`.

## Percorsi

| Destinazione | Valori ammessi |
| --- | --- |
| Scena | `ambient`, `exposure` |
| `camera.` | `eye`, `target`, `fov`, `focus`, `aperture` |
| `objects.ID.` | `center`, `rotation`, `size` |
| `materials.ID.` | `color`, `roughness`, `metalness`, `emission` |
| `lights.INDICE.` | `position`, `power`, `color`, `radius` |

Usa l’identificativo dell’oggetto o del materiale e l’indice della luce a partire da zero. Tutti gli oggetti che condividono un materiale seguono la stessa traccia di quel materiale. Ogni vettore ha tre componenti. `size` indica le dimensioni totali. Le rotazioni seguono gli angoli Euler in gradi, in ordine X, Y, Z. Da 350° a 370° ottieni un avanzamento di 20°. Da 350° a 10° ottieni un ritorno di 340°. Per più giri accumula gli angoli.

## Tagli a frequenza frazionaria

Per una chiave `hold` che scatta al centro del fotogramma N usa `N / fps`, con indice da zero e la stessa frequenza della scena. Per esempio a `24000 / 1001` fps il centro del fotogramma 9 in JavaScript è `9 / (24000 / 1001)`, cioè `0.37537499999999996`. Arrotondare la chiave a `0.375375` la sposta appena oltre il centro. Con più campioni temporali una parte dell’esposizione può precedere il taglio. Usa `detail` per leggere gli istanti effettivi.

## Campionamento

Dal codice chiama `normalizeScene(raw)` una sola volta da `engine/solids/schema.js`. Passa la scena normalizzata a `sceneAt(scene, seconds)` da `engine/solids/motion.js`. I secondi devono essere finiti. Il campionatore limita il tempo all’intervallo della scena, conserva le tracce e condivide le parti immutabili che rimangono ferme.

Sono consentite fino a 4.096 tracce e 65.536 chiavi totali. Ogni percorso compare una volta sola. Ogni traccia contiene da 1 a 18.001 chiavi con tempi strettamente crescenti fra zero e durata, estremi inclusi. Valgono gli stessi limiti numerici e geometrici della posa statica.

Verifica la camera prima dell’esportazione. Il motore controlla la posa congiunta di `eye` e `target` ai loro tempi chiave e in ogni istante richiesto. L’esportazione del modello RVP richiede la posa degli oggetti e ignora l’orientamento della camera. Nel confronto con `cameraMode` uguale a `match` si usa la camera di A anche se quella di B è invalida in quell’istante. In tal caso la risposta segnala `b.invalidCamera`. Se i due punti si incrociano o la direzione di vista diventa parallela a `up` fra le chiavi, il campionamento di quell’istante segnala un errore. Aggiungi una chiave laterale per aggirare il punto critico. Le tracce descrivono il movimento scelto e non risolvono urti o vincoli meccanici.
