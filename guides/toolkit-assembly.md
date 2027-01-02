# Assembly · montaggio parametrico

Per una macchina completa con quattro giunti e conversione in metri vedi [Riva 96 · calandra manuale](toolkit-assembly-calandra.md).

Importa `run` e `info` da `engine/toolkit/assembly.js`. La chiamata sincrona `run(info.example)` produce quattro solidi con assi verificati. Ogni esecuzione riparte dalla ricetta. Non legge file e non modifica i dati ricevuti.

## Un modulo replicato

```json
{
  "unit":"mm",
  "params":{"wheel":20},
  "modules":{"roller":[
    {"id":"rim","shape":"cylinder","size":["$wheel",6,"$wheel"]},
    {"id":"pin","shape":"cylinder","size":[4,12,4],"material":"steel"}
  ]},
  "objects":[
    {"id":"pair","use":"roller","rotation":[90,0,0],"material":"rubber",
     "repeat":{"count":2,"step":[30,0,0]}}
  ],
  "checks":[{"kind":"coaxial","a":"pair[0]/rim","b":"pair[0]/pin"}]
}
```

Le due istanze occupano 50 × 20 × 12 mm. Portando `wheel` a 24 l'ingombro diventa 54 × 24 × 12 mm e gli ID restano uguali. Tutte le lunghezze, comprese tolleranze e coordinate, sono espresse nella stessa unità. Sono ammessi m (predefinito), cm e mm. Passando a un'unità diversa, convertire anche i valori numerici. Gli angoli sono sempre in gradi.

## Comporre un modello

- `objects` contiene uno o più nodi. Ogni nodo ha un `id` univoco fra fratelli e una sola fra `shape`, `children` (lista di nodi) e `use` (nome di un modulo). `modules` associa un nome a una lista riutilizzabile di nodi, anche con riferimenti in avanti. Non sono ammessi cicli.
- Gli ID locali e i nomi dei moduli iniziano con una lettera ASCII, poi ammettono lettere, cifre, trattino e trattino basso, fino a 48 caratteri. Gli ID in uscita combinano i livelli con `/`. Una ripetizione aggiunge `[i]` anche se ha una sola copia. I pezzi generati da un profilo o tubo hanno un ulteriore suffisso `/0`, `/1` e così via. Cambiando la suddivisione possono cambiare gli indici dei pezzi.
- `material` è un nome di 1–64 caratteri. Si eredita dal gruppo più vicino. In assenza di indicazioni vale `default`.
- `params` assegna quote a nomi di massimo 48 caratteri, come gli ID ma senza trattini. Una quota è un numero, un riferimento come `"$wheel"` o una trasformazione come `{"param":"wheel","scale":0.5,"offset":1}`. Si moltiplica per la scala e poi si aggiunge lo scostamento. I valori iniziali sono 1 e 0. Si possono concatenare quote. Valgono anche per vettori, angoli, conteggi, raggi e soglie dei controlli.

### Pose e copie

Sistema XYZ destro con Y verso l'alto. L'origine e l'orientamento iniziali coincidono con quelli del genitore. `center` trasla il nodo nel riferimento del genitore. Il perno `pivot` è locale, inizialmente [0,0,0]. Un punto locale q diventa `center + pivot + R(q − pivot)`. Le trasformazioni sono composte con matrici. La rotazione di un gruppo sposta anche i centri dei figli.

Scegli una modalità di orientamento.

- `rotation:[x,y,z]` applica le rotazioni attorno agli assi fissi X, Y, Z in quest'ordine.
- `axis:[x,y,z]` da solo allinea +Y alla direzione indicata per l'arco più breve. Per −Y la mezza rotazione avviene attorno a X.
- `axis` con `angle` ruota secondo la mano destra attorno all'asse indicato. L'asse deve essere non nullo.

`repeat:{"count":3,"step":[10,0,0]}` trasla ciascuna copia di i passi. `repeat:{"count":6,"axis":[0,1,0]}` ruota l'intero nodo, compreso il centro, attorno all'origine del genitore. `angle` opzionale sostituisce il passo di 360/count gradi. Il primo indice è zero. Per spostare il centro della corona, racchiudere la ripetizione in un gruppo traslato.

## Solidi e percorsi

Le dimensioni `size` sono lunghezze intere locali.

| shape | size | Interpretazione |
|---|---|---|
| box | [x,y,z] | lati |
| sphere | [d,d,d] | diametro |
| cylinder | [d,h,d] | asse Y, altezza h |
| capsule | [d,h,d] | altezza totale h ≥ d |
| torus | [d,h,d] | diametro esterno d e diametro della sezione h, d > 2h |

```json
{
  "unit":"mm",
  "objects":[
    {"id":"shaft","shape":"lathe","profile":[[-20,4],[-5,4],[0,7],[20,7]],"slices":8,"axis":[1,0,0]},
    {"id":"line","shape":"pipe","path":[[-20,12,0],[0,12,0],[0,12,-16],[0,5,-16]],"radius":1,"ends":"round"}
  ],
  "checks":[{"kind":"parallel","a":"shaft/0","b":"line/0"}]
}
```

`lathe` ruota un profilo pieno di 2–65 coppie [quota Y, raggio] attorno a Y. Le quote crescono strettamente. Un raggio può essere nullo, due consecutivi no. I tratti costanti danno un cilindro esatto. Ogni tratto inclinato usa 1–16 cilindri (`slices`, predefinito 4) con raggio misurato a metà fascia. Lo scarto radiale massimo teorico per tratto è la variazione assoluta di raggio divisa per il doppio delle fasce.

`pipe` segue 2–129 punti locali distinti fra vicini. Genera un cilindro pieno per segmento, poi sfere sui vertici interni. Con `ends:"round"` include anche le due estremità nell'elenco delle sfere in ordine di percorso. Il valore predefinito è `flat`. I raccordi si sovrappongono alle aste. I punti di `path` e le quote di `profile` sono locali, senza ricentratura automatica.

## Flangia con foro passante e corona di perni

```json
{
  "unit":"mm",
  "objects":[
    {"id":"flange","axis":[1,0,0],"children":[
      {"id":"ring","shape":"sleeve","innerRadius":8,"outerRadius":25,"height":6,"segments":32},
      {"id":"shaft","shape":"cylinder","size":[15,30,15]},
      {"id":"stud","shape":"cylinder","size":[3,4,3],"center":[18,5,0],
       "repeat":{"count":6,"axis":[0,1,0]}}
    ]}
  ],
  "checks":[
    {"kind":"distance","a":"flange/stud[0]","b":"flange/stud[3]","target":36},
    {"kind":"parallel","a":"flange/shaft","b":"flange/stud[0]"},
    {"kind":"bore","a":"flange/ring","b":"flange/shaft","target":0.4}
  ]
}
```

`sleeve` realizza il foro centrale con 6–128 scatole tangenti sovrapposte, predefinite 24. L'asse locale è Y. Il foro contiene il cerchio di raggio `innerRadius`. Il bordo esterno è un poligono inscritto nel cerchio di raggio `outerRadius`. La parete deve avere spessore positivo anche fra i lati dei poligoni. Se risulta troppo sottile, aumentare `segments`. Lo scarto massimo esterno è `outerRadius × (1 − cos(π / segments))`.

Qui il gioco radiale minimo fra albero e foro è 0,5 mm. I sei perni poggiano su una faccia. Il modello non esegue sottrazioni booleane per praticare altri fori.

## Giunti e scena in metri

Questa dima da banco ha una boccola di ottone che ruota sul perno fisso e un cursore mobile sul braccio. Cambia `angle` e `travel` per ottenere una nuova posa.

```json
{
  "unit":"mm","solids":true,"params":{"angle":90,"travel":5},
  "objects":[
    {"id":"pin","shape":"cylinder","size":[6,8,6],"material":"steel"},
    {"id":"arm","joint":{"kind":"revolute","axis":[0,1,0],"value":"$angle","limits":[-120,120]},
     "children":[
       {"id":"hub","shape":"sleeve","innerRadius":3.2,"outerRadius":6,"height":4,"segments":12,"material":"brass"},
       {"id":"rail","shape":"box","size":[38,2,4],"center":[23,3,0],"material":"aluminum"},
       {"id":"cursor","shape":"cylinder","size":[6,4,6],"center":[30,6,0],"material":"copper",
        "joint":{"kind":"prismatic","axis":[1,0,0],"value":"$travel","limits":[-20,9]}}
     ]}
  ],
  "checks":[{"kind":"bore","a":"arm/hub","b":"pin","target":0.15}]
}
```

Il centro del cursore è [0,6,−35] mm. Il foro lascia 0,2 mm di gioco radiale per 4 mm di ingaggio. La scena ha 15 solidi. Per trovare il cursore in metri, usa la mappa degli ID.

```js
const result = run(recipe)
const { scene, idMap } = result.solids
const cursor = scene.objects.find(o => o.id === idMap['arm/cursor'])
// cursor.center = [0, 0.006, -0.035] in metri
```

Ogni nodo può avere un `joint`. La posa del giunto opera **nel riferimento locale**, prima della posa fissa del nodo e delle ripetizioni. I figli seguono il genitore. `axis` indica la direzione e viene normalizzato. `value` può essere una quota parametrica. I limiti facoltativi `limits:[min,max]` sono inclusivi. Una posa fuori corsa genera un errore.

- `revolute` ruota di `value` gradi attorno al perno locale `joint.pivot`, inizialmente [0,0,0]. Il perno della posa fissa `pivot` resta indipendente.
- `prismatic` trasla di `value` unità di progetto lungo l'asse, con segno. Non ammette un perno.
- `joints` compare nel risultato solo se sono presenti giunti. Ogni voce riporta l'ID del nodo, tipo, valore, unità, limiti o null, asse unitario e perno in coordinate mondo. Per il cursore il perno indica l'origine a corsa zero, con la posa attuale dei genitori. Massimo 512 giunti espansi, valori e limiti entro ±1e6. Si calcola una posa statica alla volta, senza simulare la traiettoria o i carichi.

Con `solids:true` il modulo invoca [il ponte dei solidi](solids-assembly.md) e restituisce anche `solids.scene` e `solids.idMap`. La lista principale resta nell'unità dichiarata, la scena usa metri. Una verifica geometrica fallita resta ispezionabile con `pass:false`. La scena non esegue ulteriori controlli di montaggio. Per regolare camera o luci, ometti `solids` e passa il risultato a `fromAssembly(result,base)`.

La conversione accetta fino a 512 primitive. Ogni dimensione deve raggiungere 0,1 mm, anche nelle singole fasce o nei settori. Solo con `solids:true`, uno scarto sotto la soglia entro 8 × Number.EPSILON volte la soglia viene arrotondato a 0,1 mm in entrambi gli output con un avviso. Per il solo spessore di `sleeve` la sottrazione di raggi quasi uguali può perdere precisione. Se raggio interno più spessore e raggio interno più soglia coincidono in virgola mobile, il limite per tale correzione è 32 × Number.EPSILON volte la soglia. Scarti maggiori producono un errore con ID e indice della dimensione. Scene molto estese possono superare i limiti della camera automatica. Se un toro perde il foro per arrotondamento in metri, il ponte rifiuta la geometria.

## Controlli e risultato

In `checks` ogni richiesta indica `kind` e due ID completi `a` e `b`.

- `distance` misura la distanza dei centri rispetto a `target` (predefinito zero).
- `parallel` misura la divergenza in gradi fra gli assi Y locali, ignorando il verso.
- `coaxial` misura la distanza del centro B dalla retta per A lungo Y locale di A. Richiede anche assi paralleli entro 0,000001°.
- `bore` usa in A l'ID del nodo `sleeve` senza suffisso del settore e in B una primitiva `cylinder`. Qui `target` indica il gioco radiale minimo richiesto (zero se omesso). La misura considera tutti i lati del foro poligonale e il decentramento. `overlap` è la lunghezza assiale in comune. Oltre 1e-10 gradi fra gli assi il risultato è `unresolved`. Per sovrapposizione assiale minore o uguale alla tolleranza vale `noOverlap`. In entrambi i casi `value` è nullo e `pass` è falso. Negli altri casi si distinguono `clear`, `touching`, `belowMinimum` e `interference`. Un gioco negativo oltre tolleranza indica interferenza. È una verifica statica fra i due soli pezzi.

La tolleranza assoluta `tolerance` vale 1e-8 se omessa. Un controllo fallito restituisce `pass:false` e conserva le geometrie. Un input invalido genera un errore. Senza controlli `pass` vale true. Il risultato non certifica assenza di compenetrazioni, resistenza o fattibilità del montaggio.

- `objects` è la lista piatta di primitive con id, shape, center, size, rotation e material. `count` è la sua lunghezza. Gli angoli Euler equivalenti possono differire da quelli immessi.
- `bounds` contiene min, max e size della scatola allineata agli assi del mondo calcolata sui solidi effettivamente prodotti. `maxRadialError` indica lo scarto massimo per le approssimazioni radiali.
- `volumeSum` somma i volumi delle primitive nell'unità al cubo e conta più volte le porzioni sovrapposte. `warnings` elenca le approssimazioni. `checks` contiene misure ed esiti.
- Fino a 64 quote, 64 moduli, 16 livelli di nodi, 256 copie per ripetizione, 2048 solidi espansi, 128 verifiche e ID completi di 192 caratteri. Il JSON ammette 50000 valori, profondità 48 e stringhe fino a 256 unità UTF-16. Sono vietati campi estranei e le chiavi `__proto__`, `prototype`, `constructor`.
- Dimensioni da 1e-9 a 1e6. Raggi positivi da 1e-9 a 500000. Coordinate locali, centri finali, componenti degli assi, angoli e passi cumulati entro ±1e6. Nei casi molto sottili rispetto alle coordinate tenere conto della precisione in virgola mobile.

Per ripetere le verifiche locali eseguire `node tests/toolkit/test-assembly.js`.
