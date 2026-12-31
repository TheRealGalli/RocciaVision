# Livelli di un disegno a particelle

Con `particles` usa `source.strokeLayers` per costruire un soggetto un livello alla volta. Lo stesso oggetto entra direttamente in uno shot di `particle_video` o in un elemento di `layers`. Tutti i tratti del soggetto condividono una nuvola, una camera e un budget di punti. I livelli occupano posizioni XYZ reali. L'ordine nell'elenco assegna gli ID e lascia la prospettiva alla camera.

## Comporre e controllare

Questa sorgente divide un meccanismo in struttura, raggi e scintille. La cassa solleva il meccanismo, i raggi ruotano a tempo e il dettaglio esterno si dilata sul colpo di charleston. Per vedere gli accenti imposta i tempi in `video.music.timing.hits.kick` e `hat`.

```json
{
  "source":{
    "strokeLayers":[
      {
        "name":"anello", "width":2, "color":"#d2daec",
        "strokes":[{"ellipse":{"center":[0,0,0],"radii":[185,185]}}],
        "motion":{"shift":[0,"18*kick",0]}
      },
      {
        "name":"raggi", "width":1.3, "color":"#8ca5c3",
        "strokes":[
          {"points":[[-180,0,0],[0,0,55],[180,0,0]]},
          {"points":[[0,-180,0],[0,0,55],[0,180,0]]}
        ],
        "motion":{"parent":"anello","pivot":[0,0,0],"rotate":[0,0,"45*beat"]}
      },
      {
        "name":"scintille", "density":2, "color":"#ff5036",
        "strokes":[{"ellipse":{"center":[0,0,60],"radii":[22,22]}}],
        "motion":{"parent":"raggi","pivot":[0,0,60],"scale":"1+.25*hat"}
      }
    ]
  },
  "count":32768
}
```

1. Per valutare la silhouette aggiungi `"solo":["anello"]` dentro `source`. Per studiare insieme struttura e movimento scegli `"solo":["anello","raggi"]`.
2. Per controllare una singola articolazione usa `"solo":["scintille"]`. Le trasformazioni degli antenati restano attive anche quando i loro punti sono esclusi.
3. Rimuovi `solo` per rivedere il soggetto completo. Confronta le varianti con `vision_preview` agli stessi tempi. Per escludere un livello singolo, imposta `visible:false` su quel livello. Almeno un livello deve rimanere visibile. `visible:false` ha priorità su `solo`.

## Parametri

- `name` è unico, da 1 a 64 caratteri. Si possono definire da 1 a 64 livelli. Gli ID iniziano da zero e seguono la posizione nell'elenco anche quando nascondi un altro livello. Per preservare gli ID mantieni l'ordine e usa `visible`. I tratti ereditano l'ID del livello. Ometti `part` sui singoli tratti.
- `strokes` accetta [tratti nativi](particles.md), inclusi curve, ellissi e copie. Restano i limiti di 512 tratti nella ricetta, 4096 copie e 65536 segmenti per nuvola. Il primo giro distribuisce almeno un punto per livello visibile prima delle altre copie.
- `color` in formato `#rrggbb`, `width` tra 0 e 90 e `density` tra 0,01 e 100 sostituiscono i valori dei tratti del livello. Se omessi, mantengono le impostazioni dei tratti. `density` moltiplica il peso di campionamento, anche quando il tratto ha un `weight` esplicito. Due tratti uguali con densità 1 e 4 ricevono circa il 20% e l'80% dei punti. A parità di `count`, nascondere un livello ridistribuisce i punti fra gli altri. Verifica luce e densità sul soggetto completo.
- `motion` usa `pivot`, `rotate` in gradi, `shift`, `scale` e `parent` per nome. Definisci al massimo 32 movimenti. I perni sono in coordinate di riposo comuni. Per una gerarchia usa nomi già presenti nel disegno, in qualsiasi ordine, senza cicli. La compilazione crea `set.motion`. Per fornire a mano `set.motion` elimina i movimenti dai singoli livelli.

## Riuso

`particles` restituisce `partsByName` e `strokeLayers` per il soggetto principale. Il rapporto indica ID, visibilità effettiva, numero di tratti, densità di base, eventuali impostazioni di colore e spessore e movimenti. Con `name` e `storage:"compact"` o `"exact"` conserva anche lo `shot` restituito, che contiene i movimenti compilati. Il file RVP contiene soltanto i punti visibili. Conserva la ricetta iniziale per cambiare livelli o parametri di campionamento in seguito. Tra due pose accoppiate mantieni visibilità, ordine, copie e pesi identici.
