# Frattura, caduta e combustione

Usa `set.fracture` su un soggetto di particelle. È il tempo in secondi dall'impatto. Fino a zero la materia resta intatta. La GPU ricava la traiettoria dal punto originale e dal tempo, senza memorizzare una seconda nuvola. Puoi quindi saltare avanti e indietro nella sequenza. Il modello incorporato `portrait` ha controlli propri e non supporta la frattura.

## Impatto sul secondo battito

A 120 BPM con partenza sul primo battito, inserisci questo shot in `particle_video` o in `vision_preview`. Il centro cede a 0,5 secondi, l'onda raggiunge le parti vicine e il bordo esterno resta in piedi. Per ripetere l'impatto alla stessa posizione del brano attraverso più inquadrature, usa il tempo assoluto del video `T` e conserva sorgente e parametri.

```json
{
  "source":{"strokes":[
    {"part":1,"points":[[-200,-165],[200,-165],[200,165],[-200,165]],"closed":true,"width":3},
    {"part":2,"points":[[-200,-165],[200,-165]],"repeat":{"count":21,"step":[0,16.5]},"width":1.75},
    {"part":2,"points":[[-200,165],[-200,-165]],"repeat":{"count":26,"step":[16,0]},"width":1.75}
  ]},
  "count":65536,
  "camera":"locked",
  "set":{"fracture":"T-0.5","breakRadius":170,"breakCell":38,"breakImpulse":320,
    "breakFloor":-265,"firstPart":2,"lastPart":2,"spin":0,"dust":0}
}
```

Per un orologio locale usa `t-0.5`. Per attaccare sul battito 4 della griglia a 120 BPM, con battiti numerati da zero, usa `(beat-4)*0.5`. Per un impulso musicale che lascia detriti, prendi l'istante del colpo dalla partitura e sottrailo a `T`. Un valore che torna a zero, ad esempio `kick`, ricompone volutamente la materia.

## Controlli

| Parametro | Iniziale | Effetto |
| --- | --- | --- |
| `fracture` | 0 | Secondi trascorsi dal colpo. |
| `breakX`, `breakY`, `breakZ` | 0 | Centro dell'impatto nello spazio di riposo, da −10000 a 10000. |
| `breakRadius` | 1200 | Raggio massimo, da 0,001 a 10000. |
| `breakCell` | 0 | Con zero si separano i punti. Da 0,001 a 2000 si muovono insieme i punti della stessa cella cubica. |
| `breakImpulse` | 320 | Velocità di lancio, da 0 a 10000 unità al secondo. A zero rimane la caduta per gravità. |
| `breakGravity` | 980 | Accelerazione verso −Y, da 1 a 100000 unità al secondo quadrato. |
| `breakFloor` | −360 | Altezza del piano locale di arresto, da −10000 a 10000. I punti sotto il piano restano esclusi. |
| `burn` | 0 | Da 0 a 1. Rallenta il fronte da 2400 a circa 180 unità al secondo, colora il fronte, solleva le braci e scurisce la cenere. |

Per disegnare un foro piccolo, imposta `breakCell:0` e usa un raggio contenuto. Per una parete che brucia dal basso, prova `burn:1`, `breakY:-160`, `breakCell:0` e `breakRadius:520`. Lascia almeno tre secondi dopo l'innesco. Per far cedere pezzi senza esplosione, scegli `breakImpulse:0` e una cella di dimensioni simili ai dettagli da conservare.

## Limiti fisici

La traiettoria è balistica con un rimbalzo anelastico e arresto sul piano. I blocchi ruotano intorno all'asse verticale e usano il fondo della cella per il contatto. Una cella parzialmente riempita può lasciare un piccolo vuoto sotto il disegno. La selezione per raggio comprende le celle toccate dalla sfera. Le maschere `firstPart` e `lastPart` si applicano prima della rottura.

La simulazione usa coordinate locali di riposo. Posizione, scala, deformazioni e animazioni del soggetto continuano a influire sui detriti. Per un appoggio affidabile mantieni fermi geometria e parametri durante la caduta, con terreno allineato al piano locale. Puoi muovere la camera liberamente. Cambiare i parametri a metà volo ricalcola l'intera traiettoria. La combustione è stilizzata. Non si simulano collisioni tra frammenti, accumulo, fluidi o propagazione termica tra oggetti.
