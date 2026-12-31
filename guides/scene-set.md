# Set 3D locale con Blender

`scene_set` costruisce un set da una ricetta JSON. La sorgente modificabile è un file Blender. Il modello per Vision è una nuvola 3D con parti persistenti. Puoi usare la stessa camera per inquadrare i punti e per preparare fotogrammi di riferimento con la profondità e le maschere delle istanze.

Per una prima prova, [Meridiana](../examples/scene-set.json) attraversa una sala di 120 elementi e si avvicina allo gnomone. [Orbita](../examples/scene-set-orbita.json) osserva una sfera armillare metallica con un nucleo rubino. Entrambe durano sei secondi a 24 fps. Le ricette chiedono solo tre fotogrammi di riferimento. Scegli un progetto e un nome nuovi.

```sh
node visions.js new banco-set
node visions.js scene_set banco-set examples/scene-set.json
node visions.js inspect banco-set assets/meridiana.rvp --limit 16
node visions.js direct banco-set passaggio projects/banco-set/out/meridiana/direct.json
node visions.js check banco-set passaggio
```

Con MCP aggiungi `project` alla ricetta di `scene_set`. Usa il percorso restituito in `file` per `particle_catalog`. Aggiungi `project` e un nuovo `name` al contenuto di `direct.json` per `particle_video`. Conserva `direction:"manual"` per rispettare le curve della camera. Per realizzare anche la tavola di prova con un unico comando usa [studio_take](regia.md) con `kind:"set"`.

## Costruire da poche misure

Per ottenere un corpo di rivoluzione bastano un nome e una sequenza di coppie raggio e quota. Il motore ricava la distanza della camera e le dimensioni delle luci dall'ingombro reale.

```json
{"name":"puntale","objects":[{"id":"testa","shape":"lathe",
 "profile":[[0.4,0],[0.4,0.2],[0.15,0.25],[0,1.4]],"bevel":0.012}]}
```

In un assieme, descrivi una volta i pezzi che si ripetono e mettili nello stesso `group`. Questa ricetta costruisce una piastra sagomata e una condotta di rame, poi le distribuisce insieme in sei posizioni attorno al corpo centrale.

```json
{
  "name":"collettore",
  "fit":{"turn":-32,"turnEnd":25,"tilt":23,"margin":0.1},
  "groups":[{"id":"modulo","repeat":{"count":6,"turn":60}}],
  "objects":[
    {"id":"corpo","shape":"lathe","profile":[[0.8,-1.45],[0.8,-0.9],[0.7,-0.84],[0.7,0.78],[0.84,0.84],[0.84,1],[0.4,1.1],[0.4,1.3]],"segments":48,"bevel":0.02,"metal":0.75},
    {"id":"piastra","group":"modulo","shape":"extrude","depth":0.46,"bevel":0.04,
     "profile":[[0.76,-1.42],[1.35,-1.42],[1.75,-1.12],[1.75,-0.53],[1.52,-0.41],[1.2,-0.79],[0.76,-0.9]],"rotate":[90,0,0]},
    {"id":"condotta","group":"modulo","shape":"sweep","radius":0.12,"smooth":2,
     "path":[[1.6,0,-0.62],[1.6,0,0.5],[1.42,0.09,0.75],[0.69,0,0.91]],"endScale":0.85,"color":"#cc753b","metal":0.72}
  ]
}
```

Le tre forme parametriche usano misure locali in metri. Conservano l'origine indicata dal disegno. Ometti `size` per queste forme.

| Forma | Costruzione |
| --- | --- |
| `extrude` | `profile` è il contorno XY ordinato. Usa 3–128 vertici, anche concavi. Evita incroci e punti consecutivi allineati. La chiusura è automatica. Lo spessore `depth` parte da 0,1 m e si distribuisce in parti uguali lungo ±Z. |
| `lathe` | Fornisci 2–128 coppie `[raggio,z]` in ordine di quota crescente. Il raggio è positivo, con zero ammesso solo alle estremità per chiudere una punta. `segments` regola la risoluzione circolare. |
| `sweep` | `path` contiene 2–128 punti XYZ. Scegli una sezione circolare con `radius`, inizialmente 0,05 m, e `segments` oppure un poligono `profile` nelle coordinate della sezione. Il motore applica due tappi al percorso aperto. Con `loop:true` salda la sezione finale alla prima senza tappi. |

Per un singolo `sweep` senza ripetizioni, aggiungi `"wavePath":true` all’oggetto. Fino a 128 sezioni dopo `smooth`, Blender restituisce nel piano di regia il percorso esatto nella nuvola. Passa lo shot a `particle_video` con gli attacchi della cassa. Il fronte arriva in circa un secondo in fondo al tubo o al lato opposto dell’anello. Modifica `shot.set.waveSpeed`, `shot.set.waveTrack` e `shot.set.wavePath.origin` per adattarlo al brano.

Per curvare una condotta usa `smooth` da 0 a 4. Ogni passaggio raccorda gli spigoli con l'algoritmo di Chaikin mantenendo gli estremi. La sezione segue la curva per trasporto parallelo. `up` indica la direzione del primo asse della sezione, proiettato sul piano normale al primo segmento. Se coincide con la tangente, il motore sceglie un asse trasversale. `twist` aggiunge una torsione totale in gradi in funzione della lunghezza percorsa. `endScale` specifica la scala finale, interpolata da 1. Se le sezioni si ribaltano, aumenta il raggio della curva o riduci quello del tubo. Verifica visivamente eventuali contatti tra tratti lontani del percorso.

### Un anello nello spazio

Con `loop:true` fornisci almeno tre punti distinti. Puoi omettere la ripetizione del primo alla fine. Usa la stessa scala alla chiusura e una torsione totale di zero, uno o due giri interi in entrambi i versi. Per una sezione rettangolare che sale e scende in profondità puoi partire da queste misure.

```json
{
  "name":"orbita",
  "fit":{"turn":-20,"turnEnd":25,"tilt":54},
  "objects":[{
    "id":"nastro","shape":"sweep","loop":true,"smooth":2,"twist":360,
    "profile":[[-0.14,-0.05],[0.14,-0.05],[0.14,0.05],[-0.14,0.05]],
    "path":[[2,0,0],[1,1.7,0.45],[-1,1.7,0],[-2,0,-0.45],[-1,-1.7,0],[1,-1.7,0.4]]
  }]
}
```

Per gli anelli la levigatura attraversa la giunzione. Il motore distribuisce lungo tutto il percorso l’angolo necessario per riallineare la sezione. In `loops` trovi la correzione in gradi, la lunghezza in metri e `seamAxisError`, lo scarto fra gli assi unitari alla chiusura. Se tutti gli oggetti sono anelli di questo tipo, la ricetta iniziale riduce la luminosità e comprime le alte luci per tenere leggibili i punti.

Un avviso `nearOverlap` segnala la prima coppia di tratti lontani lungo il percorso che si avvicinano entro il diametro massimo della sezione. Controlla gli indici a partire da zero dopo la levigatura. Per un incrocio in proiezione puoi sollevare un ramo lungo Z. Il controllo è una stima prudenziale sul singolo percorso. Una sezione stretta può ancora passare, mentre pieghe locali e contatti con altri oggetti vanno verificati separatamente. Anche `vision_preview` con `take.kind:"set"` riporta questi avvisi senza conservare il set.

Usa `bevel` in metri su scatole, cilindri, coni, estrusioni e solidi di rivoluzione. Blender smussa gli spigoli oltre 20° e limita lo scostamento dove i raccordi rischiano di sovrapporsi. `bevelSegments` va da 1 a 6, con 3 come valore iniziale.

Con `anchor:[x,y,z]` scegli il punto locale da fissare ad `at` prima della rotazione. Per appoggiare una scatola alta un metro sul pavimento usa `anchor:[0,0,-0.5]` e `at:[0,0,0]`. Il centro di un gruppo è un oggetto vuoto modificabile in Blender. Le ripetizioni interne si applicano nel sistema del gruppo, poi si applicano posizione, rotazione e ripetizioni del gruppo. Il manifesto distingue `groupInstance` e `localInstance`. `origin` è l'ancoraggio nel mondo, `pivot` è la conversione per Vision. Per il perno comune alle parti dello stesso gruppo usa `groupPivot`.

In `manifest.json`, `measures` riporta per ogni prototipo la superficie in metri quadrati, il volume in metri cubi, la chiusura topologica, gli estremi locali e il numero di triangoli. Per una condotta trovi anche la lunghezza dell'asse e la svolta massima tra due sezioni. Queste misure riguardano il singolo prototipo. Pezzi distinti possono intersecarsi.

## Ricetta

```json
{
  "name":"officina",
  "objects":[
    {"id":"base","shape":"box","at":[0,0,-0.1],"size":[5,5,0.2],"color":"#58595a"},
    {"id":"colonna","shape":"cylinder","at":[-1.6,0,1.3],"size":[0.18,0.18,2.6],
     "repeat":{"count":5,"step":[0.8,0,0]},"color":"#b3b4b6","metal":0.65,"rough":0.3}
  ],
  "lights":[{"at":[-3,-4,6],"target":[0,0,1.3],"power":1300,"size":4,"color":"#fff7ef"}],
  "fps":24,"frames":96,"width":512,"height":640,
  "camera":[
    {"frame":0,"at":[-3,-9,2],"target":[0,0,1.2],"lens":45},
    {"frame":95,"at":[1,-7,3],"target":[0,0,1.2],"lens":45}
  ],
  "controls":{"frames":[0,48,95],"passes":["rgb","depth","normal","mask"],"samples":4}
}
```

Usa le coordinate Blender in metri, con Z verticale. Per le primitive seguenti `at` colloca il centro del volume se ometti `anchor`. `size` dà le tre estensioni locali X, Y, Z prima di `rotate`, angoli di Eulero XYZ in gradi. Le primitive misurano 1 × 1 × 1 se ometti la dimensione. Scegli un `id` distinto per ogni prototipo. I colori sono esadecimali sRGB, `metal` e `rough` vanno da 0 a 1.

| Forma | Parametri |
| --- | --- |
| `box` | Larghezza, profondità e altezza seguono `size`. |
| `cylinder`, `cone` | Asse Z locale. Per il cono `top` imposta il rapporto fra il raggio superiore e quello di base, da 0 a 1. |
| `sphere`, `torus` | Il toroide giace sul piano XY locale. `tube` regola il rapporto fra i due raggi, da 0,02 a 0,95. La scala di Z regola lo spessore verticale. |
| `asset` | Indica con `file` un GLB statico autonomo o uno STL locale già presente in `assets/`. Usa `asset` con `convert:false` o `node visions.js import banco-set modello.glb --raw` per copiare la sorgente. |

Per le forme curve `segments` va da 4 a 96. Le istanze condividono la geometria in Blender. In `repeat`, `count` include l'originale. `step` è lo spostamento globale per istanza. Con `turn` e `pivot` ruoti il prototipo e il suo centro attorno alla verticale per il perno, poi applichi lo spostamento. Ad esempio `{"count":24,"turn":15}` distribuisce regolarmente intorno all'origine un oggetto decentrato. Evita duplicati sovrapposti.

Per un asset si usa la forma completa, centrata, con un solo materiale scelto nella ricetta. Se ometti `size` si conservano le dimensioni, in metri per GLB e convertite da millimetri per STL. Il GLB deve contenere triangoli statici senza compressione, skin, morph o collegamenti esterni. Texture e animazioni non vengono trasferite. Per conservare un materiale originale o campionare un'altra posa usa il percorso [asset](particles.md). Per le articolazioni animate vedi [rig_pair](rig.md).

## Inquadratura e luce

Usa `fit:{}` per inquadrare il volume intero. Con un profilo, una condotta o un gruppo il motore attiva questa opzione se ometti `camera`. La mira è il centro del volume e la distanza tiene conto di tutti i vertici, del formato e della focale. `margin` è la frazione complessiva riservata ai due bordi dell'asse più stretto, inizialmente 0,12. I valori iniziali sono `turn:25`, `tilt:14` e `lens:45`. Aggiungi `turnEnd` per una panoramica fino a 180°. Ometti `lights` per ridimensionare anche le lampade predefinite.

Il controllo `visibility` lancia 64 × 64 raggi in cinque momenti della presa e ai fotogrammi richiesti in `controls`. `coverage` stima la frazione di quadro occupata. `edge` indica materiale sul bordo e `instances` conta le parti rilevate. Un pezzo con `seen:false` può essere nascosto, fuori campo o troppo piccolo per la griglia. Controlla la maschera per distinguere questi casi.

Per una regia libera ometti `fit` e scrivi `camera`.

La prima chiave di camera ha `frame:0`. Usa un massimo di 16 chiavi crescenti con posizione, bersaglio e focale `lens` da 10 a 200 mm. Il sensore è largo 36 mm. Fra due chiavi si interpolano la mira, la distanza, l'azimut per la via più breve, l'elevazione e la focale, rallentando alle estremità. Per un giro ampio inserisci visuali intermedie. Dopo l'ultima chiave la camera resta ferma. Evita la verticale esatta sul bersaglio e controlla i passaggi tra gli oggetti.

La prima lampada d'area in `lights` dà anche la direzione principale allo shader di Vision. Ogni disco ha `at`, `target`, potenza in watt, diametro `size` in metri e colore. `world` è il colore dell'ambiente. Cycles e Vision calcolano in modo diverso riflessioni, ombre e punti coperti. Le immagini tecniche documentano l'inquadratura in Blender. La resa a punti va controllata direttamente in Vision.

Per animare le parti, trova in `manifest.json` la voce di `objects` con l'ID e il numero di istanza desiderati. Usa `part` e `pivot` nella regia con `set.motion`. Verifica anche `points`. Una superficie nascosta o piccola può non ricevere campioni. Per dare movimento alla materia aggiungi a `video.music` la partitura autorizzata, poi collega i segnali disponibili con [bindings](particles.md). Le mappe di Blender descrivono il set a riposo e la camera. Le deformazioni musicali aggiunte in Vision si vedono nel provino a punti.

## Densità della nuvola

`storage` sceglie il formato sul disco. `raw` conserva RVP1 come prima. `exact` comprime senza perdite e `compact` quantizza i valori in RVP2. Il numero di particelle resta invariato. Il campo `bytes` misura lo spazio sul disco.

Per un set con grandi pareti e un soggetto minuto, il solo campionamento per area può perdere il soggetto. `focusShare` riserva fino al 90% dei punti alle superfici viste dalla camera. Il valore iniziale è 0,8. Il motore interseca raggi e triangoli in 3D da un massimo di nove posizioni sulla traiettoria. La scelta favorisce i dettagli di colore saturo. Per un oggetto specifico `density` moltiplica la sua priorità, da 0,05 a 16. Un valore di 2 è una buona prima prova per un elemento minuto.

La quota residua proviene sempre dal campionatore di modelli a tutto tondo. Se la camera incontra poco materiale, la quota residua aumenta. Guarda `focused` nel risultato per il numero effettivo di intersezioni usate. I due gruppi si mescolano una sola volta nel file RVP. I punti restano gli stessi quando il tempo scorre. Per un modello da osservare da direzioni molto diverse scegli `focusShare:0`. Se cambi radicalmente la traiettoria in montaggio, rigenera la ricetta con un nuovo nome e una camera adeguata.

## File e riferimenti per il video

In `assets/<nome>.rvp` trovi la geometria a punti. In `out/<nome>/` trovi il resto della presa.

| File | Uso |
| --- | --- |
| `set.blend` | Sorgente di lavoro con istanze collegate, luci e camera animata a ogni fotogramma. |
| `recipe.json` | Ricetta ripetibile. Cambia `name` prima di rigenerare. |
| `direct.json` | Argomenti per la regia a punti, con curve in secondi. |
| `manifest.json` | Camera per ogni fotogramma, tempi, parti, numero di punti, perni, colori delle maschere, trasformazione e impronte delle eventuali sorgenti. |
| `rgb-0000.png` | Immagine di riferimento dal set illuminato, calcolata in Cycles su CPU. |
| `depth-0000.png` | Distanza radiale a 16 bit. Nero per lo sfondo, valore 1 per il limite lontano e 65535 per quello vicino. |
| `normal-0000.png` | Normali in spazio camera. Decodifica ciascun canale RGB con `2 * canale / 255 - 1`. Y è verso l'alto, Z verso l'osservatore. |
| `mask-0000.png` | Un colore RGB esatto per ogni istanza. Confronta con `objects[].mask` prima di ridimensionare o comprimere. Il nero è lo sfondo. |

Ometti `controls` se vuoi solo la sorgente, la nuvola e la regia. Altrimenti `frames` dentro `controls` elenca da 1 a 24 fotogrammi crescenti. Con `passes` scegli quali mappe conservare. `samples` va da 1 a 32. L'intervallo in metri di `depth:[vicino,lontano]` è fisso per la presa. Se lo ometti viene calcolato dall'ingombro del set e dalla camera. Tra i due limiti usa `metri = lontano - (valore - 1) * (lontano - vicino) / 65534`. I valori esterni vengono saturati. Le mappe sono file locali per la preparazione e il controllo. Nessun servizio generativo viene chiamato e nessuna immagine entra nei livelli 3D di Vision.

I fotogrammi partono da 0, quindi il tempo è `frame / fps`. Il corrispondente numero in Blender è `frame + 1`. Gli assi della nuvola si ottengono sottraendo `transform.center` in metri e moltiplicando la terna `[x,z,-y]` per `transform.scale`. Il lato maggiore del set misura 900 in Vision.

## Limiti locali

Blender 5.3 è stato provato sul Mac. Si usa il rilevamento di `blender_shot`, con eventuale `ROCCIA_BLENDER` assoluto. L'esecuzione usa impostazioni di fabbrica, autoesecuzione disattivata, modalità offline e due thread. I modelli temporanei di scambio vengono eliminati al termine. Non si caricano sorgenti Blender o script forniti nella ricetta.

- Da 1 a 128 prototipi, fino a 64 gruppi, 2.048 istanze e 200.000 triangoli complessivi, incluse le copie. Ogni sorgente locale è limitata a 32 MB, l'insieme a 64 MB.
- Da 100 a 524.288 punti, inizialmente 131.072. La parte a tutto tondo conserva almeno 100 punti.
- Da 1 a 900 fotogrammi, da 12 a 60 fps. Dimensioni da 64 a 1.280 pixel, larghezza multipla di 8 e altezza pari. La regia di Vision ingrandisce eventuali prove piccole fino ad almeno 256 pixel per lato, entro 2.160, e dura almeno un secondo.
- Per le immagini di controllo al massimo 12 milioni di pixel complessivi e 64 milioni di campioni di rendering. Blender ha un limite di 180 secondi. I processi di conversione hanno 90 secondi ciascuno. In caso di timeout riduci prima i fotogrammi di riferimento e la risoluzione.

Per le verifiche di struttura esegui `node tests/regia/test-scene-set.js`. Per aggiungere la prova reale in una cartella temporanea usa `ROCCIA_TEST_BLENDER=1 node tests/regia/test-scene-set.js` a macchina libera. Prima di un film allega a `quality` lo [studio delle forme](forme.md). L'esempio include `forms` con famiglia e scene, a cui il generatore aggiunge il nome della presa.

## Riferimenti per un generatore video

Con `controls` ottieni `reference.json` con camera fotogramma per fotogramma, unità, legenda delle maschere, profondità e studio di forma se presente. Se sul sistema è disponibile `zip`, `riferimenti.zip` raccoglie quel file e i soli PNG richiesti. Non include modelli, master, musica o cartelle del progetto. Per confrontare due catene usa gli stessi fotogrammi e controlla le convenzioni di profondità e normali accettate dal modello. Una camera diversa nello shot Vision può discostarsi dalle viste Blender.
