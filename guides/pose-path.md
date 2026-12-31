# Lasciare una scia su una superficie 3D

Un carrello incide una rampa, una punta alza i tratti di una scritta, una fila di lamelle si apre in sequenza. Prepara la forma di partenza e quella di arrivo. Con `posePath` scegli **dove e quando** ogni punto passa dall’una all’altra. Se conosci il percorso, bastano le coordinate. Se la velocità dipende dal terreno, puoi calcolare prima il passaggio con `slopeRide`.

## Provare il solco

Dalla cartella di Vision esegui `node examples/guided-trail.js`. [L’esempio](../examples/guided-trail.js) stampa gli argomenti di `particle_video` senza scrivere un progetto o avviare un render. Per salvare la ricetta scegli il tuo progetto e un nome libero.

La rampa è larga 6 m e lunga 18 m in pianta. Scende di 3,6 m. La seconda superficie abbassa gli stessi punti di 12 cm. Il raggio di 40 cm limita il solco alla fascia percorsa. Dopo 2,5 s il carrello ha raggiunto circa 12,65 m lungo Z e viaggia a 6,90 m/s. La ricetta anima solo il terreno. Per mostrare anche il carrello servono il suo modello e un movimento dedicato.

## Disegnare il percorso

Inserisci questo esempio in `shots[0].set` di [particle_video](particles.md), con `source` e `target` corrispondenti sullo stesso livello.

```json
{
  "paired": true,
  "morph": "p",
  "posePath": {
    "points": [[-100,0,0],[0,0,0],[100,0,0]],
    "at": [0,0.2,0.8],
    "span": 0.2,
    "radius": 20
  }
}
```

Con progresso lineare su 5 s i tre passaggi iniziano a 0, 1 e 4 s. Ogni punto impiega 1 s per completare il gesto. Il primo tratto è tre volte più veloce del secondo.

- `points` contiene da 2 a 128 posizioni XYZ locali del modello a riposo, coordinate entro ±100.000. Due posizioni consecutive devono distare almeno 0,000001 unità.
- `at` dà un valore di `morph` per posizione, in ordine non decrescente a partire da un valore ≥ 0. Senza `at` il motore ripartisce l’intervallo da 0 a `1 - span` in proporzione alla lunghezza dei tratti.
- `span` è la durata del movimento di ogni punto in unità di `morph`, da 0,0001 a 1. L’ultimo arrivo più `span` deve essere ≤ 1.
- `radius` è la distanza massima in 3D, maggiore di 0 e fino a 100.000 unità locali. Se lo ometti partecipa l’intera superficie. Fuori dal raggio il punto mantiene la posa iniziale. Restano attivi eventuali altri movimenti.

All’apertura del modello Vision proietta ogni punto sul segmento più vicino, interpola il tempo lungo il segmento e conserva un numero per punto. A parità di distanza prevale il passaggio precedente. Un incrocio dà quindi un solo gesto per punto. Per ripassare sullo stesso solco usa inquadrature successive. Il progresso locale è `clamp((morph - arrivo) / span, 0, 1)`. Se fai tornare indietro `morph`, il gesto si riavvolge.

Usa `paired:true` con punti nello stesso ordine e con gli stessi identificatori di parte. Funzionano due RVP abbinati, due superfici parametriche compatibili o due pose dello stesso progetto di design. Per tre pose usa tre RVP abbinati da [rig_pair](rig.md), mantieni `set.midPose` e l’eventuale `set.midAt`. La posa intermedia cade nella frazione indicata del gesto **di ciascun punto**. Tieni `wavePath`, `pen` e `face` su livelli separati.

Per rispettare i secondi calcolati scegli `direction:"manual"`, una sola inquadratura con `effect:"still"`, `morph:"p"` e `video.hold:0`. Effetti, curve e sincronizzazione musicale possono cambiare i tempi. Verifica `timeline[].posePaths` per livello. Riporta numero di stazioni, primo e ultimo arrivo, durata locale e fine in unità di `morph`. Con una posa distribuita manca un unico istante globale per `poseKeys`.

## Calcolare la discesa con pochi dati in chat

Nel [profilo compatto](ai.md) invia a `vision_run` le due richieste seguenti nella stessa sessione. Con il profilo completo passa il solo contenuto di `args` a `particle_catalog` e trasferisci i campi `posePath` e `clipDuration` nella ricetta come nell’esempio JavaScript.

```json
{
  "tool":"particle_catalog",
  "args":{"slopeRide":{
    "profile":[[0,1.8],[18,-1.8]],
    "line":[[0,0],[6,-1.3],[12,1.3],[18,0]],
    "speed":4,"duration":2.5,"friction":0.06,"carve":0.025,
    "posePath":{"metresPerUnit":0.02,"origin":[0,0,-450],"count":48,"span":0.2,"radius":20}
  }},
  "pick":["/warnings","/peakSpeed","/clipDuration"]
}
```

Verifica gli avvisi. Sostituisci entrambe le `R` con il valore di `ref` ricevuto. Questa seconda richiesta salva la ricetta nel progetto esistente `studio`. Adatta progetto e nome prima di eseguirla. Le 48 stazioni passano direttamente dalla memoria del server alla ripresa.

```json
{
  "tool":"particle_video",
  "args":{
    "project":"studio","name":"guided-trail","direction":"manual",
    "video":{"size":[720,720],"fps":24,"hold":0},
    "shots":[{
      "source":{"params":{"depth":0},"referenceParams":{"depth":0},
        "parametric":[{"position":["6*v-3","1.8-3.6*u-depth","18*u-9"],"part":1,"color":"#f2b352"}]},
      "target":{"params":{"depth":0.12},"referenceParams":{"depth":0},
        "parametric":[{"position":["6*v-3","1.8-3.6*u-depth","18*u-9"],"part":1,"color":"#f2b352"}]},
      "count":16384,"effect":"still","camera":"locked","motion":{"turn":28,"tilt":48},
      "set":{"paired":true,"morph":"p","spin":0,"dust":0,"twoSided":1}
    }]
  },
  "edits":[
    {"path":"/shots/0/set/posePath","from":"R","at":"/posePath"},
    {"path":"/video/duration","from":"R","at":"/clipDuration"}
  ],
  "path":"/timeline/0/posePaths"
}
```

Controlla anche gli avvisi tramite `vision_get` con il riferimento della seconda risposta e `path:"/warnings"`. In questo esempio è previsto l’avviso di video silenzioso.

La quota e il percorso usano metri. `origin` è la posizione locale dello zero metrico. Per ogni asse vale `locale = origin + metri / metresPerUnit`. Qui 900 unità coprono 18 m. `count` sceglie da 2 a 128 stazioni, di base 32. Per il percorso calcolato serve `0,0001 ≤ span < 1`. La durata della ripresa è `duration / (1 - span)`, qui 3,125 s. Gli ultimi 0,625 s lasciano finire il solco. Un arresto anticipato conserva il suo tempo.

## Salti, curve e frenata

Prova questo argomento di `particle_catalog` per verificare un salto senza salvare alcun file. Usa `slopeRide` da solo.

```json
{"slopeRide":{"profile":[[0,0],[5,1],[10,-4],[20,-4]],"speed":9,"duration":2,"jumps":[[0,6]],"friction":0,"times":[0,1,2]}}
```

Il punto si stacca a circa 0,29 s e atterra a 1,75 s. In `events` cerca `leave`, `land` e `stop`. Per `land`, `air` è il tempo in volo in secondi e `impact` la velocità normale di contatto in m/s. Sono riportati fino a 32 eventi, con totale in `eventCount`.

| Campo | Significato |
|---|---|
| `profile`, `line` | Coppie [avanzamento, quota] e facoltativamente [avanzamento, posizione laterale] in metri. Da 2 a 1.024 stazioni ciascuna con avanzamento strettamente crescente. Senza `line` si procede dritti. |
| `from`, `speed`, `duration` | Avanzamento iniziale, di base la prima stazione del profilo. Velocità iniziale ≥ 0 in m/s e durata positiva entro 600 s. |
| `gravity`, `friction`, `carve` | Gravità positiva in m/s², di base 9,80665. Attrito di scorrimento e perdita in curva, coefficienti ≥ 0 inizialmente a 0,12 e 0,1. |
| `jumps`, `minFlight`, `settle` | Fino a 128 intervalli [inizio, fine] in metri in cui è ammesso il distacco. Volo minimo da 0 a 1 s, di base 0,04 s. Rientro laterale dopo il contatto su una distanza proporzionale alla velocità in avanti e a `settle`, di base 0,12 s. |
| `stop` | Con `{"t":1,"forward":8}` la frenata può iniziare da 1 s per fermarsi alla stazione 8 m. Può solo togliere energia. Controlla `reason` e `warnings` per un arresto anticipato, un bersaglio superato o una durata insufficiente. |
| `times` | Fino a 32 istanti nella durata, di base inizio e fine. In `samples` trovi posizione e velocità in XYZ (laterale, alto, avanti), velocità scalare, accelerazione laterale `side`, stato di volo `air` e frenata `brake` in m/s². `peakSpeed` è il massimo campionato. |
| `fps`, `substeps`, `gradientStep` | Frequenza fisica da 1 a 1.000 Hz e sottopassi richiesti da 1 a 64, interi, di base 120 e 4. Almeno 240 passi/s, fino a 100.000 intervalli e 500.000 passi. `gradientStep` è la distanza positiva in metri per stimare la pendenza. |

**Limiti fisici.** Il calcolo vincola un punto alla guida sul terreno. La quota dipende solo dall’avanzamento. La spline cubica naturale può oltrepassare le quote dei nodi. Oltre le stazioni prosegue sulla tangente e segnala i tratti in `extrapolated`. Lo stacco viene valutato a sottopassi, il volo segue una parabola libera e il contatto viene affinato per bisezione. Per profili stretti confronta due frequenze fisiche. Aumenta `posePath.count` se mancano stazioni per i contatti e gli archi di volo.

La scia segue la distanza dal percorso anche durante il volo. Scegli un raggio compatibile con il distacco o separa i tratti di contatto. La profondità è una scelta della posa finale. Per angoli di rotazione, urti fra corpi o fratture consulta la [simulazione rigida](granular.md).
