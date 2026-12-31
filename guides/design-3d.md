# Montaggi parametrici in 3D

Usa `design_3d` per calcolare quote e verificare vincoli prima di creare una nuvola. Con `pass:true` usa il campo `source` in `particles` o in una ripresa di `particle_video`. Prova minima in millimetri.

```json
{"design":{"unit":"mm","parts":[{"name":"base","size":[40,5,20],"at":[0,0,0]}]}}
```

## Dal perno alla nuvola

Il foro ha raggio 5 mm. Il perno parte con raggio 4 mm, spostato di 0,1 mm rispetto all’asse. `tune` determina quale raggio lascia un gioco radiale minimo di 0,2 mm.

```json
{
 "design":{
  "unit":"mm","params":{"r":4},
  "parts":[
   {"name":"boccola","part":7,"at":[0,0,0],"height":20,"radius":8,"innerRadius":5,"metal":0.7},
   {"name":"perno","part":12,"radius":"r","height":30,"color":"#b58c53","anchors":{"leva":[0,15,0]}}
  ],
  "constraints":[{"a":"perno","b":"boccola","offset":[0.1,0,0]}],
  "checks":[{"kind":"bore","a":"perno","b":"boccola","min":0.2}],
  "audit":true
 },
 "tune":{"param":"r","range":[3,5],"check":0,"target":0.2},
 "detail":"full"
}
```

Il risultato è circa 4,7 mm. La ricetta iniziale rimane intatta. Per utilizzare la correzione prendi `source.design.params.r` dalla risposta, oppure riusa l’intero `source`.

1. Chiama `particles` con `project`, un nuovo `name`, `source` dalla risposta, `count` e, per conservare le coordinate senza perdita, `storage:"exact"`.
2. Interroga `particle_catalog` con `project`, il `file` restituito e `metresPerUnit` da `frame.metresPerUnit`. Per confrontare le quote dichiarate e i punti usa `recognize.manual` con le voci di `fitParts` per gli ID interessati, al massimo otto. Le sfere sono escluse da questa lista, vedi `fitComplete`.
3. Usa il file come `source` in `particle_video`. Puoi anche dare direttamente `source:{"design":…}` senza file intermedio. Per la parte 12 usa il perno di rotazione `parts[1].anchors.leva.pivot` in `set.motion` con `firstPart:12`. `parts` segue l’ordine di creazione, `part` è l’ID per l’animazione. Il campionamento assegna un primo punto a ogni parte e i successivi in proporzione all’area, comprese le facce a contatto. A parità di ricetta, aumentare il conteggio conserva i punti iniziali.

## Dal mobile al portico

Il piano inferiore fissa la quota. Cinque montanti si appoggiano al piano e sostengono una copertura. Gli appoggi ripetuti verificano che tutte le estremità superiori siano alla stessa altezza. La luce tra i primi due montanti è 1,1875 m. Con la stessa ricetta puoi cambiare unità in `mm` e usare `w:600`, `h:300`, `t:25` per un oggetto dieci volte più piccolo. La disposizione dei punti nell’inquadratura si conserva, la scala fisica cambia.

```json
{
 "design":{
  "unit":"m","params":{"pitch":"(w-t)/(count-1)","w":6,"h":3,"t":0.25,"count":5},
  "parts":[
   {"name":"base","at":[0,"-t/2",0],"size":["w","t","2*t"]},
   {"name":"pilastro","repeat":"count","at":["i*pitch-(w-t)/2",null,null],"size":["t","h","t"]},
   {"name":"tetto","size":["w","t","2*t"]}
  ],
  "constraints":[
   {"a":"pilastro[*].bottom","b":"base.top","axes":"yz"},
   {"a":"tetto.bottom","b":"pilastro[*].top","axes":"y"},
   {"a":"tetto","b":"base","axes":"xz"}
  ],
  "checks":[{"kind":"gap","axis":"x","a":"pilastro[0]","b":"pilastro[1]","min":"pitch-t","max":"pitch-t"}],
  "audit":true
 }
}
```

## Aste inclinate

Definisci prima le parti e i relativi vincoli. Poi `members` taglia ogni asta sulla linea tra due ancore. Nell’esempio la distanza è 5 m. Togliendo 10 cm a ogni estremità si ottengono due diagonali da 4,8 m e un tubo trasversale da 1,8 m tra le loro facce interne.

```json
{
 "design":{
  "unit":"m","params":{"run":3,"rise":4},
  "parts":[
   {"name":"lo","repeat":2,"radius":0.1,"at":[0,0,"i*2"]},
   {"name":"hi","repeat":2,"radius":0.1,"at":["run","rise","i*2"]}
  ],
  "members":[
   {"name":"asta","a":"lo[*]","b":"hi[*]","section":[0.2,0.3],"side":[0,0,1],"trim":[0.1,0.1]},
   {"name":"tubo","a":"asta[0].right","b":"asta[1].left","radius":0.1,"innerRadius":0.08}
  ],
  "audit":true
 },
 "detail":"full"
}
```

- L’asse Y locale va da `a` verso `b`. La sezione rettangolare è `section:[larghezza X,profondità Z]`. Per una sezione circolare usa `radius` e, per il foro, `innerRadius`. Le basi sono piane e perpendicolari all’asta.
- `side` è la direzione X desiderata in coordinate globali, proiettata sul piano della sezione. Sceglila trasversale all’asta e mantienila tra le pose. Senza questa indicazione Vision sceglie l’asse globale meno allineato e può cambiare orientamento fra due pose.
- `trim:[inizio,fine]` accorcia l’asta alle estremità. Valori negativi la prolungano. Le ancore `bottom` e `top` seguono le nuove estremità. Un’asta può riferirsi ad aste precedenti. I vincoli di posizionamento di `parts` sono risolti prima delle aste. Le verifiche le includono tutte.

## Quote e vincoli

- `unit` obbligatoria, una fra `mm`, `cm` e `m`. Y verso l’alto, Z verso l’osservatore. Lunghezze totali positive per le scatole `size:[x,y,z]`, raggio per la sfera, raggio e altezza per il cilindro lungo Y. Il raggio interno è minore di quello esterno. `rotate:[x,y,z]` applica rotazioni destrorse in gradi attorno agli assi globali X, poi Y, poi Z. L’orientamento è assegnato, il risolutore determina le traslazioni.
- `params` accetta fino a 64 numeri o formule anche fuori ordine. Nomi di Vision di massimo 31 caratteri, iniziale alfabetica, poi lettere ASCII, cifre o trattino basso. Evita parole riservate, costanti, nomi di funzioni come `step` e l’indice `i`. Formule di massimo 256 caratteri e 96 nodi, risultati finiti entro ±10⁹. Costanti `pi`, `tau`, `e`, aritmetica, potenze con `^`, confronti, `?:`, trigonometria in radianti, `abs min max pow sqrt exp log floor ceil round fract mod sign clamp mix step smooth length`. Niente rumore o variabili di tempo.
- Da 1 a 256 elementi, contando anche aste e ripetizioni. `name` univoco di massimo 40 caratteri, iniziale alfabetica poi lettere ASCII, cifre, trattino o trattino basso. `part` è un intero univoco da 0 a 16777215, di base l’indice della parte. Per le ripetizioni è l’ID iniziale. Riserva intervalli distinti se cambi il numero di copie. `color` è `#RRGGBB`, `metal` va da 0 a 1.
- `at` fissa il centro del pezzo. Ogni `null` lascia una coordinata da risolvere. Senza `at` sono libere tutte e tre. Le ancore locali sono `center` (predefinita), `left/right`, `bottom/top`, `back/front` alle estremità degli assi. Sul tubo il centro della base è nel foro. Aggiungi fino a 16 `anchors` come vettori dal centro in coordinate locali, anche fuori dal pezzo.
- Ogni vincolo impone `a = b + offset` sulle coordinate globali indicate in `axes`, di base `xyz`. L’offset è un vettore XYZ globale, nullo sugli assi esclusi. Le quote assolute hanno precedenza. Le successive chiusure confermano il montaggio o segnalano uno scarto. `solver.rank` conta le equazioni indipendenti delle parti di base, `redundant` le chiusure compatibili, `free` i gruppi ancora mobili, `conflicts` i vincoli incompatibili con i percorsi che li determinano. Indici asse 0, 1, 2 per X, Y, Z. Il rapporto mostra fino a 32 esempi di ciascun problema. Con `constrained:false` compaiono solo i pezzi di base in posizione provvisoria. Risolvi i conflitti e le libertà residue prima di misurare aste, interferenze o sezioni.
- `repeat` genera `nome[0]`, `nome[1]` e così via, con indice `i` da zero. In vincoli, aste e controlli `nome[*]` seleziona la serie. Due serie devono avere pari lunghezza e vengono abbinate per indice. Fino a 512 righe di vincoli o controlli e 2048 per elenco dopo l’espansione.

## Misure e interferenze

Ogni elemento di `checks` dichiara `kind`, `a`, `b`, `min` (di base 0) e un eventuale `max`. `tolerance` si applica ai vincoli e alle soglie, di base 10⁻⁹ nell’unità dichiarata. Evita una tolleranza nulla se sono presenti quote decimali. Queste verifiche geometriche riguardano la posa nominale. Per il movimento di una sonda usa [sweep_check](sweep-check.md). Per le tolleranze di fabbricazione sui cilindri usa [fit](#tolleranze-di-accoppiamento). Per la risposta elastica di una singola trave usa [bending](#flessione-di-una-singola-trave).

| kind | Misura |
|---|---|
| distance | Distanza in 3D fra due ancore. Gli altri controlli usano nomi di parti. |
| gap | Distanza orientata tra la fine della proiezione di a e l’inizio di b su `axis` x, y o z. Può essere negativa anche se gli oggetti sono separati sugli altri assi. |
| inside | Margine minimo rispetto alle sei facce interne della scatola b che contiene a. |
| bore | Gioco radiale del perno a nel foro di b tenendo conto del decentramento. Richiede cilindri paralleli con sovrapposizione assiale positiva. |
| clearance | Distanza fra solidi. Positiva per parti separate, zero se si toccano, negativa per interferenza. Il valore negativo nei fori non è una corsa di estrazione. |

Per sfere, scatole orientate, cilindri paralleli o cilindro perpendicolare alla faccia di una scatola, `clearance` calcola la distanza di separazione. Per altri cilindri inclinati, `separation-bound` fornisce solo un limite inferiore. Se il limite non dimostra il minimo richiesto o si chiede un massimo, il controllo non passa. `null` indica una misura indeterminata.

Con `audit:true` controlla tutte le coppie per interferenze. Per fissare una distanza e dichiarare eccezioni usa per esempio `"audit":{"min":0.05,"ignore":[{"a":"pilastro[*]","b":"base"}]}`. `pairs` conta le coppie dopo le esclusioni, `tested` quelle che hanno richiesto una verifica oltre gli ingombri, `violations` i problemi certi, `uncertain` i casi da chiarire. Entrambi impediscono l’uso della sorgente. Fino a 32 esempi in `issues`. Senza `audit` si verificano solo i vincoli e i controlli richiesti.

## Ricerca di una quota

Passa `tune` accanto a `design`, come nell’esempio del perno. Scegli un parametro numerico, un intervallo crescente e una misura continua possibilmente monotona. `check` è l’indice da zero nella lista delle misure dopo l’espansione. Per cercare il [gioco continuo](#gioco-continuo-in-traslazione) usa invece `check:"sweep"`. `target` è la misura desiderata, `epsilon` lo scarto massimo accettato, di base 10⁻⁹. Il metodo dimezza l’intervallo al massimo 56 volte. Presuppone geometria valida e identità delle parti invariata, fino a 64 elementi, 128 verifiche e 512 equazioni.

Se gli estremi non racchiudono il valore cercato, prova un intervallo più stretto attorno a un attraversamento. Se la formula ha un salto, controlla il residuo. `tune.reached` indica che la misura è stata ottenuta. `pass` richiede anche tutte le altre verifiche. La ricerca avviene una sola volta nel comando di progettazione. La sorgente finale contiene la quota scelta.

## Due pose e livelli di dettaglio

Per far cambiare ampiezza al portico, aggiungi `"referenceParams":{"w":6}` a entrambe le ricette e modifica soltanto `params.w` da 6 a 7 nella seconda. Usa i due `source` restituiti come `source` e `target` di una ripresa con `set.paired:true`. Puoi anche generare due RVP con uguale conteggio. Le due ricette di riposo devono coincidere. Tutti gli elementi devono mantenere ordine, ID, tipo e presenza del foro. Restano fissi i pesi delle singole facce e le coordinate di campionamento. Una rotazione rigida richiede un giunto, l’interpolazione lineare dei punti può accorciare una parte. Verifica le pose intermedie separatamente.

- `detail:"summary"` restituisce l’esito e fino a otto controlli falliti, senza lista parti né sorgente. `model` è il valore iniziale e aggiunge parti, fino a 64 controlli e, se possibile, la sorgente. `full` aggiunge assi e ancore, tutti i controlli e le quote per `fitParts`. `area` e `volume` sono riferiti a ogni singolo solido, in unità quadrate e cubiche.
- Il lato maggiore degli ingombri nominali viene portato a 900. `frame.center` è l’origine nelle unità del progetto. Ogni punto locale Vision è `(punto - center) * scale`. Per fissare una scala comune scegli per esempio `"frame":{"center":[0,1.5,0],"span":8}`. Il modello deve restare entro ±900 su ogni asse. Con `referenceParams` si usa il riferimento della posa comune.
- Le misure nominali precedono la conversione in float32. Resta necessario controllare che le parti sottili ricevano abbastanza punti. Un perno o uno spigolo definito in progetto può non essere campionato esattamente sul modello.

## Sezione a quota fissa

Aggiungi `"section":{"axis":"y","at":"h/2"}` accanto a `design` nell’esempio del portico. Il piano orizzontale taglia cinque pilastri quadrati sul piano XZ. L’area totale è 0,3125 m². Nel perno prova `"section":{"axis":"y","at":0}` per misurare il foro e l’albero alla quota centrale. La sezione si calcola sulle quote ottenute dopo l’eventuale `tune`.

- `section.axes` indica le coordinate della sezione nell’ordine restituito. `section.parts` contiene le intersezioni di area positiva con nome e ID. Una faccia coincidente con il piano conta per intero. I contatti limitati a uno spigolo o un punto sono esclusi. `sumArea` somma le aree delle parti e conteggia più volte eventuali sovrapposizioni.
- `polygon` fornisce i vertici in ordine di contorno. `disk` fornisce centro, raggio e raggio interno, nullo per il disco pieno.
- `band` descrive un cilindro tagliato lungo l’asse o di sbieco. A partire dal centro proiettato `center`, misura la coordinata u lungo `along` e la v in direzione perpendicolare. Per ogni tratto usa u in `interval` e `v² ≤ radius² − (slope × u − offset)²`. Sottrai la fascia `inner`, se presente, da `outer`. Gli intervalli tengono conto delle basi piane. L’area è calcolata sui segmenti circolari prima del campionamento.

## Cerniere e parti collegate

Accanto a `design` puoi passare `joints`. Copia i campi `source` e `set` del risultato in una stessa ripresa di `particle_video`. Con l’esempio della boccola e del perno puoi usare `"joints":[{"part":"perno","pivot":"perno.leva","rotate":[0,60,0],"drive":"smooth(0,1,p)"}]`.

- `part` è il nome dell’elemento mobile. `pivot` è un’ancora a riposo dello stesso elemento o di un altro, di base il centro della parte. `parent` indica il nome di un altro elemento dotato di giunto. I figli ereditano il moto del genitore. Usa `[*]` per serie corrispondenti. Limite di 32 giunti dopo l’espansione, uno per parte.
- Scrivi `rotate` in gradi sugli assi XYZ e `shift` in unità del progetto. Entrambi ammettono parametri di progetto. I perni e gli spostamenti vengono convertiti nel riferimento delle particelle. Dopo ogni modifica alle quote rigenera anche `set.motion`.
- `drive` è una formula del video, di base `p` da 0 a 1. Moltiplica la rotazione e lo spostamento del giunto. Per collegare il moto a un segnale usa il nome effettivo nella partitura. La presenza dei segnali si controlla durante la compilazione del video. I controlli di progetto si applicano alla posa di riposo.

## Massa e inerzia

Imposta `density` in kg/m³ sulle voci di `parts` o `members`. È un numero positivo o una formula di progetto. Ogni pezzo ha densità uniforme. Nelle ripetizioni puoi variare il valore con `i`. Il colore, `metal` e la densità di campionamento delle particelle non intervengono nella massa.

```json
{
 "design":{
  "unit":"mm","params":{"rho":1000},
  "parts":[{"name":"blocco","repeat":2,"size":[100,100,100],"at":["200*i","100*i",0],"density":"rho*(1+2*i)"}],
  "audit":true
 },
 "detail":"full"
}
```

I due cubi hanno masse di 1 e 3 kg. Il baricentro è a 150 mm in X e 75 mm in Y, restituito come `[0.15,0.075,0]` in metri. Il riferimento del video e il numero di punti possono cambiare senza alterare queste misure.

| Campo | Significato |
|---|---|
| `parts[].volume` | Volume nelle unità del progetto al cubo. Un tubo esclude il foro. |
| `parts[].volumeM3` | Volume in m³ con `detail:"full"`. |
| `parts[].density`, `parts[].mass` | Densità in kg/m³ e massa in kg con `full` se la densità è indicata. |
| `parts[].centerOfMass` | Centro del pezzo uniforme in metri nel riferimento globale. `center` rimane nelle unità di progetto e `pivot` in unità Vision. |
| `parts[].principalMoments` | Momenti d’inerzia in kg·m² attorno agli assi locali X, Y, Z passanti per il baricentro del pezzo. Su cilindri e tubi Y locale è l’asse di rivoluzione. |
| `massProperties.sumVolumeM3` | Somma dei volumi di tutti i pezzi in m³, compresi quelli senza densità. |
| `massProperties.mass`, `massProperties.centerOfMass` | Massa totale in kg e baricentro globale in metri quando le densità sono complete. |
| `massProperties.inertiaTensor` | Matrice 3×3 in kg·m² al baricentro dell’insieme, orientata secondo XYZ globali. Somma i tensori ruotati e traslati con il teorema degli assi paralleli. |
| `massProperties.principalMoments`, `massProperties.principalAxes` | Momenti principali dell’insieme in ordine crescente e corrispondenti direzioni unitarie globali. In presenza di momenti uguali la base nello spazio comune non è unica. |

**Densità mancanti.** Senza densità dichiarate o con posizioni irrisolte manca il riepilogo `massProperties`. Con una parte dei valori disponibili, `complete:false` e `missing` indicano le lacune. I soli risultati del sottoinsieme conosciuto si trovano in `massProperties.known`. Nessun valore implicito viene assegnato ai pezzi rimanenti. Un pezzo privo di densità non ha il campo `mass`.

**Sovrapposizioni.** Il modello `additive` conta ogni pezzo intero. Se due pezzi si intersecano, la zona comune contribuisce a entrambi. `complete` riguarda solo la presenza delle densità. Leggi anche `pass` e `overlapCheck`. Quest’ultimo vale `single` per un pezzo, `notChecked` senza controllo, `excludedPairs` con coppie escluse, `auditFailed` se il controllo non passa o `passedWithinTolerance` se tutte le coppie rispettano le soglie. Il controllo non sottrae materiale. Con `pass:false` considera le somme come dati di diagnosi.

Per i corpi compatibili con [la simulazione rigida](granular.md), usa la stessa ricetta in `rigid.design`. Con una densità dichiarata, il collegamento passa la massa calcolata in kg. Evita di specificare anche `properties.mass` per quel pezzo. La simulazione rigida accetta scatole e sfere. Il calcolo statico di `design_3d` include anche i cilindri pieni e cavi.

## Equilibrio statico e bordo di ribaltamento

Usa `balance:true` accanto a `design` per confrontare la proiezione del baricentro con gli appoggi su un pavimento orizzontale a Y zero. Per un’altra quota scegli `"balance":{"floor":0.1,"tolerance":0.0001}`. Entrambi i valori ammettono formule del progetto. Leggi **balance.status** anche quando `pass` è vero. La diagnosi è separata dai vincoli per permettere di animare anche una posa già sbilanciata.

Nell’esempio due pezzi da 4 kg sono uniti rigidamente. Una base quadrata di 200 mm sostiene un piano più largo. Il piano si sposta lungo X cambiando `dx` fra le prove.

```json
{
 "design":{
  "unit":"mm","params":{"dx":100},"audit":true,
  "parts":[
   {"name":"base","at":[0,50,0],"size":[200,100,200],"density":1000},
   {"name":"piano","at":["dx",112.5,0],"size":[800,25,800],"density":250}
  ]
 },
 "balance":{"floor":0,"tolerance":0.01}
}
```

| dx in mm | X del baricentro in mm | margin in mm | status |
|---|---|---|---|
| 100 | 50 | +50 | inside |
| 200 | 100 | 0 | edge |
| 300 | 150 | −50 | outside |

**Ipotesi.** Tutti i pezzi formano un unico corpo rigido solidale per scelta del progettista. Il calcolo non verifica i collegamenti. Considera solo la gravità uniforme verso −Y e reazioni verticali di compressione su un piano rigido. Non valuta scorrimento, cedimenti, carichi esterni, urti, accelerazioni, fissaggi o stabilità strutturale. Usa una verifica per ogni posa e controlla le eventuali sovrapposizioni nel modello di massa.

- `projection` e `nearest` sono coppie XZ nell’unità del progetto, come `floor`, `centerHeight`, `margin` e le distanze `contacts[].gap`. Le aree degli appoggi sono in unità quadrate. Il margine è la distanza minima dal contorno dell’inviluppo convesso degli appoggi. Positivo all’interno, negativo all’esterno. Vicino a un angolo esterno misura la distanza dal vertice se è il punto più vicino.
- `inside` indica una proiezione interna oltre la tolleranza. `edge` indica un margine in valore assoluto entro la tolleranza. `outside` indica una proiezione oltre il bordo. `tolerance` eredita `design.tolerance` se omessa. Vale sia per la distanza verticale ammessa tra faccia e pavimento sia per la fascia attorno al bordo. Si aggiunge un piccolo termine di arrotondamento proporzionale alla scala delle coordinate. `effectiveTolerance` è la soglia effettiva del margine.
- Gli appoggi validi sono facce orizzontali di scatole, anche ruotate in pianta, e basi di cilindri verticali pieni o forati. La reazione risultante può cadere fra due piedi o al centro di un foro. `polygon` contiene i vertici XZ del contorno rettilineo. Se ci sono archi, `arcs` indica centro, raggio e angoli `from`, `to` in radianti da +X verso +Z. Un raggio zero indica un vertice. Unisci la fine di ogni arco all’inizio del successivo, incluso il ritorno al primo. Con `detail:"summary"` si omettono il contorno e le singole facce.
- `outward` è la normale XZ uscente. Per progettare un ribaltamento, `tip.pivot` è il punto di bordo sul pavimento in coordinate locali Vision e `tip.axis` è la direzione XYZ della tangente. La rotazione positiva porta la verticale verso l’esterno. Se più bordi sono equidistanti ne viene scelto uno. Questi dati sono riferimenti per la regia. Il moto effettivo dipende dagli altri contatti. L’asse è un vettore unitario, mentre `set.motion.rotate` richiede angoli XYZ in gradi.
- Con `unresolved` il margine è `null`. Consulta `reason` e gli eventuali `issues`. Un contatto puntuale di sfera, un cilindro appoggiato sul fianco o una parte inclinata a contatto rendono incerto l’intero appoggio. Le parti sollevate contribuiscono alla massa anche se inclinate. Altri casi irrisolti sono assenza di appoggio, penetrazione del piano oltre tolleranza, quote libere o incompatibili, controlli falliti e densità mancanti. Il baricentro parziale non viene usato per dichiarare equilibrio.

## Interferenze durante il movimento

Passa `motionCheck` accanto a `joints` per ispezionare alcune pose tra l’inizio e la fine del gesto. Il controllo si applica ai solidi nominali, anche quando si muovono entrambi o un giunto eredita il movimento di un altro. Non serve generare particelle.

L’anta parte lungo X. La cerniera sinistra la fa ruotare di 90° verso Z negativo. Un ostacolo sferico si trova a metà percorso.

```json
{
 "design":{
  "unit":"m","audit":true,
  "parts":[
   {"name":"anta","at":[1,1,0],"size":[2,2,0.1]},
   {"name":"fermo","at":[1,1,-1],"radius":0.1}
  ]
 },
 "joints":[{"part":"anta","pivot":"anta.left","rotate":[0,90,0]}],
 "motionCheck":{"pairs":[{"a":"anta","b":"fermo"}],"samples":5},
 "detail":"full"
}
```

All’inizio e alla fine restano 0,85 m tra le superfici. A `p=0.5`, cioè 45°, il controllo rileva un’interferenza. Nella modalità standard con soli due campioni entrambi gli estremi risultano liberi e `unsampled` contiene `[[0,1]]`. È possibile esaminare più da vicino la zona centrale sostituendo `samples` con `"progress":[0,0.4,0.45,0.5,0.55,0.6,1]`.

- Dichiara da 1 a 16 coppie distinte dopo l’espansione di `[*]`. Usa i nomi delle parti. Almeno una deve avere un giunto. Le verifiche si limitano alle coppie elencate. `audit` resta il controllo della posa di riposo.
- `samples` sceglie da 2 a 33 pose equidistanti, di base 9. In alternativa `progress` contiene da 2 a 33 valori crescenti, con 0 e 1 agli estremi. I valori sono frazioni del gesto, senza un tempo in secondi. Il giunto usa `drive` con `p`, costanti e funzioni delle quote, per esempio `smooth(0,1,p)`. I segnali del video come `kick` richiedono un’altra prova. Non si presume un valore del segnale mancante.
- `motionCheck.status` è distinto da `pass`. In ordine di priorità, `interference` segnala compenetrazione, `touching` contatto entro tolleranza, `belowMinimum` distanza positiva sotto il minimo richiesto, `uncertain` misura indeterminata, `sampledClear` nessuna anomalia alle sole pose campionate. Con quote irrisolte si ottiene `unresolved`. L’opzione `min` vale 0 se omessa e `tolerance` eredita quella del progetto. Entrambe sono nelle unità del progetto.
- `endpoints` riassume gli estremi. `interiorContact` segnala contatti osservati all’interno. `firstSampledContact` identifica la prima posa esaminata con contatto o interferenza. Non stima l’istante di ingresso. `continuous:false` indica che la ricerca di contatti resta discreta. `unsampled` elenca gli intervalli aperti fra due pose successive. In modalità adattiva alcuni possono avere una separazione dimostrata matematicamente.
- `uncertainCount` conta le misure dubbie anche quando un’altra coppia è in contatto. `boundCount` conta i casi con un limite conservativo, compresi i cilindri obliqui e le verifiche evitate in modalità adattiva. Un limite inferiore sufficiente può escludere un contatto alla singola posa. `minimumObserved` considera solo le misure dirette disponibili. Nel rapporto per coppia trovi anche `contactAt`, `uncertainAt` e `belowMinimumAt`. Con `detail:"full"` trovi tutte le `observations`. Con `summary` ricevi solo il riepilogo.
- Il controllo comprende rotazioni XYZ, traslazioni e gerarchie rigide. Non copre deformazioni, interpolazioni tra nuvole o urti dinamici. Per un controllo continuo di una sonda sferica contro ostacoli sferici fissi consulta [sweep_check](sweep-check.md).

## Gioco continuo in traslazione

Con `motionCheck.sweep:true` puoi misurare il gioco minimo durante tutta la corsa anche se le due pose estreme risultano libere. Il calcolo riguarda le sole coppie in `motionCheck.pairs`. Accetta due sfere, una sfera e una scatola o due scatole. Entrambe le parti possono traslare. Le scatole possono essere inclinate fra loro e mantengono il proprio orientamento. Usa `explode`, anche a fasi, o giunti senza genitore in pura traslazione con `drive:"p"` oppure `"1-p"`.

- Leggi `motionCheck.sweep.minimum`. Contiene i nomi `a` e `b`, l’avanzamento `p` del minimo e la distanza firmata `gap` nelle unità del progetto. Un valore negativo indica compenetrazione. A parità di minimo viene preferito il primo istante. Il calcolo usa la distanza fra i centri per due sfere. Per una sfera e una scatola proietta la retta nel riferimento locale e la divide ai piani delle facce. Su ogni tratto esterno cerca il punto più vicino alla faccia, allo spigolo o al vertice. All’interno cerca la massima profondità rispetto alla faccia più vicina.
- Due scatole con gli assi paralleli a coppie equivalgono a un punto che si muove rispetto alla scatola con le semidimensioni sommate. Per scatole oblique si controllano le normali delle facce e le direzioni perpendicolari alle coppie di spigoli. In compenetrazione il valore assoluto del gioco indica la traslazione minima per separarle nella posa più critica. Quando le scatole restano disgiunte si calcola la distanza euclidea con le traiettorie dei vertici e le distanze fra spigoli e scatole alle estremità di ogni tratto. Per esempio, con distacchi di 3 e 4 mm lungo due assi ortogonali e sovrapposizione sul terzo, il gioco è 5 mm.
- Attiva anche `motionCheck.witness:true` per localizzare il minimo. In `sweep.witness` trovi gli ID `partA` e `partB`, i punti sulle superfici `pointA` e `pointB` nel sistema dell’assieme e gli stessi punti `localA` e `localB` riferiti ai centri e agli assi delle due parti. Tutti usano l’unità del progetto. La normale unitaria `normal` indica la direzione di separazione di B rispetto ad A. Vale `pointB − pointA = gap × normal`, anche con gioco negativo. Se più punti realizzano il minimo, ne viene scelta una coppia. Se mancano il minimo o la precisione necessaria, il campo vale `null`. Vedi [la prova con due cubi](ai.md#gioco-fra-scatole).
- `tested` conta le coppie trattate e `unresolved` quelle escluse. `unknown` mostra la prima esclusione. Se nessuna è trattabile, il minimo è `null`. Un problema noto può risultare in `interference`, `touching` o `belowMinimum` anche con altre coppie irrisolte. Lo stato `clear` richiede copertura completa delle coppie selezionate e rispetto di `min` entro `tolerance`. I valori usano la doppia precisione. Scegli una tolleranza adeguata alle quote.
- `motionCheck.status`, `continuous:false` e `minimumObserved` continuano a descrivere il controllo a campioni. Controlla separatamente `sweep.status`, `explode.path` e `pass`. L’ordine automatico di estrazione cerca di evitare le compenetrazioni e può lasciare un gioco insufficiente.

Per esempio, una sfera di raggio 1 mm passa sopra un cubo di lato 2 mm ruotato di 45° intorno a Z. Lo spigolo superiore raggiunge √2 mm sopra il centro. Per avere 0,5 mm di gioco serve una quota di 1 + √2 + 0,5 ≈ 2,914214 mm. Nella [guida AI](ai.md#gioco-minimo-lungo-il-percorso) trovi la ricetta e due modi di correggerla.

Aggiungi `tune:{param:"quota",range:[2,4],check:"sweep",target:0.5}` alla richiesta con `motionCheck.sweep:true`. A ogni prova si ricalcola il minimo tra tutte le coppie richieste. Può cambiare la coppia determinante. Il valore cercato deve essere non negativo e tutte le coppie devono essere trattabili. Per la ricerca inversa servono giunti lineari o `explode.steps` in ordine fisso. Per riusare una sequenza automatica passa prima gli indici di `explode.ordering.order` in `explode.order`. Il residuo di `tune` riguarda il valore nominale. Controlla ancora la posa risolta, i limiti di fabbricazione e gli altri ostacoli.

## Ricerca adattiva delle interferenze

Usa `motionCheck.adaptive:true` per concentrare i controlli negli intervalli in cui i solidi possono avvicinarsi. Il calcolo parte dagli estremi, oppure dalla griglia iniziale di `samples` o `progress`. Il limite iniziale è 17 pose, o la lunghezza della griglia se maggiore. Con `adaptive:{"budget":12}` fissi un tetto complessivo che include i campioni iniziali. Il massimo rimane 33 pose e 16 coppie. Senza l’opzione resta la modalità a griglia fissa.

Due sfere di raggio 0,01 mm si incontrano lungo una corsa di 10 mm. Cambia `scarto` da 0 a 20 per spostare la corsa lontano dall’ostacolo.

```json
{
 "design":{
  "unit":"mm","params":{"scarto":0},
  "parts":[
   {"name":"punta","radius":0.01,"at":[0,"scarto",0]},
   {"name":"fermo","radius":0.01,"at":[3.7,0,0]}
  ]
 },
 "joints":[{"part":"punta","shift":[10,0,0]}],
 "motionCheck":{"pairs":[{"a":"punta","b":"fermo"}],"adaptive":{"budget":17}}
}
```

Con scarto zero i solidi si toccano o si intersecano da `p=0.368` a `p=0.372`. Nove pose equidistanti saltano tutto l’intervallo. La ricerca adattiva rileva una compenetrazione. Con scarto 20 mm bastano le due pose estreme per dimostrare la separazione su tutto il tragitto.

**Come leggere il risultato**

- `motionCheck.adaptive.separated` elenca gli intervalli in cui tutte le coppie hanno una distanza almeno pari a `lower`, nelle unità del progetto. Il limite supera sia il minimo richiesto sia la tolleranza. `allSeparated:true` richiede questa condizione sull’intero percorso. Ogni coppia ha anche il proprio esito in `adaptive.pairs`.
- `unresolved` elenca gli intervalli privi di questa dimostrazione. `endpointNotClear` indica che almeno un estremo non è libero, `insufficientBound` un limite insufficiente, `unsupportedDrive` una formula senza limite implementato e `numericRange` un limite fuori scala. Un intervallo può rimanere irrisolto anche se uno dei suoi estremi mostra già un contatto. Le osservazioni effettive sono in `motionCheck.pairs` e `firstSampledContact`.
- Quando i campioni sono tutti liberi ma rimangono intervalli irrisolti, lo stato adattivo è `uncertain`. `uncertainCount` conta i singoli campioni dubbi, quindi può essere zero anche in questo caso. `budgetReached` segnala che si è usato il numero massimo di pose. Per approfondire puoi indicare una griglia `progress` più fitta nell’intervallo dubbio.
- `evaluated` conta le pose visitate, `pairTests` i confronti geometrici effettivi. Una coppia già separata su un intervallo riusa il proprio limite se un’altra coppia richiede pose intermedie. In `detail:"full"` tali voci riportano `method:"interval-bound"`, `gap:null` e `lower`. Il minimo osservato esclude queste stime.

**Validità del limite**

Per una traslazione lineare si usa la lunghezza della corsa. Per ogni rotazione si sommano gli angoli assoluti in radianti e si moltiplica per la massima distanza dal perno. Il calcolo include ingombro, traslazioni dei figli e distanza fra perni. La rotazione di una sfera sul proprio centro lascia invariato il volume occupato. Il limite per i due solidi somma i contributi di entrambi. `adaptive.pairs[].speed` è riferito a un’unità di avanzamento p, indipendentemente dalla durata del video.

Se g e h sono le distanze o i limiti inferiori agli estremi, L è il limite relativo e Δp è l’ampiezza dell’intervallo, la distanza lungo il tragitto è almeno il massimo fra `g − L·Δp`, `h − L·Δp` e `(g + h − L·Δp)/2`. Si sottrae una cautela numerica `guard` prima del confronto. Il calcolo usa numeri in doppia precisione.

Il limite è disponibile per `p`, `1-p`, valori numerici costanti positivi o zero e `smooth(a,b,p)` con estremi numerici 0 ≤ a < b ≤ 1, anche con `1-p` come argomento o con `1-smooth(...)`. Per smooth il massimo fattore di velocità è `1.5/(b-a)`. Per altre espressioni valutabili, la ricerca continua a campionare entro il budget e lascia la separazione non dimostrata. Rimangono esclusi segnali esterni, deformazioni delle superfici e simulazioni dinamiche.

## Equilibrio durante il movimento

Usa `motionBalance:true` accanto a `joints` per confrontare il baricentro e gli appoggi in cinque pose nominali. In ogni posa il calcolo blocca idealmente i giunti, sposta le masse con i rispettivi solidi e ricalcola l’inviluppo degli appoggi a terra. Anche un piede può cambiare orientamento o sollevarsi.

Qui un braccio di 4 kg scorre di 400 mm su una base di 4 kg. Il baricentro si sposta della metà della corsa.

```json
{
 "design":{
  "unit":"mm",
  "parts":[
   {"name":"base","at":[0,50,0],"size":[200,100,200],"density":1000},
   {"name":"braccio","at":[0,112.5,0],"size":[800,25,200],"density":1000}
  ]
 },
 "joints":[{"part":"braccio","shift":[400,0,0]}],
 "motionBalance":{"samples":5},
 "detail":"summary"
}
```

| Avanzamento p | X del baricentro in mm | Margine in mm | Stato |
|---|---|---|---|
| 0 | 0 | +100 | inside |
| 0,25 | 50 | +50 | inside |
| 0,50 | 100 | 0 | edge |
| 0,75 | 150 | −50 | outside |
| 1 | 200 | −100 | outside |

Con `detail:"summary"` leggi questi campi di `motionBalance`.

- `firstSampledOutside` individua il **primo campione esterno**, qui a p = 0,75. Vale `null` se nessuna posa risolta risulta esterna. Il momento esatto in cui si oltrepassa il bordo rimane ignoto.
- `minimumObserved` contiene il **margine minimo fra le pose risolte**, qui −100 mm a p = 1. Vale `null` se nessuna posa è risolta. A parità di margine viene conservato il primo campione. Entrambi i risultati includono `projection` in XZ nell’unità del progetto.
- `counts` conta i campioni per stato. `unresolved` li raggruppa per motivo e avanzamento quando il margine è indeterminato. Ad esempio, un piede che perde ogni contatto produce `noContact`. Le densità mancanti rendono irrisolte tutte le pose. Il riepilogo dà priorità a `outside`, poi a `unresolved`, `edge` e `inside`. Controlla sempre i conteggi anche in presenza di una posa esterna.
- Con il dettaglio predefinito trovi anche `observations` con margine, proiezione, altezza del baricentro dal piano e numero di appoggi, se disponibili. Con `full` si aggiungono i riferimenti di ribaltamento di `balance`, la tolleranza effettiva e i problemi di contatto.

Scegli da 2 a 17 pose con `samples` oppure imposta `progress`, per esempio `[0,0.5,0.51,0.75,1]`. Gli estremi 0 e 1 sono obbligatori. Per `floor` e `tolerance` si usano i valori di `balance` se presente, altrimenti il piano a Y zero e la tolleranza del progetto. Puoi sostituirli in `motionBalance`. Il controllo usa le stesse trasformazioni e formule nominali di `motionCheck`, con una propria griglia fissa. Il risultato lascia invariati `pass` e la posa di riposo.

**Limiti del modello quasi statico.** `continuous:false` vale anche se tutti i campioni sono interni. Un braccio può uscire e rientrare fra due pose. Restano valide le ipotesi e le esclusioni di `balance`. Le masse si sommano anche in caso di sovrapposizione. L’eventuale `audit` riguarda solo la posa di riposo e `overlapCheck` rimane `notChecked` nelle pose articolate. Usa `motionCheck` per esaminare le interferenze delle coppie di interesse. Il calcolo serve a preparare l’animazione. Non prevede il ribaltamento dinamico, le reazioni dei giunti o la stabilità durante un’accelerazione e non costituisce una verifica ingegneristica.

## Distinta tecnica per gruppi

Aggiungi `bom:true` a `design_3d` e scegli `detail:"summary"` per ottenere quantità e dimensioni senza elencare una riga per ogni copia. L’esempio ha sei sfere e tre tubi. Ogni tubo copre una distanza di 100 mm fra i centri, accorciata di 5 mm a ogni estremità.

```json
{
 "design":{
  "unit":"mm",
  "parts":[
   {"name":"sx","at":[0,"50*i",0],"repeat":3,"radius":5},
   {"name":"dx","at":[100,"50*i",0],"repeat":3,"radius":5}
  ],
  "members":[
   {"name":"tubo","a":"sx[*]","b":"dx[*]","trim":[5,5],"radius":4,"innerRadius":3,"density":2700}
  ]
 },
 "bom":true,
 "detail":"summary"
}
```

| Gruppo | Quantità | Dimensioni in mm | Lunghezza totale aste | Massa del gruppo |
|---|---:|---|---:|---:|
| 1 · sfere | 6 | Raggio 5 | — | sconosciuta |
| 2 · tubi | 3 | Raggio 4, foro di raggio 3, altezza 90 | 270 mm | circa 0,01603 kg |

**Come si formano i gruppi**

- Le righe di `bom.groups` distinguono scatole (`box`), sfere (`sphere`), cilindri pieni (`cylinder`) e cavi (`tube`). Contano dimensioni e densità in kg/m³. Nomi, ID, posizione, rotazione, colore e finitura non cambiano il gruppo. Le tre misure delle scatole sono ordinate dalla minore alla maggiore.
- Per assorbire piccoli errori di calcolo come `0.1+0.2`, solo la chiave di confronto delle dimensioni usa 15 cifre significative. La densità si confronta esattamente. Le dimensioni mostrate sono quelle del primo esemplare. I totali usano tutti i valori originali. La tolleranza dei vincoli non interviene nel raggruppamento.
- Un’asta e un solido creato direttamente possono appartenere allo stesso gruppo. Solo le aste di `members` contribuiscono a `cuts`. Ogni taglio riporta `length` dopo i due `trim`, `quantity` e `totalLength`. Per le aste rettangolari c’è anche `section` con i lati ordinati. La stessa scatola può essere tagliata lungo assi diversi, quindi un gruppo può avere più tagli.
- `example` indica il nome e l’ID di un esemplare. Con dettaglio `model` o `full`, `parts[i].bomGroup` rimanda a `groups[].id` anche quando il gruppo è su un’altra pagina. Gli ID partono da 1 e seguono l’ordine di prima apparizione nella ricetta risolta. Una modifica al progetto può rinumerarli.

**Totali e limiti**

- Per ogni gruppo, `quantity`, `volumeM3` e `mass` sono riferiti all’intera riga. I volumi sono in m³, le masse in kg, tutte le lunghezze nell’unità di progetto. Una densità assente crea un gruppo separato con `density:null` e `mass:null`.
- `bom.totals` riassume l’intero progetto con `quantity`, `memberCount`, `memberLength`, `volumeM3`, `missingDensityCount`, `knownMass` e `mass`. La massa nota vale `null` quando nessuna densità è disponibile. La massa totale vale `null` anche se manca una sola densità. Nell’esempio la massa nota riguarda i tre tubi.
- La prima pagina contiene fino a 16 gruppi. Usa `"bom":{"offset":0,"limit":8}` per scegliere la pagina. `limit` va da 1 a 32 e `offset` da 0 a 256. Ripeti la richiesta con `offset` pari a `nextOffset` finché quest’ultimo vale `null`. `groupCount` e i totali sono globali. Con distinta e `summary`, gli elenchi `missing` di `massProperties` e `balance` mostrano fino a quattro nomi. Se abbreviati riportano `missingTruncated:true` e `missingCount`.
- Con posizioni irrisolte si ottiene `status:"unresolved"` senza totali. Con geometria risolta la distinta è nominale anche se un controllo fallisce. Verifica `pass` e le interferenze prima di riutilizzare i dati. I volumi e le masse si sommano per pezzo, comprese eventuali sovrapposizioni. Le lunghezze escludono sfridi e spessore dell’utensile.

### Riutilizzare una distinta senza mescolare varianti

Ogni distinta nominale restituisce `bom.revision`. Conserva questa stringa insieme alle righe e ai riferimenti delle parti. Quando chiedi la pagina successiva, rimandala **senza modificarla** nello stesso campo. Reinvia anche il progetto e le opzioni che ti servono. La revisione permette al motore di controllare che le righe appartengano ancora alla stessa distinta.

Prova con il progetto delle sei sfere e dei tre tubi qui sopra. Invia la stessa richiesta a `design_3d` sostituendo `"bom":true` con `"bom":{"limit":1}`. Chiama `prima` il rapporto ottenuto. Contiene il gruppo delle sei sfere, `bom.nextOffset` pari a 1 e `bom.revision`. Per costruire gli argomenti della seconda chiamata in JavaScript, usa il JSON iniziale come `richiesta`.

```js
const secondaRichiesta = {
  ...richiesta,
  bom: {limit: 1, offset: prima.bom.nextOffset, revision: prima.bom.revision}
}
```

La seconda pagina contiene i tre tubi da 90 mm, con la stessa revisione e `nextOffset:null`. Fermati quando `nextOffset` è `null`. I totali di entrambe le pagine comprendono già tutti i nove pezzi.

**Prova di invalidazione**. Sposta le tre sfere `dx` da X = 100 a X = 110 mm modificando `design.parts[1].at[0]` nella seconda richiesta. Con la revisione precedente ricevi l’errore `bom.revision is stale or invalid`. Scarta le vecchie pagine e i riferimenti, riparti con `"bom":{"offset":0,"limit":1}` senza `revision` e usa la nuova stringa per proseguire. Ora ogni tubo misura 100 mm, per 300 mm in totale. Anche una variazione fuori dalla pagina richiesta può invalidare la revisione.

- La revisione considera tutte le parti e le aste risolte a riposo, il loro ordine, nomi, ID, geometria, posizione, orientamento, densità, unità, tolleranza e riferimento spaziale. Un diverso numero di ripetizioni può spostare gli ID automatici. Per mantenerli tra varianti, assegna intervalli `part` espliciti e separati.
- Cambiare pagina, livello di dettaglio, colore o finitura lascia invariata la revisione. La stringa non verifica le pose dei giunti, i risultati diagnostici o il contenuto di un file RVP. Con `bom.status:"unresolved"` mancano sia la revisione sia le righe. Risolvi prima il posizionamento.
- Le richieste con `bom:true` e quelle con il solo `offset` continuano a funzionare. Senza la stringa in ingresso il motore legge la variante corrente senza confrontarla con la precedente.

## Distinta per fase

Con `explode.steps` richiedi `bom.stages:true` per collegare la distinta alla sequenza delle parti mobili. Questa prova monta un coperchio e due fermi sulla stessa base. Le corse in ingresso descrivono l’estrazione. Con `assemble:true` il motore le percorre al contrario.

```json
{"design":{"unit":"mm","params":{"lift":14},"parts":[
  {"name":"body","part":1,"at":[0,0,0],"size":[16,4,8]},
  {"name":"cover","part":7,"at":[0,3,0],"size":[16,2,8]},
  {"name":"cap","part":20,"at":["8*i-4",5,0],"size":[2,2,2],"repeat":2}]},
 "explode":{"assemble":true,"steps":[
  {"parts":["cap[0]","cap[1]"],"axis":"y","travel":"lift"},
  {"parts":["cover"],"axis":"y","travel":8}]},
 "bom":{"stages":true,"limit":1},"detail":"summary"}
```

| Fase eseguita | Indice di origine | Gruppo della distinta | ID delle parti | Corsa in mm |
|---|---|---|---|---|
| Base fissa | — | 1 | 1 | — |
| 0 | 1 | 2 | 7 | −8 lungo Y |
| 1 | 0 | 3 | 20, 21 | −14 lungo Y |

In `bom.stages`, `fixed` elenca i componenti fermi. `direction` vale `assemble` in montaggio e `extract` in smontaggio. Ogni riga di `rows` usa `step` per la fase eseguita e `index` per la posizione nella lista iniziale, entrambe da zero. Gli estremi `from` e `to` sono riferiti all’avanzamento `p` del movimento nativo. `shift` è lo spostamento XYZ nell’unità del progetto. Leggi `explode.steps[step].load` per i carichi quando richiedi `explode.loads:true`.

In `fixed` e in ogni lista `items`, `group` rimanda a `bom.groups[].id` anche quando il gruppo è su un’altra pagina. `quantity` conta gli esemplari in quella lista e `ids` contiene gli ID materiali delle particelle. Uno stesso tipo di pezzo può comparire nella base e in più fasi. Ogni ID compare una sola volta nell’insieme delle liste. Usa `detail:"model"` per ottenere anche nomi, `parts[].bomGroup` e la sorgente se il progetto supera i controlli.

- Controlla `bom.stages.status` e lo stato di ogni riga. Corrispondono al percorso effettivamente verificato. In caso di `interference` o `unresolved` leggi `explode.steps[step].path`. Una distinta completa da sola non verifica ingaggio, stabilità, accesso degli utensili o carichi ammissibili. Se la posizione è irrisolta `bom.status` vale `unresolved` e la sequenza manca.
- Per leggere un’altra pagina mantenendo il riferimento al piano invia `bom:{offset:prima.bom.nextOffset,limit:1,revision:prima.bom.revision,stages:{revision:prima.bom.stages.revision}}`. La seconda revisione include la prima, il verso e le fasi risolte con ordine, indici, nomi e spostamenti. Una corsa modificata può lasciare valida la distinta di riposo e invalidare la sequenza. Riparti allora da `stages:true` e rileggi il percorso. Le due revisioni non verificano il contenuto di un file di particelle.
- Per una richiesta piccola con i soli `design`, `explode`, `bom` e `detail:"summary"`, senza contatti o superfici, il processo può conservare l’ultimo riepilogo con tutti i gruppi entro 64 KiB. Cambiando solo pagina o revisioni di controllo riusa il calcolo e verifica comunque le revisioni. Con il profilo AI puoi leggere `/bom/stages/rows` o una singola fase dal riferimento tramite `vision_get` senza richiedere un’altra pagina.

## Superfici di scatole a contatto

Aggiungi `"bom":{"surface":true}` per misurare la superficie dei gruppi della distinta nella posa nominale. Il calcolo usa le facce dei solidi prima di creare le particelle. Include tutte le parti del progetto anche se chiedi una sola pagina. La superficie libera comprende le pareti interne di una cavità chiusa. La superficie esterna include solo le porzioni a contatto con aria che comunica con l’esterno.

Sei pannelli formano un cubo di lato 3 m con una cavità di lato 1 m.

```json
{
 "design":{
  "unit":"m",
  "parts":[
   {"name":"parete","repeat":2,"size":[3,3,1],"at":[0,0,"2*i-1"]},
   {"name":"piano","repeat":2,"size":[3,1,1],"at":[0,"2*i-1",0]},
   {"name":"lato","repeat":2,"size":[1,1,1],"at":["2*i-1",0,0]}
  ]
 },
 "bom":{"surface":true},
 "detail":"summary"
}
```

| Campo di `bom.surface.totals` | Significato | Area |
|---|---|---:|
| `gross` | Somma delle superfici dei pezzi separati | 100 m² |
| `covered` | Porzioni a contatto, una per ciascuna faccia della coppia | 40 m² |
| `exposed` | Area libera, comprese le pareti della cavità | 60 m² |
| `exterior` | Area che comunica con l’esterno | 54 m² |
| `cavity` | Area che affaccia su aria racchiusa | 6 m² |

`bom.surface.interfaceArea` misura ciascuna interfaccia una volta sola, qui 20 m². L’area coperta è il doppio perché il contatto nasconde una porzione su entrambi i pezzi. Se togli una delle due parti `lato`, l’aria entra nella cavità e tutti i 62 m² liberi diventano esterni. Un passaggio aperto anche molto stretto o tortuoso è sufficiente. Un contatto lungo uno spigolo o un vertice non apre un passaggio. Questa classificazione non misura la visibilità da una camera, l’accesso di uno strumento o la quantità di materiale da applicare.

- Le stesse cinque misure sono disponibili in `bom.groups[].surface` e, con `model` o `full`, in `parts[].surface`. `parts[].area` conserva la superficie originaria. Le aree sono espresse in `bom.surface.unit` (mm², cm² o m²). La distinta raggruppa per dimensioni e densità. Per distinguere colori o finiture dello stesso gruppo usa le singole parti con `full`.
- Sono ammesse scatole e aste rettangolari con le facce parallele ai piani coordinati, anche dopo rotazioni di 90°. Le porzioni di contatto con più vicini vengono sommate solo se i volumi non si sovrappongono. La somma considera il contatto anche fra gruppi diversi. Spigoli e vertici condivisi hanno area nulla.
- `status:"resolved"` indica che il calcolo ha separato anche le cavità. Le facce delimitano celle di dimensioni variabili. L’aria esterna si propaga fra celle adiacenti attraverso facce di area positiva. Oltre 65 536 celle, compreso lo strato esterno, `status:"partial"` e `reason:"cellLimit"` conservano le aree lorde, coperte e libere. `exterior` e `cavity` valgono `null`.
- `status:"unresolved"` senza aree indica intersezioni di volume o geometrie non supportate. `overlapCount` e `unsupportedCount` contano i problemi. `overlaps` e `unsupported` mostrano fino a otto esempi ciascuno, con eventuale volume di intersezione nell’unità di progetto al cubo. Solo le scatole supportate partecipano ai confronti. In caso di quote irrisolte si ferma già la distinta. La diagnosi non cambia `pass`.
- `snappedPlanes` conta le coordinate di faccia ricondotte a un piano vicino per arrotondamento numerico. La soglia su ciascun asse è il minore fra otto epsilon di macchina alla scala del centro e della dimensione e 10⁻¹² della dimensione. Si usa la soglia minore fra le due facce. Non si applica `design.tolerance` per chiudere fessure. Se le coordinate non permettono di ricostruire una dimensione con errore relativo entro 10⁻⁸, il pezzo viene segnalato con `numericRange`.

## Mappa dei contatti della distinta

Con `"bom":{"contacts":true}` ottieni una mappa dei contatti nominali fra tutte le parti, comprese le aste. La mappa usa le stesse distanze geometriche di `audit` e riutilizza le misure già eseguite nella posa di riposo. Puoi usarla anche senza richiedere un audit.

Cinque moduli da 10 mm sono accostati in fila. Il giunto solleva quello centrale.

```json
{
 "design":{
  "unit":"mm","audit":true,"tolerance":0.001,
  "parts":[
   {"name":"blocco","repeat":5,"size":[10,10,10],"at":["10*i",0,0]}
  ]
 },
 "joints":[{"part":"blocco[2]","shift":[0,15,0]}],
 "bom":{"contacts":true},
 "detail":"summary"
}
```

A riposo i quattro contatti formano una sola componente di cinque pezzi. Con `"bom":{"contacts":{"p":1}}` restano due coppie separate e `blocco[2]` risulta isolato. Entrambe le prove usano la stessa riga della distinta. La posizione di riposo ha `p:null`. Un valore numerico da 0 a 1 richiede `joints` e applica le formule di movimento, anche a p = 0. Solo la mappa considera tale posa. La distinta, le superfici e l’audit restano riferiti al progetto di partenza.

**Lettura di `bom.contacts`**

- `counts` conta le coppie distinte per categoria e `pairs` dà esempi con nomi `a` e `b`, ID originali della nuvola in `parts`, ID delle righe della distinta in `groups`, metodo e distanza firmata `gap`. Gli ID restano validi anche se la pagina richiesta non mostra entrambe le righe.
- `touching` indica una misura compresa fra −tolleranza e +tolleranza, estremi inclusi. Vale `design.tolerance` nelle unità del progetto, di base 10⁻⁹. `overlap` indica compenetrazione oltre tolleranza. Le coppie sicuramente separate oltre tolleranza non compaiono. Un limite inferiore insufficiente per escludere il contatto, per esempio con cilindri obliqui, resta `unresolved`. Le soglie `audit.min` e le esclusioni `audit.ignore` si applicano solo all’audit.
- `components` raccoglie insiemi di almeno due parti collegate da una catena di contatti `touching`. `isolated` elenca parti senza contatti, sovrapposizioni o dubbi. `unresolvedGroups` raccoglie separatamente le parti collegate da coppie irrisolte. Una parte può appartenere sia a una componente nota sia a un gruppo dubbio. Le compenetrazioni da sole non uniscono componenti. Con `model` o `full` consulta `parts[].contacts` per i conteggi della parte e gli eventuali ID di componente e gruppo irrisolto.
- Se ci sono giunti, `motionPairs` propone le coppie nominalmente a contatto che coinvolgono almeno una parte articolata. Se la lista contiene elementi, puoi copiarla in `motionCheck.pairs` per una verifica fra pose. Aggiungi a parte gli ostacoli che si incontrano solo durante il moto. I rapporti di parentela dei giunti non implicano contatto. Anche una semplice tangenza puntuale conta come contatto. La mappa non certifica un fissaggio, una trasmissione di carico o la stabilità strutturale.
- `status:"resolved"` indica che tutte le coppie sono classificabili, anche quando si rilevano sovrapposizioni. `partial` indica coppie dubbie o saltate. Se il posizionamento è irrisolto, `status:"unresolved"` rimanda alle quote libere e ai conflitti di `solver`. La mappa non modifica `pass`.

**Limiti di calcolo e risposta**

Con un massimo di 256 parti ci sono al massimo 32 640 coppie. Il motore scarta prima quelle separate dagli ingombri. `reused` conta le misure riprese dall’audit, `additional` quelle eseguite apposta. Il parametro `budget` limita solo queste ultime, da 1 a 4096 con valore iniziale 1024. Gli eventuali candidati rimasti entrano in `skipped` e nelle coppie irrisolte con metodo `budget`. Una posa articolata viene controllata separatamente dall’audit di riposo.

Con `"contacts":{"limit":4,"budget":128}` ogni elenco mostra fino a quattro esempi. `limit` va da 1 a 16, di base 8. `truncated` segnala elenchi abbreviati. Restano disponibili `componentCount`, `isolatedCount`, `unresolvedGroupCount`, la dimensione `size` degli insiemi e i conteggi sulle coppie. La paginazione delle righe della distinta non restringe la mappa.

### Dalla coppia di contatto alla partizione della nuvola

Per dividere una scatola di una nuvola esistente, usa la ricetta di riposo da cui proviene il file. Chiedi `bom:{contacts:true}` a `design_3d`. Anche con `detail:"summary"`, la coppia restituisce gli ID nello stesso ordine dei nomi. Cerca `rigid.fracture.body` fra `a` e `b`.

| Nome | ID originale in `parts` | Gruppo della distinta in `groups` |
|---|---:|---:|
| `a = "beam"` | 71 | 1 |
| `b = "tip"` | 305 | 2 |

Per dividere `beam`, scegli **`partition.part = 71`**. Il gruppo 1 può contenere molte copie. `fracture.firstPart` indica invece il primo ID delle nuove celle. Una coppia di contatto da sola non identifica un punto della superficie né una cella particolare.

Questa funzione prepara la richiesta per `particles`. Passa il rapporto di `design_3d`, la stessa ricetta `rigid` verificata con `particle_catalog`, il progetto, il percorso relativo del file originale come `assets/originale.rvp` e un nome nuovo senza estensione.

```js
function richiestaCelle(rapporto, rigid, project, file, name) {
  const corpo = rigid.fracture.body
  const coppia = rapporto.bom.contacts.pairs?.touching.find(
    q => q.a === corpo || q.b === corpo
  )
  if (!coppia) throw Error('Parte assente dagli esempi di contatto')
  const part = coppia.parts[coppia.a === corpo ? 0 : 1]
  return {project, name, partition: {file, part, rigid}}
}
```

Se la coppia manca dagli esempi, usa `detail:"model"` o `"full"` e cerca `rapporto.parts.find(p => p.name === corpo).part` dopo aver verificato che il pezzo esista. Controlla che la nuvola conservi gli ID e la posa di riposo del progetto. Ogni cella deve ricevere almeno un punto. Per i requisiti del nuovo file e il controllo di `minCount` vedi [Dividere un modello esistente](granular.md#dividere-un-modello-esistente).

**Controllare un punto sul bordo di un taglio**

Il formato `exact` conserva le coordinate `float32` già decodificate. Una quota nominale più precisa può ricadere sul piano di taglio dopo la conversione. Nella prova con scatola da 800 × 200 × 400 mm centrata all’origine, un’unità Vision per mm, `cuts:[[0.2,0.7],[0.6],[0.25,0.75]]` e `firstPart:4400`, il primo taglio X è a −240 mm. A Y = 100 mm e Z = −100 mm si osserva questo risultato.

| X locale nominale in mm | X memorizzata in mm | Cella del contatto nominale | Cella del campione |
|---|---:|---:|---:|
| −240,0001 | ≈ −240,000107 | 4409 | 4409 |
| −240,000001 | −240 | 4409 | 4410 |
| −240 | −240 | 4410 | 4410 |

Sul piano interno si sceglie la cella dal lato positivo dell’asse locale. Per controllare una riga reale, richiedi `detail:"full"` nella posa di riposo. Da Node nella radice del motore usa il percorso locale del file e l’indice della riga a partire da zero.

```js
import {readParticlePack} from './engine/particle-pack.js'

function puntoRvp(file, i, rapporto, corpo) {
  const {rows} = readParticlePack(file, i + 1)
  const pezzo = rapporto.parts.find(p => p.name === corpo)
  if (!pezzo?.size || !pezzo.axes) throw Error('Serve una scatola con dettaglio full')
  const j = 12 * i
  const xyz = Array.from(rows.subarray(j, j + 3))
  const delta = xyz.map((v, k) => (v - pezzo.pivot[k]) / rapporto.frame.scale)
  const locale = pezzo.axes.map(asse => asse.reduce((s, v, k) => s + v * delta[k], 0))
  const frazioni = locale.map((v, k) => v / pezzo.size[k] + 0.5)
  return {part: rows[j + 11], xyz, locale, frazioni}
}
```

Leggi lo stesso indice nel file originale e nella copia partizionata usando sempre il nome della scatola originale. `xyz` contiene le coordinate Vision decodificate. `locale` contiene le coordinate rispetto al centro della scatola, nelle unità del progetto, anche dopo una rotazione. Confronta `frazioni[k]` con i tagli dell’asse k. La posizione deve restare uguale. Per un punto della parte selezionata, `part` riporta prima l’ID originale e poi quello della cella, che può anche riutilizzare lo stesso numero. Per ripetere la prova sintetica in memoria esegui `node tests/shape/test-design-partition.js`.

## Dal progetto al distacco di un gruppo di celle

Prova locale in memoria, senza immagini. Due piedi reggono un ponte. Una sfera lo tocca a un quarto della lunghezza dal bordo sinistro. Passa questo oggetto a `design_3d`.

```json
{
 "design":{
  "unit":"mm","params":{"luce":0,"L":1000,"base":200,"h":125,"dx":"(L-base)/2"},
  "audit":true,
  "parts":[
   {"name":"piede","repeat":2,"size":["base","h",500],"at":["(2*i-1)*dx","h/2",0],"density":160},
   {"name":"ponte","size":["L",500,500],"density":16},
   {"name":"sfera","radius":100,"density":240}
  ],
  "constraints":[
   {"a":"ponte.bottom","b":"piede[0].top","offset":["dx",0,0]},
   {"a":"sfera.bottom","b":"ponte.top","offset":["-L/4","luce",0]}
  ],
  "checks":[{"kind":"gap","axis":"y","a":"ponte","b":"sfera","min":"luce","max":"luce"}]
 },
 "bom":{"contacts":true},"balance":true,"detail":"full"
}
```

La distinta contiene tre righe per quattro pezzi. Ciascun piede pesa 2 kg, il ponte 4 kg e la sfera circa 1,00531 kg. La mappa conferma tre contatti. Con i pezzi idealmente solidali, `balance` trova due appoggi a pavimento e un margine di 250 mm.

Per l’impatto usa la ricetta risolta, alza la sfera di 35 mm e assegna una velocità iniziale di 1 m/s verso il basso. I vincoli del progetto determinano la posa iniziale. Dichiara entrambi i piedi `fixed` nella scena. L’esempio isola l’urto con gravità nulla e senza un pavimento aggiuntivo. In un modulo Node dalla radice del motore, `richiesta` è il JSON precedente.

```js
import {design3d} from './engine/design-3d.js'
import {rigidScene} from './engine/rigid-scene.js'

const scena = {
 "properties":{"piede[0]":{"fixed":true},"piede[1]":{"fixed":true},"sfera":{"velocity":[0,-1,0]}},
 "gravity":[0,0,0],"floor":null,"seconds":0.07,"hz":100,"exchange":{},
 "fracture":{"body":"ponte","mode":"groups","firstPart":10,
  "cuts":[[0.2,0.8],[],[]],"energyPerArea":1.2,"bonds":{"radius":0.1}}
}
const {design} = design3d(richiesta).source
design.params.luce = 35
const {report} = await rigidScene({...scena,design})
console.log(report.exchange.breaks[0],report.fracture.masses)
```

`rigidScene` richiama `rigidDesign` per convertire quote e posizioni in metri. Le velocità sono già in m/s, il raggio di distribuzione del lavoro in metri, l’energia per area in J/m². I tagli sono frazioni lungo X locale. Con `design` basta `exchange:{}`. Se passi invece a `rigidScene` i corpi già convertiti da `rigidDesign`, per lo scambio metrico imposta `exchange:{metresPerUnit:1,kilogramsPerUnit:1}`.

La prova dura sette passi a 100 Hz. Al quarto passo la cella 10 si separa, mentre 11 e 12 condividono il movimento. Le tre masse sono 0,8, 2,4 e 0,8 kg. Gli ID delle celle sostituiscono l’ID originale del ponte e sono distinti dai gruppi della distinta. Il tempo registrato di 0,04 s è quello del passo del risolutore. Il percorso libero di 35 mm a 1 m/s richiederebbe 0,035 s.

Puoi ripetere la verifica con `node tests/shape/test-design-rigid-groups.js`. L’esempio usa piedi alti 125 mm per mantenere la quota di contatto esattamente rappresentabile in metri. Con altre quote l’arrotondamento vicino alla tangenza può cambiare quali contatti il risolutore tratta contemporaneamente e quindi l’impulso. Le soglie di rottura sono sintetiche e servono alla prova di animazione.

## Esploso di montaggio

In `design_3d` affianca a `design` il campo `explode` in alternativa a `joints`. Con `{"axis":"y","gap":10,"fixed":"base","groups":[["lid","pin"]]}` la base rimane ferma e il perno segue il coperchio. La distanza richiesta è nelle unità del progetto. Anche una formula dimensionale è ammessa. Ogni parte non elencata forma un gruppo a sé. Per le ripetizioni usa i nomi risolti come `pin[0]`. Il massimo è di 32 parti in movimento.

L'asse globale è `y` se omesso. I gruppi sono ordinati per centro dell'ingombro lungo l'asse e poi per ID minimo. Senza `fixed` resta fermo il primo gruppo. Il motore aggiunge lo spazio mancante tra le proiezioni degli ingombri, senza ridurre distanze maggiori. `explode.groups[].shift` è lo spostamento nominale. `set.motion` lo converte nella scala Vision. Con `p=0` le parti sono montate e con `p=1` sono separate. L'origine, la distinta e `source.design` restano a riposo. Scegli un'inquadratura che includa anche gli spostamenti.

Controlla `explode.path` separatamente da `pass`. La verifica riguarda le coppie che cambiano posizione relativa durante la traslazione simultanea. Esclude i pezzi che si muovono insieme. Per verificare una sequenza usa [l'ordine di smontaggio](#ordine-di-smontaggio). Usa anche `design.audit` per il progetto iniziale.

- `interference` segnala compenetrazione oltre la tolleranza. `first` riporta la prima coppia trovata in ordine di ingresso e l'intervallo `enter`–`exit` sul progresso normalizzato.
- Per due scatole si intersecano gli intervalli di sovrapposizione sui possibili assi separatori. Il [solutore rigido](granular.md#urti-rapidi-in-traslazione) riusa lo stesso calcolo con `linearCCD:true` prima di applicare l’impulso. Per confrontare l’ingresso imposta la tolleranza geometrica a zero e usa la stessa corsa relativa. L’uscita teorica dell’esploso assume che i corpi continuino la corsa senza rimbalzare. Per due sfere si usa la distanza tra i centri. Tra una sfera e una scatola anche inclinata si calcolano ingresso e uscita rispetto a facce, spigoli e vertici con la tolleranza del progetto. Una tangenza isolata è ammessa.
- Per cilindri ad assi paralleli, anche di verso opposto, si incrociano l'intervallo assiale e il passaggio nella sezione anulare. Un perno che si sfila lungo il foro può quindi risultare libero e lo stesso perno estratto di lato può urtare la parete. Se attraversa entrambe le pareti, `first.intervals` elenca le due finestre disgiunte. Il percorso usa le dimensioni nominali, anche quando il controllo di accoppiamento include gli scostamenti di fabbricazione.
- Fra una scatola e un cilindro pieno o cavo il controllo continuo vale quando l’asse del cilindro è parallelo a uno degli assi locali della scatola. Vedi [Guida rettangolare e boccola](#guida-rettangolare-e-boccola).
- Per le altre combinazioni le proiezioni possono provare la separazione. Se non bastano, il contatore `unresolved` aumenta e `unknown` mostra una coppia da esaminare con `motionCheck`.
- `clear` vale per le sole coppie verificate secondo questa tolleranza. `stationary` indica che non ci sono spostamenti relativi da verificare. Per un esempio modificabile in due richieste leggi “Misurare un esploso” nella guida `ai`.

## Guida rettangolare e boccola

Una guida di sezione 2 × 6 mm può scorrere lungo l’asse di un foro di raggio 5 mm. Se la guida attraversa la boccola di lato, incontra entrambe le pareti anche quando la posizione iniziale e quella finale sono libere. Puoi misurare i due passaggi con una sola fase.

```json
{"design":{"unit":"mm","tolerance":0,"parts":[
  {"name":"boccola","part":5,"radius":8,"innerRadius":5,"height":12,"at":[0,0,0]},
  {"name":"guida","part":9,"size":[2,4,6],"at":[-12,0,0]}]},
 "explode":{"steps":[{"parts":["guida"],"axis":"x","travel":24}]}}
```

- Il centro della guida si muove da X = −12 a X = +12 mm. A distanza 9 mm dall’asse, il lato vicino è tangente alla superficie esterna. A distanza 3 mm il vertice lontano dista esattamente 5 mm dall’asse, perché le sue coordinate trasversali hanno valori assoluti 4 e 3 mm.
- La prima parete viene attraversata tra `p=0.125` e `p=0.375`, la seconda tra `p=0.625` e `p=0.875`. Leggi entrambe in `explode.path.first.intervals`. La coppia conta una sola volta in `blocked`. Per una sola finestra bastano `first.enter` e `first.exit`.
- Per provare l’estrazione lungo il foro imposta `guida.at` a `[0,0,0]` e `axis` a `"y"`. A centro coincidente il vertice più lontano dista √10 mm dall’asse. L’esito diventa `clear`.

Durante la traslazione il motore interseca l’intervallo di sovrapposizione assiale con quello in cui il rettangolo incontra la sezione esterna del cilindro. Per il foro esclude il tratto in cui tutti e quattro i vertici rientrano nella sezione interna. Le tangenze sono ammesse. La condizione di interferenza usa lo stesso margine nominale di `clearance` sotto `-design.tolerance`. L’asse può essere inclinato rispetto agli assi del progetto purché rimanga perpendicolare a una faccia della scatola.

Il risultato alimenta `explode.path`, la ricerca dell’ordine e la distinta per fase. Per controllare una variante usa di nuovo la geometria risolta. La prova non include deformazioni, tolleranze di fabbricazione, spinte di contatto o risposta dinamica. `motionCheck.sweep` conserva la propria lista di forme supportate.

## Ordine di smontaggio

Usa `explode.steps` in alternativa a `gap`. Una fase trasla insieme le parti elencate lungo un asse globale. `travel` è una distanza con segno diversa da zero, anche come formula nelle unità del progetto. Ogni parte mobile può apparire una sola volta nell'intera sequenza. Le parti omesse restano ferme. Limiti di 32 fasi e 32 parti mobili in tutto. I campi `axis`, `gap`, `groups` e `fixed` a livello di `explode` appartengono alla modalità simultanea.

```js
import {design3d} from './engine/design-3d.js'
const design = {unit:'mm',params:{stroke:20},parts:[
  {name:'boccola',at:[0,0,0],radius:5,innerRadius:3,height:10},
  {name:'perno',at:[0,1,0],radius:2,height:8},
  {name:'fermo',at:[0,10,0],radius:2,height:2}
]}
const steps = [
  {parts:['perno'],axis:'y',travel:'stroke'},
  {parts:['fermo'],axis:'y',travel:'stroke+8'}
]
const blocked = design3d({design,explode:{steps}})
const open = design3d({design,explode:{steps,order:'auto'}})
console.log(blocked.explode.path,open.explode.ordering)
```

Spostando prima il perno si attraversa il fermo tra il 10% e il 35% del moto. Proseguendo idealmente oltre l'ostacolo si incontra di nuovo la stessa coppia fra il 60,71% e il 78,57%. All'inizio, a metà e alla fine le parti sono libere. Il controllo continuo trova entrambe le interferenze. Estraendo prima il fermo con `order:[1,0]` si arriva alle stesse pose finali senza attraversamenti. Il controllo usa le posizioni raggiunte in ogni fase.

- Senza `order` si segue la lista. Una permutazione degli indici a partire da zero cambia solo la sequenza. Ogni fase ha durata uguale. `set.motion` segue il parametro globale `p` da 0 a 1. Per rientrare nella posa montata con il tempo crescente usa [assemble](#montaggio-dallesploso).
- `explode.steps` in uscita segue l'ordine temporale. Ogni riga indica l'indice originale `index`, le parti, la traslazione `shift`, la finestra `from`–`to` e il proprio `path`. In `first.step` e `unknown.step` la numerazione è temporale da zero. Gli intervalli di interferenza sono sempre sul progresso globale. I totali di `explode.path` contano le coppie per fase. Una coppia può essere conteggiata più volte.
- Con `order:"auto"` il motore verifica entrambi gli ordini relativi di ogni coppia di gruppi mobili. Durante una traslazione ogni altro gruppo si trova alla posa iniziale o finale. Questo permette di ordinare le precedenze senza enumerare tutte le permutazioni. A parità di scelta si usa il primo indice libero. `ordering.comparisons` conta i confronti fra parti mobili usati nella ricerca. `path.tested` conta le verifiche del percorso scelto, compresi gli ostacoli fissi.
- Leggi `explode.ordering.status` e `order`. `clear` indica un percorso libero per le coppie che cambiano posizione relativa. `unresolved` conserva una sequenza senza ostacoli dimostrati ma con coppie incerte. `interference` indica che nessun ordine evita tutte le interferenze dimostrate con queste corse. Se le precedenze formano un ciclo, `cycle` elenca gli indici in conflitto e viene mostrata la sequenza iniziale per diagnosi. `stationary` indica che tutte le parti si muovono insieme.
- La ricerca mantiene fisse corse, assi e gruppi. Non valuta accesso degli utensili, attrito, rotazioni, tolleranze di produzione o equilibrio. Controlla separatamente `pass` e l'audit iniziale. Una traiettoria bloccata conserva il movimento per ispezione. Con `motionBalance` puoi controllare l'appoggio a pose campionate assumendo le parti solidali a ogni posa. Con `bom.contacts.p` puoi leggere i contatti a un istante.

Con `motionCheck.adaptive` sulle fasi generate il limite di spostamento comprende solo le porzioni di corsa attive nell'intervallo. Due parti della stessa fase hanno velocità relativa nulla. Nel caso sopra, per la coppia perno–fermo nell'ordine libero bastano tre pose per dimostrare la separazione su tutto il tragitto. La stessa garanzia non si estende automaticamente a espressioni `clamp` scritte a mano nei giunti.

## Montaggio dall’esploso

Aggiungi `assemble:true` a `explode` per partire dalle parti separate a `p=0` e arrivare alla posa del progetto a `p=1`. Conserva gli assi, i segni delle corse e l’ordine di **smontaggio** della ricetta. Il motore genera il percorso inverso e i giunti di `set.motion` per le particelle. La geometria di `source` resta quella dell’assieme montato.

Con il perno e il fermo dell’esempio precedente usa `explode:{steps,order:"auto",assemble:true}` e `detail:"full"`. La ricerca trova l’ordine di estrazione `[1,0]` in `explode.ordering.order`. Il ritorno segue `explode.assemblyOrder`, qui `[0,1]`.

| Intervallo di p | Parte | Centro lungo Y all’inizio e alla fine | Spostamento lungo Y |
| --- | --- | --- | --- |
| 0–0,5 | Perno | 21 → 1 mm | −20 mm |
| 0,5–1 | Fermo | 38 → 10 mm | −28 mm |

- In `explode.steps` leggi le fasi in ordine di esecuzione. Ogni riga mantiene l’indice di ingresso `index`. I nomi in `parts`, gli ID numerici in `ids` e i centri in `centers` sono in corrispondenza. Il dettaglio completo aggiunge `start` ed `end` per ciascun centro nel riferimento e nelle unità del progetto.
- Con `gap` il rientro è simultaneo. Sia nelle fasi sia nei gruppi, `shift` in uscita indica lo spostamento effettivo nel verso richiesto.
- Il motore verifica il percorso nel verso di montaggio. Il primo ostacolo può cambiare e le due pareti di un foro possono essere attraversate nell’ordine opposto. Controlla `explode.path`, poi il gioco con `motionCheck.sweep` o [l’inserimento con tolleranze](#inserimento-lungo-la-corsa). Un percorso bloccato resta ispezionabile. Per regolare una quota su un ordine automatico copia `ordering.order` in `order` e mantieni `assemble:true`.
- La ricerca automatica può riusare i confronti fra gruppi mobili invariati dell’ultimo piano. `ordering.comparisons` indica il numero di confronti logici anche quando vengono riusati. Gli ostacoli fissi e il percorso effettivo sono ricontrollati a ogni richiesta.

### Massa e variazione di energia per fase

Con `steps` aggiungi `loads:true` per stimare il peso di ciascun gruppo e la variazione di energia potenziale gravitazionale, in montaggio o smontaggio. La densità delle parti mobili va espressa in kg/m³. Nella riga `load` leggi `massKg`, `weightN`, `startCenter` ed `endCenter` del baricentro nelle unità del progetto. Il calcolo di `deltaPotentialJ` moltiplica massa, gravità di 9,81 m/s² e variazione di Y in metri.

Abbassare di 250 mm un coperchio da 4 kg riduce l’energia di 9,81 J. Alzare di 150 mm un blocco da 2 kg la aumenta di 2,943 J. Una slitta orizzontale da 1,5 kg contribuisce con zero. In `explode.loads`, `liftJ` vale 2,943, `lowerJ` vale 9,81 e `netJ` vale −6,867. `heaviestStep` è l’indice cronologico da zero della prima fase con la massa massima.

Se manca una densità del gruppo, la fase indica i nomi in `load.missing`. `complete` vale `false` e i totali e l’indice sono `null`. Le altre fasi restano misurabili. Le parti fisse sono escluse. La stima somma le masse dei singoli solidi anche in presenza di sovrapposizioni. Non comprende accelerazione, attrito, forze d’inserimento o consumo di un attuatore. Per leggere le fasi da riferimento vedi la [guida AI](ai.md#montare-da-un-esploso).

## Flessione di una singola trave

Aggiungi `bending` a una richiesta `design_3d`. Il programma legge la sezione e la lunghezza risolte della parte. Specifica forza in newton e modulo di Young in GPa. Non ricava la rigidezza dal colore o dalla densità.

```js
import {design3d} from './engine/design-3d.js'
const design = {unit:'mm',params:{h:10},parts:[
  {name:'rail',at:[0,0,0],size:[300,'h',20]}
]}
const bending = {part:'rail',axis:'x',loadAxis:'y',
  support:'cantilever',forceN:10,youngGPa:200}
console.log(design3d({design,bending}).bending)
```

Gli assi sono locali e distinti. `axis` segue l'intera luce e `loadAxis` la direzione trasversale del carico. Per aste generate, cilindri e tubi la lunghezza è lungo Y locale. `cantilever` assume un incastro e una forza in punta. `simplySupported` assume due appoggi alle estremità e una forza centrale. Il risultato riporta i massimi in valore assoluto. Con i dati di esempio si ottengono 3 N·m, 9 MPa e 0,27 mm. Aumentando `h` da 10 a 20 mm a parità di larghezza la freccia elastica scende a 0,03375 mm.

Puoi sommare un carico uniforme su tutta la luce e il peso proprio. Questo esempio riprende la trave precedente e confronta tre materiali ipotetici mantenendo fisse le dimensioni.

```js
design.parts[0].density = 7800
const result = design3d({design,bending:{...bending,
  uniformNPerM:8,selfWeight:true,samples:5,deform:true,
  variants:[{name:'A',density:2700,youngGPa:70},
            {name:'B',density:5000,youngGPa:100}]
}})
const {massKg,totalForceN,reactionsN,maxDeflectionMm,variants,profile} = result.bending
const source = result.deformedSource
```

- `forceN` è obbligatorio. Impostalo a zero per il solo carico distribuito. `uniformNPerM` è espresso in N/m e non comprende il peso della parte. Occorre un carico totale positivo e i contributi devono essere concordi.
- Con `selfWeight:true` servono la densità della parte in kg/m³ e un asse di carico verticale. Tutti i carichi sono diretti verso −Y globale. Il motore aggiunge il peso della sola trave con g = 9,81 m/s². Altrimenti usa il verso positivo di `loadAxis` locale e omette il peso proprio. `reactionsN` contiene i moduli delle reazioni trasversali. Il momento all'incastro è `maxMomentNm` per la mensola.
- Ogni variante (da 1 a 8) richiede nome distinto, densità e modulo espliciti. La forma viene risolta una volta. Con il peso proprio cambia anche il carico totale. Per confrontare sezioni diverse usa [compare](#confrontare-sezioni-sotto-carico) con un solo materiale.
- `samples` dispari da 3 a 33 restituisce il profilo della linea media del materiale di base. La distanza `xM` parte dall'estremità locale negativa, incastrata per la mensola. Ogni riga riporta anche il punto deformato nelle unità dell'assieme, freccia in mm, momento in N·m e tensione della fibra estrema in MPa.
- Con `deform:true`, geometria valida e dettaglio `model` o `full`, usa `deformedSource` come sorgente di particelle. La sezione segue la tangente della linea media a pieno carico. Restano invariati ordine e identificatori dei punti e le altre parti. `source`, distinta e controlli di interferenza si riferiscono alla geometria indeformata. L'esploso e gli eventuali giunti non ricalcolano la risposta elastica.

La seconda prova dà 0,468 kg, 16,99108 N totali e 0,340785 mm di freccia in punta. Per passare dalla posa a riposo a quella caricata, invia a `particles` la ricetta `{source:result.source,target:result.deformedSource,count:128,set:{morph:'p'}}`. Il passaggio interpola le due nuvole e non simula la dinamica del carico.

Il modello di Eulero–Bernoulli assume una trave snella uniforme, materiale omogeneo elastico lineare e piccoli spostamenti. Controlla `spanToDepth` e `deflectionToSpan`. Sono esclusi deformazione a taglio, giunti, instabilità, urti, riempimento di stampa e rottura. Il calcolo non determina il carico ammissibile. `pass` riguarda il modello geometrico.

### Margine sulla forza puntuale

Con `bending.forceLimit` specifichi una soglia di tensione in MPa, una di freccia in mm o entrambe. Ogni soglia deve essere positiva. L’esempio riprende la mensola di 300 × 10 × 20 mm. Applica 10 N in punta e 8 N uniformemente distribuiti lungo i 300 mm. Le soglie sono ipotetiche.

```js
const check = design3d({design,bending:{...bending,
  uniformNPerM:8/.3,
  forceLimit:{maxStressMPa:14.4,maxDeflectionMm:.405},
  variants:[{name:'A',density:5000,youngGPa:200,stressLimitMPa:10.8}]
}})
const base = check.bending.forceLimit
const alternative = check.bending.variants[0].forceLimit
```

Per la mensola di base, 12 N in punta raggiungono insieme le due soglie (`governing:"both"`). Restano 2 N rispetto ai 10 N applicati. La variante A mantiene la stessa rigidezza e impone una tensione più bassa. A 8 N raggiunge la soglia di tensione, quindi il margine è −2 N. Con `selfWeight:true` il motore ricalcola il peso di ciascuna variante prima di ricavare il margine. Il modulo elastico non determina la resistenza.

- `byStressN` e `byDeflectionN` indicano le forze puntuali per ciascun criterio. Un criterio assente restituisce `null`. La variante eredita le soglie comuni e può impostare il proprio `stressLimitMPa`.
- `forceN` nel risultato `forceLimit` è la forza puntuale totale al primo limite. `marginN` sottrae la forza puntuale già applicata. `withinLimits` comprende il margine zero, `aboveLimit` indica margine negativo.
- Con `distributedOverLimit` il carico distribuito supera già una soglia anche a forza puntuale nulla. Il relativo valore per criterio è negativo e sia `forceN` sia `marginN` valgono `null`. Il modello considera solo carichi concordi.
- A carico distribuito totale W costante, la tensione è proporzionale a P + W/2. La freccia è proporzionale a P + 3W/8 per la mensola e a P + 5W/8 fra due appoggi. L’inversione usa queste relazioni, senza simulare una successione di forze.

Il risultato è una stima condizionata alle soglie fornite e alle ipotesi precedenti. La deformazione conserva la forza applicata. `pass` rimane indipendente dal margine. Con `compare` la selezione segue le soglie di `compare` e la stima riguarda la sezione restituita. Per cambiare la selezione modifica i criteri di `compare`.

## Confrontare sezioni sotto carico

Con `compare` varia un parametro numerico di `design.params` su 1–12 valori distinti. Il motore risolve il montaggio per ogni quota e stima la flessione della parte indicata in `bending`. In questa prova ipotetica una mensola deve conservare almeno 2,5 mm di gioco sopra un fermo. Il progetto usa centimetri.

```js
import {design3d} from './engine/design-3d.js'
const design={unit:'cm',params:{width:3},parts:[
 {name:'rail',size:[100,2,'width'],at:[0,0,0],density:2700},
 {name:'stop',size:[14,1,6],at:[45,-2.2,0]}
],checks:[{kind:'clearance',a:'rail',b:'stop',min:.25}]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',
 forceN:25,youngGPa:200,selfWeight:true,deform:true}
const compare={param:'width',values:[3,1,2],check:0,minLoadedGap:.25,apply:true}
const result=design3d({design,bending,compare})
console.table(result.compare.rows)
```

A riposo il gioco è 7 mm. Con larghezza 2 cm il limite inferiore sotto carico è circa 3,325 mm e la mensola pesa 1,08 kg. La sezione da 3 cm è più pesante. Per 1 cm il limite è solo 0,153 mm, insufficiente per confermare il requisito. Il motore sceglie 2 cm.

- Dichiara almeno uno fra `maxMassKg` della sola trave, `maxDeflectionMm`, `maxStressMPa` e `minLoadedGap` nelle unità del progetto. Ogni riga riporta massa, carico totale in N, tensione e freccia massime. Con il peso proprio attivo cambia anche il carico.
- `compare.lightest` è il valore del parametro della trave più leggera fra le righe `withinLimits`. A massa identica prevale la prima. `outsideLimits` indica limiti superati, `unresolved` dati mancanti o prova insufficiente. Leggi i codici di `failed`. Con massa sconosciuta la riga resta esclusa.
- Senza `apply` il modello restituito conserva la quota iniziale. Con `apply:true` la scelta passa a quote, distinta, giunti, `source` e, se richiesta, `deformedSource`. Se nessuna variante passa, `lightest:null`, `applied:false`, `pass:false` e nessuna sorgente. Vedi anche [l’esempio AI](ai.md#scegliere-la-sezione-più-leggera).
- Per cambi dei soli limiti o di `apply` il processo può riusare l’ultima tabella delle misure e risolvere solo il modello da restituire. I risultati restano locali. Il confronto richiede al massimo 64 parti, 128 verifiche e 512 equazioni. Mantieni valide le dimensioni, le identità delle parti e le ipotesi della trave. Usa `tune` e `bending.variants` separatamente.

### Gioco e limiti del confronto

Tutte le verifiche di `design.checks` e l’eventuale `audit` contano. `compare.check` seleziona l’indice della misura da mostrare in `checkValue` dopo l’espansione. Con `lowerBound:true` si tratta di un limite inferiore. Per una verifica in movimento imposta `check:"sweep"` con `motionCheck.sweep:true`. Servono giunti lineari o fasi in ordine fisso. Solo `sweep.status:"clear"` su tutte le coppie richieste può passare. Equilibrio, resto del percorso di smontaggio e campioni vanno esaminati a parte sulla variante finale.

Con `minLoadedGap` serve un controllo `clearance` o `gap` fra la trave e un altro pezzo, oppure `sweep` con la trave in ogni coppia. Il modello applica il carico alla sola trave. `displacementBoundMm` somma alla freccia massima la corda percorsa dalla fibra estrema per rotazione della sezione. Per profondità D e massima pendenza assoluta s della linea media, la corda è D × sin(arctan(s) / 2). L’estremo di pendenza si trova in punta per la mensola o all’appoggio per la trave appoggiata.

`loadedGapLower` sottrae questo spostamento dal gioco nominale dopo la conversione di unità. Occorre un limite positivo almeno pari alla richiesta. Un valore insufficiente lascia il gioco da verificare. Non dimostra una collisione. Il limite vale per la deformazione elastica modellata, con gli altri componenti rigidi. Non copre deformazioni degli appoggi, tolleranze di produzione, urti o instabilità. Il rispetto dei limiti forniti non certifica il pezzo.

## Tolleranze di accoppiamento

Nel controllo `bore` il perno `a` e la boccola `b` devono avere assi paralleli, anche di verso opposto. Ometti `fit` per il solo gioco radiale nominale. Per provare gli estremi di fabbricazione aggiungi al controllo un oggetto come questo.

```js
const check = {
  kind:'bore', a:'perno', b:'boccola', min:0.2,
  fit:{shaft:[-0.02,0.04],hole:[-0.04,0.02],radial:0.03,axial:0.1,minOverlap:5}
}
```

Le quote geometriche usano le unità del progetto. Le cinque voci seguenti sono facoltative e valgono zero se omesse. Sono ammesse formule e indici di ripetizione. Per considerare anche la temperatura aggiungi [thermal](#gioco-e-temperatura).

| Voce | Significato |
|---|---|
| `shaft` | Scostamenti inferiore e superiore sul diametro esterno del perno |
| `hole` | Scostamenti inferiore e superiore sul diametro interno della boccola |
| `radial` | Massimo spostamento relativo aggiuntivo degli assi nel piano trasversale |
| `axial` | Massimo spostamento relativo aggiuntivo lungo l'asse |
| `minOverlap` | Lunghezza minima richiesta di inserimento |

I primi due intervalli sono firmati e ordinati. Gli altri tre valori sono non negativi. Gli estremi possono combinarsi indipendentemente. Il calcolo considera cilindri ideali con raggi e centri variabili. Le quote restano alla temperatura di riferimento se ometti `thermal`. Sono esclusi errori angolari, ovalizzazione, variazioni di lunghezza e deformazioni da carico. `design.tolerance` resta la tolleranza numerica di confronto del progetto. Mantienila piccola rispetto alle quote da verificare.

Nel risultato `nominal` indica il gioco radiale nominale sul lato più stretto, tenuto conto del decentramento. `fit.diametral` misura gli estremi della differenza tra i diametri. `fit.radial` misura gli estremi del gioco sul lato più stretto. Il gioco peggiore è metà della differenza diametrale minima meno il decentramento massimo. `min` e `max` si applicano rispettivamente all'estremo inferiore e superiore di questo intervallo radiale. `fit.overlap` misura gli estremi della lunghezza comune lungo l'asse. La sola tangenza delle basi non basta. Se l'inserimento può annullarsi il controllo fallisce e `value` vale `null`.

Con il foro di raggio 5 mm e decentramento 0,1 mm dell'esempio iniziale, il perno di raggio 4,7 mm lascia 0,2 mm nominali e solo 0,13 mm nel caso peggiore. Aggiungendo gli scostamenti dell'esempio, `tune` usa il valore peggiore e trova un raggio di circa 4,63 mm per lo stesso obiettivo di 0,2 mm. Per leggere anche i controlli superati scegli `detail:"model"` o `"full"`. La guida AI contiene una variante modificabile in “Verificare il gioco foro-perno”.

## Gioco e temperatura

Per stimare come cambia il gioco fra due materiali in equilibrio termico, inserisci i due coefficienti di dilatazione lineare e l’intervallo di variazione della temperatura. Le tre voci di `fit.thermal` sono obbligatorie. I dati di questa prova sono ipotetici.

```json
{"design":{"unit":"mm","params":{"r":4.7},"parts":[
  {"name":"perno","at":[0.1,0,0],"height":8,"radius":"r"},
  {"name":"boccola","at":[0,0,0],"height":12,"radius":8,"innerRadius":5}],
 "checks":[{"kind":"bore","a":"perno","b":"boccola","min":0.128,"max":0.2505,
  "fit":{"shaft":[-0.02,0.04],"hole":[-0.04,0.02],"radial":0.03,"axial":0.1,"minOverlap":5,
   "thermal":{"deltaK":[-20,80],"shaftPPM":23,"holePPM":12}}}]}}
```

- `deltaK` contiene le variazioni minima e massima rispetto alla temperatura delle quote dichiarate. Con riferimento a 20 °C, la prova va da 0 a 100 °C. Usa due valori uguali per una temperatura sola.
- `shaftPPM` e `holePPM` sono i coefficienti del perno e del materiale della boccola in parti per milione per kelvin. La variazione è comune ai due pezzi. Dopo gli scostamenti sul diametro, ciascuna quota diventa `D × (1 + coefficiente × deltaK / 1000000)`. Entrambi i fattori devono rimanere positivi. Il gioco varia linearmente a ogni estremo di fabbricazione, quindi bastano le due temperature limite.
- In `checks[0].fit.thermal`, `reference` conserva gli estremi **diametrali** alla temperatura di riferimento e `criticalK` riporta le variazioni che producono rispettivamente il minimo e il massimo. A parità si usa la variazione inferiore. Leggi i limiti aggiornati in `fit.diametral` e `fit.radial`.
- `radialWindowK` restringe l’intervallo richiesto alle variazioni che soddisfano i soli vincoli radiali `min` e `max`, con la tolleranza numerica del progetto. Vale `null` se non ne rimane nessuna. Per superare il controllo serve l’intero intervallo, insieme all’ingaggio richiesto. Con `motionCheck.insertion` leggi anche `minimum.deltaK`, `maximum.deltaK` e `radialWindowK` sul percorso quando esiste ingaggio possibile.

Nella prova il gioco radiale a riferimento va da 0,13 a 0,25 mm. A +80 K il diametro minimo del foro è 9,96 × 1,00096 mm e quello massimo del perno è 9,44 × 1,00184 mm. La semidifferenza meno 0,13 mm di decentramento lascia **0,126096 mm**. A −20 K il gioco massimo è **0,250955 mm**. Le soglie richieste sono rispettate solo fra circa −10,47 e +40,98 K. Il progetto fallisce su tutta l’escursione richiesta. Prima di correggere il raggio con `tune`, verifica che si possano soddisfare entrambi i limiti. Puoi provare altre quote con `compare` e ricontrollare il limite superiore.

Il modello considera dilatazione radiale libera e uniforme a coefficienti costanti. Impiega le tolleranze della posizione e dell’ingaggio dichiarate, mantenendo invariati lunghezze, assi, masse, traiettorie e geometria delle particelle. `nominal`, `nominalMinimum` e `nominalInterference` restano a riferimento. Verifica a parte vincoli termici, gradienti, deformazioni, interferenze con altri pezzi e dati dei materiali sul campo di temperatura effettivo.

## Inserimento lungo la corsa

Per capire se un perno entra nella boccola, verifica il gioco anche prima della posizione finale. Aggiungi `motionCheck:{insertion:0,samples:2}` per riusare il primo controllo `bore` con `fit` e minimo radiale non negativo. L’indice parte da zero nell’elenco completo dopo l’espansione delle ripetizioni. Con `fit:{}` provi le sole quote nominali. Se ometti `pairs`, i campioni usano la coppia del controllo. Puoi specificare altre coppie per il campionamento.

Usa cilindri ad assi paralleli, anche di verso opposto. Entrambi possono traslare. Sono ammessi giunti senza genitore e senza rotazioni, con `drive:"p"` oppure `"1-p"`, e gli esplosi a una o più fasi. Puoi partire dall’assieme a riposo e ripercorrere l’estrazione in senso inverso. Se parti con il perno fuori, il controllo statico può fallire per assenza di ingaggio. In quel caso rimane disponibile la diagnosi della corsa, mentre `source` e `set.motion` richiedono `pass:true`.

Leggi `motionCheck.insertion` separatamente da `pass`, `explode.path` e dal risultato a campioni. Per ogni fase il motore calcola la distanza assiale fra i centri e la confronta con la semisomma delle lunghezze. La tangenza delle basi da sola non crea un intervallo di ingaggio.

- `possible`, `nominal` e `guaranteed` elencano gli intervalli di avanzamento con sovrapposizione assiale positiva rispettivamente per almeno un errore assiale ammesso, a quote nominali e per ogni errore assiale ammesso. I bordi restituiti comprendono le posizioni limite, anche dove l’ingaggio si annulla.
- `minimum` e `maximum` sono gli estremi del gioco radiale sul lato più stretto, con tutti gli scostamenti di `fit` durante i tratti possibili. `nominalMinimum` considera solo il tratto nominale senza scostamenti. Leggi `gap` nelle unità del progetto, `p` sull’intera corsa e `step` come indice da zero della fase eseguita. Senza il tratto corrispondente l’estremo vale `null`.
- `peakOverlap.value` è il maggiore ingaggio assiale garantito al medesimo avanzamento `peakOverlap.p` per tutte le posizioni ammesse. Non indica che il perno rimanga inserito per tutta la corsa.
- `nominalInterference` segnala la compenetrazione del materiale nominale oltre la tolleranza numerica, anche fra due campioni. Un perno che passa interamente **fuori** dalla boccola può avere gioco di inserimento negativo senza incontrare la parete. Un margine insufficiente agli estremi di fabbricazione da solo non prova un urto nominale.

Lo stato `clear` richiede il rispetto di `min` e dell’eventuale `max` del controllo, e ingaggio garantito positivo di almeno `fit.minOverlap` in qualche posizione. Gli esiti `noOverlap`, `belowMinimum`, `aboveMaximum` e `insufficientOverlap` riportano il primo requisito mancato in quest’ordine. `unresolved` indica assi o movimento non supportati. Il calcolo usa `design.tolerance` e considera cilindri rigidi ideali. Attrito, deformazione, disallineamento angolare, altri ostacoli e forza di montaggio richiedono verifiche distinte.

### Esempio di regolazione del perno

Un perno alto 8 mm di raggio 4,5 mm è decentrato di 0,1 mm in una boccola alta 12 mm di raggio interno 5 mm. I centri sono alla stessa quota assiale. Durante l’estrazione di 20 mm il perno si sposta verso l’esterno di altri 0,4 mm in direzione radiale. Con `fit:{shaft:[-0.02,0.04],hole:[-0.04,0.02],radial:0.03,axial:1,minOverlap:8}` l’ingaggio rimane possibile fino al limite `p=0.55`. Il decentramento in quel punto è 0,32 mm. Il minimo radiale è 5 − 4,5 − 0,04 − 0,03 − 0,32 = **0,11 mm**, contro 0,33 mm a riposo nel caso peggiore.

Se il parametro `r` imposta il raggio, usa `tune:{param:"r",range:[4.2,4.6],check:"insertion",target:0.2,epsilon:1e-11}`. La quota trovata è circa **4,41 mm**. La ricerca usa giunti lineari o `explode.steps` in ordine fisso, richiede un obiettivo non negativo e un tratto di ingaggio garantito in ogni prova. Controlla ancora gli altri limiti, compreso l’ingaggio richiesto. Per una prova da riferimento vedi [Inserire un perno nella boccola](ai.md#inserire-un-perno-nella-boccola).
