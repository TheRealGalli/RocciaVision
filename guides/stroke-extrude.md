# Dal profilo al volume di particelle

Con `extrude` puoi alzare una torre da una pianta, dare profondità a un'insegna oppure far convergere le linee di un oggetto verso una punta. Il tratto genera direttamente una nuvola di particelle sugli spigoli e sui profili trasversali. Le facce restano vuote. La prospettiva dipende dalla camera.

## Una torre in un solo tratto

Passa questo shot a `vision_preview` o a `particle_video`. La base è un quadrato nel piano XZ. Salendo di 430 unità il profilo ruota di 100 gradi e si restringe. Per osservare la torsione conviene riprenderla leggermente dall'alto.

```json
{
  "source": {
    "strokes": [{
      "points": [[-100,-215,-100],[100,-215,-100],[100,-215,100],[-100,-215,100]],
      "closed": true,
      "part": 7,
      "width": 1.75,
      "color": "#c8ddff",
      "extrude": {"by":[0,430,0],"sections":16,"scale":0.55,"twist":100}
    }]
  },
  "count": 32768,
  "camera": "locked",
  "motion": {"turn":24,"tilt":10},
  "set": {"motion":[{"name":"torre","firstPart":7,"pivot":[0,-215,0],"rotate":[0,"8*kick",0]}]}
}
```

Per controllare la rotazione dell'intera torre passa i tempi degli accenti in `video.music.timing.hits.kick`. Il perno è il centro della base. Torsione e rastremazione definiscono la forma di riposo.

## Controlli di extrude

| Campo | Valori e comportamento |
| --- | --- |
| `by` | Vettore XYZ obbligatorio e non nullo. Indica lo spostamento dal primo all'ultimo profilo. |
| `sections` | Da 2 a 64, inclusi il profilo originale e quello finale. Il valore iniziale è 2. |
| `ribs` | Omettilo per collegare gli spigoli della spezzata o i nodi delle Bézier. Un'ellisse ottiene otto raccordi. Imposta un intero da 0 a 512 per distribuire i raccordi a distanza uniforme sul profilo iniziale. Zero lascia solo le sezioni. Su un profilo aperto un solo raccordo parte da metà percorso, da due in poi includono gli estremi. |
| `scale` | Scala finale uniforme da 0 a 16. Parte da 1 e varia linearmente. Zero riunisce i raccordi in una punta. |
| `twist` | Rotazione finale da −1440 a 1440 gradi, inizialmente zero. L'asse segue `by` e attraversa il centro della scatola che racchiude il profilo originale. Il verso positivo segue la mano destra. |

Se vuoi che i quattro angoli di un rettangolo siano collegati, ometti `ribs`. Quattro raccordi equidistanti seguono il perimetro e possono cadere sui lati. Con la torsione, il motore divide i raccordi in tratti di al massimo 7,5 gradi e li fa coincidere con le sezioni visibili.

## Costi e riuso

Tutte le sezioni e i raccordi condividono `part`, colore e spessore. `repeat` sposta l'intera costruzione usando la stessa tabella di segmenti. In `source.held` il profilo è relativo al polso e il motore assegna la parte. Il vettore `by` resta uno spostamento.

Il numero di particelle rimane quello indicato in `count`. Più linee dividono lo stesso numero di punti. Se le linee appaiono rade, riduci `sections` o `ribs` prima di aumentare il conteggio. Le coordinate devono restare entro ±900 con copie e spessore inclusi. Il limite complessivo è di 65.536 segmenti prima delle copie. La verifica preventiva conta anche i segmenti che si riducono a un punto.

Per conservare il disegno usa `particles` con `name`, poi `particle_catalog` per ispezionare le parti e `material:"line"` per riaprire il file. Una porzione iniziale del file mantiene gli stessi campioni a parità di ricetta. Se cambi torsione o rastremazione, cambia la distribuzione lungo le linee. Per ruotare l'oggetto rigidamente usa il suo perno come nell'esempio.
