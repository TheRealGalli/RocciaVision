# Vision 1.1 · Controlla l’inquadratura

Prima di esportare, controlla quali parti rischiano di uscire dai margini o diventare più sottili di un pixel. Su un film ripeti la prova per le pose di interesse, in particolare durante le carrellate. Il controllo esamina una posa per chiamata e lascia invariata la scena.

## Prova in memoria

Importa `run` da `engine/studio11/inspect.js` e passa questo oggetto. Lo stesso esempio è esportato come `example`.

```json
{
  "width": 800,
  "height": 600,
  "camera": {"eye":[0,0,3],"target":[0,0,0],"up":[0,1,0],"fov":60},
  "boxes": [
    {"id":"body","min":[-0.5,-0.4,-0.2],"max":[0.5,0.4,0.2]},
    {"id":"wire","min":[-0.001,-0.6,0],"max":[0.001,0.6,0.01]},
    {"id":"right","min":[2,-0.25,0],"max":[3,0.25,0.1]}
  ]
}
```

La cassa `body` rientra nel quadro. Il filo `wire` misura circa 0,35 pixel in larghezza. Verifica uno scatto di dettaglio o aumenta la risoluzione. La parte `right` oltrepassa il margine destro. Arretra la camera oppure aumenta `fov` se vuoi includerla tutta.

Ogni scatola è definita da minimo e massimo sugli assi locali in metri. Puoi fornire una `matrix` affine di 16 numeri per colonne, con la traslazione agli indici 12, 13 e 14. Se la ometti, le coordinate sono già nel mondo. La camera usa un campo verticale in gradi.

## Dalla scena

Con la geometria pronta chiama `inspect({width,height,camera,draws})`. Passa le stesse istanze del rasterizzatore. Ogni elemento richiede `id`, `matrix`, `mesh` e `material` già risolti. Se più istanze riusano lo stesso oggetto mesh, il motore calcola l’ingombro locale una sola volta nella chiamata. Le trasformazioni, incluse riflessioni e deformazioni affini, si applicano ai suoi otto vertici. Una nuova chiamata rilegge la geometria, anche se hai modificato la mesh in memoria.

## Come leggere la risposta

`totals.draws` conta le parti. `totals.meshes` conta le mesh distinte ed è zero nella prova con scatole. Ogni parte rientra in una delle quattro classi seguenti.

- `inside` indica un ingombro proiettato entro i bordi.
- `partial` indica che un margine viene superato.
- `outside` indica che il rettangolo proiettato è interamente fuori dal quadro.
- `behindNear` indica che la parte è interamente prima del piano di taglio a 0,01 metri, inclusa la zona dietro la camera.

Gli avvisi aggiuntivi possono sovrapporsi a queste classi. `nearClip` segnala che l’ingombro attraversa il piano di taglio. `tiny` segnala un ingombro che interseca il quadro e ha almeno un lato inferiore a un pixel nella proiezione.

`warnings` elenca le prime 32 parti con avvisi nell’ordine di ingresso. Ogni voce contiene `id`, `flags` e `boundsPx`, nell’ordine sinistra, alto, destra, basso. L’origine è in alto a sinistra. Le coordinate includono anche la porzione esterna al quadro. Per `behindNear` il rettangolo è `null`. `omitted` conta le ulteriori parti con avvisi. I totali coprono tutte le istanze.

La proiezione stima l’ingombro della scatola dopo il taglio vicino. Può includere spazio vuoto o parti coperte da altri oggetti. Verifica nel render l’occlusione, i profili interni e l’effettiva visibilità dei dettagli.

Il limite è di 16.384 istanze per chiamata. L’immagine può avere fino a 4.096 pixel per lato ed entro 9 milioni di pixel totali. Le mesh distinte hanno un massimo complessivo di 2 milioni di vertici e 2 milioni di triangoli, con al massimo 262.144 vertici per mesh. Il costo di disegno di tutte le istanze si verifica separatamente.
