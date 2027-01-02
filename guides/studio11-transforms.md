# Vision 1.1 · assemblare e muovere i componenti

Per montare una leva su una base e far scorrere un perno, collega i pezzi con `parent`. Muovendo la base si spostano anche leva e perno. Ogni istanza conserva il proprio ID, anche se usa la stessa geometria di un altro pezzo.

## Prova locale

Passa questo oggetto a `run(input)` in `engine/studio11/transforms.js`. Il modulo esporta lo stesso esempio come `example`. È una prova di posizione che richiede soltanto gli identificatori di geometrie e materiali. Per disegnare la scena definisci anche le geometrie e i materiali corrispondenti.

```json
{
  "time": 1.5,
  "instances": [
    {
      "id": "base", "mesh": "rail", "material": "iron",
      "motion": {"start": 0, "end": 1, "offset": [0,-0.2,0], "spin": [0,30,0]}
    },
    {
      "id": "lever", "parent": "base", "mesh": "arm", "material": "brass",
      "position": [0.1,0,0],
      "joint": {"type": "hinge", "axis": [0,0,1], "pivot": [-0.1,0,0], "start": 1, "end": 2, "from": 0, "to": 90}
    },
    {
      "id": "tip", "parent": "lever", "mesh": "pin", "material": "iron",
      "position": [0.1,0,0],
      "joint": {"type": "slide", "axis": [1,0,0], "start": 1, "end": 2, "from": 0, "to": 0.1}
    }
  ]
}
```

A 1 s la base è montata. A 1,5 s la leva è a 45° e il perno ha percorso 5 cm lungo il suo asse locale. Il centro del perno è circa a `[0.176777,0.176777,0]` m. A 2 s è a `[0,0.3,0]` m. Puoi controllare direttamente un istante senza calcolare i precedenti.

## Coordinate e ordine

`poses(instances,time)` produce un elemento `{id,mesh,material,matrix}` per istanza, nello stesso ordine della richiesta. Il genitore può comparire dopo i figli. La matrice mondo è una lista di 16 numeri, colonna per colonna. Le coordinate del centro locale si leggono agli indici 12, 13 e 14. `run` riporta `time`, il totale `count`, le prime 16 `poses` e il numero `omitted` delle successive.

- Assi destrorsi con Y verso l'alto, metri, secondi e gradi. `position` e `rotation` valgono inizialmente `[0,0,0]`, `scale` vale `[1,1,1]`. Le rotazioni si applicano in ordine X, Y, Z. Una scala negativa specchia il componente e i suoi figli.
- `motion` descrive il montaggio. `offset` sposta il pezzo nel riferimento del genitore. `spin` facoltativo aggiunge una rotazione locale prima della rotazione fissa. Fino a `start` entrambi hanno il valore iniziale. Arrivano a zero a `end` con velocità nulla ai due estremi, secondo la curva cubica smoothstep.
- `joint` descrive un movimento imposto tra `from` e `to`, lineare fra `start` ed `end` e fermo fuori dall'intervallo. `hinge` ruota in gradi attorno alla retta che passa per `pivot` locale, di default l'origine. `slide` trasla in metri. Entrambi richiedono `axis`, che viene normalizzato. Lo snodo agisce dopo la scala del pezzo e prima della rotazione locale. Una scala non uniforme sul genitore deforma anche le traiettorie dei figli.
- Per un punto locale l'ordine è scala, snodo, rotazione di montaggio, rotazione fissa, traslazione con offset, trasformazione del genitore. Per calcolare forze, limiti fisici o collisioni serve una verifica separata.

## Limiti

Massimo 16 384 istanze. Gli ID sono univoci per istanza, iniziano con una lettera ASCII e ammettono lettere, cifre, trattini e trattini bassi fino a 64 caratteri. I nomi riservati del prototipo sono esclusi. Genitori assenti, cicli, chiavi sconosciute e numeri non finiti causano un errore.

`start` ed `end` devono soddisfare `0 ≤ start < end ≤ 10⁹`. I numeri in ingresso hanno modulo massimo 10⁹. Le scale locali hanno modulo compreso fra 10⁻⁷ e 10⁷. La lunghezza dell'asse di uno snodo deve raggiungere 10⁻¹². Il controllo finale rifiuta matrici con elementi oltre ±10⁹, assi più corti di 10⁻⁹ o determinante relativo in modulo fino a 10⁻¹⁰.
