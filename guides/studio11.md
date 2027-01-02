# Vision 1.1 · dal riferimento alla scena

Nel server principale usa `vision_studio`. Nel profilo compatto passa a `vision_run` i campi `tool: "vision_studio"` e `args` con una delle richieste seguenti. Il profilo specializzato Director rimane dedicato ai videoclip.

Per girato esistente specifica `input.source` con `video` o `photo`. Per una scena nuova usa `new`. Consulta [scelta della tecnica, stime e confronti](studio11-comparisons.md) e [ricette da riusare fra progetti](studio11-recipes.md). Prima di esportare verifica `compare` e `preflight` sullo stesso formato. Se la memoria è sotto pressione riduci il carico o attendi.

## Studiare prima di disegnare

```json
{"op":"plan","brief":"Film muto di un reattore immaginario con bobine di rame e filamenti luminosi","input":{"duration":4,"fps":24},"observations":[{"time":0,"subject":"bobina","shape":"settore curvo","basis":"proposed"},{"time":2.4,"subject":"filamento","motion":"collega i terminali","basis":"proposed"}]}
```

Leggi i riferimenti forniti e annota istante, forma, materiale, movimento relativo dei pezzi, luce e camera. Distingui sempre osservazioni, ipotesi e scelte di regia. Il piano usa gli appunti ricevuti. Per conservare lo studio nella revisione passa `research` a save con `brief`, `observations` e, se noti, `duration` e `fps` del riferimento. Le misure e i tempi della nuova scena possono essere diversi. Controlla prima i conflitti e le viste mancanti. La scelta automatica usa parole del brief. Verifica negazioni, limiti e disponibilità del backend. In caso di ambiguità risolvi il dubbio che cambia il risultato.

| Esigenza | Percorso |
|---|---|
| Superfici opache, parti ripetute, filamenti, film muto con profondità condivisa | vision_studio, CPU |
| Vetro, rifrazione, primi piani di prodotto e riflessi fra oggetti analitici | solid_studio, [guida](solids.md) |
| Nuvole dense, trasformazioni della materia, video musicale | particles, particle_catalog, particle_video, [guida](particles.md) |
| Movimento realistico | Ricava prima i contatti e le libertà dei giunti. Verifica il movimento in scala. Per simulazioni usa strumenti fisici adatti e documenta le approssimazioni. |

## Fare una prova piccola

```json
{"op":"describe","example":"arc","input":{"sectors":12}}
{"op":"preview","example":"arc","settings":{"width":480,"height":360,"time":3.92,"ss":2}}
{"op":"preview","example":"press","settings":{"width":480,"height":360,"time":2.6}}
```

Invia una riga per volta. Scegli una sola sorgente fra `example`, `scene`, `solid` con {scene,time} o `project`, `name`, `revision` insieme. L'importazione Solids campiona una posa opaca. Per un progetto originale parti da un pezzo, controlla il profilo e il verso di montaggio e ripeti solo quando è corretto. Esempio autonomo di una corona di ferrule e un filo di luce.

```json
{"op":"preview","settings":{"time":1.5},"scene":{"duration":2,"fps":24,"camera":{"eye":[0,1.8,3],"target":[0,0,0],"up":[0,1,0],"fov":45},"meshes":{"sleeve":{"type":"ring","radius":0.19,"innerRadius":0.12,"height":0.32}},"materials":{"copper":{"color":"#ce7440","metalness":0.85,"roughness":0.3,"emission":0}},"patterns":[{"type":"ring","axis":"y","id":"cell","mesh":"sleeve","material":"copper","radius":0.85,"count":12,"orient":true}],"strands":[{"points":[[-1.2,0,0],[0,0.12,0],[1.2,0,0]],"color":"#62ccff","endColor":"#ff54d8","duration":1.4}]}}
```

Metri, secondi, Y in alto, angoli in gradi, colori sRGB. `cameraTrack` prevale su camera. `strands[]` accetta anche start in secondi e parent per ancorare il percorso a un pezzo. Lo spessore resta in unità mondo. Usa `points` per punti emissivi e `rvp` per un campione di un modello locale, ad esempio {"file":"assets/modello.rvp","count":4000}. Al salvataggio il campione diventa parte della scena. Confronta il risultato con e senza particelle dalla stessa camera. Le superfici opache nascondono i punti dietro di loro. I punti sommano luce e il bloom avviene dopo il test di profondità. La luce sul metallo richiede sorgenti esplicite.

## Conservare e riutilizzare

Crea prima il progetto con lo strumento `project` e un nome nuovo. Sostituisci sempre le revisioni di esempio con quelle ricevute.

```json
{"op":"save","project":"officina","name":"Corona","example":"arc"}
{"op":"list","project":"officina"}
{"op":"read","project":"officina","name":"Corona","revision":1,"input":{"field":"instances","offset":0,"limit":5}}
{"op":"preview","project":"officina","name":"Corona","revision":1,"changes":[{"id":"cell1","set":{"position":[0,0,0]}}]}
{"op":"preflight","project":"officina","name":"Corona","revision":1,"settings":{"film":true,"width":640,"height":480,"ss":2}}
```

Le modifiche sono temporanee fino a save. Con `imports` aggiungi gruppi della stessa cartella progetto a una scena. Specifica una lista come [{"name":"Corona","revision":1,"ids":["cell1"],"includeChildren":true,"prefix":"spare-"}]. Le librerie e i figli vengono ricopiati con nomi distinti. Camera, regia, luci e particelle restano quelle della destinazione. Gli elementi di una serie importata diventano istanze esplicite. Per aggiungere una seconda revisione passa a save la sorgente precedente e le modifiche, senza settings. Con scene grandi leggi un campo per volta. Revisioni locali fino a 8 MiB.

Prima dell'uscita confronta almeno l'inizio, il contatto e la fine. Preflight stima il lavoro e verifica l'inquadratura a un istante. Per la copertura temporale usa audit con raggi in metri e coppie selezionate. Controlla gli avvisi anche con pass positivo. Rilancia il valore next di preflight solo dopo il controllo della revisione. Photo produce PNG, film MP4 muto in out/. Per la foto passa film false e time. Per il film imposta dimensioni pari e tempo iniziale zero. SS da 1 a 3, temporal da 1 a 8 e shutter da 0 a 1. Aumenta il campionamento solo dopo una prova economica. Limiti interni dopo SS di 4096 per asse e 9 Mpx. Il costo CPU e la memoria effettiva dipendono anche dalla sovrapposizione delle superfici. Controlla durata e fotogrammi decodificati. Usa solid_studio op label per i titoli nell'archivio.

## Dieci aree

Usa `{"op":"catalog"}` e `{"op":"module","area":"grasp"}` per ricevere l'esempio. Aggiungi input per calcolarlo. I moduli di studio restituiscono dati. Collega i risultati nella scena prima del salvataggio.

1. [Geometria](studio11-geometry.md) e [sezioni lungo una curva](studio11-path.md).
2. [Metalli e luce](studio11-shade.md), [raster](studio11-raster.md) e [compositing](studio11-compose.md).
3. [Serie](studio11-pattern.md), [flange](studio11-fasteners.md), [filamenti](studio11-strands.md) e [Corona](studio11-arc.md).
4. [Gerarchie e giunti](studio11-transforms.md), [presa meccanica](studio11-press.md) e [controlli](studio11-audit.md).
5. [Presa](studio11-grasp.md) e [contatti dello strumento](studio11-fingering.md).
6. [Funzione](studio11-function.md) e [legami con il movimento](studio11-rig.md).
7. [Segnali AV](studio11-performance.md) per rotazione, scala, luce e punti.
8. [Studio](studio11-study.md), [regia](studio11-direct.md), [camera](studio11-cinema.md) e [campo](studio11-inspect.md).
9. [Costo](studio11-budget.md), [livelli di dettaglio](studio11-lod.md), [campionamento](studio11-finish.md) e [uscita](studio11-export.md).
10. [Archivio](studio11-archive.md), [gruppi](studio11-reuse.md), [varianti](studio11-recipe.md), [Solids](studio11-instances.md) e [RVP](studio11-rvp.md).
