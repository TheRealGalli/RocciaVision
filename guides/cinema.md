# Cinema · Roccia Vision 0.4

**[Studio 3D e VFX](studio.md)**. Usa prima il Mac. Atlas è la prima scelta per i modelli e le foto mancanti. Valuta il servizio specialistico solo per una necessità verificata con `studio_plan`. Usa `rig_pair` per legare le particelle a due pose, `face_curves` per le espressioni e `impact` per le fratture. Controlla `quality` e `delivery` prima della consegna.

Il riferimento è un film in cui ogni forma si muove nello stesso spazio. Un soggetto mantiene i suoi punti mentre cambia posa. Gli accenti raggiungono il soggetto, la luce e la camera con intensità diverse.

## Il Sigillo · profilo per i trittici

Usa `direction: "sigillo"` in particle_video oppure nel JSON di visions.js direct. Il profilo è opzionale. Conserva uno stesso conteggio di campioni nelle sorgenti principali e lettere in tutte le scene. Se manca una scelta di ambiente, avvolge il modello in un velo. Impedisce tagli e transizioni a durata zero. L’uscita continuity elenca i passaggi e i secondi occupati da modelli e da ambienti. La quota suggerita per gli ambienti è metà del film, entro un fotogramma. L’analisi usa la presenza del modello nella scena, quindi serve comunque un controllo delle forme frattali e della loro leggibilità.

Indicazioni per una produzione nuova

- Prepara una sorgente di riposo con ID immutabili e normali. Controlla ottiche, marchio e perni a tre quarti. Nelle riprese usa solo la resa a glifi, anche sui pianeti. Colori guida argento, nero e accenti rubino.
- Comincia e termina sullo stesso post. Prepara la posizione di ogni punto sulla copertina. Usa traiettorie continue e sfasate in fasci, con curve di accelerazione dolci, dal rilievo alla forma matematica e ritorno. Non azzerare il tempo o sostituire i semi ai cambi di scena.
- Studia sei geometrie distinte per film. A ogni ritorno ricostruisci la parte inquadrata. I primi sei secondi contengono già un gesto, una variazione di luce e l’avvicinamento della camera. Le ombre restano leggibili anche a dimensione di profilo.
- Guida il volume con i bassi, la luce con i transienti, le fibre con la voce. Per il guanto, emetti l’aura dai polpastrelli e falla scorrere sui lati verso il polso. Calcola ogni posa in tempo assoluto, senza accumulare rotazioni. Vincola origine e asse del fascio alla stessa matrice del reattore. Mantieni il singolo fascio rettilineo e cambia mira con il gesto. Sincronizza i suoni dei colpi con gli impulsi effettivi. Tratta le successive ramificazioni frattali come una scena distinta. Mantieni i rami che proseguono nella fila successiva oltre il bordo.
- Nella serie dell’armatura i laser e gli spari appartengono solo a Propulsore. In Nucleo il gesto muove la luce lungo le piastre. Compensa l’accumulo dei campioni sulle mani prima della fusione con i glifi, senza abbassare il master o le sorgenti luminose.
- Per gli effetti ascolta la base isolata allo stesso istante e misura le frequenze preminenti del passaggio. Scegli le risonanze su quelle frequenze. Abbassa il ritorno durante le parole e verifica il bilanciamento sulla versione codificata.
- Misura la durata e l’ingresso della voce dalla presa scelta. Per il trittico 16–18 la V28 è di riferimento, 96 BPM, 138 secondi, attacco a 19,43552 e aperture a 40, 60 e 100. Non trasferire quei tempi su brani diversi.
- Decodifica la consegna, controlla tutti i fotogrammi, il livello del mix e il suo allineamento. Verifica visivamente copertina, raccordo, fotogrammi prima e dopo gli accenti e rientro.

La cartella projects/roccia-armatura-studio/cinema contiene la regia di produzione e il passaggio Metal specifico. Il comando direct salva una previsualizzazione modificabile delle durate e del movimento. Le geometrie personalizzate, le 39 ossa e la conversione sul master sono implementate nella versione Metal di quel progetto.

## Ingressi

- Per un volume, usa asset e conserva il modello sorgente. Il pacchetto RVP memorizza una posa, le normali, i colori e le parti. Usa particle_catalog per individuare i perni e set.motion per animare gruppi, anche gerarchici. Per campionare tracce scheletriche e forme correttive usa [rig_pair](rig.md).
- Per una forma matematica, usa particles con parametric o un mondo procedurale. Un modello può avere un target diverso, anche un testo. La corrispondenza spaziale dei campioni permette ai punti di formare il nuovo volume.
- Per un collage, prepara livelli separati. Assegna a ogni volume la propria profondità con layers e set.z. Una fotografia resta una vista piana. Usa lettere e immagini nella composizione nativa con write quando vuoi un piano. Per far emergere spessore da un rilievo usa depth_points nel profilo completo e controlla i limiti di rotazione con shot_check.

## Direzione

MCP particle_video e CLI direct espandono direction «cinema» in atti modificabili. L’API a basso livello compileParticleVideo usa manual se il campo manca, per consentire di riaprire ricette di produzione precedenti. I video già compilati mantengono le scelte salvate. Per riprendere una ricetta interamente scritta a mano usa direction «manual».

Un esempio utilizzabile anche senza audio, con gli eventi di prova nel campo timing.

~~~json
{"project":"studio","name":"passaggio","direction":"cinema",
 "video":{"duration":12,"size":[1080,1350],"fps":30,
          "music":{"timing":{"hits":{"kick":[1,3,6,9,11]}}}},
 "shots":[{"source":{"disc":true,"tracks":12},"target":{"text":"ROCCIA"},"count":32768},
          {"from":4,"environment":"menger"},
          {"from":8,"source":{"text":"ROCCIA"},"environment":"veil"}]}
~~~

Il profilo propone lettere, una gamma di toni freddi e avorio, una camera con cinque pose per scena e una traiettoria indipendente per i volumi. Nei primi piani singoli aggiunge una nube di particelle. Usa gli inviluppi disponibili per gli accenti, la voce, la cassa e il basso. Le durate di passaggio dipendono dallo spazio tra le inquadrature. Le curve e i legami espliciti hanno la precedenza. Per mantenere il soggetto fermo scegli effect «still». Per fermare anche la camera scegli camera «locked». L’animazione delle singole parti resta affidata a set.motion.

## Prima della consegna

1. Guarda il primo fotogramma, i primi sei secondi, il culmine, il centro di ogni passaggio e la chiusura. Verifica che il movimento del soggetto sia leggibile anche senza i lampi di luce.
2. Verifica il perno e la prospettiva in tre pose. Un cavo che continua fuori campo deve oltrepassare il bordo anche all’inquadratura più larga. Fai convergere la materia prima di cambiare soggetto.
3. Per un ciclo ricava la copertina dalla posa effettiva del motore. Se devi conservare una fotografia diversa, rivela i punti progressivamente, rallentando la posa durante la trasformazione.
4. Controlla la sincronia rispetto alla traccia fornita e il ritmo dei tagli con cue_sheet, sheet e check. I passaggi su misura, le copertine e i vincoli di ogni oggetto richiedono ancora regia specifica.

Il profilo standard espone i comandi dedicati al lavoro sul film. Per elencare anche strumenti specialistici di volto, rilievo, disegno, geometria e live, avvia il server con ROCCIA_VISION_TOOLS=full. Le vecchie chiamate restano compatibili. Il nuovo elenco appare al riavvio del server.

## Regia automatica del 28 dicembre

Per un RVP singolo senza camera o posa diretta, Cinema stima le proporzioni su un massimo di 4.096 punti della posa effettiva. Leggi `timeline[].restView` nel rapporto. Le estensioni escludono il 2% inferiore e superiore di ogni asse. Una nuvola sottile sul piano XZ viene osservata più dall’alto. Una nuvola poco profonda rispetto alla larghezza ruota meno. Per cambiare la scelta indica camera o motion. I valori sono una stima e la camera non evita gli ostacoli.

Se una superficie sottile arriva di taglio o di spalle, prova prima la regia predefinita. Quando due direzioni sono ben definite e le normali concordano, il rapporto mostra `normal`, `yaw`, `elevation` e `radius`. Il soggetto ruota attorno alla verticale, la camera cambia altezza e la luce segue la nuova vista. Il raggio copre il 98% del campione rispetto al perno e regola distanza e fuoco iniziali, salvo dimensione esplicita. Per il segno pixel il valore automatico di bright su queste superfici è 0,3 in assenza di istruzioni di luce. Ripeti il controllo se il disegno ha estremità sottili, normali incerte, deformazioni ampie o un materiale scuro.

Il verso dipende dai dati della superficie. Per mostrare deliberatamente il retro indica la posa e scegli se usare `set.twoSided`. Una camera o una posa esplicita, `set.worldLight:0`, un secondo modello per la trasformazione o altri livelli escludono questa stima. Con `direction:"manual"` restano solo i movimenti definiti nella ricetta.

- `set.worldLight` a 1 porta normali e posizione nello stesso spazio della camera. Per i modelli delle nuove regie automatiche vale 1. I file precedenti conservano 0.
- `set.twoSided` a 1 rende visibili entrambe le facce dei pannelli sottili. La regia lo propone quando trova normali opposte in zone separate sul piano della superficie. Per oggetti senza un piano affidabile resta il controllo delle due zone esterne lungo gli assi. Imposta 0 per forzare la superficie chiusa. Controlla la silhouette.
- `light.shoulder` da 0 a 1 comprime i riflessi additivi delle lettere prima di perdere il dettaglio delle alte luci. Nelle nuove scene automatiche con modello e lettere la proposta è 1 quando non sono specificati luce o passaggio finale. La luce esplicita ha priorità.
- Per le curve puoi indicare `easing:"pchip"`. Le pose intermedie nello stesso verso mantengono velocità continua. Inversioni e estremi si fermano. Il limite di 2.000 caratteri della formula resta in vigore.
- `kick` conserva l’attacco immediato. `kickMotion` è ricavato dai colpi temporizzati kick o low, con picco a 100 ms e ritorno entro 400 ms. Camera, fuoco e sollevamento usano questa risposta quando disponibile. Mantieni kick per luce e impulsi netti. Gli eventuali segnali omonimi definiti nella ricetta hanno precedenza.

Confronto riproducibile nel Mac di sviluppo in Ricerca/Calibrazione-28. Una posa RVP lascia da progettare i movimenti delle singole articolazioni.
