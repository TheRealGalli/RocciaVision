# Vision 1.1 · Come scegliere e misurare

Parti dalla ripresa più difficile. Se la camera passa dietro l'oggetto, verifica anche il retro. Decidi quali proprietà devono essere convincenti da vicino e quali possono essere approssimate. Una nuvola di punti è già tridimensionale. Una superficie continua aggiunge un contorno, una normale e una profondità per pixel. La scelta dipende dalla ripresa.

| Richiesta | Prima scelta | Verifica che può cambiare la scelta |
|---|---|---|
| Gioiello che si costruisce, vibra o si dissolve | Curve campionate in gruppi RVP. Consulta `particle_catalog` e prova `particle_video` | Osserva il bordo nel primo piano. Se il profilo deve restare pieno usa una superficie. Per il vetro trasmissivo considera `solid_studio` CPU |
| Strumento suonato | Misure, parti rigide, giunti e posizioni di contatto. Collega gli eventi numerici a `fingering`, `performance`, `grasp` e `rig` | Controlla prima, durante e dopo l'attacco. Verifica raggiungibilità, intersezioni e senso dell'arco con un riferimento. Servono corde, accordatura e dati temporali |
| Personaggio | Studia anatomia, pose, appoggi e rotazione del viso. Se disponibili usa riferimenti autorizzati con `anatomy` e `face` | I controlli del volto e quelli di presa hanno spazi diversi. Un personaggio completo richiede un modello, un rig e verifiche dedicate |
| Assieme opaco con energia o filamenti | `vision_studio`. Un modulo, copie con `patterns`, strati luminosi e camera comune | Verifica occlusioni in `preview` e passaggi ravvicinati con `audit`. Il compositing additivo non calcola la rifrazione |
| Molti elementi in volo | Un prototipo vicino, gruppi più semplici in lontananza, sfondo a punti se compatibile con le occlusioni | Valuta `lod` sul diametro proiettato. Applica la scelta alla scena e controlla i cambi di dettaglio in movimento |
| Taglio di un video esistente | `asset`, `watch`, poi [av_edit](av-edit.md) con `mode: "plan"`. Verifica gli stacchi con `range` | Il mix AV è separato. Per mantenere il parlato della clip usa [film](film.md) con `clean` e `sound`, velocità costante 0,25–4× |
| Colore di una clip | `write` con `pictures`. Regola `look.light`, `look.contrast` e `look.colour` sulla sorgente clip | Verifica alti, neri e raccordo fra i tagli. Controlla formato e conversioni HDR prima del montaggio |
| Nebbia o fuoco su immagine o girato | [Sfondo](marks.md) `background.picture`. Usa `particle_catalog` per esaminare i controlli procedurali di `fog` o `wildfire`. Definisci forma e tempi in base alla richiesta | Se un soggetto passa davanti servono maschere. Per una sorgente in moto servono traiettoria o tracking. Un livello additivo da solo non attenua la luce lontana |

Usa `vision_studio` con `op: "plan"` come orientamento. Leggi sempre `decision.status` prima di agire. Specifica `input.mode` e `input.output` quando la richiesta li fissa. Per `input.source` indica `video`, `photo` oppure `new`. Se mancano soggetto, scala o un vincolo decisivo chiedi il minimo indispensabile. Lo studio di una casa o di una macchina descrive un progetto visivo. Per decisioni costruttive servono modelli e verifiche professionali indipendenti.

## Confronti ripetibili senza esportare

```json
{"op":"compare","example":"arc","input":{"sectors":12},"settings":{"width":720,"height":540,"quality":"auto"},"options":{"profiles":[8192,16384,32768,65536,102400],"range":[0,24]}}
```

Sostituisci `example` e `input` con `project`, `name` e `revision` per il tuo lavoro. `range` è un intervallo ipotetico di effetto in fotogrammi, fine esclusa. Questo comando esegue un preventivo CPU per Studio, senza codificare il film. Per gli altri percorsi usa [Solids preflight](solids-preflight.md) e il [budget particellare](toolkit-budget.md). Con memoria unificata i buffer grafici condividono la RAM. La dimensione della RAM da sola non indica la velocità della GPU.

### Stime, stesso assieme e stessa durata

12 settori, 36 geometrie, 1.596 istanze, 151.712 triangoli, massimo 7.704 punti. Durata 96 fotogrammi a 24 fps. Le celle riportano memoria di lavoro stimata in MiB arrotondata per eccesso e campioni spaziali per lato × campioni temporali. Si simulano profili senza altri carichi. Solo il profilo locale legge la macchina.

| RAM simulata | 720 × 540 | 1920 × 1080 | 3840 × 2160 |
|---|---|---|---|
| 8 GiB | 302 · 2×1 | 669 · 2×1 | 882 · 1×1 |
| 16 GiB | 320 · 2×2 | 764 · 2×2 | 977 · 1×2 |
| 32, 64 o 100 GiB | 424 · 3×3 | 764 · 2×3 | 977 · 1×3 |

`auto` privilegia i bordi e poi il campionamento del moto. `draft` usa 1×1. `final` prova fino a 3×4. `manual` lascia a 1 i valori omessi. Una foto o un otturatore chiuso usano di norma un solo campione temporale. I campi espliciti `ss` e `temporal` restano vincolanti. A otturatore chiuso il motore segnala e usa l'unico campione effettivo. La preflight restituisce una chiamata con i valori fissati per ripetere la scelta. Cambiare campionamento può cambiare la qualità. Confronta dettagli e movimento a dimensione reale.

Il processo rileva la RAM e l'eventuale limite imposto dall'ambiente. `settings.ramMiB` può abbassare il limite. La quota per un lavoro è un quarto fino a 8 GiB inclusi e metà oltre. Se disponibile, il 75% della memoria attualmente disponibile orienta la riduzione dei campioni automatici. In presenza di `profile.pressure` attendi o riduci il lavoro. È un avviso e la memoria non viene prenotata. Valgono sempre 4.096 pixel interni per lato, 9 milioni di pixel interni, 16.384 istanze, 2 milioni di triangoli e altrettanti vertici espansi, 100.000 punti. Le esportazioni pesanti sono serializzate. Passare da 32 a 100 GiB lascia invariato il profilo automatico di questa scena. Usa la memoria ulteriore solo se una prova ne dimostra il vantaggio.

Le percentuali hanno un denominatore preciso.

- A 720 × 540, passando da 3×3 a 2×1, i campioni pixel diminuiscono dell'85,19% e la memoria stimata del 28,72%. `compare` prende come riferimento il profilo simulato valido con più campioni. Se nessuno passa, omette le percentuali.
- Un effetto confinato a 3 secondi su 15 a fps costanti riguarda l'80% di fotogrammi in meno per quel livello. Decodifica, maschere, tracking, montaggio e codifica hanno un costo proprio.
- Per 100 copie identiche si può costruire una geometria invece di 100, il 99% di costruzioni in meno. Le pose e i triangoli visibili costano ancora. Accorciare un film a parità di scena riduce il lavoro cumulativo. Il picco di un fotogramma può restare identico.

### Misure locali del passaggio di profondità

Sul Mac da 8 GiB sono state confrontate le quattro pose a 0, 1,30, 2,40 e 3,92 secondi. Solo raster opaco a 1440 × 1080, stessa camera e stesse tre luci ripetute ciclicamente fino al conteggio indicato. I buffer RGB e profondità sono rimasti identici byte per byte in tutti i 48 confronti. In ogni serie di quattro pose le valutazioni dei materiali sono scese da 3.422.728 a 987.447, cioè il 71,15% in meno. La geometria, invece, viene visitata due volte.

**La seconda visita conviene quando il materiale costa abbastanza.** Un primo giro a ordine fisso con tre luci aveva dato 6.322 ms contro 4.813 ms, il 23,87% in meno. Il risultato è cambiato ripetendo le prove a carico diverso. Per scegliere il comportamento predefinito abbiamo alternato l'ordine A/B per quattro giri a ogni livello di illuminazione. La tabella usa la mediana dei quattro tempi complessivi, ciascuno relativo alle stesse quattro pose.

| Luci | Diretto, ms | Profondità preliminare, ms | Variazione rispetto al diretto |
|---:|---:|---:|---:|
| 3 | 1.585,5 | 1.713,5 | +8,07% |
| 8 | 1.978,5 | 1.826,5 | −7,68% |
| 16 | 2.723 | 2.084,5 | −23,45% |

Per questo assieme Studio sceglie il disegno diretto con poche luci. Con `settings.visibility` su `auto` il secondo passaggio richiede almeno 8 luci configurate, 128 istanze e 262.144 pixel interni. È una regola empirica. Una scena poco sovrapposta può favorire il percorso diretto anche con molte luci. Per controllare una scena specifica confronta `direct` e `prepass` a parità di tutti gli altri parametri. Il confronto esclude compositing, compressione e scrittura. Non estrapolare la percentuale al film o a un confronto fra tecniche diverse.

Nel repository ripeti `node tests/bench/bench-studio11.js 3 4` con 3, 8 e 16 come primo argomento. Il secondo indica il numero di giri. Usa `node tests/studio11/test-adaptive.js` per il preventivo. Per misurare i tuoi tempi fissa scena, versione, dimensioni e camera. Alterna l'ordine A/B, ripeti più volte, annota mediana e picchi di memoria. Approva solo se bordo, contatto, maschera e movimento reggono il confronto. Usa lo stesso criterio per il percorso più semplice e quello più costoso.
