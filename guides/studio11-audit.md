# Vision 1.1 · Verifica temporale e spaziale di un montaggio

Il modulo ESM `engine/studio11/audit.js` esporta `example` e `run(input)`. La funzione sincrona legge solo i campioni ricevuti e restituisce un rapporto JSON. Tutti i centri descrivono lo stesso spazio XYZ, con +Y verso l'alto. Usa metri e secondi. Le misure geometriche riguardano esclusivamente le sfere fornite.

## Esempio

```json
{
  "frames": [
    {"time":0,"objects":[{"id":"a","center":[-2,0,0],"radius":0.5},{"id":"b","center":[0,0,0],"radius":0.5}]},
    {"time":0.04,"objects":[{"id":"a","center":[2,0,0],"radius":0.5},{"id":"b","center":[0,0,0],"radius":0.5}]},
    {"time":0.08,"objects":[{"id":"a","center":[2,0,0],"radius":0.5},{"id":"b","center":[0,0,0],"radius":0.5}]}
  ],
  "pairs":[["a","b"]],
  "maxStep":1,
  "maxVelocityJump":5,
  "maxGap":0.05
}
```

Con `run(example)` la sfera a percorre 4 m in 0,04 s e poi si ferma. Il rapporto indica uno scatto candidato nel primo intervallo e una variazione della velocità di 100 m/s al tempo 0,04 s. Le sfere sono separate in ogni campione. Il modello lineare individua una sovrapposizione tra circa 0,01 e 0,03 s con profondità massima di 1 m a 0,02 s. Per questo `betweenOnly` è vero. Se la seconda posa apre un'altra inquadratura, aggiungi `"cuts":[1]` per escludere l'interpolazione attraverso quel raccordo.

## Schema di ingresso

| Campo | Vincoli |
| --- | --- |
| `frames` | Obbligatorio. Da 2 a 4096 elementi `{time,objects}` in ordine temporale. |
| `time` | Da 0 a 86400 s, con incremento di almeno 1 µs. Sono ammessi intervalli irregolari. |
| `objects` | Da 1 a 128 elementi `{id,center,radius}` per frame. Totale massimo 32768 pose. |
| `id` | Stringa univoca nel frame, da 1 a 64 unità UTF-16, senza controlli ASCII o spazi esterni. Gli ID possono cambiare ordine. Per aggiungere o togliere ID serve un taglio. |
| `center`, `radius` | Tre coordinate in [−1000000, 1000000] m e raggio in [0, 1000000] m. Raggio zero rappresenta un punto. |
| `pairs` | Facoltativo, predefinito `[]`. Fino a 128 coppie `[idA,idB]` di ID distinti e presenti insieme almeno una volta. Vietate coppie duplicate anche invertite. Massimo 100000 per il prodotto fra numero di coppie e numero di frame. |
| `cuts` | Facoltativo, predefinito `[]`. Indici interi crescenti senza ripetizioni da 1 a N−1. Ogni indice identifica il primo campione della nuova inquadratura. |
| `maxStep` | Spostamento massimo per intervallo in metri, da 0 a 10⁷. Predefinito 1. |
| `maxVelocityJump` | Variazione massima del vettore velocità in m/s, da 0 a 10¹³. Predefinito 5. |
| `maxGap` | Distanza temporale massima fra campioni, da 0,000001 a 86400 s. Predefinito 1/12 s. |

Usa solo dati JSON, numeri finiti, array completi e i campi indicati. Un ingresso irregolare genera `RangeError` con prefisso `audit:`. Le soglie predefinite sono valori di lavoro modificabili secondo scala e ritmo del montaggio.

## Lettura del rapporto

Gli indici partono da zero. I tempi sono assoluti nella scala di `frames`. I gruppi `jumps`, `velocityJumps`, `penetrations` e `sampling.gaps` riportano `count` complessivo, i primi 100 record in `events` e `truncated` se altri record sono stati omessi. A parità di intervallo vale l'ordine degli oggetti o delle coppie nell'ingresso.

- **Campionamento.** `sampling` riporta estremi, durata osservata, numero di frame, numero di intervalli continui e valori minimo, massimo e medio del passo temporale. `effectiveFps` vale (N−1) diviso la durata dal primo all'ultimo campione. La durata esclude l'eventuale tenuta successiva all'ultima posa. I vuoti oltre soglia includono anche i raccordi, marcati con `cut`.
- **Moto.** `maxSpeed` indica la massima velocità media in modulo sui tratti continui, zero in assenza di tali tratti. `jumps` segnala uno spostamento oltre soglia e indica il campione di arrivo. `velocityJumps` confronta le velocità vettoriali medie dei due intervalli adiacenti al campione centrale. `delta` è la norma della differenza, sensibile anche a un'inversione a parità di modulo. I confronti oltre soglia usano una tolleranza numerica di 10⁻¹² moltiplicata per il massimo fra 1, misura e soglia.
- **Copertura.** `pairs` riporta campioni simultanei e intervalli interpolati per coppia. Se la lista è vuota il controllo delle penetrazioni è disattivato. Un taglio interrompe sia il moto sia gli episodi di sovrapposizione. I singoli campioni ai suoi lati rimangono verificati.
- **Penetrazioni fra sfere.** Si interpolano linearmente i due centri e i due raggi. La profondità è la somma dei raggi meno la distanza fra i centri. Si cerca il massimo su ogni intervallo con la proiezione del moto relativo, corretta per la variazione dei raggi, e il confronto con gli estremi. La soglia è 10⁻⁹ m. La sola tangenza resta esclusa. Le frontiere temporali sono stimate con 48 bisezioni quando interne all'intervallo.
- **Episodi.** Intervalli contigui con sovrapposizione nel campione comune formano un unico episodio. `startTime` e `endTime` sono limitati alla parte osservata dell'inquadratura. `peakTime` indica il primo massimo rilevato, `maxDepth` la profondità in metri e `observedSamples` i campioni sopra soglia. Con `betweenOnly:true` l'episodio emerge solo dall'interpolazione.

Prima di intervenire controlla gli intervalli ampi, ripeti la misura con pose più fitte nei tratti indicati e verifica il raccordo con la regia. I risultati dipendono dalle sfere e dall'ipotesi di moto lineare. Curve fra campioni, rotazioni, forme effettive e intenzioni artistiche richiedono verifiche separate. Il modulo non corregge il montaggio.

## Prove

Dalla radice del motore esegui `node tests/studio11/test-audit.js`.
