# Casa, terreno e piscina

Quando viene chiesta una casa, partire con `site_section`. Chiedere o dichiarare come ipotesi unità, perimetro del lotto, direzione del nord, quota e dislivello del terreno, accesso e ingombri desiderati. Se manca il rilievo, distinguere i valori di prova dai dati forniti. Usare il risultato per uno studio geometrico preliminare. Sono escluse verifiche urbanistiche, strutturali, impiantistiche e di sicurezza.

## Un unico riferimento

1. Chiamare `site_section` con `{}` per un lotto sintetico di 24 × 24 m. Leggere `assumptions.defaults` per vedere tutti i parametri assunti.
2. Confrontare `plan` e `section`. In pianta i rettangoli sono `[x,z,larghezza,profondità]`. La sezione a X costante contiene polilinee `[z,y]`, con Y in alto. Verificare che soglia, patio, percorso e terreno si raccordino. Seguire la scala dal seminterrato fino al foro indicato da `opening` e dalla discontinuità in `floorSegments`.
3. Cambiare la quota o il dislivello e riesaminare `levels`, `terrainSpans`, `connections` e `warnings`. Distinguere il bordo vasca dal pelo dell’acqua e dal fondo scavo. Controllare anche in pianta le parti che non intersecano il piano di sezione.
4. Per il modello passare `source` dal risultato a [particles](particles.md) con un nome nuovo e, ad esempio, 32.768 punti. Ispezionare le parti con `particle_catalog`. Il disegno usa contorni chiusi, [estrusioni](stroke-extrude.md) e ripetizioni. Confrontare due angoli con `vision_preview` prima di comporre con `particle_video`. Conservare l’input in metri insieme alle ipotesi e alle criticità.

## Parametri

Tutti i campi sono facoltativi. Ogni chiamata riparte dai valori di base, quindi per una variante ripassare tutti i dati confermati.

| Campo | Significato |
|---|---|
| `unit`, `lot`, `northDeg` | Metri (`"m"`), dimensioni `[larghezza,profondità]` del lotto a partire da X=Z=0, angolo del nord da −Z verso +X in gradi. L’angolo è un riferimento e non ruota il modello. |
| `grade`, `rise` | Quota a Z=0 e variazione totale verso il fronte a Z crescente. Terreno piano inclinato lungo Z. |
| `house`, `basement` | Ingombri rettangolari. Di base il seminterrato segue la casa. |
| `height`, `basementDepth`, `floorOffset` | Altezza sopra il piano terra, profondità sotto il pavimento e scarto del pavimento rispetto al terreno sulla facciata di ingresso. |
| `entrance`, `patio`, `path` | Ingresso centrale abilitato con `true`. Il patio è alla quota della soglia. Il percorso rettangolare collega il patio alla quota del terreno al bordo anteriore del lotto. |
| `stairs`, `steps`, `sectionX` | Ingombro della rampa rettilinea in salita lungo +Z, numero di alzate da 2 a 100 e ascissa del taglio. Di base il taglio passa per il centro della casa. |
| `pool`, `poolDepth` | Ingombro esterno della vasca e profondità dal bordo, a quota costante pari a quella del terreno al centro. Margini geometrici sintetici dichiarati in `assumptions.pool`. |

Usare `false` per omettere seminterrato, patio, percorso, scale, piscina o ingresso. Gli ID in `partsByName` sono riservati anche per le parti omesse. `transform` converte ogni punto XYZ in coordinate Vision tramite `(punto − origin) × scale`. Solo `source` contiene coordinate già convertite.

## Dove il passaggio incontra il terreno

Per patio e percorso controllare gli avvisi `below-grade` anche se la soglia è allineata. Ogni avviso indica quale superficie (`name`) scende sotto il terreno originario, da quale coordinata `fromZ` a quale `toZ`, e la profondità massima `maxGap` alla coordinata `atZ`. Le misure sono in metri. A profondità costante viene indicato il primo estremo.

Con `{"rise":2.4}` il patio parte alla quota della soglia. A Z = 15,50 m incontra il terreno. A Z = 17 m si trova 15 cm sotto di esso. Da qui il percorso resta sotto il terreno e lo raggiunge a Z = 24 m. I due avvisi identificano i due tratti consecutivi. Con `{"rise":-2.4}` al raccordo fra patio e percorso si è invece 45 cm sopra il terreno.

Per leggere anche i tratti rialzati usare `terrainSpans.patio` e `terrainSpans.path`. I campi `above` e `below` riportano gli stessi estremi e lo scarto massimo in valore assoluto, oppure `null` se il tratto manca. Una parte omessa non genera alcuna voce. `terrainOffsets` conserva gli scarti con segno ai due estremi, in ordine di Z crescente. Lo scarto è la quota del piano meno la quota del terreno.

Il controllo copre tutta la superficie anche fuori dal taglio della sezione. I piani variano linearmente lungo Z, quindi basta interpolare gli scarti ai due estremi per individuare l’incrocio. Per assorbire gli arrotondamenti di calcolo si trattano come coincidenti differenze entro 10⁻⁸ m. Nessuna quota viene corretta automaticamente.

## Controprove

- Con `{"rise":3}` la soglia passa da 0,85 a 1,90 m e il pelo dell’acqua da 0,07 a 0,295 m. Sul lato esterno del patio il dislivello rispetto al terreno originario è −0,225 m. Lo scarto segnala dove occorre studiare il raccordo. Non viene stimato il volume reale dei movimenti di terra.
- Con `{"pool":[7,7,5,3]}` si ottengono 15 m² di sovrapposizione e 22,5 m³ di interferenza fra gli inviluppi di vasca e seminterrato. Lo scavo interseca il seminterrato per 36,9075 m³. I due valori sono annidati e non vanno sommati. Con `{"pool":[7,3,5,3]}` la vasca sfiora la parete ma lo scavo interferisce ancora.
- Con `{"stairs":false,"path":false}` emergono due collegamenti mancanti. `warnings` segnala anche ingombri esterni, percorsi disallineati e intersezioni. Le aree riguardano proiezioni in pianta e i volumi sono quelli di parallelepipedi pieni. I profili sono contorni di riferimento. Una lista vuota indica soltanto che i controlli implementati non hanno rilevato anomalie.

Prova locale sulla CPU con `node tests/shape/test-site-section.js`. Per confrontare 3.000 configurazioni sintetiche con un calcolo indipendente dei volumi e ricontrollare le quote sulle linee XYZ eseguire `node tests/shape/test-site-section.js --sweep`.
