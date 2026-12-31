# Regia sul significato del brano

`visual_score` propone una regia per modelli RVP già presenti nel progetto. L’AI o il regista indica le parole rilevanti, il loro significato e il gesto voluto. Vision individua i segnali disponibili nell’estratto, controlla i volumi e compila una ricetta di [particle_video](particles.md). Il comando legge i dati locali senza generare audio, trascrivere la voce, scrivere file nel progetto o contattare servizi esterni.

## Una prova muta di quattro secondi

L’[esempio](../examples/visual-score.json) usa il modello didattico della corona e l’evento `apri` della prima revisione della [partitura di prova](../examples/av-score.json). Per un film originale prepara una geometria dedicata come descritto in [forme](forme.md). Dalla cartella Vision scegli un nome progetto libero.

```sh
node visions.js new prova-motivo
node visions.js import prova-motivo examples/models/corona.glb --count 32768
node visions.js inspect prova-motivo assets/corona.rvp
node visions.js av_score prova-motivo examples/av-score.json
node visions.js visual_score prova-motivo examples/visual-score.json
```

Per MCP aggiungi `"project":"prova-motivo"` all’esempio. Nella risposta leggi `timeline`, `quality` e `limits`. Per salvare il video modificabile usa `particle_video` con il solo oggetto `recipe` e il nome del progetto. Da terminale salva il risultato di `visual_score` in un nuovo JSON e passalo a `node visions.js direct prova-motivo ritorno risultato.json`. La CLI legge anche il risultato completo. Il controllo eseguito da `visual_score` riguarda il piano. Usa `quality` con `forms`, poi `cue_sheet` e `vision_bozza` prima di produrre il film.

## Dal testo al gesto

Per tenere una forma in tensione durante una frase usa un motivo come `{"id":"respiro","shot":{"source":"assets/corona.rvp","effect":"breath"}}`. Serve la curva `signals.voice` nella mappa musicale. Nei gesti consecutivi dello stesso motivo, la regia conserva la simulazione e non aggiunge una seconda deformazione vocale o un’onda di cassa. Vedi [Materia](materia.md) per scegliere il segnale, la spinta e il rilascio.

Scegli un’interpretazione della frase prima di programmare i movimenti. Per esempio una parete che si richiude sulla parola «casa» può seguire una strofa raccolta. Al ritornello, riprendi la stessa parete e cambia il gesto in apertura. In questo esempio i nomi delle sezioni e i percorsi vanno adattati al progetto.

```json
{
  "name":"approdo","family":"Costole dello scafo e timone",
  "music":{"version":"v7","timing":"assets/approdo.timing.json","file":"assets/approdo.wav","start":12},
  "duration":16,"fps":24,"size":[576,720],
  "motifs":[
    {"id":"scafo","source":"assets/scafo.rvp","meaning":"riparo",
     "silhouette":"Sette costole ricurve","detail":"Giunto di rame sulla costola centrale","part":3},
    {"id":"timone","source":"assets/timone.rvp","meaning":"partenza",
     "silhouette":"Pala inclinata con due staffe","detail":"Doppia scanalatura del perno"}
  ],
  "cues":[
    {"at":0,"word":"casa","meaning":"riparo","intent":"gather","signal":"voice"},
    {"section":"ponte","motif":"timone","intent":"reveal"},
    {"section":"ritornello","word":"casa","intent":"release","signal":"kick"},
    {"at":14,"motif":"scafo","intent":"return"}
  ]
}
```

- **Tempo.** Usa `music` da `song` con la sua versione esplicita, oppure `score:{"name":"main","revision":1}` per una revisione esatta di [av_score](av-score.md). La seconda scelta conserva anche inizio, durata e fps. `at` indica secondi locali. `section` usa il nome nella mappa e `time` sceglie la ricorrenza da 1. `event` segue l’identificatore di un evento AV. Indica una sola coordinata per riga. L’indicazione segna l’inizio della frase visiva. Il culmine può arrivare più avanti.
- **Motivo.** `motif` sceglie il modello. Se manca, Vision cerca la corrispondenza esatta fra `meaning` e un significato univoco dei modelli, poi richiama una parola già associata a una forma. La stessa parola richiama lo stesso asset anche con maiuscole diverse. La sezione ricorrente aiuta quando mancano indicazioni. La comprensione del testo rimane a chi prepara la ricetta. Le parole sono dati di regia e non appaiono come titoli.
- **Intenzione.** `reveal` avvicina la camera, `gather` abbassa la massa, `release` la solleva, `hold` sospende il movimento aggiunto e attenua la luce, `return` riporta il gesto verso la posa di partenza. `strength` da 0 a 1 regola l’ampiezza. In sua assenza contano energia, forza dell’accento e tempo disponibile.
- **Accenti.** `signal` sceglie `voice`, `kick`, `snare`, `impact`, `rise` o `energy`. Per una parola la voce ha priorità automatica. Per una ripartenza contano l’impatto e la cassa. Vision premia un attacco forte dopo uno spazio, verifica l’accento con il pianificatore del renderer e riporta il campione temporale della mappa e lo scarto in millisecondi in `timeline[].accent`. Se manca il segnale richiesto la regia conserva i tempi e indica il limite. Il BPM da solo non genera colpi.
- **Pause.** La regia considera energia bassa un tratto sotto il 9% del massimo locale, con soglia limitata fra 0,005 e 0,085, per almeno 0,45 secondi e 0,85 beat. I tempi stimati sono in `pauses`. Una batteria rada può accompagnare una voce continua. Senza curva di energia il comando evita di dedurre pause del mix.
- **Materia.** La cassa muove la massa e invia un’onda sulla superficie. Il basso avvicina la camera mantenendo il fuoco. La voce agisce sul rilievo e sul bordo. Il rullante modula il bagliore. Per limitare la deformazione a una sola parte usa `part` dopo avere verificato l’ID in `particle_catalog`. Il movimento della camera e della massa intera rimane visibile.

## Una forma che cambia con le parole

Inserisci nello stesso motivo uno `shot` con `source` e `target` RVP. Con `pose` scegli quanto avvicinarti alla seconda forma al prossimo accento interno. Zero indica la sorgente, uno la destinazione. Ad esempio, per un anello che si apre in petali e poi si richiude, questi sono i campi da inserire nella partitura.

```json
{
  "motifs":[{"id":"fiore","shot":{"source":"assets/anello.rvp","target":"assets/petali.rvp","set":{"paired":true}}}],
  "cues":[
    {"at":0,"word":"seme","signal":"voice","pose":0.35},
    {"at":2,"word":"fiore","signal":"kick","pose":1},
    {"at":4,"word":"seme","signal":"voice","pose":0}
  ]
}
```

La transizione parte dal tempo dell’indicazione e si arresta dolcemente sull’accento scelto. Se manca un accento raggiunge il valore a metà intervallo. La forma resta lì fino a una nuova `pose` dello stesso motivo, anche se in mezzo appare un altro soggetto. Per il rientro esplicito scrivi `pose:0`. La posa ha precedenza sul gesto di luce o camera scelto con `intent` per il solo controllo della forma. Evita altri controlli su `set.morph`. I motivi senza alcuna indicazione di posa mantengono le curve originali. Controlla `timeline[].pose` e i fotogrammi scelti da `vision_preview`.

Per una presa o un salto già animato in un GLB, conserva lo `shot` completo di `rig_pair`. Se comprende `set.midPose`, scegli `{"at":0,"word":"volo","pose":"key","signal":"voice"}` per raggiungere la posa intermedia sulla voce. La posizione della chiave viene letta da `midAt`, oppure vale 0,5 per un arco regolare. Una seconda indicazione con `pose:1` completa il gesto. La risposta indica il fotogramma effettivo in `timeline[].pose.frame` quando cambia la posa.

Usa `paired:true` solo per nuvole con corrispondenza punto per punto ottenute da [rig_pair](rig.md) o dalle [stesse superfici parametriche](particles.md) con `referenceParams`. Per due modelli indipendenti omettilo. L’abbinamento spaziale può sfaldare la silhouette a metà trasformazione.

## Conservare una regia o un rig

In ciascun motivo usa `source` per un RVP semplice oppure `shot` per l’oggetto restituito da [motion_rig](motion-rig.md), [scene_set](scene-set.md) o da una coppia di pose. Mantieni i vincoli, i campioni e i controlli dell’originale. Le indicazioni consecutive sullo stesso rig o sulla stessa camera confluiscono in una sola inquadratura. Così il progresso normalizzato e le chiavi in secondi non ripartono a ogni sezione. La colonna `timeline[].shot` lega ogni frase alla sua inquadratura. Le chiavi esistenti prevalgono e possono proseguire durante una pausa.

Per una camera Blender verifica che durata e rapporto d’aspetto restino quelli usati nel set. Per le articolazioni aggiungi allo studio le misure di perni e limiti prima di approvarlo. Una misura del volume a riposo non garantisce il margine di tutte le pose. Il passaggio fra RVP diversi muove le particelle nello spazio. La corrispondenza anatomica o meccanica fra due asset indipendenti richiede pose accoppiate.

Il comando accetta 1–12 motivi, fino a 64 indicazioni, 12–60 fps e 1–900 s. Usa `maxFrames` per limitare il lavoro. Fra gli inizi espliciti e verso la fine lascia almeno 6 frame e 0,36 secondi. I modelli devono essere RVP locali, senza collegamenti simbolici. Sono ammessi al massimo 32 MiB di mappa, 200.000 attacchi, 3 milioni di valori campionati e 64 segmenti. Per una prova automatica usa `node tests/director/test-visual-score.js`. Aggiungi `--gpu` per verificare dodici fotogrammi temporanei con il blocco condiviso di Studio e `--integration` per verificare la CLI e lo scambio fra i due comandi MCP.
