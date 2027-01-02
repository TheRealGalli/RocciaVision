# Continuità dei campioni video

Il modulo ESM `engine/toolkit/continuity.js` espone `run(input)` e `info` con `description` ed `example`. La funzione è sincrona, deterministica e senza effetti esterni. Accetta griglie già campionate a intervalli regolari. Il chiamante cura decodifica, orientamento, colore e campionamento. Due chiamate sono indipendenti.

## Esempio

```json
{"width":2,"height":2,"fps":25,"frames":[[30,30,30,30],[230,230,230,230],[30,30,30,30]]}
```

`run(info.example)` restituisce un lampo chiaro su tutta la griglia fra gli indici 1 incluso e 2 escluso. Inizia a 0,04 s, dura 0,04 s e ha ampiezza 200/255. La sequenza dura 0,12 s. Qui la griglia è troppo piccola per misurare i bordi dei blocchi.

## Ingresso JSON

| Campo | Valori |
| --- | --- |
| width, height | Interi da 1 a 512, dimensioni della griglia in pixel |
| fps | Numero finito da 1 a 240, campioni al secondo anche frazionari |
| frames | Da 2 a 2048 array piatti, ciascuno di esattamente width × height × channels interi 0…255. Massimo 1 000 000 pixel totali |
| channels | 1 per grigio, predefinito, oppure 3 per RGB intercalato senza alfa |
| detail | `summary` predefinito oppure `full` |
| radius | Intero 0…4, predefinito 3. Zero disattiva la ricerca di traslazioni |
| blockSize | Intero 2…64, predefinito 8, passo della griglia dei blocchi in pixel campionati |
| thresholds | Oggetto facoltativo con le sole soglie della tabella seguente |

I pixel procedono da sinistra a destra, dall'alto in basso. Usare lo stesso ritaglio e la stessa scala per tutti i campioni. Se si conserva un fotogramma ogni tre di un film a 30 fps, impostare `fps` a 10. Campioni irregolari richiedono un ricampionamento a monte. Valori mancanti, array sparsi, proprietà sconosciute, stringhe numeriche e numeri fuori limite producono `RangeError` con prefisso `continuity:`.

| Soglia | Predefinito | Intervallo ammesso e significato |
| --- | ---: | --- |
| cut | 0.20 | (0, 1] variazione di struttura o colore |
| exposure | 0.16 | (0, 1] salto assoluto della media di luma |
| freezeSeconds | 0.5 | (0, 3600] durata minima della ripetizione in secondi |
| flash | 0.25 | (0, 1] salto minimo di luma per pixel |
| flashArea | 0.10 | (0, 1] frazione minima di pixel coinvolti |
| flashSeconds | 0.16 | (0, 0.25] durata massima fra ingresso e ritorno in secondi |

## Lettura del risultato

L'oggetto restituito riporta dimensioni, canali, cadenza, `count`, `duration` e soglie effettive. Gli indici partono da zero. La transizione `index=i` termina nel campione i. `time` e `duration` sono in secondi. Gli intervalli usano `[start, endExclusive)` e includono il tempo di visualizzazione dell'ultimo campione. Una sequenza di N campioni dura N/fps.

- **Esposizione.** Per il grigio si usa il valore diviso per 255. Per RGB si calcola la luma codificata (0,2126 R + 0,7152 G + 0,0722 B)/255. `exposure` contiene minimo, massimo e media delle medie per fotogramma. `maxBlack` e `maxWhite` sono i massimi delle frazioni esattamente agli estremi. In RGB occorrono tutti e tre i canali a 0 o 255. I valori descrivono il segnale digitale. L'intenzione di una zona bianca o nera resta da verificare.
- **Ripetizioni.** `duplicates` conta coppie consecutive identiche in tutti i byte. `static` indica una sequenza interamente identica. `freezes` elenca serie massimali di almeno due campioni identici che raggiungono la durata minima. `wholeSequence` distingue una serie che copre tutta la finestra. Un fermo intenzionale produce lo stesso risultato. Un solo byte diverso interrompe la serie.
- **Bordi di blocchi.** `blocking.indices` elenca i fotogrammi con salti di luma estesi e ripetuti lungo la griglia ancorata all'origine. Per misurare un asse serve una dimensione maggiore del doppio di `blockSize`. Con `measurable=false` la misura è indisponibile. I criteri di copertura sono descritti sotto.
- **Lampi.** `flashes` contiene polarità `bright` o `dark`, area ripristinata e ampiezza media del salto iniziale su quell'area. Sul fronte iniziale la frazione di segno opposto può raggiungere il 20% di quella dominante. Una traslazione riconosciuta esclude quel fronte. Serve un salto opposto sugli stessi pixel entro la finestra, con ripristino di almeno l'80% dell'area iniziale e almeno `flashArea`. La tolleranza per pixel è `flash/3` e l'errore medio assoluto globale sui canali al ritorno deve essere al massimo 0,08. Si usa il primo ritorno valido senza riutilizzarne il fronte. Un inserto breve può apparire come lampo. Eventi fuori finestra, senza ritorno osservato o fra due campioni possono sfuggire. Se `flashSeconds × fps < 1` manca il tempo per osservare un ritorno.
- **Movimento.** `motion.shifts` descrive traslazioni globali intere in pixel per intervallo, dx positivo a destra e dy positivo in basso. Il raggio effettivo è limitato a un quarto di ogni dimensione, arrotondato per difetto. La ricerca confronta la luma su una zona interna comune con passo `stride`, poi verifica tutti i canali della sovrapposizione. Il residuo medio massimo è 0,04 e deve scendere al più al 40% dello scarto iniziale campionato. Con candidati quasi equivalenti si restituisce `ambiguous:true` senza direzione. Rotazioni, trame periodiche, movimento locale e spostamenti oltre raggio possono sfuggire o sembrare tagli.
- **Tagli e salti.** Le transizioni si classificano in ordine di priorità come fronte di lampo, traslazione anche ambigua, taglio, salto di esposizione, duplicato o altro. Per `cuts` almeno il 35% dei pixel deve cambiare di almeno metà della soglia di taglio in media assoluta sui canali. Struttura o cromia devono raggiungere la soglia intera. `exposureJumps` conserva la differenza firmata fra le medie. Un taglio fra due grigi uniformi risulta un salto di esposizione.

Con `detail:"full"` si aggiungono `frames` con media e frazioni agli estremi, `seams` con dati verticali e orizzontali per campione (asse indisponibile `null`, array vuoto se entrambi indisponibili) e `transitions` con N−1 record. Per i bordi, `interior` e `boundary` sono le due medie, `excess` la differenza positiva e `support` il numero di linee sopra soglia.

Ogni transizione riporta `delta` della media, `mae` sui canali, `structure` come media dello scarto assoluto fra variazione locale di luma e delta, `chroma` come media dello scarto assoluto tra variazione di canale e variazione locale di luma, `changed`, `rise`, `fall` come frazioni, `shift` e `kind`. L'attività è il massimo fra struttura e cromia. `motion.meanActivity` e `peakActivity` escludono tagli e fronti dei lampi e valgono `null` se `comparable` è zero. L'attività misura cambiamento di aspetto, senza unità di velocità.

Le soglie sono euristiche di revisione editoriale. Esaminare i fotogrammi originali in corrispondenza dei candidati. I risultati non certificano la sicurezza della visione.

## Come interpretare i bordi sulle griglie sparse

Per ogni orientamento disponibile si confrontano i pixel vicini ai confini periodici e quelli interni. I valori di `support` ed `excess` restano ispezionabili anche per i candidati scartati. In modalità completa si aggiungono due conteggi per asse, `sustained` e `required`.

1. Un confine contribuisce a `support` se la media dei suoi salti assoluti supera la media interna di almeno 0,04.
2. Quel confine contribuisce a `sustained` se almeno due terzi delle sue posizioni mostrano un salto di almeno 0,04 e i salti immediatamente adiacenti sono al massimo la metà del salto centrale. Se l'ultimo blocco contiene una sola cella si controlla il solo vicino disponibile. Il criterio è spaziale e viene applicato separatamente a ogni confine.
3. `required` vale metà dei confini previsti, arrotondata per eccesso, con minimo due. Per segnalare il fotogramma basta un asse con `sustained >= required` e `excess >= 0.04`.

Su 24 × 14 campioni con passo 8 si esaminano i confini verticali alle colonne 8 e 16. Due punti bianchi su fondo nero nelle posizioni (8,2) e (16,11) portano la media ai bordi a 1/14, ma ciascun bordo ha un solo salto isolato. Si ottiene `support=2`, `sustained=0`, `required=2`. Tre fasce uniformi di otto colonne con livelli 40, 220 e 40 producono invece `sustained=2`. Le discontinuità vere ma limitate a poche righe o poco contrastate possono sfuggire. Una grafica intenzionale a bande estese può superare il criterio.

### Collegamento al riepilogo di revisione

Il ponte `engine/solids/review.js` campiona RGB prima della codifica con lato massimo di 24 celle. `gridSeams.count` conta i fotogrammi segnalati, `first` ne conserva al massimo i primi quattro indici da zero. Con un solo fotogramma o lato massimo fino a 16 celle, `gridSeams.measurable` è falso. Il passo di otto celle appartiene alla griglia ridotta. La misura serve a individuare fotogrammi da riesaminare. Per verificare un difetto introdotto dalla compressione occorre confrontare anche il film decodificato alla scala opportuna.

## Prove locali

Dalla radice del motore eseguire `node tests/toolkit/test-continuity.js`. I casi usano solo dati sintetici e generatori deterministici.

## Vision 1.0 · Raccomandazioni operative

Le chiamate sui campioni mantengono il risultato abituale. Per ottenere anche `quality` aggiungi `quality:true`. Se disponi della ricevuta di un film, passa direttamente il suo campo `review` in una richiesta separata. Il modulo lavora in memoria e non cambia fotogrammi, progetto o regia.

### Partire dalla ricevuta del film

```js
const {quality} = run({review: report.review, intentionalCuts: [32]})
for (const item of quality.recommendations) {
  console.log(item.priority, item.code, item.first, item.seconds, item.action)
}
```

Usa 32 solo se il montaggio prevede davvero un taglio all'ingresso del fotogramma 32. Ometti `intentionalCuts` se non hai il piano. Passa la ricevuta di `createReview(...).finish()` o il campo completo `review` del render, inclusi gli eventuali `endpoints`. La chiamata restituisce `{quality}`. Il controllo della ricevuta accetta la cadenza originale con `sampling.frameStep=1`, da 1 a 18000 fotogrammi e da 1 a 60 fps. Dimensione massima di 8192 nodi JSON con profondità fino a dieci livelli. I vincoli numerici e di coerenza riguardano le misure usate.

La ricevuta è precedente alla compressione. Ogni gruppo indica al massimo i primi quattro indici. `inspectRemaining` conta i tagli e i salti di esposizione senza posizione. Il solo totale di duplicati non permette di valutarne la periodicità. Per questo `cadence.evaluated` è falso, `runs` vale `null` e, da tre coppie duplicate senza fermo lungo o staticità dell'intero film, `inspectCadence` suggerisce di recuperare i campioni. Se `first` è vuoto, manca una posizione attendibile.

## Verificare la cadenza sui campioni consecutivi

```json
{"width":2,"height":1,"fps":25,"quality":true,"frames":[[0,255],[5,250],[10,245],[15,240],[20,235],[20,235],[25,230],[30,225],[35,220],[40,215],[40,215],[45,210],[50,205],[55,200],[60,195],[60,195],[65,190]]}
```

L'esempio segnala `repeatedStutter` ai campioni 5, 10 e 15, rispettivamente a 0,2, 0,4 e 0,6 secondi. Il periodo iniziale misura cinque fotogrammi. La lista completa è in `quality.cadence.runs`. Per `vision_toolkit` usa `area:"continuity"` e inserisci l'oggetto in `input`.

- `intentionalCuts` è un elenco facoltativo di indici interi crescenti, unici, da 1 a N−1. Indica il primo fotogramma della nuova inquadratura. Su un estratto, sottrai l'indice iniziale del tratto. Per i campioni è richiesto `quality:true`. Il confronto è esatto.
- `quality.cuts.declared` registra le intenzioni fornite, `matched` i riscontri tra i tagli rilevati, `candidates` gli altri tagli osservati con indice noto, `unlocated` il numero senza indice. I tagli dichiarati sono confini anche senza riscontro. Alla stessa posizione si esclude anche il suggerimento sul salto uniforme di esposizione. Le misure originali rimangono disponibili.
- Una serie richiede almeno tre eventi dello stesso tipo con intervalli fra quattro campioni e un secondo e tolleranza di un fotogramma rispetto al periodo iniziale. Il conteggio si interrompe ai tagli dichiarati o rilevati, ai fronti di lampo, alle pause e alle altre transizioni prive di attività sufficiente.
- `singleRepeat` indica una sola coppia identica fra due variazioni attive. Valgono traslazioni riconosciute o transizioni `other` con struttura o cromia di almeno 0,015. `translationSpike` indica una traslazione intera almeno doppia rispetto alle due adiacenti, uguali fra loro, sulla stessa direzione e con verso concorde. Gli spostamenti non univoci sono esclusi. Le variazioni d'aspetto possono includere animazioni intenzionali. Verifica la curva di camera e gli accenti prima di intervenire.

### Leggere e usare le indicazioni

Ogni elemento di `quality.recommendations` riporta `code`, priorità editoriale `priority`, numero di occorrenze `count`, primi indici `first`, tempi corrispondenti `seconds`, misure pertinenti `evidence` e indicazione operativa `action`. `automaticChanges` è sempre falso.

| Codice | Controllo consigliato |
| --- | --- |
| `repeatedStutter` | Guarda le pose adiacenti e verifica cadenza, sorgente o velocità della camera. Priorità alta di revisione. |
| `candidateCut`, `exposureJump`, `flash` | Verifica montaggio, luce e ritorno alla posa precedente ai tempi indicati. |
| `freeze` | Confronta la durata massima con le soste previste. Un film interamente statico resta escluso da questo avviso. |
| `pixelSeams`, `gridSeams` | Ispeziona a scala 1:1 i bordi rilevati sui pixel. I casi della sola griglia ridotta restano informativi. |
| `whitePeak` | Con il misuratore sul render intero, controlla il primo massimo di bianco puro se raggiunge il 10% dei pixel. Il segnale può dipendere dal fondo scelto. |
| `inspectCadence`, `inspectRemaining` | Recupera le sequenze consecutive necessarie a localizzare gli eventi. |

L'assenza di suggerimenti vale solo per i dati e le soglie esaminate. Scatti irregolari, movimenti fuori raggio o difetti introdotti dalla compressione possono sfuggire. Per il controllo finale confronta i tratti segnalati con il film decodificato.

Prove aggiuntive con `node tests/toolkit/test-continuity-quality.js`.
