# Profilo MCP per contesti piccoli

Avvia `node mcp/ai.js` nella cartella di Vision. Anche `ROCCIA_VISION_TOOLS=ai node mcp/server.js` seleziona questo profilo. Il programma usa la stessa cartella di progetti degli altri server locali. Per una prova isolata imposta `VISIONS_HOME` su una cartella temporanea vuota.

Il client vede tre comandi. `vision_help` e `vision_get` leggono dati. Di base `vision_run` esegue un singolo strumento reale e può scrivere file, avviare lavori o contattare servizi. Controlla lo strumento e gli argomenti prima di approvarlo. Se il client distingue i permessi per nome, usa il profilo standard per mantenere autorizzazioni distinte. I nomi diretti e le risposte originali sono ancora disponibili a livello di protocollo. Alcuni client permettono di chiamare solo i nomi pubblicati.

Per una bozza del [Monitor](monitor.md) usa `vision_run` con `tool:"monitor"` e `args.do:"read"`. Conserva `ref` e `revision`. [Prova un taglio in memoria](monitor.md#esempio-compatto-senza-scrittura) trasferendo soltanto `/draft` con `edits`. Il pannello MCP Apps è disponibile nei client compatibili tramite lo strumento diretto `monitor`.

## Cercare un comando

Invia a `vision_help` una delle richieste seguenti.

```json
{"query":"camera"}
```

```json
{"tool":"particle_video"}
```

```json
{"tool":"particle_video","field":"shots[].motion"}
```

Con `{}` ottieni i nomi. Con `query` cerca fra nomi, titoli, campi e descrizioni, anche limitando la ricerca a un singolo `tool`. La risposta elenca fino a dieci risultati e sei campi per risultato. Restringi la ricerca se ne trovi di più. Per i vincoli dichiarati usa `full:true` sul comando o sul campo. Un oggetto libero può avere solo una descrizione. Cerca per esempio `energyPerArea`, `density` o `eventLimit`. Per alleggerire le pose cerca `rigid.reduce`. Per lasciare un’impronta al contatto cerca `rigid.contactWet`. Entrambi rimandano alla guida `granular` per catalogo e video. Una ricerca esatta con una sola spiegazione restituisce anche `hint`. Con `declared:false` leggi una nota della guida. Con `via:"design_3d"` consulti lo schema del progetto incorporato nella simulazione. Cerca gli esempi con `vision_run` e la guida pertinente.

```json
{"tool":"guide","args":{"topic":"particles","section":"index"}}
```

Per i sottopassi cerca `rigid.substepFrame`. Il valore iniziale è `world`. Usa `relative` solo con `floor:null` e corpi 3D liberi da subito. Vedi “Geometria e movimento” in `granular`.

Per cominciare leggi `start`. Per il 3D consulta `particles` e `direction`. Cerca i riferimenti locali, mantieni i punti in 3D e controlla la nuvola con `particle_catalog`. Usa `vision_preview` per l'anteprima quando prevista. Salva con `particle_video` solo la ricetta scelta. Verifica `quality` e `delivery` prima della consegna. Per un brano di Roccia Audio usa `song` con la versione scelta.

## Leggere solo quello che serve

Invia la prima richiesta a `vision_run`. Per le successive usa `vision_get` sostituendo `R` con il riferimento ricevuto. La lettura non esegue di nuovo il comando.

```json
{"tool":"particle_catalog","args":{"kind":"environment"},"path":"/environment","keys":true}
```

```json
{"ref":"R","path":"/environment/floor"}
```

```json
{"ref":"R","pick":["/environment/floor","/environment/net"]}
```

- `value` contiene la selezione completa. Per dati lunghi trovi `page.value`, `page.total` e, se presente, `page.next`. Passa quel numero a `offset` mantenendo `path`, `keys` e l'eventuale `limit`. Per il testo si contano punti di codice Unicode. In un oggetto gli avvisi hanno la precedenza.
- `page.omitted` elenca i figli troppo grandi con i loro percorsi. Seguili anche se non c'è `next`. Ogni pagina ha un budget di 2.048 byte di JSON prima dell'involucro MCP. I percorsi di pagina arrivano a 640 byte di testo JSON. Con `vision_get` e `full:true` leggi tutta la selezione, anche con percorsi più lunghi.
- `pick` raccoglie fino a otto valori piccoli da percorsi distinti. Leggi `values`, `missing` e `omitted`. Recupera un valore grande con `path`. Una selezione può escludere diagnostica. Controlla anche `notices`, gli avvisi completi e il rapporto qualità prima di procedere.
- Se il risultato contiene immagini il server le invia subito. Con `deferImages:true` su `vision_run` ricevi il conteggio `images`. Richiedi la prima con `vision_get` e `{"ref":"R","image":0}`. Rimandare il trasferimento lascia invariato il lavoro di generazione.
- `viewError` indica che il comando è finito e la selezione richiesta manca. Correggi il percorso in `vision_get`. Ripetere una scrittura creerebbe un'altra versione.

Per una [scia su una superficie](pose-path.md) calcola `slopeRide` con `particle_catalog`. Il secondo `vision_run` usa `edits` con lo stesso riferimento per copiare `/posePath` e `/clipDuration` in `particle_video`. In chat basta leggere `/timeline/0/posePaths`.

## Correggere una rotazione rapida

Per una scatola a 80 rad/s usa `vision_run`.

```json
{"tool":"particle_catalog","args":{"rigid":{"seconds":0.1,"hz":120,"fps":20,"gravity":[0,0,0],"bodies":[{"size":[1,0.5,0.5],"position":[0,3,0],"angularVelocity":[0,0,80]}]}},"pick":["/warnings","/sampling"]}
```

Se hai già il riferimento R del catalogo, basta `vision_get`.

```json
{"ref":"R","pick":["/sampling"]}
```

A 20 pose/s passano 4 radianti fra campioni. L'arco breve può invertire il verso. Cerca “mezzo giro” o incolla l'avviso in `vision_help`. Qui `/sampling` riporta `peakRadPerSec` 80, `recommendedFps` 30 e 4 pose previste.

Se `/sampling` è in `missing`, salta la correzione. Con `reason` manca un valore applicabile. Per `hz` cambia frequenza fisica o rallenta, per `speed` rallenta, per `poses` riduci durata o parti mobili.

Con `recommendedFps` usa lo stesso R in `base` e `from` di `vision_run`. La copia mantiene anche eventuali decimali.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/fps","from":"R","at":"/sampling/recommendedFps"}],"pick":["/fps","/poses","/warnings"]}
```

Qui le due chiamate al catalogo usano una sola simulazione. La seconda recupera dalla memoria i 4 campioni a 30 pose/s e conferma che gli avvisi sono spariti. Se i campioni mancano, il motore ripete il calcolo.

- `rigid.fps` sceglie le pose al secondo da 1 a 480. Serve un rapporto `hz/fps` intero. Gli fps del video sono indipendenti.
- `rigid.hz` imposta i passi fisici al secondo. Qui resta a 120. Se lo cambi ricontrolla gli urti.
- `rigid.maxSubsteps` limita i sottopassi per passo. Se `limitedTicks` è positivo aumenta il limite o `hz`. `diagnostics.maxSubsteps` indica il massimo usato.

## Ritrovare un urto rapido

Cerca “sfera veloce” in `vision_help`. Invia a `vision_run` questa prova di un solo passo. A 100 Hz la sfera percorre due unità in 0,01 s. Con `maxSubsteps:1` supera la scatola sottile fra due controlli.

```json
{"tool":"particle_catalog","args":{"rigid":{"seconds":0.01,"hz":100,"maxSubsteps":1,"floor":null,"gravity":[0,0,0],"bodies":[{"position":[-1,0,0],"radius":0.05,"velocity":[200,0,0]},{"position":[0,0,0],"size":[0.1,1,1]}]}},"pick":["/diagnostics/limitedTicks","/diagnostics/impacts","/events/0/time"]}
```

Il limite è attivo per un passo e `impacts` vale 0. Il tempo è in `missing`. Riusa il riferimento R in `vision_run` per cambiare solo `linearCCD`.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/linearCCD","value":true}],"pick":["/diagnostics/impacts","/events/0/time","/diagnostics/linearCCD"]}
```

Il primo contatto avviene a 0,0045 s. Il centro percorre 0,9 unità prima che la superficie raggiunga la faccia a X = −0,05. `splits` conta le suddivisioni aggiunte (fino a quattro per passo), `skipped` i confronti esclusi e `exhausted` i passi in cui interviene il limite.

Usa al massimo 32 sfere o scatole con `floor:null`, senza guide, molle, vincoli planari o rilascio ritardato. Se tutti i corpi sono mobili e liberi fin dall'inizio, puoi applicare una gravità comune. Con anche un solo appoggio `fixed:true` serve `gravity:[0,0,0]`.

Il controllo copre anche due scatole in traslazione. Possono essere inclinate purché l'orientamento resti costante. Se una scatola ruota, il confronto resta discreto e viene contato in `skipped`. Vedi “Urti rapidi in traslazione” in `granular`.

## Confrontare due velocità di impatto

Cerca “urto fra scatole” in `vision_help`. Invia a `vision_run` questo urto in asse. Le due scatole distano 0,8 m fra le facce e hanno masse di 1 e 3 kg. La soglia di rottura di 100 J è un dato di prova.

```json
{"tool":"particle_catalog","args":{"rigid":{"seconds":0.1,"hz":10,"maxSubsteps":1,"linearCCD":true,"floor":null,"gravity":[0,0,0],"bodies":[{"size":[0.2,0.2,0.2],"position":[-1,0,0],"velocity":[16,0,0],"mass":1,"friction":0,"restitution":0.5},{"id":"lastra","size":[0.2,1,1],"position":[0,0,0],"mass":3,"friction":0,"restitution":0.5}],"fracture":{"body":"lastra","grid":[1,1,2],"firstPart":10,"energy":100}}},"pick":["/events/0/time","/damage/peak","/breaks/0/detachedAt"]}
```

A 16 m/s il contatto avviene a 0,05 s e dissipa 72 J. Il percorso `/breaks/0/detachedAt` compare in `missing` perché la lastra resta integra. Riusa R in `vision_run` cambiando solo la componente X della velocità.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/bodies/0/velocity/0","value":20}],"pick":["/events/0/time","/damage/peak","/breaks/0/detachedAt"]}
```

A 20 m/s l'urto avviene a 0,04 s. Il lavoro disponibile sale a 112,5 J e supera la soglia. Il distacco avviene alla fine del passo, a 0,1 s.

Se manca anche il tempo di contatto, controlla `/diagnostics/impacts` e `/diagnostics/linearCCD` sul riferimento interessato. Con zero urti registrati la prova non misura la soglia di rottura. Verifica `skipped` ed `exhausted` prima di interpretare il risultato.

## Bilancio del lavoro di frattura

Cerca “bilancio energetico” in `vision_help`. Serve `rigid.fracture`. Usa come R il riferimento della **seconda** prova in “Confrontare due velocità di impatto”, a 20 m/s. In `vision_run` chiedi solo il bilancio.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/workInfo","value":true}],"path":"/workInfo"}
```

Il bilancio riguarda i contatti di frattura dell'intera simulazione, anche con `eventLimit:0`. Con `compare`, `rigid.workInfo` vale per la variante applicata. Per tutte le righe vedi “Bilanci per velocità”. Il motore riusa la simulazione se ancora in memoria. Qui `unit` vale `solver`. Con `rigid.design` o entrambe le scale di `exchange` vale `SI` e i lavori sono in joule.

- `eligible` conta gli eventi dopo i filtri e prima del limite cinetico. `hits` coincide con `damage.hits` e conta i colpi a energia positiva valutati.
- `normal = limited + available`. Qui tutto il lavoro normale è disponibile, 112,5.
- `available = absorbed + separation + dissipated`. La lastra assorbe 100, il distacco usa 3,125 e si dissipano 9,375. `skipped` è già incluso in `dissipated` e indica il lavoro ignorato dopo un distacco nello stesso passo.

`absorbed` segue il valore finale di `damage.absorbed` nella scala indicata. Con `accumulate:true` la modalità è `cumulative`. Altrimenti `peak` usa il massimo per `all` e `last` l'ultimo colpo per `groups`.

Se ti serve solo il lavoro dissipato, usa direttamente `"path":"/workInfo/dissipated"` nella prima richiesta. Se hai già ottenuto il bilancio e vuoi rileggere quel valore in seguito, usa `vision_get` con il nuovo riferimento W.

```json
{"ref":"W","path":"/workInfo/dissipated"}
```

## Serie di velocità iniziali

Cerca “confronto velocità” in `vision_help`. Usa come B il riferimento della prima prova in “Confrontare due velocità di impatto”. In `vision_run` assegna un ID alla prima scatola e confronta tre velocità lungo X.

```json
{"tool":"particle_catalog","base":"B","edits":[{"path":"/rigid/bodies/0/id","value":"hammer"},{"path":"/rigid/compare","value":{"body":"hammer","axis":"x","values":[12,20,-19]}}],"pick":["/compare/apply","/events/0/time","/damage/peak"]}
```

`rigid.compare` varia la velocità iniziale di un corpo mobile lungo un solo asse del mondo. Usa da 2 a 12 valori, anche negativi, senza `beat`. Se ometti `apply`, l'indice è 0. Sul riferimento R appena ottenuto leggi le righe in ordine con `vision_get`.

```json
{"ref":"R","path":"/compare/rows","columns":["/value","/first/time","/first/impulse","/peak","/breaks","/detachedAt"]}
```

`first` è il primo urto dell'intera scena. A −19 m/s la scatola si allontana, `first` vale `null` e i suoi campi risultano assenti. `breaks` conta i distacchi, `detachedAt` vale `null` se non ce ne sono. Senza danno calcolato anche `peak` e `remaining` valgono `null`.

In `vision_run` scegli la seconda riga per il rapporto, le pose e la sorgente. A 20 m/s l'urto a 0,04 s supera la soglia e il distacco avviene a 0,1 s.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/compare/apply","value":1}],"pick":["/compare/apply","/events/0/time","/breaks/0/detachedAt"]}
```

Nel passaggio diretto da una riga all'altra il motore riusa le misure e calcola le pose per la nuova scelta. Controlla `limitedTicks`, `skipped` ed `exhausted` per riga. Con più urti la velocità può cambiare l'ordine dei contatti.

## Bilanci per velocità

Cerca “bilanci per velocità” in `vision_help`. Serve `rigid.fracture`. Usa come B il riferimento della prima prova in “Confrontare due velocità di impatto”. In `vision_run` confronta quattro lanci della prima scatola, con ID implicito 0. Seleziona il secondo.

```json
{"tool":"particle_catalog","base":"B","edits":[{"path":"/rigid/compare","value":{"body":0,"axis":"x","values":[12,20,-19,20],"apply":1}}],"path":"/compare/apply"}
```

Sul riferimento R della serie attiva i bilanci in `vision_run`. Leggi subito l'unità. Il motore può riusare la tabella ancora in memoria anche cambiando `exchange`.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/compare/workInfo","value":true}],"path":"/compare/rows/0/workInfo/unit"}
```

Usa il nuovo riferimento W in `vision_get` per leggere la velocità e quattro colonne del bilancio.

```json
{"ref":"W","path":"/compare/rows","columns":["/value","/workInfo/available","/workInfo/absorbed","/workInfo/separation","/workInfo/dissipated"]}
```

Qui l'unità è `solver`. A 12 la lastra assorbe tutto il lavoro disponibile, 40,5. A 20 i due lanci conservano righe distinte e identiche, con 112,5 disponibili, 100 assorbiti, 3,125 di separazione e 9,375 dissipati. A −19 non c'è urto e i lavori valgono zero.

`rigid.workInfo:true` è indipendente e legge solo il lancio selezionato. Con `rigid.design` o entrambe le scale di `exchange` i lavori sono in joule. `/value` conserva la velocità di ingresso. `/skipped` conta confronti esclusi dal CCD, `/workInfo/skipped` è lavoro già incluso nella dissipazione.

## Velocità e impulsi in SI

Cerca “velocità in SI” in `vision_help`. Usa il riferimento R della serie in “Bilanci per velocità”, prima di attivare i bilanci. Qui interpretiamo un'unità di lunghezza come 2 m e una di massa come 3 kg. Invia a `vision_run` le due scale e attiva `rigid.compare.si`.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid","ops":[["/exchange",{"metresPerUnit":2,"kilogramsPerUnit":3}],["/compare/si",true]]}],"path":"/compare/rows/1/si/valueMps"}
```

Il secondo lancio vale 40 m/s. Con `rigid.design` le unità fisiche sono già SI e basta attivare `/rigid/compare/si`. Con corpi diretti servono entrambe le scale esplicite. Sul nuovo riferimento S leggi le cinque colonne con `vision_get`.

```json
{"ref":"S","path":"/compare/rows","columns":["/si/valueMps","/si/firstSpeedMps","/si/firstImpulseNs","/si/peakJ","/si/remainingJ"]}
```

La prima colonna dopo l'indice conserva il segno della velocità iniziale lungo X. A 40 m/s il primo urto globale ha impulso 135 N·s. Il picco è 1350 J e il residuo 0 J. A −38 m/s manca l'urto, velocità di contatto e impulso valgono `null`, il picco è 0 J e restano 1200 J. Senza `fracture` entrambi i campi energetici valgono `null`.

I valori originali della riga restano disponibili. `compare.workInfo` è indipendente. La tabella può essere riusata finché resta in memoria.

Se conosci già i quattro indici, puoi sostituire le due chiamate con un solo `vision_run` da R. Con più di otto righe usa le colonne.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid","ops":[["/exchange",{"metresPerUnit":2,"kilogramsPerUnit":3}],["/compare/si",true]]}],"pick":["/compare/rows/0/si","/compare/rows/1/si","/compare/rows/2/si","/compare/rows/3/si"]}
```

## Leggere solo il primo urto del ponte

Per il ponte della guida `design-3d`, sezione “Dal progetto al distacco di un gruppo di celle”, usa il riferimento R di `particle_catalog`. Invia a `vision_get` i due percorsi esatti.

```json
{"ref":"R","pick":["/events/0/time","/events/0/impulse"]}
```

Con la sfera sollevata di 35 mm il primo urto è registrato a 0,04 s. L'impulso è circa 1,13984 N·s. Qui `rigid.design` usa le unità fisiche SI. Per una nuova esecuzione aggiungi lo stesso `pick` a `vision_run`. Eviti una lettura successiva e puoi ancora consultare il rapporto completo con il riferimento ricevuto.

Se il contatto è incerto, chiedi anche il conteggio. Per provare il ponte senza urti usa lo stesso ingresso del catalogo, alza la sfera a 100 mm e mantieni i sette passi da 0,01 s. Questa richiesta a `vision_run` esegue una nuova simulazione in memoria.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/design/params/luce","value":100}],"pick":["/events/0/time","/events/0/impulse","/diagnostics/impacts"]}
```

- In `values`, zero e `null` sono valori presenti. Solo `missing` indica un percorso assente.
- Se mancano entrambi i campi e `/diagnostics/impacts` vale zero, non ci sono stati urti. Con un conteggio positivo controlla `rigid.eventLimit`. Il valore 0 esclude gli eventi dal rapporto. Il valore 1 conserva il primo. Per leggere un solo evento già disponibile basta `pick`.

## Leggere una lista per colonne

Per leggere i tempi e gli impulsi degli urti già presenti nel rapporto di `particle_catalog`, invia a `vision_get` il riferimento R. Per `particle_video` usa il percorso `/rigid/events`.

```json
{"ref":"R","path":"/events","columns":["/time","/impulse"]}
```

`page.columns` vale `["#","/time","/impulse"]`. In `page.value` la riga `[3,0.25,1.5]` indica l'urto di indice 3 al tempo 0,25 con impulso 1,5. Per il primo componente del punto di contatto aggiungi `/point/0`. Ogni percorso parte dalla singola riga.

Per i gruppi di una distinta ottenuta con `design_3d` e `bom:true` puoi leggere ID, esempio e massa insieme.

```json
{"ref":"D","path":"/bom/groups","columns":["/id","/example/name","/mass"],"limit":8}
```

- `#` è l'indice da zero nella lista memorizzata. Ripeti con `offset` pari a `page.next` finché è presente. `page.total` conta solo le righe disponibili. Controlla anche `rigid.eventLimit` o `bom.nextOffset` nella ricetta o nel rapporto originale.
- `null` è un valore presente. `{"missing":true}` indica un campo assente. `{"omitted":true}` indica un oggetto, una lista o un testo troppo lungo. Per leggerlo usa il percorso completo, per esempio `/events/3/point`. In `breaks` le colonne `/parts` e `/sourceParts` conservano le liste fino a 32 ID di parte.
- Scegli da 1 a 8 percorsi distinti entro 512 byte JSON. Ogni pagina contiene fino a 64 righe entro 2.048 byte. Puoi usare `input:true` per liste nella ricetta. Per pochi valori di una sola riga spesso conviene `pick`.

## Continuare la stessa distinta

Per leggere i gruppi successivi di `design_3d` usa `bom.nextOffset` e `bom.revision`. Il cursore `page.next` di `vision_get` riguarda solo la risposta già in memoria.

Nell'esempio “Distinta tecnica per gruppi” della guida `design-3d`, imposta `"bom":{"limit":1}` al posto di `"bom":true`. Conserva il riferimento D della prima chiamata. Se `bom.nextOffset` è un numero, passa a `vision_run` questo comando sostituendo D in tutti e tre i punti.

```json
{"tool":"design_3d","base":"D","edits":[{"path":"/bom/offset","from":"D","at":"/bom/nextOffset"},{"path":"/bom/revision","from":"D","at":"/bom/revision"}],"pick":["/bom/groups/0/quantity","/bom/nextOffset"]}
```

Il server copia la revisione dal risultato completo anche se `pick` l'aveva esclusa dalla risposta breve. Dopo le sei sfere ricevi i tre tubi. Con `nextOffset:null` fermati. Se la revisione è scaduta, riparti con `offset:0` senza `revision` e rileggi gli ID. Con `bom.status:"unresolved"` risolvi prima le posizioni.

## Distinta per fase

Cerca “distinta per fase” in `vision_help`. In `vision_run` abbina `bom.stages:true` a `explode.steps`. Qui `limit:1` mostra solo la base in `bom.groups`. Il piano comprende anche i due distanziali e il coperchio.

```json
{"tool":"design_3d","args":{"detail":"summary","design":{"unit":"mm","parts":[{"name":"base","part":50,"size":[20,2,10],"at":[0,0,0]},{"name":"dist","part":71,"repeat":2,"size":[2,4,2],"at":["8*i-4",3,0]},{"name":"top","part":90,"size":[14,1,6],"at":[0,5.5,0]}]},"explode":{"assemble":true,"steps":[{"parts":["top"],"axis":"y","travel":16},{"parts":["dist[0]","dist[1]"],"axis":"y","travel":8}]},"bom":{"limit":1,"stages":true}},"pick":["/bom/stages/direction","/bom/stages/status","/bom/stages/fixed"]}
```

Il verso è `assemble`, il percorso è `clear` e la base resta ferma. Usa il riferimento R in `vision_get` per leggere solo i pezzi della prima fase, senza ricalcolare il progetto.

```json
{"ref":"R","path":"/bom/stages/rows/0/items"}
```

Ricevi `[{"group":2,"quantity":2,"ids":[71,72]}]`. `group` è il valore di `bom.groups[].id` anche fuori pagina. Gli ID in `ids` identificano le parti nella nuvola. Per i soli ID del primo gruppo usa `/bom/stages/rows/0/items/0/ids`. Le righe seguono l'esecuzione. Qui `step:0` corrisponde a `index:1` nell'elenco di smontaggio. Entrambi partono da zero.

Per verificare distinta e piano nelle richieste successive sostituisci `true` in `bom.stages` con `{"revision":"…"}` usando il valore di `/bom/stages/revision`. Pagina, dettaglio e `loads` possono cambiare. Se la revisione è scaduta, rileggi il piano con `stages:true`. Per la sola distinta usa `bom.revision`.

## Leggere il danno fra celle

Per ripartire il lavoro assorbito fra le interfacce aggiungi `"bonds":{"radius":0.1,"detail":true}` a `rigid.fracture`. Il raggio è positivo, nelle unità del risolutore. In `"all"` il distacco richiede tutta la soglia. Con `"groups"` su un asse basta esaurire un'interfaccia. Per soglie diverse vedi “Resistenza per piano di taglio”.

Cerca “lavoro residuo” in `vision_help`. Con `detail:true` le facce restano disponibili anche con `eventLimit:0`. Se stai per eseguire `particle_catalog`, aggiungi `"path":"/damage/bonds/faces"` a `vision_run` per riceverle subito. Se hai già un riferimento R, chiedi a `vision_get` solo quattro colonne.

```json
{"ref":"R","path":"/damage/bonds/faces","columns":["/a","/b","/capacity","/absorbed"]}
```

Ogni riga di `page.value` contiene indice, ID adiacenti `a` e `b`, capacità e lavoro assorbito. Con `absorbed > 0` il legame è danneggiato. Il lavoro residuo è `capacity - absorbed` nelle unità del risolutore. Zero indica un legame esaurito. Ripeti con `offset` uguale a `page.next` finché manca `next`. Puoi aggiungere `/axis` e `/area`. In `/damage/bonds/groups` trovi gli ID per componente. Per `particle_video` anteponi `/rigid` ai percorsi del rapporto.

Con `bonds` attivo, anche senza `detail`, puoi leggere il riepilogo.

```json
{"ref":"R","pick":["/damage/bonds/diagnostic","/damage/bonds/count","/damage/bonds/exhausted","/damage/bonds/components","/damage/bonds/absorbed"]}
```

## Danno distribuito su più punti

Cerca “danno distribuito” in `vision_help`. In `vision_run` fai cadere un cubo con la faccia inferiore parallela al piano, senza CCD. La griglia crea due interfacce interne. Leggi il lavoro assorbito da ciascuna con `bonds.detail:true`. Di base il motore usa un punto rappresentativo dell'urto.

```json
{"tool":"particle_catalog","args":{"rigid":{"seconds":0.05,"hz":20,"iterations":16,"gravity":[0,-10,0],"floor":0,"bodies":[{"id":"blocco","size":[1,1,1],"position":[0,0.56,0],"velocity":[0,-1,0],"mass":1,"friction":0,"restitution":0}],"fracture":{"body":"blocco","grid":[3,1,1],"energy":4,"bonds":{"radius":0.05,"detail":true}}}},"pick":["/damage/bonds/faces/0/absorbed","/damage/bonds/faces/1/absorbed"]}
```

Riparti dal riferimento R. Attiva solo `distributed` e chiedi anche i conteggi.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/fracture/bonds/distributed","value":true}],"pick":["/damage/bonds/faces/0/absorbed","/damage/bonds/faces/1/absorbed","/damage/bonds/distribution"]}
```

Il limite energetico vale per l'intero urto. Il peso di ogni punto è metà dell'impulso normale per la differenza fra velocità di avvicinamento e rimbalzo obiettivo. È una stima discreta del danno. Qui le due interfacce passano da circa 0,897 e 0,228 a 0,5625 ciascuna. Il totale resta 1,125 nelle unità del risolutore.

Solo con l'opzione attiva compare `distribution`. Qui `hits:1` e `points:4` indicano un solo evento con quattro punti. `multiPointHits` conta gli urti con più punti, `maxPoints` il massimo per urto. Oltre 64 contributi nello stesso evento si torna al punto rappresentativo. `fallbackHits` conta questi casi.

## Resistenza per piano di taglio

Cerca “soglie per piano” in `vision_help`. In `rigid.fracture` scegli una sola soglia fra `energy` totale, `energyPerArea` uniforme e `planeEnergyPerArea` per piano. Quest'ultima richiede `bonds.radius` positivo e tre liste X, Y, Z locali di valori positivi nell'ordine di `cuts` o in numero pari a `grid[k] - 1` per asse. Usa le unità del risolutore, J/m² con `rigid.design`.

Prova con `vision_run` queste soglie sintetiche su due piani di area 1.

```json
{"tool":"particle_catalog","args":{"rigid":{"seconds":0.1,"hz":10,"maxSubsteps":1,"linearCCD":true,"floor":null,"gravity":[0,0,0],"bodies":[{"size":[0.2,0.2,0.2],"position":[-0.28,0,0],"velocity":[1,0,0],"mass":1,"friction":0,"restitution":0.5},{"id":"blocco","size":[0.2,1,1],"position":[0,0,0],"mass":3,"friction":0,"restitution":0.5}],"fracture":{"body":"blocco","mode":"groups","firstPart":10,"cuts":[[0.2,0.8],[],[]],"planeEnergyPerArea":[[0.24,0.34],[],[]],"bonds":{"radius":0.01,"detail":true}}}},"pick":["/damage/threshold","/breaks/0/groups"]}
```

Il primo piano si esaurisce e 10 si stacca. Leggi i piani X, Y, Z con `vision_get` su R. L'indice riparte da zero per asse come `faces[].plane`. Con `detail:"planes"` riusi la simulazione e ottieni i piani senza `faces` o `groups`.

```json
{"ref":"R","path":"/damage/bonds/planes","columns":["/axis","/index","/capacity","/absorbed","/remaining"]}
```

Con `vision_run` alza solo la prima soglia. Il totale sale da 0,58 a 0,66. Con lo stesso urto il blocco resta intero.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/fracture/planeEnergyPerArea/0/0","value":0.32}],"pick":["/damage/threshold","/breaks"]}
```

## Leggere il distacco di gruppi

Per trovare la modalità fisica invia a `vision_help` questa ricerca. Se conosci già il campo, usa `"field":"rigid.fracture.mode"` al posto di `query`.

```json
{"tool":"particle_catalog","query":"fracture groups"}
```

In `rigid.fracture` scegli `"mode":"groups"`, `"bonds":{"radius":0.1}` e tagli su un solo asse locale. Il raggio deve essere positivo. Per impostazione predefinita è possibile un solo distacco fisico. Per le divisioni successive leggi “Leggere il secondo distacco”. La sezione “Distacco di gruppi” della guida `granular` contiene la ricetta completa.

Su un risultato R del catalogo leggi con `vision_get` i gruppi separati, gli urti e il numero di componenti. Se devi ancora eseguire il catalogo, aggiungi lo stesso `pick` a `vision_run` per ricevere i dati subito.

```json
{"ref":"R","pick":["/breaks/0/groups","/events","/damage/bonds/components"]}
```

Controlla `/breaks/0/partial` per riconoscere un primo distacco parziale. Se manca, leggi `/breaks` per distinguere una separazione completa da una ricetta rimasta integra. `/damage/bonds/groups` descrive il grafo con `detail:true`. Il conteggio delle componenti da solo non prova un distacco. Per molti urti seleziona `/events` a parte con `columns` se `pick` lo segnala in `omitted`.

## Leggere il secondo distacco

Cerca `secondo distacco` in `vision_help`. In `rigid.fracture`, `progressive:true` consente ad altri urti di dividere ancora i blocchi. Richiede `mode:"groups"`, `accumulate:true`, `bonds.radius` positivo e tagli su un solo asse locale. Il solo accumulo non abilita altri distacchi.

Usa come R il riferimento di `particle_catalog` della ricetta “Distacco di gruppi” in `granular`, con il blocco `pad` e la sfera `side`. Questa chiamata a `vision_run` conserva la base, esegue la variante e restituisce il passo e i gruppi del secondo distacco.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid/fracture","ops":[["/energyPerArea",0.29],["/accumulate",true],["/progressive",true]]}],"pick":["/breaks/1/tick","/breaks/1/groups"]}
```

Il primo distacco al passo 4 forma `[[10],[11,12]]`. Il secondo al passo 22 lascia `[[10],[11],[12]]`. L'indice 1 conta i distacchi a partire da zero. Gli urti sono elencati a parte in `events`.

Se hai già il riferimento P della variante, leggi con `vision_get` senza eseguire di nuovo il catalogo.

```json
{"ref":"P","pick":["/breaks/1/tick","/breaks/1/groups"]}
```

Se entrambi i percorsi sono in `missing`, il rapporto non contiene un secondo distacco. Può succedere anche con `progressive:true`. Per `particle_video` anteponi `/rigid` ai percorsi di lettura.

## Leggere la massa dei gruppi

Cerca `gruppi finali` in `vision_help`. Usa come P il riferimento di `particle_catalog` della variante “Distacchi successivi” di `granular`. Con `fracture.mode:"groups"` queste due chiamate a `vision_run` riusano la stessa ricetta anche senza `bonds.detail`.

```json
{"tool":"particle_catalog","base":"P","edits":[{"path":"/rigid/groupInfo","value":{"after":1}}],"pick":["/groupInfo/unit","/groupInfo/groups"]}
```

```json
{"tool":"particle_catalog","base":"P","edits":[{"path":"/rigid/groupInfo","value":true}],"pick":["/groupInfo/unit","/groupInfo/groups"]}
```

`after:0` è lo stato iniziale. Con `after:1` al passo 4 le parti 11 e 12 hanno massa congiunta 3,2 e residuo circa 0,229. Si dividono al passo 22. Con `true` al passo 32 ottieni masse 0,8 / 2,4 / 0,8 e residui zero.

`unit` vale `SI` (kg, m², J) con `rigid.design` o entrambe le scale di `exchange`, altrimenti `solver`. `remaining` riguarda le facce unite. Il totale include le facce aperte una volta in `opened`. Leggi `/groupInfo/massSource` per distinguere `mass`, `density` e `default`.

Con `{"after":1,"geometry":true}` leggi anche `size`, `localCenter` e `inertia` negli assi locali. Per liste lunghe usa `vision_get` sul riferimento G della singola lettura.

```json
{"ref":"G","path":"/groupInfo/groups","columns":["/mass","/remaining"]}
```

`#` è l'indice della riga. Per conoscere gli ID della riga 1 leggi `/groupInfo/groups/1/parts` su G. Se compare `page.next`, usalo come `offset`.

## Leggere i gruppi colpiti e il lavoro assorbito

Per leggere i distacchi progressivi senza conoscere in anticipo il numero o la forma dei gruppi usa `vision_get` con il riferimento R di `particle_catalog`. Serve uno scambio metrico con scala di massa e lunghezza. Con `rigid.design` basta `exchange:{}`. Funziona anche con `eventLimit:0`.

```json
{"ref":"R","path":"/exchange/breaks","columns":["/tick","/parts","/sourceParts","/absorbedJ","/energyJ","/remainingBeforeJ"]}
```

In `page.value` conserva l'ordine della colonna `#`. Anche due righe con lo stesso `tick` indicano distacchi distinti. Se presente, usa `page.next` come `offset` per continuare.

- Alla riga di indice 0, `parts` elenca le celle del corpo integro. `sourceParts` e `absorbedJ` sono assenti. Il lavoro assorbito da quel colpo è il minore fra `energyJ` e `remainingBeforeJ`.
- Alle righe successive, `sourceParts` elenca gli ID del gruppo prima del colpo. `parts` identifica la cella colpita. Leggi `absorbedJ` per il lavoro effettivo. `energyJ` può essere maggiore. Se manca un dato necessario non attribuirgli zero.

Nel caso con quattro celle, al passo 2 si divide il blocco 10–13. Al passo 7 si dividono prima il gruppo 10–11 e poi il gruppo 12–13. Il lavoro assorbito dai tre colpi è rispettivamente 0,375, 0,2625 e 0,2625 J. Per `particle_video` anteponi `/rigid` al percorso della lista.

## Urti simultanei sulla stessa parte

Cerca `contributors` in `vision_help`. Con `rigid.fracture.progressive:true` più urti sullo stesso gruppo possono produrre un unico distacco. I contributi restano leggibili con `eventLimit:0`. La guida `granular` spiega come il motore combina i colpi.

Su un rapporto R di `particle_catalog`, leggi con `vision_get` i contributi del secondo distacco. Per il primo usa l'indice 0. Se stai preparando il catalogo puoi passare lo stesso `path` a `vision_run`.

```json
{"ref":"R","path":"/exchange/breaks/1/contributors"}
```

`body` identifica il corpo o la cella colpita, `on` l'altro corpo. Con la scala di massa la somma degli `energyJ` dà il lavoro disponibile del distacco. Il lavoro assorbito può essere minore. Senza scala di massa leggi `energy` in `/breaks/1/contributors`, nelle unità del motore.

Se hai due distacchi, puoi chiedere entrambe le liste insieme. Per un colpo singolo il percorso compare in `missing`. Se una lista compare in `omitted`, leggila a parte con `path`.

```json
{"ref":"R","pick":["/exchange/breaks/0/contributors","/exchange/breaks/1/contributors"]}
```

Per molti distacchi controlla prima il primo contatto di ogni lista.

```json
{"ref":"R","path":"/breaks","columns":["/tick","/contributors/0/on"]}
```

In `page.value` usa l'indice della riga dove compare il nome del corpo. Con `{"missing":true}` manca la lista per quel distacco. Segui `page.next` con `offset` se presente. Per `particle_video` anteponi `/rigid` ai percorsi delle liste.

## Confrontare due revisioni in memoria

In `vision_get`, `ref` indica la revisione nuova e `compare` la precedente. Per gli urti usa `/events` in `particle_catalog` o `/rigid/events` in `particle_video`.

```json
{"ref":"B","compare":"A","path":"/events","limit":3}
```

Per confrontare le ricette, anche dopo un errore, usa `input:true`.

```json
{"ref":"B","compare":"A","input":true,"path":"/rigid/bodies"}
```

- Il confronto legge solo JSON e testo in memoria, senza eseguire strumenti né accedere ai progetti. Servono due riferimenti validi nello stesso processo.
- Senza `numeric` il confronto è esatto. `same:true` vale per la selezione richiesta. Ogni voce di `changes` indica percorso assoluto e operazione. Per i numeri `delta` è il valore nuovo meno il precedente nelle unità del dato.
- Le liste si confrontano per indice. Controlla l'ordine e, quando disponibile, l'identificativo o la coppia di corpi in `item`. Una coda di più elementi aggiunta o rimossa produce una sola voce `resize`. Leggila nella lista più lunga con `offset` pari a `firstExtra`.
- La risposta contiene cinque variazioni di base, fino a dodici entro 2.048 byte di JSON. Ripeti la richiesta con `next` come `offset`, che qui conta le variazioni. Per approfondire `beforeSummary` o `afterSummary` leggi il percorso con il solo riferimento desiderato. Oltre 640 byte il percorso è omesso (`pathOmitted:true`). Usa `full:true` sul ramo interessato senza `compare`.
- Il percorso deve esistere in almeno una revisione. Con `compare` usa solo `ref`, `input`, `path`, `offset`, `limit` e `numeric`. Per le soglie leggi “Confrontare con tolleranze”.

## Confrontare con tolleranze

Per ignorare spostamenti fino a un millisecondo nell'orario del primo urto, invia a `vision_get` i due riferimenti del catalogo.

```json
{"ref":"B","compare":"A","path":"/events/0/time","numeric":{"abs":0.001,"rel":0,"maxNodes":256}}
```

Indica entrambe le soglie, finite e non negative. Usa zero per disattivarne una. Uno scarto passa in `changes` solo se supera sia `abs` nelle unità del dato sia `rel` moltiplicata per il maggiore dei due valori assoluti. Per l'1% usa `rel:0.01`. Scegli un ramo con unità omogenee. Il filtro si applica anche agli identificativi numerici.

- `counts.number` conta gli scarti oltre soglia e `within` quelli tollerati. I valori identici sono esclusi. Le differenze di struttura (aggiunte, rimozioni, tipi, lunghezze), booleani e stringhe restano visibili come `structure`, `boolean` e `string`.
- `max` riporta lo scarto assoluto più grande, anche entro soglia, con percorso, scarto relativo e `within`. A parità vale il primo. Senza variazioni numeriche trovi `max:null`. Se la sottrazione supera il limite numerico trovi `overflow:true`.
- `visited` conta i nodi esaminati anche oltre la pagina. `maxNodes` va da 1 a 32768, di base 8192. Con `complete:false` massimo e conteggi sono parziali. `same:null` indica che finora non sono emerse differenze rilevanti. Restringi `path` o alza il limite.
- `next` scorre solo le differenze rilevate. Ogni pagina ripete il confronto. Con `detailsOmitted:true` leggi il percorso indicato separatamente per ciascun riferimento.

## Confrontare due impronte sullo stesso urto

Invia a `vision_run` le tre richieste seguenti. Usa i riferimenti ricevuti al posto di R, A e B. La prima conta gli urti senza conservarli in `events`.

```json
{"tool":"particle_catalog","args":{"rigid":{"eventLimit":0,"seconds":0.24,"units":100,"hz":100,"gravity":[0,0,0],"bodies":[{"id":"ball","position":[0,0.2,0],"velocity":[0,-1,0],"radius":0.1,"angularVelocity":[0,0,5],"friction":0}]}},"path":"/diagnostics/impacts"}
```

Se il conteggio è positivo, rendi disponibile il primo urto e marca la sfera. L'indice implicito è 0. Poi cambia solo il raggio.

```json
{"tool":"particle_catalog","base":"R","edits":[{"path":"/rigid","ops":[["/eventLimit",1],["/contactWet",{"body":"ball","radius":0.02,"depth":0.01}]]}],"path":"/contact/contactWet/radius"}
```

```json
{"tool":"particle_catalog","base":"A","edits":[{"path":"/rigid/contactWet/radius","value":0.04}],"path":"/contact/contactWet/radius"}
```

I raggi restituiti sono 2 e 4 in unità del modello. Per controllare le altre differenze usa `vision_get` sui due rapporti in memoria.

```json
{"ref":"B","compare":"A"}
```

Per leggere anche velocità e impulso in unità SI, aggiungi lo scambio a B con `vision_run`. Qui ogni unità fisica di lunghezza vale 0,5 m e ogni unità di massa vale 3 kg. Con `rigid.design` usa invece `exchange:{}`.

```json
{"tool":"particle_catalog","base":"B","edits":[{"path":"/rigid/exchange","value":{"metresPerUnit":0.5,"kilogramsPerUnit":3}}],"pick":["/exchange/events/0/speedMps","/exchange/events/0/impulseNs"]}
```

## Passare una geometria fra comandi

In un progetto esistente chiamato `studio` usa un nome libero per il file. Queste sono due richieste a `vision_run`. Sostituisci `P` con il primo `ref`. Controlla gli avvisi e le misure prima della seconda chiamata.

```json
{"tool":"profile_path","args":{"points":[[0,0,0],[0,30,0],[22,52,8]],"radii":[4,3,1]},"pick":["/warnings","/metrics"]}
```

```json
{"tool":"particles","args":{"project":"studio","name":"tubo","count":4096,"storage":"exact"},"edits":[{"path":"/source","from":"P","at":"/source"}]}
```

Il server copia le formule originali anche se erano escluse dalla risposta breve. Per un montaggio verificato con `design_3d` controlla `pass` e usa lo stesso passaggio da `/source`. Per una simulazione `rigid` provata con `particle_catalog` recupera invece l'ingresso, senza trascrivere le pose.

```json
{"tool":"particle_video","args":{"project":"studio","name":"caduta","shots":[{}]},"edits":[{"path":"/rigid","from":"R","at":"/rigid","input":true}]}
```

## Confrontare massa e freccia

Cerca “flessione” o “confronto materiali” in `vision_help`. Questa trave a sbalzo è lunga 1 m. I materiali A e B sono esempi numerici. Invia la ricetta a `vision_run`.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","params":{"h":20},"parts":[{"name":"trave","at":[0,0,0],"size":[1000,"h",30],"density":5000}]},"bom":true,"bending":{"part":"trave","axis":"x","loadAxis":"y","support":"cantilever","youngGPa":100,"forceN":0,"uniformNPerM":8,"selfWeight":true,"variants":[{"name":"A","youngGPa":70,"density":2700},{"name":"B","youngGPa":200,"density":7800}]}},"pick":["/pass","/bending/status"]}
```

Con il riferimento R leggi in `vision_get` solo nome, massa in kg e freccia massima in mm.

```json
{"ref":"R","path":"/bending/variants","columns":["/name","/massKg","/maxDeflectionMm"]}
```

Ogni riga in `page.value` inizia con l'indice. Aumenta l'altezza da 20 a 24 mm con `vision_run`, poi ripeti la lettura con il nuovo riferimento.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/design/params/h","value":24}],"pick":["/pass","/bending/status"]}
```

Con A la massa sale da 1,62 a 1,944 kg e la freccia scende da 2,133 a 1,399 mm. Puoi provare da 1 a 8 materiali senza sostituire quello della distinta.

Il carico uniforme esterno resta 8 N/m. Il peso proprio varia con la massa e richiede densità in kg/m³ e asse di carico verticale. I carichi si sommano nello stesso verso. `forceN` è obbligatorio e può essere zero se ci sono altri carichi.

`pass` riguarda la geometria. La stima elastica non determina il carico ammissibile. Vedi “Limite della forza puntuale” e “Dalla trave alla posa deformata”.

## Limite della forza puntuale

Cerca “forza puntuale massima” in `vision_help`. Usa il riferimento R della **prima** prova in “Confrontare massa e freccia”, con altezza 20 mm. In `vision_run` applica 3,8 N in punta. Mantieni gli 8 N/m e il peso proprio di ogni materiale.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/bending","ops":[["/forceN",3.8],["/forceLimit",{"maxStressMPa":13,"maxDeflectionMm":3}]]}],"path":"/bending/forceLimit"}
```

In `forceLimit` serve almeno un limite positivo. Qui il materiale di base è `withinLimits`. A carico distribuito costante, `forceN` è la forza puntuale totale al limite, 3,96375 N. `marginN` sottrae la forza attuale e vale +0,16375 N. Il criterio determinante è la freccia (`governing:"deflection"`).

Usa il nuovo riferimento L in `vision_get` per confrontare le varianti.

```json
{"ref":"L","path":"/bending/variants","columns":["/name","/forceLimit/status","/forceLimit/governing","/forceLimit/forceN","/forceLimit/marginN"]}
```

- A supera il limite di freccia (`aboveLimit`). Il margine è circa −0,160 N.
- Per B il solo carico distribuito supera il limite di tensione (`distributedOverLimit`). Forza limite e margine valgono `null`.

Per provare una soglia di tensione diversa solo su B, modifica `/bending/variants/1/stressLimitMPa` a 16 sul riferimento L. Il margine di B diventa +1,2446 N. La freccia limite resta 3 mm per tutti.

`byStressN` e `byDeflectionN` conservano i limiti con segno e valgono `null` se manca il criterio. Se coincidono, `governing` vale `both`. I limiti sono esempi numerici per una stima elastica. La verifica lascia invariati `pass` e le pose e non certifica la sicurezza della trave.

## Scegliere la sezione più leggera

Cerca “confronto sezioni” in `vision_help`. In `vision_run` confronta tre altezze della stessa trave a sbalzo. Il carico in punta è 2 N, senza peso proprio. La densità della trave è 5000 kg/m³.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","params":{"h":9},"parts":[{"name":"trave","at":[0,0,0],"size":[500,"h",20],"density":5000}]},"bending":{"part":"trave","axis":"x","loadAxis":"y","support":"cantilever","youngGPa":100,"forceN":2},"compare":{"param":"h","values":[12,8,10],"maxDeflectionMm":0.55,"maxStressMPa":5,"maxMassKg":0.65,"apply":true}},"pick":["/compare/lightest","/source/design/params/h"]}
```

`lightest` vale 10 mm. Con `apply:true` la quota passa al modello e alla sorgente. Senza applicarla resta la quota iniziale di 9 mm. Per leggere le righe in ordine usa `vision_get` sul riferimento R.

```json
{"ref":"R","path":"/compare/rows","columns":["/value","/massKg","/maxDeflectionMm","/status","/failed/0"]}
```

Porta la freccia massima ammessa da 0,55 a 0,35 mm con `vision_run`.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/compare/maxDeflectionMm","value":0.35}],"pick":["/compare/lightest","/source/design/params/h"]}
```

La scelta passa da 10 a 12 mm, la massa da 0,5 a 0,6 kg. Solo le righe `withinLimits` partecipano alla scelta. Con `lightest:null` nessuna quota è applicata. Se manca la densità, `status` vale `unresolved`. La colonna `/failed/0` mostra solo il primo motivo. Per tutti i motivi della seconda riga leggi `/compare/rows/1/failed`.

Usa da 1 a 12 quote distinte, almeno un limite e un materiale con densità, senza `tune` o `bending.variants`. Contano anche le verifiche geometriche e l'audit richiesto. Vedi “Confrontare sezioni sotto carico” in `design-3d`.

## Dalla trave alla posa deformata

Usa R della trave in “Confrontare massa e freccia”. Con `vision_run` abilita `deform` sul materiale di base. Serve `detail` di tipo `model` (predefinito) o `full`. Se avevi già attivato `deform:true` nel blocco `bending`, usa direttamente il riferimento del risultato.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/bending/deform","value":true}],"path":"/pass"}
```

Con esito positivo usa il nuovo riferimento D in entrambi i campi `from`. Le due sorgenti restano disponibili anche se hai letto solo `/pass`. In un progetto esistente, qui chiamato `studio`, pianifica con `vision_run` senza `name` per evitare la scrittura di un modello.

```json
{"tool":"particles","args":{"project":"studio","count":128,"set":{"morph":"p"}},"edits":[{"path":"/source","from":"D","at":"/source"},{"path":"/target","from":"D","at":"/deformedSource"}],"path":"/act/set/count"}
```

Il piano interpola 128 punti dal riposo a `p=0` al pieno carico a `p=1`. Le alternative in `variants` servono al confronto. Per usare un altro materiale aggiorna modulo e densità di base prima di calcolare D.

Senza progetto puoi preparare la bozza. Aggiungi `validateOnly:true` e togli `path` esterno e `args.project`. Questa verifica controlla la struttura degli argomenti e restituisce un riferimento senza eseguire `particles`.

## Verificare il gioco foro-perno

Cerca “foro-perno” o “bore fit” in `vision_help`. In `vision_run` usa `detail:"model"` per leggere anche i controlli superati. Qui il perno `a` e la boccola `b` hanno assi paralleli distanti 0,05 mm.

```json
{"tool":"design_3d","args":{"detail":"model","design":{"unit":"mm","parts":[{"name":"a","at":[0.05,2,0],"radius":4.9,"height":10},{"name":"b","at":[0,0,0],"radius":8,"innerRadius":5,"height":10}],"checks":[{"kind":"bore","a":"a","b":"b","min":0.02,"max":0.16,"fit":{"shaft":[-0.02,0.04],"hole":[-0.04,0.02],"radial":0.03,"axial":0.1,"minOverlap":5}}]}},"pick":["/pass","/checks/0/nominal","/checks/0/value","/checks/0/fit"]}
```

`shaft` e `hole` sono scostamenti firmati sui **diametri**. `radial` e `axial` aggiungono incertezza simmetrica alla posizione relativa. Gli scostamenti e le incertezze omessi valgono zero. Per includere la temperatura vedi “Gioco termico fra foro e perno”.

Il gioco nominale decentrato è 0,05 mm. Al limite scende a −0,02 mm, sotto il minimo di 0,02 mm. Riusa R in `vision_run` e riduci il raggio del perno.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/design/parts/0/radius","value":4.85}],"pick":["/pass","/checks/0/nominal","/checks/0/value","/checks/0/fit"]}
```

Il gioco diametrale va da 0,22 a 0,34 mm. Sul lato più stretto il gioco radiale va da 0,03 a 0,15 mm e rispetta `min` e `max`. Anche `tune` usa il caso peggiore `value`. L'inserimento va da 7,9 a 8,1 mm. Il minimo deve essere positivo e almeno pari a `minOverlap`. Se `value` è `null`, controlla `reason` prima di modificare il raggio.

## Gioco termico fra foro e perno

In `vision_run` verifica il gioco radiale a riferimento, da 0,05 a 0,10 mm contro un minimo di 0,02 mm.

```json
{"tool":"design_3d","args":{"detail":"model","design":{"unit":"mm","parts":[{"name":"a","at":[0.02,2,0],"radius":49.9,"height":10},{"name":"b","at":[0,0,0],"radius":60,"innerRadius":50,"height":10}],"checks":[{"kind":"bore","a":"a","b":"b","min":0.02,"max":0.12,"fit":{"shaft":[-0.01,0.02],"hole":[-0.02,0.01],"radial":0.01,"axial":0.1}}]},"joints":[{"part":"a","shift":[0,-2,0]}],"motionCheck":{"insertion":0,"samples":2}},"pick":["/pass","/checks/0/fit/radial"]}
```

Aggiungi `thermal` a R. Servono ΔT comune in K e coefficienti lineari in ppm/K sui diametri dopo gli scostamenti.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/design/checks/0/fit/thermal","value":{"deltaK":[-20,80],"shaftPPM":23,"holePPM":12}}],"pick":["/pass","/checks/0/fit/radial","/checks/0/fit/thermal/criticalK"]}
```

Il minimo scende a 0,006156 mm a +80 K. `criticalK` indica le variazioni al minimo e al massimo. `fit.thermal.reference` conserva il gioco diametrale iniziale. In `motionCheck.insertion` leggi `minimum.deltaK` e `maximum.deltaK`. Le sole soglie radiali valgono da −20 a circa +54,74 K, come indicano `/checks/0/fit/thermal/radialWindowK` e `/motionCheck/insertion/radialWindowK`. Verifica a parte l’ingaggio.

## Inserire un perno nella boccola

Cerca “inserimento perno” in `vision_help`. In `vision_run` usa `motionCheck.insertion:0` per il primo controllo dopo l'espansione. Serve un `bore` con `fit`, assi paralleli e traslazione con `explode` o giunti lineari con `drive` uguale a `p` o `1-p`. Omettendo `pairs` si usa la coppia del controllo.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","parts":[{"name":"a","at":[0.1,14,0],"radius":4.5,"height":10},{"name":"b","at":[0,0,0],"radius":8,"innerRadius":5,"height":10}],"checks":[{"kind":"bore","a":"a","b":"b","min":0.2,"max":0.45,"fit":{"radial":0.05,"axial":1,"minOverlap":6}}]},"joints":[{"part":"a","shift":[0.1,-10,0]}],"motionCheck":{"insertion":0,"samples":2}},"pick":["/pass","/motionCheck/status","/motionCheck/insertion"]}
```

Il perno parte fuori, quindi `pass` è falso. Le pose danno `sampledClear`. L'ingaggio garantito massimo è 5 mm contro i 6 richiesti, quindi `insertion.status` vale `insufficientOverlap`. Aumenta la corsa lungo Y da 10 a 12 mm usando R.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/joints/0/shift/1","value":-12}],"pick":["/motionCheck/insertion/status","/motionCheck/insertion/peakOverlap"]}
```

Ora `peakOverlap.value` è 7 mm e l'inserimento è `clear`. In entrambe le prove il gioco minimo è 0,25 mm. `possible`, `guaranteed` e `nominal` indicano gli intervalli di sovrapposizione con errore assiale favorevole, sfavorevole e nullo. `minimum` e `maximum` includono i bordi di `possible`. `nominalMinimum` usa `nominal` senza errori. Senza intervallo l'estremo vale `null`. `step` conta le fasi eseguite da zero e vale 0 per i giunti.

## Regolare il gioco di inserimento

Con `motionCheck.insertion:0` e un primo controllo `bore` con `fit`, usa `tune.check:"insertion"` per cercare una quota che porti il minimo gioco radiale con tolleranze al valore di `target`. Il bersaglio deve essere non negativo. Ogni prova deve garantire un ingaggio assiale positivo in almeno una posizione. Usa giunti lineari o `explode.steps` a ordine fisso.

Anche se `tune.reached` è vero, controlla `pass`, `/motionCheck/insertion/status` e `/motionCheck/insertion/peakOverlap`. Restano invariati i requisiti `fit.minOverlap` e `max` del controllo.

## Misurare un esploso

Cerca “vista esplosa” o “exploded view” in `vision_help`. Invia a `vision_run` questo montaggio in millimetri. La base resta ferma, coperchio e perno si spostano insieme. La risposta mostra solo l'esito e le misure dell'esploso.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","parts":[{"name":"base","at":[0,0,0],"size":[40,4,24]},{"name":"lid","at":[0,3,0],"size":[40,2,24]},{"name":"pin","at":[0,6,0],"radius":2,"height":4}]},"explode":{"gap":10,"fixed":"base","groups":[["lid","pin"]]}},"pick":["/pass","/explode"]}
```

`explode` va accanto a `design`, senza `joints`. Per lo spostamento simultaneo usa una distanza minima `gap` positiva. L'asse predefinito è `y`. In `/explode/groups` leggi i nomi in `parts` e lo spostamento in `shift`. Qui il gruppo mobile è all'indice 1. Riusa R in `vision_run` per portare la distanza a 16 mm.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/explode/gap","value":16}],"pick":["/pass","/explode/path/status","/explode/groups/1/shift"]}
```

Lo spostamento passa da `[0,10,0]` a `[0,16,0]` mm. Controlla separatamente `pass:true` e lo stato del percorso, qui `clear`. Il modello `/source` resta assemblato. Il movimento in `/set/motion` va dal montaggio a `p=0` all'esploso a `p=1`. Entrambi restano disponibili con `vision_get` sul riferimento della variante.

## Cambiare l'ordine di smontaggio

Cerca “esploso a fasi” in `vision_help`. In `vision_run` usa `steps` in alternativa a `gap`. Sono ammesse da 1 a 32 fasi, fino a 32 parti mobili, ciascuna una sola volta. `travel` è una corsa con segno diversa da zero lungo un asse globale, numerica o espressa da una formula.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","parts":[{"name":"boccola","at":[0,0,0],"radius":5,"innerRadius":3,"height":10},{"name":"perno","at":[0,1,0],"radius":2,"height":8},{"name":"fermo","at":[0,10,0],"radius":2,"height":2}]},"explode":{"steps":[{"parts":["perno"],"axis":"y","travel":20},{"parts":["fermo"],"axis":"y","travel":28}]}},"pick":["/pass","/explode/path"]}
```

`pass` è vero per il montaggio. Il perno incontra il fermo nella prima fase. Con R della prova, usa `vision_run` per estrarre prima il fermo. `order` accetta una permutazione da zero oppure `"auto"` (vedi “Ordine automatico di smontaggio”). Di base vale l'ordine di `steps`.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/explode/order","value":[1,0]}],"path":"/explode/path/status"}
```

Il percorso passa da `interference` a `clear`. Ogni prova di smontaggio riparte dalla posa montata. Per leggere le fasi in `vision_get` usa R oppure il nuovo riferimento.

```json
{"ref":"R","path":"/explode/steps","columns":["/index","/from","/to","/path/status","/path/first/enter","/path/first/exit"]}
```

`#` è la posizione temporale, come `/explode/path/first/step`. `index` è l'indice originale. Le fasi hanno uguale durata. Gli intervalli usano il progresso globale `p` da 0 a 1. In R la prima interferenza va da 0,10 a 0,35. Proseguendo oltre l'ostacolo se ne trova un'altra da circa 0,607 a 0,786.

## Ordine automatico di smontaggio

Cerca “ordine automatico” in `vision_help`. Usa il riferimento R della prova perno e fermo in “Cambiare l'ordine di smontaggio”. Invia a `vision_run` una sola richiesta.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/explode/order","value":"auto"}],"path":"/explode/ordering"}
```

Il motore cerca un ordine tramite le precedenze fra fasi. Qui restituisce `status:"clear"`, `order:[1,0]` e `comparisons:4`. Il fermo esce prima del perno. Il conteggio riguarda i confronti geometrici fra parti mobili durante la ricerca.

Solo `clear` conferma il percorso. Con `unresolved` restano verifiche incerte. Con `interference` nessun ordine è libero nei limiti del modello. Se presente, `cycle` indica le precedenze incompatibili. Esamina `/explode/path` sul nuovo riferimento per i dettagli. Il solo `pass` riguarda il montaggio.

## Montare da un esploso

Cerca “ordine di montaggio” in `vision_help`. In `vision_run` chiedi l'ordine di smontaggio. Con `detail:"full"` potrai leggere anche i centri nel montaggio.

```json
{"tool":"design_3d","args":{"detail":"full","design":{"unit":"mm","parts":[{"name":"boccola","at":[0,0,0],"radius":5,"innerRadius":3,"height":10},{"name":"perno","at":[0,1,0],"radius":2,"height":8},{"name":"fermo","at":[0,10,0],"radius":2,"height":2}]},"explode":{"steps":[{"parts":["perno"],"axis":"y","travel":20},{"parts":["fermo"],"axis":"y","travel":28}],"order":"auto"}},"path":"/explode/ordering/order"}
```

Il fermo esce prima del perno, ordine `[1,0]`. Con il riferimento R cambia solo il verso in `vision_run`. Lascia invariati `order` e le corse.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/explode/assemble","value":true}],"pick":["/explode/assemblyOrder","/explode/path/status"]}
```

Ora rientrano perno e fermo, ordine `[0,1]`. Il percorso ricalcolato è `clear`. A `p=0` le parti sono separate, a `p=1` tornano alla posa di `source`, che rimane invariata. In `vision_get` usa il nuovo riferimento M.

```json
{"ref":"M","path":"/explode/steps","columns":["/index","/parts/0","/ids/0","/shift/1","/centers/0/start/1","/centers/0/end/1"]}
```

Le righe seguono il montaggio. `index` conserva la fase originale, `ids` segue `parts`. Qui ogni fase muove una parte. Lungo Y il perno rientra di 20 mm (da 21 a 1), il fermo di 28 mm (da 38 a 10). Anche con `gap` puoi usare `assemble:true`. Leggi il rientro simultaneo in `groups[].shift`.

## Carichi per fase

Con `explode.steps`, in montaggio o smontaggio, imposta `explode.loads:true`. Servono le densità delle parti mobili in kg/m³. In `vision_get` leggi `/explode/steps` per colonne con `/load/massKg`, `/load/weightN` e `/load/deltaPotentialJ`. I baricentri `startCenter` ed `endCenter` usano le unità del progetto.

Controlla `/explode/loads/complete`. Se manca una densità, la fase elenca i nomi in `load.missing` e i quattro valori di riepilogo sono `null`. Altrimenti `heaviestStep` indica la prima fase di massa massima in ordine di esecuzione, da zero. `liftJ` e `lowerJ` sommano separatamente aumenti e diminuzioni in valore assoluto, `netJ` è il saldo con segno. Sono stime statiche con gravità di 9,81 m/s² verso −Y. Escludono attrito e forze effettive di montaggio.

## Scatola attraverso un tubo

Cerca “scatola e cilindro” o “box through tube” in `vision_help`. In `vision_run` trasla la scatola lungo X da −9 a +11 mm. Il tubo ha asse Y. Le due pose estreme sono libere.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","tolerance":0.25,"parts":[{"name":"scatola","at":[-9,0,0],"size":[2,2,6]},{"name":"tubo","at":[0,0,0],"radius":6.25,"innerRadius":4.75,"height":8}]},"explode":{"steps":[{"parts":["scatola"],"axis":"x","travel":20}]}},"pick":["/explode/path/status","/explode/path/first/intervals"]}
```

Il percorso è `interference`. La scatola attraversa le pareti nei due tratti `[[0.1,0.3],[0.6,0.8]]` del progresso globale `p`. Al centro passa nel foro. Inverti il verso con il riferimento R in `vision_run`.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/explode/assemble","value":true}],"path":"/explode/path/first/intervals"}
```

Al ritorno leggi `[[0.2,0.4],[0.7,0.9]]`. In `first`, `enter` e `exit` delimitano il primo tratto con `gap < -design.tolerance`. Solo se i tratti sono due compare `intervals` con entrambi. Se manca, usa `vision_get` sullo stesso riferimento e controlla `/explode/path/status` e `/explode/path/first`. Un cilindro pieno può dare un solo tratto di interferenza.

La verifica è automatica per cilindri pieni o cavi con asse parallelo a un asse locale della scatola. Vale con `gap`, `steps`, `order:"auto"` e `assemble`. Anche `bom.stages` riporta lo stato. Con assi obliqui fra loro restano i limiti geometrici e il risultato può essere `unresolved`. Questa verifica riguarda `explode.path`. I cilindri restano esclusi da `motionCheck.sweep` e la dinamica `rigid` è invariata.

## Gioco minimo lungo il percorso

Cerca “gioco continuo” in `vision_help`. `motionCheck.sweep:true` verifica coppie di sfere o scatole a orientamento costante. Serve una traslazione pura con `explode` o giunti lineari senza genitore con `drive:"p"` o `"1-p"`.

In `vision_run` fai scorrere la sfera davanti alla scatola ruotata di 45°. Gioco richiesto 0,5 mm, campioni ai soli estremi.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","params":{"quota":2},"parts":[{"name":"sfera","at":[-4,"quota",0],"radius":1},{"name":"fermo","at":[0,0,0],"size":[2,2,2],"rotate":[0,0,45]}]},"explode":{"steps":[{"parts":["sfera"],"axis":"x","travel":10}]},"motionCheck":{"pairs":[{"a":"sfera","b":"fermo"}],"samples":2,"min":0.5,"sweep":true}},"pick":["/motionCheck/status","/motionCheck/sweep"]}
```

Le pose danno `sampledClear`. Il percorso dà `interference` a `p=0,4` con gioco minimo di circa −0,414 mm. Alza la quota di 1 mm usando il riferimento R della prima risposta.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/design/params/quota","value":3}],"path":"/motionCheck/sweep"}
```

Ora il minimo è circa +0,586 mm. Solo `clear` conferma il gioco richiesto. `touching` indica contatto entro tolleranza, `belowMinimum` un gioco insufficiente, `unresolved` una verifica incompleta.

In `sweep.minimum` leggi la coppia `a`, `b`, il gioco firmato `gap` e il primo `p` del minimo. Contano le coppie verificate (`tested`), escluse le irrisolte (`unresolved`). Con zero verifiche il minimo vale `null`.

In `/explode/path/first` su R, `enter` e `exit` delimitano il tratto con `gap < -tolerance`. Per `first.intervals` vedi “Scatola attraverso un tubo”.

Vedi anche “Gioco fra scatole” e “Trovare la quota per un gioco continuo”.

## Gioco fra scatole

Cerca “gioco fra scatole” in `vision_help`. In `vision_run` muovi due cubi di lato 2 mm in versi opposti lungo X. Il gioco richiesto è 4,75 mm.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","parts":[{"name":"a","at":[-4,5,6],"size":[2,2,2]},{"name":"b","at":[0,0,0],"size":[2,2,2]}]},"joints":[{"part":"a","shift":[5,0,0]},{"part":"b","shift":[-3,0,0]}],"motionCheck":{"pairs":[{"a":"a","b":"b"}],"samples":2,"min":4.75,"sweep":true}},"path":"/motionCheck/sweep"}
```

Le proiezioni su X si sovrappongono da `p=0,25` a `p=0,75`. Le facce distano 3 mm lungo Y e 4 mm lungo Z. Il gioco euclideo minimo è √(3² + 4²) = 5 mm. Lo stato è `clear` e `minimum.p` restituisce il primo punto del minimo, 0,25.

Con il riferimento R abbassa di 1 mm il centro del primo cubo.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/design/parts/0/at/1","value":4}],"path":"/motionCheck/sweep"}
```

Ora `minimum.gap` vale √(2² + 4²) ≈ 4,472 mm. Il gioco resta positivo ma scende sotto la soglia, quindi lo stato è `belowMinimum`. Entrambi gli estremi restano liberi. Per una verifica sulla stessa coppia con `tune` o `compare` usa `check:"sweep"`.

## Punti del gioco minimo

Cerca “punti più vicini” in `vision_help`. Riparti dal riferimento R dei due cubi in “Gioco fra scatole”, prima di abbassare il cubo A. Con `sweep:true` già presente, aggiungi `witness:true` allo stesso livello in `motionCheck`.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/motionCheck/witness","value":true}],"path":"/motionCheck/sweep/witness"}
```

Al primo minimo, `p=0,25`, i punti nell'assieme sono `pointA=[-1.75,4,5]` e `pointB=[-1.75,1,1]` in mm. Il vettore da A a B è `[0,-3,-4]` mm. La lunghezza è 5 mm e la normale unitaria è `[0,-0.6,-0.8]`. Gli ID sono `partA` e `partB`. Le coordinate rispetto ai centri dei cubi sono `localA=[1,-1,-1]` e `localB=[-1,1,1]`.

`normal` indica la direzione in cui separare B da A. Vale `pointB − pointA = gap × normal` anche in compenetrazione, quando il gioco è negativo e il vettore ha verso opposto alla normale. Il risultato descrive una sola coppia rappresentativa alla posa del minimo. Se i dati o la precisione non bastano, `witness` vale `null`.

## Trovare la quota per un gioco continuo

Cerca “quota automatica” in `vision_help`. Riparti dal riferimento R della prima chiamata in “Gioco minimo lungo il percorso”, con la sfera a 2 mm. Per ottenere un gioco minimo di 0,5 mm lungo tutta la corsa, invia a `vision_run` la sola richiesta di regolazione.

```json
{"tool":"design_3d","base":"R","edits":[{"path":"/tune","value":{"param":"quota","range":[2,4],"check":"sweep","target":0.5}}],"pick":["/tune/value","/tune/reached","/motionCheck/sweep/minimum/gap"]}
```

Il valore cercato è 1 + √2 + 0,5 ≈ 2,914214 mm. `tune.value` è la quota, `gap` il gioco ottenuto. Controlla `tune.reached` prima di usare la quota. Se è falso, esamina `/tune/endpoints` e `/tune/residual` sul nuovo riferimento. R conserva la quota iniziale.

Qui `target` coincide con `motionCheck.min`. Se li imposti diversamente, raggiungere il bersaglio può lasciare il gioco sotto il minimo richiesto. Verifica anche `/motionCheck/sweep/status` sul risultato.

Con `check:"sweep"` occorre `motionCheck.sweep:true`. Tutte le coppie devono essere verificabili. Usa giunti lineari o `explode.steps` in ordine fisso, senza `order:"auto"`. Scegli un parametro numerico e un intervallo crescente i cui estremi producano giochi che racchiudono il bersaglio. `target` deve essere almeno zero ed è espresso nelle unità del progetto. Per una misura nella posa nominale rimane disponibile l'indice numerico di `check`, a partire da zero.

## Dividere un modello con la ricetta del catalogo

Per preparare la divisione di una parte RVP con la stessa geometria di rottura, cerca `partition.rigid` in `vision_help`. Sostituisci R con il riferimento di `particle_catalog` e invia a `vision_run` questa verifica in memoria.

```json
{"tool":"particles","validateOnly":true,"args":{"project":"studio","name":"celle","partition":{"file":"assets/originale.rvp","part":3}},"edits":[{"path":"/partition/rigid","from":"R","at":"/rigid","input":true}]}
```

`input:true` copia l'ingresso originale del catalogo, comprese le formule di `design` e l'intera `fracture`. Con `rigid` indica in `partition` solo il file originale e l'ID `part` da sostituire. Ometti geometria, tagli, scala e primo ID. Per rileggere il risultato della preparazione usa `vision_get` con il nuovo riferimento P.

```json
{"ref":"P","input":true,"path":"/partition"}
```

`validateOnly` lascia il file chiuso. La verifica della struttura esterna non garantisce che il modello contenga la parte o che le celle siano utilizzabili. L'esecuzione di `particles` scrive una copia con il nome scelto. Per i requisiti leggi “Dividere un modello esistente” nella guida `granular`.

## Cambiare una quota e verificare la rottura

Con `vision_run` esegui le quattro richieste. Sostituisci D1, R1, D2 e R2 con i rispettivi `ref`. Il centro del blocco resta a 100 mm dal pavimento.

**D1**. Controlla `pass` e la massa in kg. Densità in kg/m³.

```json
{"tool":"design_3d","args":{"design":{"unit":"mm","params":{"h":100},"parts":[{"name":"a","at":[0,100,0],"size":[100,"h",100],"density":1000}]}},"pick":["/pass","/massProperties/mass"]}
```

**R1**. Se `pass` è vero, simula un taglio a 30 J/m². Leggi il primo urto.

```json
{"tool":"particle_catalog","args":{"rigid":{"seconds":0.125,"eventLimit":1,"fracture":{"body":"a","grid":[2,1,1],"energyPerArea":30}}},"edits":[{"path":"/rigid/design","from":"D1","at":"/source/design"}],"pick":["/damage/threshold","/damage/peak","/events/0/time","/breaks/0/body"]}
```

**D2**. Porta h a 150 mm e ricontrolla `pass`.

```json
{"tool":"design_3d","base":"D1","edits":[{"path":"/design/params/h","value":150}],"pick":["/pass","/massProperties/mass"]}
```

**R2**. Riusa R1 con la nuova geometria.

```json
{"tool":"particle_catalog","base":"R1","edits":[{"path":"/rigid/design","from":"D2","at":"/source/design"}],"pick":["/damage/threshold","/damage/peak","/events/0/time","/breaks/0/body"]}
```

Per confrontare il primo contatto usa `vision_get`.

```json
{"ref":"R2","compare":"R1","path":"/events/0/time"}
```

Il blocco alto parte più vicino a terra e resta intero. Verifica `/breaks` e `/warnings`. La prova non certifica la resistenza del materiale.

## Verificare gli argomenti senza eseguire il comando

Con `validateOnly:true` al primo livello di `vision_run`, Vision prepara gli argomenti, applica le modifiche e ne controlla la struttura in memoria. Non apre il progetto e non esegue lo strumento. Anche in caso di errori strutturali conserva un riferimento temporaneo all'ingresso.

```json
{"tool":"particle_video","validateOnly":true,"args":{"project":"studio","name":"prova","shots":[{"environment":"floor","cue":{"at":1}}]}}
```

Qui `valid:false` e `errors` indicano che `/shots/0/cue/at` deve essere inferiore a 1. Sostituisci D con il riferimento ricevuto e ripeti il controllo.

```json
{"tool":"particle_video","validateOnly":true,"base":"D","edits":[{"path":"/shots/0/cue/at","value":0.5}]}
```

Il rapporto indica `scope:"structure"`, `executed:false` ed `engineChecked:false`. Controlla sempre `valid`. Con `truncated:true` ci sono altri errori. Per leggere la ricetta corretta usa `vision_get` con il nuovo riferimento.

```json
{"ref":"D2","input":true,"path":"/shots/0"}
```

Il controllo copre tipi, campi obbligatori, limiti e combinazioni dichiarate negli schemi di Vision. Oggetti liberi, file, formule e compatibilità fisica richiedono i controlli del motore. Un riferimento scaduto, una modifica impossibile o una ricetta oltre il limite di memoria interrompono la preparazione.

Mantieni `validateOnly:true` a ogni verifica. Per eseguire davvero il comando dopo l'approvazione, usa `vision_run` con lo stesso `tool` e `base:"D2"` omettendo `validateOnly`. Questa chiamata può scrivere nel progetto.

## Raggruppare gli errori di una lista

Per liste lunghe aggiungi `groupErrors:true` a `vision_run` con `validateOnly:true`. Puoi riusare una bozza tramite `base`. Qui due elementi della lista sono ancora vuoti.

```json
{"tool":"design_3d","validateOnly":true,"groupErrors":true,"args":{"design":{"unit":"mm","parts":[null,{"name":"b","at":[20,0,0],"size":[10,10,10]},null]}}}
```

In `errors` ogni messaggio compare una volta con i percorsi JSON Pointer in `paths`. Qui trovi `/design/parts/0` e `/design/parts/2`. Puoi usarli direttamente in `edits` o separare il prefisso comune e usare `ops`. Sostituisci D con il riferimento della bozza.

```json
{"tool":"design_3d","validateOnly":true,"groupErrors":true,"base":"D","edits":[{"path":"/design/parts","ops":[["/0",{"name":"a","at":[0,0,0],"size":[10,10,10]}],["/2",{"name":"c","at":[40,0,0],"size":[10,10,10]}]]}]}
```

Il limite è di 40 segnalazioni e 1.600 byte per l'elenco. Con `truncated:true` correggi i percorsi ricevuti e ripeti il controllo. Se un percorso è troppo lungo trovi `pathOmitted:true`. Senza `groupErrors` restano fino a sei voci con `path` singolo. Togli entrambe le opzioni di verifica solo per una successiva esecuzione approvata.

## Correggere una ricetta

Per i difetti strutturali il profilo indica fino a sei percorsi in una volta. Correggili insieme in un solo elenco di modifiche. I controlli specifici di ogni strumento avvengono durante la sua esecuzione.

Nella modalità di esecuzione, se la validazione o lo strumento falliscono, cerca `base="…"` nel messaggio. Con `vision_get` e `{"ref":"R","input":true}` puoi controllare gli argomenti esatti. Per correggere una camera, chiama `vision_run` usando quel riferimento.

```json
{"tool":"particle_video","base":"R","edits":[{"path":"/shots/0/camera","value":"locked"}]}
```

Il nuovo comando riesegue lo strumento una volta. Controlla eventuali effetti già avvenuti prima di riprovare. Puoi usare come base anche una chiamata riuscita allo stesso strumento. Cambia `args.name` per una variante separata. Per modificare il documento attuale sul disco usa il normale `patch`. Una base precedente contiene una fotografia degli argomenti al momento della chiamata.

- `args` sostituisce per intero i campi di primo livello della base. Seguono fino a 40 `edits` nell'ordine indicato. Un errore di preparazione interrompe la chiamata prima dello strumento.
- I percorsi dei dati usano JSON Pointer. Scrivi `~1` per una barra e `~0` per una tilde. Il percorso vuoto indica la radice. Gli indici partono da zero. Per aggiungere in fondo a una lista usa `/-`. Il genitore deve già esistere.
- Per ogni modifica scegli fra `value` (anche `null`), `remove:true`, `from` e `ops`. Con `from`, `at` seleziona un valore del risultato completo e `input:true` passa agli argomenti. La copia è indipendente. Per `ops` leggi “Modificare più campi insieme”. Il comando `patch` conserva la propria sintassi dentro `args.edits`.

## Modificare più campi insieme

Per sostituire `grid` con tagli irregolari, cerca `fracture.cuts` in `vision_help` per catalogo e video o `partition.cuts` per `particles`. La guida `granular` spiega i “Tagli non uniformi”.

In `vision_run` parti dal riferimento G di un catalogo con `rigid.fracture.grid` ed `energy`. Conserva gli altri campi. Questa prima variante crea sei celle.

```json
{"tool":"particle_catalog","base":"G","validateOnly":true,"edits":[{"path":"/rigid/fracture","ops":[["/grid"],["/cuts",[[0.2,0.65],[],[0.5]]]]}]}
```

Usa il riferimento restituito come A. Modifica due quote, inserisci un taglio su X prima di 0,65 e cambia la soglia per ottenere la seconda variante da otto celle.

```json
{"tool":"particle_catalog","base":"A","validateOnly":true,"edits":[{"path":"/rigid/fracture","ops":[["/cuts/0/0",0.25],["/cuts/0/1",0.4,"insert"],["/cuts/2/0",0.55],["/energy",0.15]]}]}
```

Ogni riga di `ops` completa il percorso comune `path`. Un solo elemento elimina il campo. Due impostano il valore, anche `null`. Il terzo elemento `"insert"` inserisce prima di un indice esistente. Per aggiungere in fondo usa `/-`. Gli indici seguono l'ordine delle modifiche. Un percorso completo può occupare 640 byte JSON. Ogni riga conta nel limite di 40 modifiche complessive.

Su liste corte può costare meno reinviare il ramo. Per controllare le due versioni usa `vision_get` con `input:true` e `compare`. Con uno schema libero `validateOnly` non garantisce la validità dei tagli. Le due richieste preparano gli ingressi senza avviare la simulazione.

## Passare dall'anteprima al salvataggio

Se hai approvato una chiamata a `vision_preview` con `args.recipe`, copia quella ricetta nel comando di salvataggio. Sostituisci `A` con il riferimento dell'anteprima. Scegli un nome libero e verifica prima il progetto. Questa richiesta scrive nel progetto.

```json
{"tool":"particle_video","edits":[{"path":"","from":"A","at":"/recipe","input":true},{"path":"/project","value":"studio"},{"path":"/name","value":"ripresa"}]}
```

Per una ricetta di `visual_score` copia `/recipe` dal risultato omettendo `input:true`. Se la ricetta usa asset esterni alla chiamata, controlla che siano ancora quelli verificati.

## Durata e misure

I riferimenti valgono solo nello stesso processo. Scadono dopo 15 minuti o prima se vengono superate 32 voci o 16 MiB di dati serializzati. Una chiamata può copiare fino a 8 MiB con `from`. Se una voce supera il limite il server restituisce `ref:null` seguito dai contenuti originali. Al riavvio riparti dalle ricette salvate o reinvia gli argomenti. Un riferimento temporaneo non aggiorna i file a cui la ricetta fa riferimento.

Nel repository di sviluppo `node tests/bench/bench-ai.js` confronta due processi su progetti temporanei indipendenti. Misura byte JSON-RPC inviati e ricevuti, compresi i ritorni a capo. Controlla che i file prodotti siano identici. Le misure dipendono dagli schemi correnti. Una richiesta piccola può costare di più con l'involucro aggiuntivo. Il vantaggio cresce con geometrie riutilizzate, tabelle di pose e revisioni.
