# Roccia Vision 0.5 · Banco di disegno e anteprima

Il server locale risponde via stdio con `node mcp/server.js`. I quattro strumenti sono visibili nel profilo standard. Le operazioni usano le cartelle di progetto. Nessun download o modello esterno. L'agente disegna, osserva l'immagine restituita e decide dove correggere. Le misure geometriche descrivono i dati inseriti. Il motore non certifica la plausibilità anatomica.

## Dal volume al foglio

Per iniziare da zero crea un progetto con project. Scegli il gesto, le sovrapposizioni e la direzione della luce. Individua pochi punti 3D del soggetto. Parti da un ingombro semplice, ruotalo e confronta le lunghezze apparenti. Per un disegno senza referenza mantieni la costruzione originale.

Esempio per `prospettiva`.

```json
{"size":[960,720],"points":[[-180,20,0],[0,-40,30],[160,-110,100]],"edges":[[0,1],[1,2]],"sections":[[0,1,55],[1,2,40],[2,1,28]],"focus":900,"distance":960,"angles":[25,-10,5]}
```

X va a destra, Y verso il basso, Z si allontana. L'origine è sull'asse ottico e viene proiettata in center, di default al centro della pagina. Angoli in gradi in ordine imbardata, beccheggio e rollio. Dopo la rotazione il fattore di scala vale focus / (distance + z). Le sezioni sono cerchi normali all'asse dal primo al secondo indice, con il raggio indicato in unità della scena. Un punto dietro il piano vicino produce un errore. L'output contiene xy con profondità, fughe per gli assi XYZ (null se all'infinito) e coppie di lunghezze [spaziale, proiettata] per ogni spigolo.

## Correzione per indice

Usa `pennino_edit` con page per creare la tavola. Su un lavoro esistente usa name. Gli indici partono da zero e le operazioni seguono l'ordine di invio. L'output contiene la vista e l'elenco [nome livello, numero di tratti]. Senza saveAs la prova viene scartata. Per conservare una prova invia di nuovo le sole correzioni scelte con un nome libero.

```json
{"project":"quaderno","page":{"size":[960,720],"paper":"#f4ecda","layers":[]},"edits":[{"layer":"contorno","paths":[{"brush":"china","points":[[230,465,0],[440,290,1.3],[668,230,0.2]]},{"hatch":{"polygon":[[305,490],[470,345],[400,467]],"step":5,"angle":40}}]}],"saveAs":"gesto-01"}
```

Poi prova a rifare una curva. Per vedere solo i dati della curva scelta aggiungi inspect. Per ingrandire usa region in pixel del fotogramma. Mantieni i tratti nelle coordinate del disegno originale. Mirror riflette soltanto la vista. Guide accetta i dati di prospettiva in coordinate di disegno. Hide nasconde interi livelli nella prova. Tutte queste opzioni lasciano invariato il master.

```json
{"project":"quaderno","name":"gesto-01","inspect":{"layer":"contorno","at":0,"count":1},"edits":[{"layer":"contorno","at":0,"remove":1,"paths":[{"brush":"sanguigna","points":[[230,465,0],[390,288,1],[667,227,0.2]]}]}],"mirror":true,"region":[220,176,500,384],"side":480,"saveAs":"gesto-02"}
```

- In edits, at indica l'indice di inserimento, in sua assenza si aggiunge in coda. Remove elimina da quell'indice, paths inserisce. I livelli nuovi vengono aggiunti sopra gli esistenti. Usa nomi distinti. Un lavoro salvato rimane indipendente dai precedenti.
- Sono disponibili grafite, sanguigna, china, pennello, gesso e guida. Sono configurazioni del pennino per pressione, tinta, inclinazione, schiacciamento e opacità. Puoi cambiare width, stroke, angle, flatness e alpha per ogni tratto. Per un'area tratteggiata usa hatch con polygon, step, angle, width, alpha e stroke. Il tratteggio usa la regola pari-dispari, anche su poligoni concavi.
- Page accetta le ricette native di [Pennino](pennino.md). I pennelli abbreviati e hatch si usano nei paths di edits. Le guide provvisorie vanno in guide. Il pennello chiamato guida, invece, è un tratto salvabile.
- Il banco opera sui sorgenti originali .pen.json con livelli, senza grid o reference incorporati. In caso di riferimento conserva la tavola tracciata separatamente. Per correggere una sequenza procedurale usa il modulo che la genera. Con `pennino_prova` puoi vedere prove veloci senza modificare la sequenza.

## Videoclip

Per una regia musicale importa la partitura con song, poi usa [particles](particles.md), particle_catalog e particle_video per la scena 3D. Per una tavola animata usa pennino con pose ed expose. Campiona i momenti importanti con `vision_bozza`.

```json
{"project":"quaderno","name":"gesto-02","side":512,"times":[0,0.25,0.75]}
```

La risoluzione ridotta viene passata al compositore prima del render. Side è un obiettivo, il lato corto rimane almeno a 256 pixel. Il rapporto pixelRatio indica la frazione di pixel rispetto al master. Il tempo elapsedMs comprende l'apertura del compositore e la composizione della tavola. L'inizializzazione della GPU può dominare il primo passaggio. Le lettere, i segni minuti e gli effetti basati sui pixel possono apparire diversi. Usa sheet sul master per la verifica e per film multi-inquadratura, mappe di parti o passaggi finali non supportati. Usa check, quality con lo studio delle forme, render e delivery per la consegna.

## Modelli a punti

```json
{"project":"quaderno","file":"assets/modello.rvp","count":8192,"saveAs":"modello-leggero"}
```

`vision_lod` calcola i byte prima di scrivere. Ometti saveAs per il solo preventivo. Il campionamento distribuisce i punti fra le parti mantenendone almeno uno per ogni ID e conserva gli attributi delle righe selezionate. Un campione minimo può essere insufficiente per un dettaglio sottile. Ricontrolla con particle_catalog. La copia ha nuovi indici di riga e serve per un modello indipendente. Per un rig o un morph con corrispondenze per indice conserva la coppia originale e la stessa selezione di righe su entrambi i lati.

Per consegnare una nuvola a un altro programma usa lo stesso strumento con `format:"ply"`. Per una posa completa ometti count.

```json
{"project":"quaderno","file":"assets/modello.rvp","format":"ply","saveAs":"scambio"}
```

Il risultato è `assets/scambio.ply`. Per rientrare usa `asset` con un nome nuovo e verifica il numero di punti e le parti. Solo `indices:"preserved"` mantiene la corrispondenza originale. Conserva sempre l'RVP perché un altro programma può eliminare gli [attributi del formato di scambio](particles.md#formato-e-compatibilità).

## Ridurre un modello per una ripresa

Se la camera è già decisa, `vision_lod` può privilegiare le superfici rivolte alle sue posizioni. Con `views` crea una sola nuvola ridotta per tutta la presa. Ogni fotogramma usa le stesse righe. Senza questo parametro continua a distribuire i punti in proporzione alle parti.

```json
{"project":"quaderno","file":"assets/modello.rvp","count":32768,"storage":"exact","size":[1080,1350],"views":[{"turn":-35,"tilt":15},{"turn":0,"tilt":8},{"turn":35,"tilt":6}],"saveAs":"modello-camera"}
```

- Usa da una a otto pose statiche con un numero di punti inferiore a quello di origine. Gli angoli `turn`, `tilt`, `roll` sono in gradi, inizialmente a zero. Il bersaglio `target` parte da [0,0,0], la distanza `distance` da 1750 e la focale `lens` da 1500. Usa le unità della camera con il modello nella sua posa di riposo, dimensione 900 e rotazione nulla. Quando usi `views` puoi indicare `size` come larghezza e altezza del video. La coppia predefinita è 1080 × 1350.
- Proietta le posizioni della nuvola a tre risoluzioni. Le superfici più vicine ricevono più peso. Ogni parte conserva almeno una riga, anche fuori campo. I vuoti tra punti possono lasciare passare la superficie posteriore. Il risultato dipende dalla densità del modello iniziale.
- Il preventivo senza `saveAs` esegue la selezione in memoria. In `viewSelection`, `projected` conta i punti di origine entro ciascun fotogramma prima del test di profondità. `reserved` conta le righe riservate alle parti, `ranked` le altre righe scelte per visibilità e `fallback` le rimanenti. Questi ultimi tre valori sommano a `count`. Se nessuna vista inquadra un punto il comando segnala errore.
- Per un'orbita ampia o una deformazione che scopre nuove superfici confronta una posa intermedia e una dietro l’oggetto con la riduzione ordinaria. Il metodo usa il modello fermo. La riduzione cambia gli indici e va usata per un oggetto indipendente. Per un morph per indice o un rig già associato mantieni la nuvola di origine. Scegli `exact` o `raw` per conservare i valori delle righe, mentre `compact` li quantizza.
