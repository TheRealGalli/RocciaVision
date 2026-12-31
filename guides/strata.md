# Strata · risonanza a tre strati

Usa `effect:"strata"` con `particles` o in una inquadratura di `particle_video`. Importa il soggetto con `asset` o crea una geometria con `particles`. Ispeziona le parti con `particle_catalog`. Il mondo `model` divide i campioni in tre gruppi persistenti, senza triplicare la nuvola. La stessa riga RVP conserva il suo gruppo mentre ruoti soggetto o camera. Puoi usare gli altri due mondi per geometrie e modelli aggiuntivi.

## Esempio di inquadratura per particle_video

Sostituisci il percorso con quello ricevuto dal motore. Associa `video.music.timing` alla partitura di `song` o alla mappa ricavata da un audio autorizzato con `music`. Usa `direction:"manual"` per conservare la regia esatta.

```json
{
  "source":"assets/modello.rvp",
  "effect":"strata",
  "camera":"locked",
  "set":{
    "spin":"-28+56*p",
    "wave":0.82,"waveSpeed":1450,"radial":1,
    "inner":0.56,"surface":0.32,"trail":0.84,
    "innerTrack":1,"waveTrack":0,"trailTrack":4,
    "innerShare":0.22,"trailShare":0.17,"lag":0.16,"curl":0.52
  },
  "curves":[{"target":"set.release","keys":[[0,0],[0.25,0.28],[0.6,0.78],[0.95,0],[1,0]]}],
  "bindings":[{"target":"set.trail","signal":"hat","base":0.48,"amp":0.44,"range":[0,1]}]
}
```

## Controlli

- `strata` 0–1 miscela l'onda classica con la risposta a strati. Vale 1 nella ricetta e 0 nei modelli precedenti.
- `inner`, `surface`, `trail` 0–1 dosano il rientro, il rilievo della pelle e la scia lungo la normale. Un guadagno nullo mantiene i punti del gruppo in posizione rispetto a questo effetto.
- `innerShare`, `trailShare` 0–1 ripartiscono i punti. La superficie trattiene il resto. Sopra il totale di 1 le due quote vengono normalizzate. Tienile costanti per conservare le identità.
- `innerTrack`, `waveTrack`, `trailTrack` scelgono rispettivamente il segnale interno, di superficie ed esterno. 0 cassa, 1 basso, 2 armonia, 3 effetti, 4 rullante. I valori iniziali sono 1, 0 e 3. Cassa e rullante richiedono attacchi in `hits`. Basso, armonia ed effetti usano `signals` e, se mancanti, l'energia disponibile. Il solo BPM non produce attacchi.
- `wave` 0–1 dosa l'audio. `waveSpeed` indica le unità locali al secondo. `radial` passa dal fronte diagonale al fronte radiale. `lag` 0–1 aggiunge fino a un secondo di ritardo differenziato per strato, parte e campione. Il ritorno dell'onda segue il fronte di 96 ms.
- `curl` da −1 a 1 piega le traiettorie attorno all'asse verticale locale. `release` 0–1 separa gli strati anche in silenzio. Per ricomporre esattamente il modello azzera `release` e `wave` e disattiva le eventuali altre deformazioni indipendenti.
- `firstPart` e `lastPart` limitano l'effetto agli identificatori inclusi nell'intervallo. I gruppi sono campioni della superficie e simulano spessore lungo le normali. Non richiedono la costruzione di un volume interno fisico.

Per un secondo modello usa `layers[0].set` con `strata:1` e `wave` positivo. Una curva su `layers.1.set.release` agisce su quel modello. Controlla `sheet` a riposo, prima e dopo l'attacco e a fine ritorno. Il test locale `node tests/particles/test-strata.js` richiede WebGPU.
