# Maschera e contatti in tempo reale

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

Dal terminale, nella cartella di Vision, esegui `node live/room-cli.js` oppure `node live/room-cli.js file.json`. Il file accetta i soli campi `zones` e `mask` dell’esempio, entrambi facoltativi.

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

Con **Prova maschera col puntatore** puoi controllare rotazione ed espressione senza videocamera. Il battito è sintetico. **Mostra zone** controlla solo la visualizzazione. Per una maschera senza interazioni passa `"zones":[]` e abilita solo Volto. Per riusare i parametri, scegli **Salva zone** e passa il file a `node live/room-cli.js zones.json`. I file dei suoni vanno selezionati a ogni sessione.

Per collegare un altro effetto nel browser, ascolta `roccia:contact` sul canvas `screen`. In `event.detail` trovi `type`, `zone`, `point`, `t`, `speed`, `strength`. Un’installazione personalizzata può importare direttamente `Contacts` per usare punti provenienti da altri sensori. Una zona circolare nello spazio normalizzato appare ellittica se le proporzioni del quadro non sono quadrate.

Fino a 4096 colpi rimangono in memoria. Usa la [guida di Roccia Audio](https://github.com/TheRealGalli/RocciaAudio/blob/main/docs/contacts.md) per trasformarli in tracce. Il convertitore è in `Roccia Audio/motore/scripts/import_contacts.py` dalla 0.15.2. Il tempo è quello della sessione, pause incluse. Per un video già registrato riavvialo senza pause dopo aver azzerato la prova. Il browser mostra un’anteprima e non salva il filmato.

Per la webcam e il tracciamento di file usa Chrome recente con WebGL 2. Il caricamento dei modelli richiede la prima installazione facoltativa. Il server resta sul computer. Lascia la scheda visibile, altrimenti la videocamera si arresta.
