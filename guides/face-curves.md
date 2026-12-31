# Dal gesto alle espressioni 3D

Usa `face_curves` su una ripresa autorizzata con un solo volto. Le misure rimangono nel progetto. Per un ritratto personale controlla il gesto sul girato originale. Una sola fotografia documenta una posa. Per una sequenza servono misure nel tempo. I controlli muovono deformazioni già presenti nel modello, che deve avere una geometria facciale e i relativi morph target.

Per trasferire le espressioni sulla superficie a punti vedi [rig_pair e forme facciali](rig.md#dal-viso-alla-superficie).

## Dal video al provino

1. Importa una ripresa con `asset`, scegli il passaggio con `watch`. Per acquisire una nuova traccia leggi [performance](performance.md). Se i dati sono già disponibili, usali direttamente.
2. Scegli un intervallo continuo, iniziando con pochi secondi. Chiama `face_curves` sui dati di `performance`. Il tempo parte da zero all'inizio della traccia misurata. L'estremo finale è escluso.

```json
{"project":"pilot","file":"assets/take01.contours.json","name":"gesto01",
 "from":0,"to":2,"fps":30,"smooth":0.03}
```

3. Il file `assets/gesto01.face-curves.json` contiene solo coefficienti numerici e parametri. Il formato `roccia-face-curves-1` usa `channels` per i nomi delle colonne e `rows[i]` per i valori da 0 a 1 al tempo locale `i / fps`. Il primo campione corrisponde all'inizio dell'estratto. Un nome già usato è protetto dalla sovrascrittura.
4. Ispeziona il GLB con [blender_shot](blender-shot.md) in modalità `inspect`. Dove necessario, indica con `aliases` la corrispondenza esatta fra un controllo e la chiave del modello. Esempio di prova al mezzo secondo su un rig con la chiave OpenJaw.

```json
{"project":"pilot","file":"assets/volto.glb","mode":"frame","name":"prova01",
 "time":0.5,"curves":"assets/gesto01.face-curves.json","aliases":{"jawOpen":"OpenJaw"}}
```

5. Verifica le chiavi riconosciute e quelle mancanti. Controlla la posizione neutra, la chiusura delle labbra, un battito di ciglia e un sorriso asimmetrico. Per una ripresa specchiata verifica entrambi i lati. Il provino Blender applica la posa all'istante selezionato. L'animazione continua dei punti richiede poi una regia che usi le curve lungo tutta la sequenza.

## Formati in ingresso

- `*.contours.json` da `performance` con `contours:true` offre 51 controlli di espressione dai 52 coefficienti MediaPipe. Il canale `_neutral` viene escluso. `*.detail.json` da `detail:true` ne conserva 16.
- `*.performance.json` da Vision su Mac e `*.expression.json` dalla [banca dei gesti](performance.md) usano una conversione approssimata. L'apertura diventa `jawOpen`, il battito pilota le palpebre e i valori positivi e negativi di sopracciglia, sorriso e larghezza attivano chiavi diverse. Gli angoli del capo restano nella presa originale. La banca usa i lati dell'immagine. Le chiavi 3D seguono destra e sinistra dell'interprete ripreso frontalmente senza specchio.
- Per un JSON esterno importato con `asset`, usa una sola sequenza con `frames` e la frequenza nominale della ripresa in `fps`. Ogni fotogramma usa `t` in secondi oppure `timestampMs` in millisecondi in ordine crescente. L'orologio locale parte dal primo campione. Fornisci i coefficienti in `blendshapes` come oggetto o elenco di categorie con `categoryName` o `category_name` e `score`. È accettata anche la struttura `faceBlendshapes[0].categories`. Mantieni lo stesso elenco di controlli nel tempo.

```json
{"fps":30,"frames":[
  {"timestampMs":1000,"faceBlendshapes":[{"categories":[{"categoryName":"jawOpen","score":0.01}]}]},
  {"timestampMs":1033,"blendshapes":{"jawOpen":0.25}},
  {"timestampMs":1067,"blendshapes":{"jawOpen":0.12}}
]}
```

## Filtri e limiti

Il ricampionamento interpola linearmente le misure e trattiene l'ultima fino alla fine dell'estratto. Scegli una frequenza di uscita vicina a quella della ripresa per conservare i gesti rapidi. `smooth` controlla la larghezza del filtro simmetrico in secondi, da 0 a 0,12. Lo zero elimina il filtro. Palpebre e bocca usano finestre più brevi. Il filtro conserva le chiusure nette campionate. Se mancano misure, usa `blendshapes:null` o `faceBlendshapes:[]`. Le perdite brevi interne sono interpolate e conteggiate in `bridged`. Dividi la presa per perdite oltre 120 ms, più volti, estremi mancanti o tagli. Per acquisizioni esterne indica sempre la frequenza di partenza se ci sono salti nel tempo.

Un ingresso occupa al massimo 32 MiB e 36.000 campioni. L'uscita ammette fino a 36.000 campioni a 1–120 fps interi. Per mantenere i dettagli più fini conserva la registrazione e la misura completa.

Per riusare i gesti nei controlli semplificati di Vision aggiungi `"as":"expression"` alla chiamata. Il risultato `assets/gesto01.expression.json` è leggibile da `readExpression(record).apply(basePose, secondi)` in `engine/core/expression-bank.js`. Solo i canali rappresentabili vengono trasferiti. Per esempio, un movimento oculare laterale richiede il file completo per le shape key.
