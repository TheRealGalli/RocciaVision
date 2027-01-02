# Solidi · controllare una ripresa prima del render

Usa `inspectScene` per trovare le pose da rivedere. Il controllo legge la scena normalizzata, senza modificare gli oggetti o produrre immagini. Esegui questo esempio con Node nella cartella del motore.

```js
import {normalizeScene} from './engine/solids/schema.js'
import {inspectScene} from './engine/solids/contacts.js'

const scene = normalizeScene({
  size:[200,100], fps:5, duration:1,
  camera:{eye:[0,0,5], fov:90},
  objects:[
    {id:'base', shape:'sphere', size:[2,2,2]},
    {id:'mobile', shape:'sphere', size:[2,2,2]}
  ],
  tracks:[{path:'objects.mobile.center', keys:[[0,[0,0,0]],[.8,[0,10,0]]]}]
})
const report = inspectScene(scene,{steps:3})
```

Qui il fotogramma 0 contiene una possibile sovrapposizione. Al fotogramma 2, a 0,4 s, la sfera mobile supera il bordo superiore. Al fotogramma 4 è fuori campo. Per tenere entrambe le sfere nell’immagine intervieni su `objects.mobile.center`, sulla mira o sulla distanza della camera e ripeti il controllo.

## Leggere il rapporto

Il risultato `roccia.solids.inspect/1` contiene il numero di oggetti, il numero totale di fotogrammi e i campioni in `frames`. Ogni campione indica `frame` a partire da zero e `seconds` in secondi.

1. Controlla la camera. `camera.inside` conta i solidi che contengono l’occhio o ne toccano il centro ottico. `camera.ids` mostra fino a due nomi. Il test segue la forma, compresi il foro del toro e gli spigoli smussati. Se `camera.degenerate` è vero, leggi `reason` e separa occhio e mira oppure correggi l’asse verticale. Una posa interpolata può risultare degenere anche fra due chiavi valide. In quel caso i dati di proiezione e contatto del campione sono nulli. La validazione iniziale rifiuta già le pose di base o le chiavi non valide.
2. Leggi `frustum`. `full` conta i solidi interamente nel campo, `outside` quelli oltre almeno un piano laterale e `behind` quelli interamente dietro l’occhio. `partial` indica una possibile intersezione del bordo. `eyePlane` segnala che l’ingombro raggiunge il piano passante per l’occhio. `examples` contiene fino a due casi da correggere, con un lato quando disponibile. I conteggi classificano ogni oggetto una volta. Un oggetto che lambisce un angolo può risultare parziale anche se non illumina alcun pixel.
3. Per la composizione usa `marginPx`. I quattro valori indicano il margine minimo verso sinistra, destra, alto e basso in pixel, arrotondato al decimo. Un valore negativo segnala quanto la sagoma proiettata supera quel bordo. Il calcolo esclude gli oggetti certamente esterni o dietro la camera. Il margine è nullo se non rimane alcun oggetto o se una proiezione raggiunge il piano dell’occhio. La stima prospettica considera la camera a foro stenopeico e ignora occlusioni, apertura della lente, ombre e riflessi. Per pose quasi sul piano dell’occhio può sovrastimare il taglio.
4. `possibleContacts.count` conta le coppie da verificare in 3D, anche fuori campo. `pairs` mostra fino a due esempi. Il controllo conservativo incrocia le scatole allineate agli assi del mondo e le sfere di ingombro. Comprende le tangenze e ammette falsi positivi, per esempio un perno nel foro di un anello. Verifica le quote reali prima di spostare i pezzi. Il risultato non certifica collisioni, giochi meccanici o compenetrazione delle superfici.

## Verificare chi copre un oggetto

Con `inspectScene(scene, {steps: 3, occlusion: true})` ogni campione aggiunge `occlusion`. Il controllo è disattivato per impostazione predefinita. Con una camera degenere, dentro un solido o sulla sua superficie, il campo vale `null`.

- `coverage` stima la frazione dello schermo occupata dai solidi, fra 0 e 1. La griglia di 99 raggi assegna ogni primo impatto a un solo oggetto. `objects[].coverage` misura la quota dello schermo attribuita al suo ID. Una quota zero può indicare un elemento sottile fra due raggi.
- Per i primi nove oggetti potenzialmente in campo, nell’ordine della scena, il controllo dirige fino a sette sonde per oggetto. Ogni sonda confronta il primo impatto sull’oggetto isolato con quello sulla scena completa. Sul toro le sonde seguono la circonferenza principale. `probes` conta i confronti interpretabili e `blocked` quelli in cui un altro solido è davanti. `by` indica l’ID che scherma più sonde. Queste prove mirate sono separate dalla stima di area.
- Lo stato `visible` indica almeno un primo impatto, compresi quelli delle sonde mirate. Un oggetto visibile può essere coperto in parte. Con `blocked-samples` tutte le sonde interpretabili risultano schermate e la griglia non ha visto il pezzo. Prima di correggere la posa controlla il fotogramma, perché un bordo libero può sfuggire. `unresolved` indica che mancano dati sufficienti, per esempio su superfici coincidenti.
- `rays` conta al massimo 225 raggi per posa, inclusi i 99 della griglia. `omitted` conta quanti oggetti potenzialmente in campo superano il limite di nove. Anche questi partecipano alla copertura totale e possono schermare gli altri. Il calcolo geometrico considera le superfici opache e ignora materiali, riflessi e sfocatura.

## Campionamento e limiti

`steps` accetta un intero da 1 a 32 e vale 8 se omesso. Il numero di campioni viene limitato a quello dei fotogrammi effettivi, calcolato con `filmFrames(scene)` al fotogramma più vicino, con minimo uno e mezzi fotogrammi arrotondati in avanti. Con un solo campione viene verificato il primo fotogramma. Da due in su sono inclusi il primo e l’ultimo, distribuendo gli altri a intervalli regolari e arrotondando all’indice più vicino. Ogni posa deriva da `sceneAt(scene, frame / fps)`. Un passaggio rapido fra due campioni può sfuggire.

Il controllo lavora su una posa alla volta, con un massimo di 512 oggetti. Verifica al più 130.816 coppie per campione e usa fino a 32 iterazioni per stimare ciascun bordo. Gli elenchi di esempi sono limitati, i conteggi sono completi per le pose esaminate. Il costo è indipendente dai campioni di luce e dal numero di pixel del render.

Per ripetere le prove esegui `node tests/solids/test-contacts.js`.

## Tra due fotogrammi

In `solid_studio` usa `validate` con gli stessi valori di `temporal` e `shutter` della richiesta `film`. Vision verifica la direzione e l’asse verticale della camera a tutti gli istanti che il film userà. Se la camera passa per il punto di mira, il messaggio indica il primo fotogramma coinvolto (da 0), il campione (da 1) e il tempo in secondi. Sposta una chiave e riprova. `cameraSamples` conta le pose ricontrollate. Vale zero per la camera fissa o con soli tagli, già verificata sulle chiavi. Il film ripete il controllo prima di avviare il dispositivo e l’encoder. Una posa fra due istanti di esposizione può ancora richiedere una verifica separata.

Per sapere se due sfere si attraversano durante uno spostamento rapido, usa questa richiesta.

```json
{"op":"inspect","steps":2,"sweep":true,"scene":{"duration":1,"fps":2,"objects":[{"id":"fissa"},{"id":"mobile"}],"tracks":[{"path":"objects.mobile.center","keys":[[0,[-2,0,0]],[0.5,[2,0,0]]]}]}}
```

Entrambi i fotogrammi mostrano le sfere separate. In `sweep.contacts` il primo contatto cade a 0,125 s (`entrySeconds`). I centri coincidono a 0,25 s (`closestSeconds`). `gap` è la minima distanza tra i centri meno la somma dei raggi nelle unità della scena. Un valore negativo indica una sovrapposizione.

- Il controllo copre da 0 alla durata inclusa, anche oltre l’ultimo fotogramma. Conta le tangenze con una piccola tolleranza numerica. Il centro ottico `camera.eye` è un punto.
- Sono ammesse sfere con tre diametri uguali, nessuna traccia di dimensione e centro fisso o con tratti lineari. Controlla `excluded.byReason` per gli altri casi, comprese le tracce `smooth` e `hold`. Per quelli restano utili gli ingombri a campione in `frames`.
- Leggi `contactPairs` per il totale delle coppie in contatto tra quelle esaminate. Sono riportati fino a otto esempi in ordine di ingresso. Se `truncated` è vero, raggiunto il limite di 262.144 segmenti, valgono solo le `checkedPairs` completate. Riduci la scena ai pezzi da verificare. La diagnosi lascia invariate le traiettorie.

## Quando un dettaglio lampeggia

Se appare `sampling`, qualche elemento in campo è molto sottile rispetto alla griglia dei campioni. `atRisk` conta gli oggetti distinti. In `examples` trovi fino a otto casi, con l’ID, il fotogramma più critico tra quelli controllati e l’ingombro in pixel. `trySamples` è il primo valore di `samples` da provare nella scena a piena risoluzione. Se supera 256, il campo vale `null` e `overLimit` è vero. In quel caso avvicina la camera, aumenta la risoluzione o modifica lo spessore.

Il calcolo usa il rettangolo proiettato dell'intero oggetto prima del ritaglio. Parte da un campione per la larghezza, l’altezza e l’area, arrotondando in alto il massimo di `1/w`, `1/h` e `1/(w*h)`. Per esempio, un filo verticale largo 0,125 pixel può sparire con quattro campioni. Prova con otto. Verifica più pose nel film o con foto a piena risoluzione. La preview riduce sia la risoluzione sia i campioni. Aumentare `temporal` da solo può ripetere la stessa griglia.

L’avviso è una stima ottimistica. Un filo diagonale, il bordo di un anello, una trama interna o un riflesso possono ancora essere troppo piccoli anche in assenza dell’avviso. La verifica ignora la sfocatura, gli ostacoli e i dettagli che appaiono soltanto tra le pose controllate. Il motore mantiene le impostazioni scelte.

### Dal rischio alla prova

Se c’è margine per aumentare i campioni, ogni esempio in `sampling.examples` include una richiesta `detail`. Aggiungi la stessa sorgente usata per l’ispezione oppure `project`, `name` e la stessa `revision`. Invia la richiesta a `solid_studio` per confrontare i due campionamenti prima di calcolare l’uscita. Il rettangolo è centrato sulla parte in quadro dell’ingombro stimato. È possibile che un altro oggetto la copra. La prova usa la posa del fotogramma indicato, senza mosso. Se `overLimit` è vero, B usa il massimo di 256 campioni e il dettaglio potrebbe rimanere invisibile. Con la scena già a 256 campioni la richiesta è omessa.
