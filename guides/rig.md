# Pose GLB articolata in Roccia Vision

Con `asset` passa il percorso assoluto del GLB e il secondo della posa. Il campionamento avviene sul Mac. Per controllare una piega scegli due istanti significativi e ispeziona gli RVP restituiti con `particle_catalog`. Il percorso del sorgente resta disponibile nella risposta.

```json
{"project":"studio","path":"/percorso/armatura.glb","count":32768,"time":2.5}
```

Per ogni istanza il lettore applica prima le forme correttive e poi lo scheletro. Legge valori del nodo o della mesh, pesi animati, più gruppi JOINTS e WEIGHTS, gerarchia e matrici inverse di legame. Le normali seguono le correzioni NORMAL presenti nel file e la trasformazione inversa trasposta. Se il file contiene solo correzioni POSITION restano le normali di partenza trasformate dalle ossa. Se la mesh è priva di normali vengono ricostruite dalla posa.

- Vale la prima animazione del GLB, ripetuta alla sua durata. Per la posa finale scegli un istante subito prima della fine. Sono gestite interpolazioni LINEAR, STEP e CUBICSPLINE.
- Un RVP conserva una posa. Due conversioni a tempi differenti possono campionare triangoli diversi e cambiare l'inquadratura normalizzata. Per movimenti continui conserva un unico insieme di punti, usa [le articolazioni e la regia](particles.md) o lavora sugli stessi vertici del GLB con un campionamento persistente dedicato.
- Il GLB deve contenere geometria e dati delle animazioni. Per espressioni facciali servono forme correttive o ossa già animate. Esporta da Blender senza Draco, Meshopt o KTX2. Restano separati il percorso raster storico e l'esportazione di mesh.
- Per gli strumenti locali, `readGlb(file)` legge il modello. Calcola `const W = pose(M,t)` una volta per istante. `posedMesh(M,i,t,W)` restituisce la mesh `m` e la matrice `w` da applicare una volta per ottenere coordinate mondo. Tratta gli array come sola lettura.

La prima conversione dopo l'aggiornamento rigenera la posa del GLB conservando gli RVP precedenti. Il test locale è `node tests/studio/test-glb-skin.js`.

## Spostare gli stessi punti fra pose

Per una piega o un cambio d’espressione usa `rig_pair`, disponibile anche in `mcp/director.js`. Importa il GLB con `asset` e `convert:false`, poi usa il campo `file` della risposta come `source` di `rig_pair`. Per un’importazione con conversione automatica usa invece il percorso GLB di `source`. Scegli due istanti dell'animazione.

```json
{"project":"studio","source":"assets/armatura.glb","name":"polso","from":0,"to":2.5,"count":32768}
```

Per ogni punto visibile nella prima posa, il motore ricorda triangolo, coordinate baricentriche e lato della normale. Ritrova quel punto nella seconda posa anche quando finisce in ombra. Mantiene identici materiale, luce di base e parte. Le normali seguono il corpo. Un'unica scala e un unico centro per la coppia conservano anche la traslazione del personaggio.

**Trasferisci tutto il campo `shot` in `particle_video.shots`.** Con `path:"auto"` il motore cerca una posa intermedia nelle animazioni continue. Mantiene la posa se almeno un punto si scosta dal segmento di oltre 0,1 unità o se lo scarto della normale supera 0,01. Una traccia STEP o il passaggio fra cicli esclude la verifica automatica. Con `path:"linear"` campioni soltanto gli estremi. Con `path:"midpoint"` chiedi sempre la terza posa a metà gesto.

Per far partire il gesto in momenti diversi sulla stessa superficie aggiungi [`shot.set.posePath`](pose-path.md). La posa intermedia diventa locale a ciascun punto. Controlla `timeline[].posePaths` per la durata del passaggio.

### Sincronizzare il punto di svolta

Con una sola chiave interna LINEAR condivisa, senza rotazioni animate, interpolazione cubica o curve facciali esterne, Vision campiona la chiave al suo tempo originale. Se il salto dura due secondi e culmina dopo mezzo secondo, il campo `shot.set.midAt` vale 0,25. Il valore indica la frazione del gesto in cui si raggiunge `midPose`. La riproduzione interpola i due tratti separatamente. La direzione inversa porta la stessa posa a 0,75. La ricetta restituita conserva il progresso locale `p`. Mantieni l’effetto `still` restituito per evitare di aggiungere un’altra accelerazione.

- Per agganciare la svolta a una cassa vicina aggiungi `shot.cue = {at:shot.set.midAt,prefer:"kick"}`. In `particle_video` controlla `timeline[].poseKeys` e in `vision_preview` controlla `poseKeys`. Questi tempi sono calcolati per `morph:"p"`, anche quando la partitura ne varia la velocità. Per formule personalizzate scegli i fotogrammi manualmente.
- Per portare la stessa posa su una parola specifica, usa [visual_score](visual-score.md) con `pose:"key"`. Questa regia può trattenere la posa per più battute.

Negli altri casi ammessi, la verifica automatica campiona il centro temporale. Più cambi di direzione richiedono intervalli separati per conservarne i dettagli.

Con `storage:"exact"` predefinito ogni posa distinta viene compressa senza perdita in RVP2. Se partenza e arrivo coincidono in tutti i dati, `source` e `target` indicano lo stesso file. La posa intermedia resta in `set.midPose`. Usa quei riferimenti e non dedurre i nomi dall’ordine di `files`, che elenca solo i file scritti. Per un lettore RVP1 chiedi `storage:"raw"` e otterrai file separati anche per pose coincidenti.

### Controllare una rotazione

Per esaminare la piega, tieni ferma la camera e imposta `morph:"p"` per seguire il tempo locale o `morph:"smooth(0,1,p)"` per rallentare agli estremi. Questo esempio presuppone che la risposta contenga `set.midPose`. Se il campo manca, omettilo anche nello shot.

```json
{"project":"studio","name":"studio-polso","direction":"manual",
 "video":{"duration":2.5,"size":[1080,1350],"fps":30},
 "shots":[{"source":"assets/polso-a.rvp","target":"assets/polso-b.rvp","count":32768,
 "camera":"locked","mark":"letters","set":{"paired":true,"midPose":"assets/polso-mid.rvp","spin":0,"dust":0,"morph":"smooth(0,1,p)"}}]}
```

Controlla a un quarto, metà e tre quarti con `look`. Le misure `moved`, `meanTravel` e `maxTravel` riguardano gli estremi. `midpoint.maxDeviation` misura lo scarto massimo rispetto al segmento alla fase campionata. Il lato maggiore dell’insieme vale 900. Le tre pose conservano gli stessi punti. Per alleggerire la prova riduci soltanto `count`. Una nuova estrazione indipendente ricampiona la prima posa.

Per una posa centrale senza `midAt`, se i due mezzi passi sono simmetrici il motore ricostruisce un arco fino a 180° per punto e per normale. Nei gesti asimmetrici raccorda due curve limitate con pendenza comune. Un fermo di piede, un contatto o un cambio di verso fra le pose può sfuggire. Separa i gesti complessi e controlla le superfici nascoste all’inizio. Per la sola cinematica rigida con un perno noto usa direttamente [set.motion](particles.md). Nelle tre pose eventuali perni aggiuntivi agiscono dopo l’interpolazione. Per le espressioni integra `curves` durante l’estrazione.

Massimo 128 MB per il GLB, 500.000 triangoli comprese le istanze, da 100 a 262.144 punti per posa. In modalità `raw` con 32.768 punti occorrono circa 3 MiB su disco per due pose e 4,5 MiB per tre. Il buffer geometrico GPU resta di 3 MiB più 16 byte in entrambi i casi. Restano separati memoria di preparazione, fotogrammi e altri livelli. Usa un nome libero. Per le prove mirate ci sono `node tests/studio/test-rig-pair.js` e `node tests/studio/test-rig-arc.js`.

## Dal viso alla superficie

Con un GLB dotato di forme facciali nominate in `mesh.extras.targetNames`, passa a `rig_pair` il file prodotto da [face_curves](face-curves.md). Se i nomi differiscono, usa `aliases`. Gli istanti si misurano dall’inizio dell’estratto. Anche una mesh priva di una traccia animata può ricevere due espressioni se ha forme compatibili.

```json
{"project":"studio","source":"assets/testa.glb","name":"apertura","from":0,"to":0.32,
 "curves":"assets/presa.face-curves.json","aliases":{"jawOpen":"OpenJaw"}}
```

In `face.matched` e `face.unmatched` controlla i nomi associati e quelli rimasti fuori. I canali corrispondenti sostituiscono i pesi alle due pose prima della deformazione scheletrica, gli altri mantengono i valori originali. Se manca qualsiasi corrispondenza la conversione si ferma.
