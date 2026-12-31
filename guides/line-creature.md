# Medusa di particelle

Per animare una medusa usa `source.creature` come soggetto o in un elemento di `layers`. Questa ricetta è pronta per `vision_preview` nel campo `recipe`. La griglia a 120 BPM detta la cadenza. La cassa rinforza la contrazione. La prova è muta.

```json
{
  "direction": "cinema",
  "video": {
    "size": [360,450],
    "duration": 3,
    "fps": 24,
    "hold": 0,
    "music": {"bpm":120,"timing":{"hits":{"kick":[0,1,2]}}}
  },
  "shots": [{
    "source": {"creature":{
      "kind":"jellyfish","height":660,"tentacles":6,
      "phase":"beat","period":2,"pulse":"kick"
    }},
    "count":32768
  }]
}
```

Per controllare il gesto confronta gli istanti 0, 0,5 e 1,25 secondi. La campana si stringe e risale, i tentacoli seguono a tempi diversi e le tre spirali centrali ruotano con il nucleo. Il volume geometrico della campana resta costante grazie alla scala verticale inversa al quadrato della scala radiale. Le radici dei tentacoli seguono il bordo della campana e i segmenti conservano la lunghezza. Il movimento è stilizzato e analitico. Non simula il flusso del liquido o il contatto fra tentacoli.

## Direzione

- `phase` è un numero o una formula. Il valore iniziale `beat` segue il brano anche dopo uno stacco. `period` indica la durata di una contrazione completa in unità di fase, da 0,5 a 16, di base 2. Il dondolio del corpo occupa due cicli. Con `phase:"4*p"` e `period:2` ottieni un giro completo del movimento nell'inquadratura.
- `pulse` accetta un numero o una formula limitata automaticamente fra 0 e 1. Se presente controlla il 38% della contrazione. Il restante 62% continua l'oscillazione naturale. Puoi usare `bass` o `voice` fornendo le relative curve musicali. Per una posa ferma scegli una fase numerica e ometti `pulse`.
- `height` è la scala nominale, fra 40 e 1200, di base 500. `at` posiziona il centro di costruzione in XYZ. Il default è [0,0,0]. Mantieni i tratti di riposo entro ±900. `color` e `accent` scelgono rispettivamente linee e nucleo con colori esadecimali a sei cifre. `width` regola il tratto base fra 0,05 e 30, di base 0,004 volte l'altezza.
- `tentacles` va da 3 a 10, di base 6. Ogni tentacolo usa fino a cinque giunti e ne mantiene almeno tre. La ricetta rimane entro 32 giunti complessivi. `set.motion` è riservato al rig durante la costruzione. Per dirigere il percorso nello spazio puoi animare `set.x`, `set.y` e `set.z`.

Per salvare un soggetto riutilizzabile passa il singolo shot a `particles` con `name` e `storage:"compact"` o `"exact"`. Conserva lo `shot` restituito insieme al file. I punti descrivono la posa a riposo e lo shot contiene la gerarchia e le formule. In `partsByName` trovi `core` (0), `bell` (1) e i segmenti numerati dalla radice alla punta, ad esempio `arm1_1`. Mantieni lo stesso numero di tentacoli quando riusi la gerarchia. Per ispezionare gli ID usa `particle_catalog` sul file.
