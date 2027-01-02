# Studio 1.1 · portare una nuvola RVP nella scena

Usa `readPoints` per aggiungere alla scena le particelle luminose di un modello già presente nel progetto Vision. Il file originale resta intatto. Il livello contiene la posizione tridimensionale, il colore, il raggio e l’intensità di ogni punto. Il compositore usa la profondità delle superfici per nascondere le particelle che si trovano dietro.

## Un modello locale

Questo esempio ESM presuppone che il progetto `officina` contenga `assets/orbita.rvp`. Sostituisci i due nomi con quelli effettivi. Leggi il modello una volta prima del ciclo dei fotogrammi. Passa l’array restituito come `points` a `compose`, insieme alla camera e ai buffer RGB lineare e profondità della stessa inquadratura.

```js
import {readPoints} from './engine/studio11/rvp.js'

const points = readPoints('officina', {
  file: 'assets/orbita.rvp',
  count: 8000, radius: 0.004, intensity: 1.5,
  scale: 0.5, position: [0, 0.25, 0]
})
```

- `count` è il limite dei punti importati, da 1 a 40.000, intero. Se omesso vale 40.000. Per conservare gli ID in ordine, il lettore usa le prime righe del modello fino al limite o alla fine del file. Aumentando il limite gli stessi punti compaiono nelle stesse posizioni. Con file ordinati per parte, alcuni dettagli potrebbero trovarsi oltre il limite.
- `scale` moltiplica le coordinate originali rispetto all’origine del modello, da 0,000001 a 1.000.000. Il valore iniziale è 1. Poi si somma `position`, la traslazione in metri, inizialmente zero. Ogni coordinata deve rimanere tra −1.000.000 e 1.000.000.
- `radius` indica il raggio finale in metri, da 10⁻¹² a 10⁶, inizialmente 0,004. È indipendente da `scale`. `intensity` regola la luce emessa, da 0 a 10⁸, inizialmente 1. I colori provengono dai tre canali RGB di ciascuna riga, arrotondati a 8 bit. Normali, parti, metallo e illuminazione del modello non vengono trasferiti nel livello emissivo.

## Controlli

Il percorso è relativo al progetto e inizia con `assets/`. Sono ammessi al massimo 512 caratteri e 16 componenti, inclusi la cartella iniziale e il nome del file. Usa cartelle e file ordinari senza collegamenti, nomi nascosti o salti di directory. Sono supportati RVP1 e RVP2 nelle modalità raw, exact e compact, con 100–2.000.000 di righe sorgenti. Il limite prima dell’apertura è 96.002.004 byte. Il lettore verifica a blocchi anche le righe escluse e l’integrità dell’intero file. Un errore interrompe l’importazione.

Per ridurre il costo della composizione abbassa prima il numero dei punti e poi il raggio proiettato. Anche con pochi punti, una sorgente molto vicina alla camera può superare il limite di area del compositore.

Prova isolata con `node tests/studio11/test-rvp.js`.
