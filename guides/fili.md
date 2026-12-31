# Fili e corde

## Scegli come muovere la materia

Quando ti chiedono di perfezionare un film, recupera il nome del progetto, la versione musicale, la ricetta e gli RVP originali. Se manca un file, indica quale. Conserva colori, materiali, geometria e attacchi, modifica una variabile e confronta le stesse pose con la versione approvata. Salva il risultato con un nome libero.

| Obiettivo | Controllo |
| --- | --- |
| Muovere trasversalmente una parte del modello già disegnato, fra due capi fissi nel suo riferimento | `shots[].set.motion[].string` |
| Tendere un fascio fra perni articolati con gravità, gioco e ostacoli | [motion_rig](motion-rig.md), `fibers[].physics` |
| Suonare un'arpa, una treccia o un ventaglio di corde generate | [Corde tese](particle-states.md#corde-tese), ambiente `strings` |
| Seguire un percorso piegato o chiuso con un impulso su un modello | [Musica e materia](particles.md#musica-e-materia), `set.wavePath` |

L'asse di `string` è il segmento fra le due ancore. Per ogni punto di riposo conta la proiezione su quel segmento. Una curva che torna su se stessa può avere due tratti mossi dallo stesso nodo. In quel caso usa ancore e parti distinte oppure `wavePath`. I nodi descrivono una vibrazione trasversale smorzata. Non simulano urti fra corde.

## Prova riproducibile

In un progetto temporaneo `fili`, prova due gesti sfalsati. I numeri sono un controllo sintetico muto. Per una revisione conserva i segnali del film. Crea il campione con `particles`.

```json
{"project":"fili","name":"coppia","count":8192,"storage":"exact",
 "source":{"strokes":[
   {"part":1,"points":[[-440,110,0],[440,110,0]],"color":"#df1735","width":4},
   {"part":2,"points":[[-440,-110,0],[440,-110,0]],"color":"#ebdbb3","width":4}]}}
```

Con `particle_catalog` passa `{"project":"fili","file":"assets/coppia.rvp"}`. Verifica che le due parti esistano e che gli estremi corrispondano al disegno. Su un modello importato usa le coordinate locali di riposo verificate, prima di traslare o ruotare il gruppo.

Per la prova senza salvataggio, chiama `vision_preview` con `project:"fili"`, `times:[0.1,0.3,0.4,0.7,0.9,1.1,1.4,1.6,1.9]` e il blocco seguente in `recipe`. Per compilare la variante scelta con `particle_video`, passa gli stessi campi alla radice e aggiungi `project` e `name`.

```json
{"direction":"manual",
 "video":{"size":[360,640],"fps":30,"duration":2,"hold":0,"shutter":0,
   "music":{"timing":{"signals":{
     "filoA":{"fps":10,"values":[0,0,0,1,0.6,0]},
     "filoB":{"fps":10,"values":[0,0,0,0,0,0,0,0,0,0,1,0.6,0]}}}}},
 "shots":[{"source":"assets/coppia.rvp","material":"line","count":8192,
   "camera":"locked","set":{"spin":0,"dust":0,"motion":[
     {"firstPart":1,"string":{"from":[-440,110,0],"to":[440,110,0],
       "speed":1750,"damping":2.6,"segments":24,"pluck":0.23,"width":0.12,
       "drive":{"signal":"filoA","force":[0,12000,3000]}}},
     {"firstPart":2,"string":{"from":[-440,-110,0],"to":[440,-110,0],
       "speed":1750,"damping":2.6,"segments":24,"pluck":0.77,"width":0.12,
       "drive":{"signal":"filoB","force":[0,-12000,3000]}}}]}}]}
```

La prima onda parte a sinistra, la seconda a destra 0,7 s più tardi. Gli estremi restano sulla forma iniziale. Il segnale della prima corda finisce a 0,5 s e l'onda continua a viaggiare.

## Un segnale per ogni traccia musicale

Se hai già una mappa valida, controlla il suo legame con la versione del brano e riusala. Quando piano e viola compaiono insieme in `scoreMusic`, assegnare questa curva a entrambi i fili somma i rispettivi gesti. Per separarli con Roccia Audio, verifica in `studio_rows` gli ID delle tracce scritte. Passa a `studio_av_score` la cartella della canzone, la versione salvata e gli ID esatti. Il frammento mostra due ID di esempio.

```json
{"action":"preview","version":"v7","controls":"score",
 "track_signals":{"trk_red":"piano-1","trk_ivory":"viola-2"},
 "signals":["trk_red","trk_ivory"]}
```

Aggiungi `project_dir` ed esamina i picchi restituiti. Se il server Music elenca `track_signals`, scegli un alias diverso per ogni traccia. Per le due tracce dell'esempio ripeti con `action:"export"`, `vision_project:"fili"` e un nome di scambio. Passa il percorso relativo `timing` restituito a `video.music.timing`. Sostituisci `filoA` e `filoB` nei rispettivi `drive.signal` con `trk_red` e `trk_ivory`. Includi in `signals` anche le eventuali curve per camera, luci e altri movimenti, oppure ometti il filtro.

I picchi stimano l'impulso degli attacchi scritti prima degli effetti. Una traccia audio registrata, una traccia muta o un mix completo richiedono un'altra scelta. Per il mix della stessa versione usa `controls:"mix"` senza `track_signals`. Per preservare un gesto specifico di una singola registrazione servono curve dedicate ricavate da quella sorgente. Una mappa da sola produce un video muto. Usa l'audio originale associato alla stessa versione e applica il ritaglio temporale una volta sola con `video.music.start`.

## Controlla il movimento a camera ferma

In `particle_video`, leggi `timeline[].strings[]`. Ogni voce identifica `layer`, `part` e `signal`. `peakExcursion` misura lo spostamento massimo dei nodi ai tempi dei `samples` fotogrammi della ripresa, `peakTime` indica il relativo secondo del film e vale `null` a riposo. Il rapporto con `span` è riferito alla corda locale prima di camera e trasformazioni. Sotto lo 0,1% il rapporto genera un avviso di movimento minimo. Sopra il 30% riduci la forza o aumenta la velocità, perché l'approssimazione lineare è adatta a piccole oscillazioni. Un picco tra fotogrammi può sfuggire a questo controllo.

1. In `particle_video` verifica gli avvisi, il numero di parti campionate e `timeline[].drives`. Controlla `signal`, `onset`, `peak`, `level` e `release`. Se manca il segnale o la curva vale zero nella ripresa, verifica la versione, `video.music.start`, la durata, il nome esatto e la distinzione fra `hits` e `signals`.
2. In `vision_preview` osserva `frames[].fibers[]`. Leggi `part`, `signal`, `level`, `excursion` e `span`. Campiona prima dell'attacco, durante, dopo e al ritorno. Il rapporto `excursion / span` confronta lo spostamento massimo dei nodi con la distanza fra i capi nella posa locale. Nella prova a 0,4 s vale circa 0,044 sul primo filo e zero sul secondo. Il valore istantaneo di `level` può essere zero mentre la corda vibra ancora.
3. Per un filo frontale con forza nel piano dell'immagine, moltiplica quel rapporto per la lunghezza visibile in pixel. Su 250 px uno spostamento di 0,0002 della lunghezza vale circa 0,05 px e può sparire. Aumenta gradualmente la componente trasversale di `force` se la risposta fisica è troppo piccola. Se la risposta è ampia ma sembra ferma, controlla la direzione rispetto alla camera, le parti visibili, la scala, l'otturatore e il momento della ripresa. Con prospettiva, rotazione o scala anisotropa verifica sui fotogrammi.
4. Guarda la forma sul telefono o in piccolo. Segui una cresta dalla zona pizzicata al capo e al ritorno. Controlla che il filo successivo aspetti il proprio attacco. La luminosità, la grana e la camera possono cambiare `delta` anche con tutti i nodi fermi. Solo a questo punto reintroduci camera e luce originali.

## Calibrazione

- `firstPart` seleziona un ID. `lastPart` può includere altre parti consecutive che condividono la stessa onda. I gruppi devono essere disgiunti. Per gesti indipendenti assegna un giunto e un segnale a ciascun gruppo. `motion` fuori da `set` muove la camera.
- `from` e `to` sono XYZ, con distanza minima 0,1. `drive.signal` seleziona una curva di `video.music.timing.signals`, campionata tra zero e uno. `drive.force` è una terna in unità locali al secondo quadrato entro ±30000 per asse. La componente parallela viene rimossa. Serve una componente trasversale.
- `speed` è la velocità di propagazione. La traversata dura `span / speed` secondi. A pari densità il quadrato della velocità è proporzionale alla tensione. Il valore automatico è due lunghezze al secondo, con tetto di 9000. Usa un valore positivo fino al minimo fra 9000 e `960 × span / segments`. `damping` da 0 a 40 regola il decadimento, con valore iniziale 3.
- `drive.signed:true` legge il segnale fra meno uno e uno. La metà negativa spinge nel verso opposto, come una pennata in su. Senza questo campo i valori sotto zero contano zero.
- `mute` è una mano appoggiata sulla corda: `{"signal":"palmo","damping":60}`. Finché il segnale resta alto la corda torna a riposo senza oscillare, tanto più in fretta quanto più alto è `damping`, da 0 a 400 al secondo: con 60 resta il 5% dopo cinque centesimi. Serve per gli stoppati, per separare due note e per arrivare fermi a uno stacco.
- `hold` aggancia la corda con una punta: `{"signal":"punta","offset":[11,0,0]}`. Finché il segnale, da meno uno a uno, è diverso da zero, la corda nel punto `pluck` non può restare indietro rispetto alla punta: si piega ad angolo e la segue. Quando il segnale torna a zero è libera e vibra. Può stare al posto di `drive` o insieme, sulla stessa retta. Se qualcosa di visibile tocca la corda usa questo e metti l'oggetto dove dice la formula `offset × segnale`: si toccano in ogni fotogramma. Una corda svelta (`speed` da sei lunghezze al secondo in su) si tende dritta fra la punta e i due capi, una lenta fa un'onda.
- `pluck` sceglie il centro della spinta da 0,05 a 0,95 dell'asse, con 0,3 iniziale. `width` regola il raggio da 0,02 a 0,5 della lunghezza, con 0,12 iniziale e minimo effettivo di un segmento.
- `segments` accetta da 4 a 24 intervalli, di norma 20. Un giunto con corda costa `1 + ceil((segments + 1) / 4)` dei 32 posti disponibili per livello. Quattro giunti da 24 intervalli occupano tutti i posti. L'integrazione procede a 120 Hz con eventuali sottopassi.
- La simulazione è offline. Con il valore iniziale `string.clock:"shot"` riparte a ogni ripresa. Per proseguire una vibrazione attraverso uno stacco imposta `clock:"sequence"` dentro ogni `string` dello stesso livello, su tutte le riprese adiacenti. Conserva lo stesso RVP e lo stesso `set.motion`. Verifica i limiti in `timeline[].rigs`. Nella prova, uno stacco a 0,6 s cade dopo l'ultima spinta al primo filo. Con `sequence` la cresta attraversa lo stacco, con `shot` quel filo riparte fermo.
