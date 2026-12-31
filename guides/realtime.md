# Geometria, maschera e contatti in tempo reale

Una zona può rappresentare un tasto, una corda o un oggetto sulla scena. Quando un punto la attraversa, Vision calcola l’istante del contatto e la sua intensità. Puoi provare tutto con il puntatore. Per il volto e le mani serve il riconoscimento locale facoltativo.

## Provare un attraversamento senza videocamera

Nel profilo completo invia a `realtime` questo argomento. La simulazione usa solo i punti forniti, senza aprire il browser o riprodurre audio.

```json
{
  "do":"simulate",
  "zones":[{"id":"luce","shape":"circle","x":0.5,"y":0.5,"r":0.1}],
  "samples":[
    {"t":0,"points":[{"id":"punta","x":0.2,"y":0.5}]},
    {"t":0.1,"points":[{"id":"punta","x":0.8,"y":0.5}]}
  ]
}
```

Entrambi i campioni sono fuori dal cerchio. Il segmento lo attraversa e produce `enter`, `hit`, `exit`. Il colpo cade a circa 0,033 s. Con [vision_run](ai.md) puoi leggere solo il conteggio.

```json
{
  "tool":"realtime",
  "args":{"do":"simulate","zones":[{"id":"luce","shape":"circle","x":0.5,"y":0.5,"r":0.1}],
    "samples":[{"t":0,"points":[{"id":"punta","x":0.2,"y":0.5}]},{"t":0.1,"points":[{"id":"punta","x":0.8,"y":0.5}]}]},
  "pick":["/hits","/total","/complete"]
}
```

Attesi 1 colpo, 3 eventi e `complete:true`. Oltre 256 eventi il dettaglio viene troncato. Usa secondi in ordine crescente e ID stabili. Un punto assente o una pausa superiore a 0,2 s interrompe il percorso.

## Aprire la stanza

Con `realtime` usa il primo esempio. Con `vision_run` usa il secondo. Apri nel browser dello stesso computer l’indirizzo temporaneo restituito in `url` o `value`. Tienilo privato.

```json
{"do":"open","zones":[{"id":"luce","shape":"circle","x":0.5,"y":0.5,"r":0.1}],"mask":{"color":"#ffd448","count":2600}}
```

```json
{"tool":"realtime","args":{"do":"open","zones":[{"id":"luce","shape":"circle","x":0.5,"y":0.5,"r":0.1}],"mask":{"color":"#ffd448","count":2600}},"path":"/url"}
```

Dal terminale, nella cartella di Vision, esegui `node live/room-cli.js` oppure `node live/room-cli.js file.json`. Il file accetta i campi facoltativi `zones`, `mask`, `field` e `bindings`.

1. Prova il puntatore oppure scegli **Attiva videocamera** o **Apri video**. Il video locale si apre senza audio. Seleziona **Sposta**, trascina le zone e poi disattiva **Sposta**.
2. Per il riconoscimento esegui una volta `node scripts/setup-tracking.js`. Scarica circa 18,5 MB in `.cache/tracking`. Verifica i file con `node scripts/setup-tracking.js --check`. Ricarica la scheda, seleziona **Volto** o **Mani** e premi **Applica**.
3. Seleziona una zona e premi **Scegli suono** per assegnarle un campione audio locale. Ogni file può durare fino a 30 s e pesare fino a 8 MiB. Entra nella zona partendo dall’esterno.
4. Premi **Esporta per Audio** per salvare i colpi in JSON. Il tempo `t` è in secondi dal primo colpo. L’intensità è compresa fra 0 e 1.

```json
{"format":"roccia-contacts/1","hits":[{"t":0,"zone":"luce","strength":1}]}
```

Con `{"do":"check"}` verifica `active`, `tracking.face` e `tracking.hands`. Chiudi la scheda e usa `{"do":"close"}` nello stesso processo MCP, oppure Ctrl+C nel terminale della stanza. Per cambiare la configurazione iniziale chiudi la stanza prima di riaprirla.

## Regolare il gesto

- Ogni zona ha un ID unico e un centro in frazioni del quadro. X cresce verso destra, Y verso il basso. Usa `circle` con `r` o `rect` con le dimensioni totali `width` e `height`. Per `sphere` e `box` servono anche la coordinata `z` della zona e dei punti. Aggiungi `depth` per `box`.
- `minSpeed` regola la velocità minima di ingresso, di base 0,15 unità normalizzate al secondo. `cooldown` distanzia i colpi sulla stessa zona di 0,08 s. `hysteresis` allarga la soglia d’uscita di 0,01 per evitare rientri dovuti a piccoli tremori.
- La maschera segue un volto, palpebre, sopracciglia, mandibola e sorriso. Le mani forniscono indice e pollice. Le pose sono stime. La profondità della mano è relativa al polso. Per misure metriche occorre un’altra calibrazione.

La videocamera parte solo su azione della persona. Il microfono è disabilitato. Fotogrammi, punti rilevati e campioni audio restano nella scheda. L’esportazione contiene solo i colpi.

## Dalla prova alla scena

Con **Prova maschera col puntatore** puoi controllare rotazione ed espressione senza videocamera. Il battito è sintetico. **Mostra zone** controlla solo la visualizzazione. Per una maschera senza interazioni passa `"zones":[]` e abilita solo Volto. Per riusare i parametri, scegli **Salva scena** e passa il file a `node live/room-cli.js zones.json`. I file dei suoni vanno selezionati a ogni sessione.

Per collegare un altro effetto nel browser, ascolta `roccia:contact` sul canvas `screen`. In `event.detail` trovi `type`, `zone`, `point`, `t`, `speed`, `strength`. Un’installazione personalizzata può importare direttamente `Contacts` per usare punti provenienti da altri sensori. Una zona circolare nello spazio normalizzato appare ellittica se le proporzioni del quadro non sono quadrate.

Fino a 4096 colpi rimangono in memoria. Usa la [guida di Roccia Audio](https://github.com/TheRealGalli/RocciaAudio/blob/main/docs/contacts.md) per trasformarli in tracce. Il convertitore è in `Roccia Audio/motore/scripts/import_contacts.py` dalla 0.15.2. Il tempo è quello della sessione, pause incluse. Per un video già registrato riavvialo senza pause dopo aver azzerato la prova. Il browser mostra un’anteprima e non salva il filmato.

Per la webcam e il tracciamento di file usa Chrome recente con WebGL 2. Il caricamento dei modelli richiede la prima installazione facoltativa. Il server resta sul computer. Lascia la scheda visibile, altrimenti la videocamera si arresta.

## Geometria da palco

Chiedi al tuo assistente «Apri Vision con un fondale che cambia forma quando alzo la mano». Lo strumento `realtime` accetta questa configurazione.

```json
{"do":"open","field":true,"zones":[]}
```

Puoi anche attivare **Geometria** nella stanza. Muovi il puntatore in verticale o seleziona **Mani**, premi **Applica** e attiva la videocamera. Dal basso verso l’alto i 4.320 punti passano da una sfera a un anello e poi a un fiore. L’asse orizzontale controlla la rotazione. La velocità dà energia alle onde. La seconda mano inclina la figura e la distanza fra gli indici ne regola la dimensione.

Sposta la finestra sul display desiderato e premi **Proietta**. Il quadro mostra solo la geometria su nero. Esc torna ai comandi e lascia attiva Geometria. Le zone eventualmente configurate continuano a produrre contatti e suoni anche se nascoste. Disattiva Geometria per vedere la sorgente o modificare le zone. **Salva scena** conserva le impostazioni iniziali della maschera, le zone attuali, la scelta della geometria e le associazioni ai controlli. Video, suoni e movimenti della prova restano fuori dal file.

### Collegare un altro effetto

Nel browser ascolta `roccia:signals` sul canvas `screen`. Ogni aggiornamento passa in `event.detail` un oggetto con valori fra 0 e 1. I nomi usati dalla dimostrazione sono `turn`, `tilt`, `shape`, `size` ed `energy`. Per un tuo proiettore, un oggetto o un effetto puoi scegliere altri nomi. Specificare `bindings` sostituisce le associazioni predefinite. Per provare un controllo indipendente con dati sintetici usa `realtime` così.

```json
{
  "do":"simulate",
  "bindings":[{"name":"apertura","point":"left-index","property":"distance","other":"left-thumb","range":[0,0.2],"smoothing":0}],
  "samples":[{"t":0,"points":[{"id":"left-index","x":0.4,"y":0.5},{"id":"left-thumb","x":0.5,"y":0.5}]}]
}
```

Il risultato finale `signals.apertura` vale circa 0,5. Con `vision_run` leggi solo `/signals/apertura`. L’assistente può così verificare la configurazione senza ricevere ogni fotogramma. Per controllare la forma con lo stesso gesto usa `"name":"shape"` in `open` con `field:true` e ometti `samples`.

- Usa da 1 a 32 nomi distinti. Inizia con una lettera ASCII, poi usa lettere, cifre o trattini bassi fino a 32 caratteri.
- `point` identifica un punto stabile. In stanza ci sono `left-index`, `left-thumb`, `right-index` e `right-thumb` secondo il rilevatore. Gli alias `primary` e `secondary` seguono gli indici o, in loro assenza, i puntatori. Il primo indice resta primario mentre è visibile. Specchio cambia la visualizzazione, le coordinate restano nel sistema della sorgente.
- `property` legge `x`, `y`, `z`, `speed` (velocità XY in frazioni del quadro al secondo) o `distance` (distanza XY dal punto `other`). `range` mappa due valori distinti fra −1000 e 1000 a 0 e 1, saturando gli estremi. Inverti l’ordine per invertire la risposta. Il valore predefinito è `[0,1]`.
- `smoothing` è la costante di tempo del filtro esponenziale in secondi, da 0 a 2. Il valore predefinito è 0,085. A zero la risposta è immediata. Senza misura il controllo torna a `rest` (di base 0,5). La velocità si interrompe se manca un punto o il tempo fra due misure supera 0,2 s.

Per usare un rilevatore esterno importa `GestureSignals` da `engine/realtime/signals.js`. Crea una sola istanza con `new GestureSignals(bindings)`, chiama `update(t, points)` a ogni campione con lo stesso formato di `simulate` e `reset()` quando ricominci. Il calcolo è locale e indipendente da MCP.
