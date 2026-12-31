# Materia · punti, elasticità e volume

## Un campo per molti punti

Ogni riga RVP conserva un punto della forma di riposo. Il campo risolve spostamenti di nodi a 120 passi al secondo. La GPU interpola sui punti la deformazione del reticolo in 3D e trasforma le normali con il cofattore del gradiente locale. Le particelle non si scambiano identità. Per le interazioni fra segmenti usa le [fibre del rig](motion-rig.md).

Usa `particle_catalog` con `kind:"effect"`. L’effetto `elastic` propaga l’impulso di cassa verso l’esterno. Con `vortex` prevale la torsione. I valori dentro `set.elastic` personalizzano il preset. Per una prova controllata specifica l’effetto e scegli `direction:"manual"`.

```json
{
  "project":"studio",
  "recipe":{
    "direction":"manual",
    "video":{"size":[480,600],"duration":3,"fps":24,"hold":0,
      "music":{"timing":{"hits":{"kick":[[0.6,1],[1.45,0.8]]}}}},
    "shots":[{
      "source":"assets/corona.rvp","count":65536,
      "camera":"locked","motion":{"distance":1760,"turn":21,"tilt":13},
      "material":"silver","effect":"elastic",
      "set":{"elastic":{"clock":"film","twist":680,"pressure":1250,"push":[450,30,0]}}
    }]
  },
  "side":360,
  "times":[0.52,0.68,0.77,0.96,1.52,2.44]
}
```

Questo ingresso per `vision_preview` presuppone che la corona sia nel progetto. La mappa dei due colpi serve a controllare la risposta in silenzio. Per il brano usa la sua mappa versionata e il mix. Il comando [visual_score](visual-score.md) può usare uno `shot` così preparato.

| Campo | Uso |
|---|---|
| `grid`, `span`, `center` | Lato da 4 a 15 nodi, estensione da 100 a 3600 unità e centro XYZ. Valori iniziali 9, 1050 e [0,0,0]. Un modello normalizzato ha il lato maggiore di 900 unità. |
| `origin`, `radius` | Punto d’urto e raggio gaussiano. Il raggio predefinito vale 0,27 volte il lato. |
| `mass`, `speed`, `frequency`, `damping` | Massa relativa per nodo, propagazione in unità al secondo, ritorno alla posa in Hz e attenuazione in secondi inversi. Valori iniziali 1, fino a 680, 1,4 e 3. |
| `pressure`, `twist`, `push` | Impulso radiale, torsione intorno a Z e vettore XYZ. Valori da −4000 a 4000, divisi per la massa. Con massa unitaria sono incrementi di velocità in unità al secondo. |
| `gravity`, `pin` | Accelerazione XYZ e vincolo di bordo fra `none`, `rim`, `left`, `right`, `top`, `bottom`, `front`, `back`. |
| `volume` | Da 0 a 1. Due passate sui vincoli di divergenza della velocità riducono la compressione locale. L’effetto `vortex` usa 0,96. |
| `hit`, `impulses` | Traccia di eventi, inizialmente `kick`, più un massimo di 512 coppie [secondi, ampiezza] con ampiezza fra −4 e 4. Per gli impulsi manuali senza cassa indica una traccia assente. |
| `clock` | `shot` riavvia la simulazione all’inizio della scena. `film` parte dall’inizio del video. A parità di parametri la risposta continua tra inquadrature. Le tracce musicali tengono già conto di `music.start`. |

La forza fra vicini dipende dalla differenza fra gli spostamenti e dal quadrato del rapporto fra velocità e passo spaziale. L’integratore rifiuta combinazioni instabili. Riduci `speed` oppure aumenta `span` se il reticolo è troppo fitto. Il campo si estende oltre i bordi replicando lo spostamento dei nodi estremi. Per un contatto esatto limita gli effetti alle parti libere con `set.firstPart` e `set.lastPart`. La deformazione segue la posa dei giunti e può spostare un’ancora se includi la parte vincolata.

Il modello è elastico lineare. La correzione di volume è approssimata e non simula acqua a superficie libera, urti fra tutti i punti o autointersezioni. Usa la timeline offline. I salti a un tempo lontano possono richiedere di ricalcolare i passi mancanti. Il motore conserva al massimo 12 istantanee per campo e 6 campi recenti.

`fieldBytes` è lo spazio riservato sulla GPU per gli spostamenti ai due estremi dell’otturatore. Un solo strato 9³ in una presa usa 23.360 byte. Il rapporto `elastic` mostra il massimo spostamento dei nodi e, al centro di ogni cella, il minimo e massimo determinante locale e l’errore medio assoluto rispetto al volume di riposo. Se `minJacobian` arriva a zero o diventa negativo riduci l’impulso e controlla la sagoma. Anche con valori positivi occorre controllare le immagini fra i campioni.

## Quando la voce tiene una nota

Con `effect:"breath"` la curva vocale produce una spinta continua. Quando il livello scende il corpo prosegue per inerzia e torna verso la forma di riposo. Il preset richiede la curva `music.timing.signals.voice` con `fps` e `values`. In assenza della curva la regia avvisa il modello. Il solo file audio non fornisce questo controllo.

Per usare una curva diversa o sovrapporre impulsi, scegli `effect:"elastic"` o `effect:"vortex"`. In questo esempio la voce alimenta la deformazione, con una torsione più netta sugli attacchi del rullante.

```json
{
  "source":"assets/corona.rvp",
  "effect":"elastic",
  "set":{"elastic":{
    "drive":{"signal":"voice","gain":4},
    "hit":"snare","pressure":550,"twist":310,
    "damping":5,"clock":"film"
  }}
}
```

- `drive.signal` seleziona una curva esistente, per esempio `voice`, `bass` o `energy`. Il motore limita i livelli a 0–1 e integra la curva lineare a tratti su ogni passo di simulazione. Dopo la durata dei campioni la spinta si annulla.
- `drive.gain` va da −20 a 20 e vale 4 se omesso. Indica quanti impulsi unitari al secondo corrispondono al livello massimo. Un valore negativo inverte il gesto.
- Con `drive` viene esclusa la cassa automatica. Aggiungi `hit:"kick"` per sommarla esplicitamente. Senza `drive` resta attivo il comportamento precedente. Gli impulsi manuali continuano a sommarsi.
- La lettura tiene conto di `music.start`. `clock:"shot"` riparte dalla posa di riposo al tempo corrente del brano. `clock:"film"` considera la storia del campo dall’inizio del video.
- `timeline[].drives` indica il picco del segnale e le soglie al 5% intorno a quel picco, in secondi del video. Senza `times`, `vision_preview` cerca anche il gesto dopo il picco e il rilascio. Il momento di massima deformazione dipende da massa e smorzamento.

## Archivio leggero

| `storage` | Contenuto | Quando usarlo |
|---|---|---|
| `raw` | RVP1 con 48 byte per punto e 48 byte di intestazione | Lettori storici |
| `exact` | RVP2 compresso senza perdita sui valori float32 | Master, rig, appoggi, pose abbinate |
| `compact` | RVP2 con 18 byte per punto prima della compressione | Scenografie e grandi volumi quando è accettabile arrotondare |

In RVP2 ogni blocco ha fino a 4096 punti. Posizioni e normali della versione compatta usano una griglia fissa e una proiezione ottaedrica. L’errore massimo di posizione è 0,024 unità per punto. Colori, luce e metallicità passano a 8 bit. Gli ID di parte restano interi a 24 bit. L’ordine delle righe è stabile. Il controllo d’integrità copre anche il resto del file quando si legge un prefisso. La compressione riduce i byte su disco. La GPU usa ancora 48 byte per punto decodificato più i dati di scena.

- Usa `particle_pack` con `project` e `file` per confrontare i tre pesi senza scrivere. Con `name` genera una nuova copia in `assets`. Il valore iniziale è `exact`. Ricomprimere un file arrotondato conserva i valori già arrotondati.
- Per pose abbinate conserva lo stesso `count` su tutte le pose. Il prefisso mantiene l’identità dei punti e può omettere parti rare. Sul server normale `vision_lod` può ridistribuire i campioni preservando almeno un punto per parte ma cambia gli indici.
- Puoi scegliere `storage` anche con `asset`, `particles`, `scene_set` e nelle ricette di costruzione di `studio_take`. Per `motion_rig` scegli `exact` o `raw`. Conserva sempre l’originale.
