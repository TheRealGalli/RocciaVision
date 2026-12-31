# Disegnare una formula o un segnale musicale

Con `source.trace` il motore prepara una curva di particelle e ne illumina progressivamente la punta. Il tratto può scorrere da sinistra a destra oppure girare in senso orario dalle ore dodici. Ogni punto resta nello spazio del soggetto quando cambia la camera. Puoi usare fino a tre curve come soggetto e due livelli aggiuntivi nello stesso shot.

## Forma matematica

Passa questa ricetta a `vision_preview` nel campo `recipe`. La formula è un disegno normalizzato. Non genera audio e non rappresenta una misura del brano.

```json
{
  "direction":"cinema",
  "video":{"size":[360,450],"duration":3,"fps":24,"hold":0},
  "shots":[{
    "source":{"trace":{"formula":"sin(tau*8*u)*sin(pi*u)^2","span":790,"amplitude":158,"width":2,"color":"#ff5432"}},
    "count":32768
  }]
}
```

- `u` va da 0 a 1. Usa la grammatica matematica di Vision. La curva resta continua anche tra campioni, quindi separa in tratti distinti eventuali discontinuità. `samples` ammette 8–4096 valori, 512 iniziali. Scegli una densità adatta alla frequenza più alta.
- Senza durata la punta usa `p` dell'inquadratura, compreso il suo `cue`. Per proseguire attraverso più camere usa gli stessi `from` e `duration` in secondi video.
- Per il solco usa `radius` al posto di `span`. Il raggio è `radius + amplitude × valore`. Deve restare positivo anche tenendo conto dello spessore. Con estremi diversi resta un salto tra l'inizio e la fine del giro.
- `at` centra il disegno su una posizione XYZ, `width` regola lo spessore e `axis` accetta un colore o `false`. Le parti sono `axes` (0) e `curve` (1). Usa `firstPart:1` per deformare solo la curva. Per riusare il file RVP conserva lo `shot` con `set.pen`.

## Dati temporali di una traccia

Questa ricetta minima verifica l'allineamento con dati numerici di prova. Per un brano reale usa la mappa `timing` di una revisione scelta, ottenuta con `song`. Sostituisci `bass` con un canale presente in `timing.signals`.

```json
{
  "direction":"cinema",
  "video":{"size":[320,400],"duration":3,"fps":24,"hold":0,
    "music":{"start":1,"timing":{"signals":{"bass":{"fps":2,"values":[0,0,0.2,0.6,1,0,0.4,0.6,0.3]}}}}},
  "shots":[{
    "source":{"trace":{"signal":"bass","from":0.25,"duration":1.75,"radius":180,"amplitude":50}},
    "count":16384
  }]
}
```

La punta parte a 0,25 s del video e legge il segnale da 1,25 s del brano. Si ferma a 2 s del video. L'interpolazione è lineare tra i campioni della tabella, con i valori originali conservati ai nodi. Su un cerchio il motore suddivide gli intervalli lunghi per seguire la circonferenza. Se la tabella rappresenta energia o inviluppo, chiamala così nel video. La forma d'onda del file audio è una grandezza diversa.

Il canale richiede `particle_video` o la sua anteprima con `video.music.timing`. Il motore segnala curve mancanti, finestre oltre i dati e segmenti sopra 4094 intervalli. Per finestre lunghe seleziona un passaggio significativo. Il tracciato si costruisce alla compilazione. Quando cambia la versione musicale, ricompila la ricetta per aggiornare i punti.
