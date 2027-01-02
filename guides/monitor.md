# Monitor · scegliere le scene e provare i tagli

Apri un lavoro Vision, guarda una parte del modello o prova un montaggio. Puoi cambiare l’ordine delle scene e ascoltare il risultato prima di chiedere al motore di produrre il film. Il Monitor lavora in locale e conserva le decisioni in una bozza separata.

## Prima prova con il planetario

Su Mac fai doppio clic su **Apri Monitor Vision.command**. Dal terminale nella cartella di Roccia Vision puoi usare il comando seguente. Senza `--open` il terminale stampa l’indirizzo da aprire sullo stesso computer.

```sh
node live/monitor-cli.js --open
```

1. In **Progetti** scegli **Planetario 3D** per esplorare la forma. Per editare una sequenza vera premi invece **Crea progetto esempio**. Questa azione scrive un nuovo progetto `orbita-…` con un modello da 8.746 punti in 13 parti, due lavori e la bozza `montaggio`. Ogni creazione occupa una cartella nuova. Il comando è disponibile avviando il Monitor senza specificare un progetto.
2. Apri **Sequenza** e la bozza `montaggio`. Le quattro scene durano due secondi ciascuna a 24 fotogrammi al secondo. Seleziona la seconda e premi **Escludi** con **Chiudi gli spazi**. La durata scende da 8 a 6 s.
3. Premi **Verifica**. Il piano deve avere 144 fotogrammi. Ripristina la scena per tornare a 192. Il controllo esamina le sorgenti e i tempi senza generare video. **Scarica ricetta** conserva il piano per [av_edit](av-edit.md).
4. Per conservare le modifiche usa **Salva bozza**, controlla nome e revisione, poi **Salva revisione**. Per tenere due alternative usa un nome nuovo.

## Aprire un progetto esistente

```text
node live/monitor-cli.js [project] [--work nome | --model assets/a.rvp | --draft nome | --edit nome] [--frame N] [--timing tempi.json] [--open]
```

Sostituisci `project` con il nome della cartella in `projects/` o nella libreria indicata da `VISIONS_HOME`. Con un progetto specificato, il selettore Vision resta limitato a quel progetto. Scegli al massimo un ingresso. I fotogrammi si contano da zero.

| Ingresso | Cosa apre |
|---|---|
| `--work alba` | Un lavoro Vision salvato, indicato senza estensione |
| `--model assets/planetario.rvp` | Un modello RVP esistente nel progetto |
| `--draft montaggio` | La revisione corrente di una bozza |
| `--edit prova` | Un montaggio AV compatibile. Le ricette con opzioni avanzate restano gestibili con `av_edit` |

### Oggetto e anteprima

In **Oggetto** ruota la nuvola, scegli una parte e seleziona un punto. Leggi indice e coordinate locali a riposo. Il Monitor mostra fino a 9.000 punti campionati. Una parte piccola può apparire semplificata. Per misure o conteggi controlla il modello con `particle_catalog`.

**Misura da qui** fissa il primo punto. Tocca il secondo per leggere la distanza tridimensionale nelle unità del modello. Una rotazione cambia la proiezione e conserva la distanza. **Salva vista** conserva la posizione della camera di ispezione e il punto principale. Per riaprirla serve la stessa geometria.

**Ritocca parte** appare quando indichi un punto o scegli una parte su un file RVP compatibile. Scala dal 10 al 300% attorno al baricentro o sposta lungo X, Y e Z. Il calcolo usa tutti i punti della parte. Premi **Prima** e **Dopo** per confrontare. **Esci** scarta la prova. **Salva copia** crea un nuovo RVP in `assets/` e lo apre per ispezionarlo. La sequenza conserva il riferimento originale. Per usare la variante chiedi alla chat una nuova presa con il percorso della copia.

Puoi ritoccare modelli fino a un milione di punti direttamente in `assets/` senza collegamenti. Le coordinate finali devono rimanere entro ±900. La copia è in RVP1 e può occupare più dell’originale compresso. Per proteggere il lavoro in parallelo il Monitor controlla l’identità della geometria sia prima sia durante la scrittura.

In **Sequenza** il Monitor può mostrare un video già disponibile, una tavola, un’immagine o un’anteprima semplificata della posizione dei punti. Un cambio di camera nella bozza richiede un nuovo calcolo per vedere la prospettiva finale. Luce, deformazioni, occlusioni e particelle in movimento vanno controllate con [vision_preview](regia-mcp.md) prima della consegna. L’esempio iniziale non contiene un film precalcolato.

### Tagli e tempi

Scegli una scena. In **Taglio e camera** modifica inizio nella sorgente e durata in fotogrammi, poi premi **Applica**. **Dividi qui** separa due tratti dello stesso lavoro. In **Ordine e prese** puoi spostare, aggiungere o sostituire una scena.

- **Chiudi gli spazi** accorcia la sequenza quando escludi una scena.
- **Mantieni i tempi** conserva lo spazio per la scena esclusa. Con musica o partitura nella bozza i tempi devono restare fissi. Puoi salvare una bozza con vuoti. Per verificare il montaggio devi prima riattivare o sostituire le scene mancanti.

Usa **Prima** per rivedere la versione aperta e **Dopo** per tornare ai tagli correnti. Una revisione salvata dal Monitor ricorda anche la scena e il fotogramma locale in `cursor`. Il parametro esplicito `--frame` ha la precedenza. Se una chat elimina la scena o ne riduce la durata, può omettere il cursore oppure aggiornarlo.

Una bozza `roccia.monitor/1` ammette fino a 128 scene e 900 secondi a 12–60 fps interi. Per il piano serve almeno una scena attiva.

## Ascolto, MIDI e palco

Apri **Audio + MIDI**. Scegli un mix disponibile in Roccia Audio in sola lettura oppure **File locale**. Per sincronizzare il gesto, da una versione salvata di Studio Audio scegli **Azioni → Scarica tempi per Vision** e carica il JSON con **Apri tempi Audio**. Verifica progetto, versione e intervallo prima di confrontare le scene.

Il file `roccia.audio-link/1` contiene tempi di cassa e rullante, BPM e riferimenti alla versione. Il suono si sceglie separatamente. La cassa può muovere la geometria. Il collegamento vale per la prova e resta fuori dalla bozza e dal film. Per il montaggio finale usa un [brano importato](roccia-music.md) o una [partitura revisionata](av-score.md).

La barra sotto il cursore indica la cassa in verde e il rullante in crema. Un clic salta al fotogramma più vicino al colpo. Puoi anche aprire solo i tempi insieme a una bozza con `node live/monitor-cli.js studio --draft montaggio --timing tempi.json --open`. Questo avvio lascia invariata la scelta fra chiudere gli spazi e mantenere i tempi. Aprendo i tempi dal pannello Audio si attiva invece la conservazione dei tempi. Usa **File locale** dopo i tempi per ascoltare il mix corrispondente. Controlla che la versione coincida.

Con **Impara CC** autorizza il controller MIDI nel browser, muovi una manopola e raggiungi il valore corrente del controllo per agganciarlo. Il cursore resta disponibile se il browser non offre MIDI.

**Proietta** apre una seconda finestra con la sola immagine. Spostala sullo schermo del palco e fai doppio clic per il pieno schermo. **Nero** nasconde l’immagine al pubblico. La riproduzione e l’audio restano sotto il controllo della finestra principale.

## Lavorare con la chat

**Scopri · Copia per l’AI** prepara una richiesta modificabile sulla selezione. Se usi **Segna**, il testo può includere campioni del tratto. Rileggi il testo prima di incollarlo nella chat. Il pulsante di copia non effettua invii.

Nel server MCP `node mcp/server.js` usa lo strumento `monitor`. Sostituisci `studio` con il progetto effettivo. Per l’esempio scegli il nome completo `orbita-…`.

```json
{"do":"open","project":"studio","draft":"montaggio","frame":48}
```

La risposta contiene l’indirizzo locale. In alternativa a `draft` puoi passare `work`, `model` o `edit`. Con `{"do":"list","project":"studio"}` trovi i nomi delle bozze e le rispettive revisioni. Per leggere la sequenza usa questa richiesta.

```json
{"do":"read","project":"studio","name":"montaggio"}
```

Nei client compatibili con **MCP Apps** che pubblicano direttamente `monitor`, la lettura apre anche un pannello per escludere o riattivare le scene. Controlla la durata e conferma esplicitamente prima di salvare. Se il client limita le chiamate agli strumenti, il pannello permette di proporre le modifiche alla chat o copiarle. Il pannello integrato riguarda la selezione delle scene. Per oggetti, ascolto e proiezione usa l’indirizzo di `open`.

Per un ritocco dalla chat, su richiesta esplicita, chiama `monitor` con `do` uguale a `retouch`, il `project` e un oggetto `transform`. Copia in `transform.model` il campo `file` della selezione, mantieni `identity` e `part` e indica `scale` come fattore, ad esempio 1.1, e gli eventuali `dx`, `dy`, `dz`. Il risultato indica il percorso della nuova geometria. Se l’identità non coincide chiedi una nuova selezione.

### Revisioni e conflitti

`read` restituisce `project`, `name`, `revision` e `draft`. Ometti `revision` per leggere l’ultima versione o indica un intero positivo per consultarne una precedente.

- Per verificare passa a `monitor` i campi `do:"plan"`, `project`, `name` e l’oggetto `draft`. Ottieni `recipe` e `plan`. Nessun render o salvataggio della bozza.
- Per creare usa `do:"save"` con gli stessi campi e `revision:0`. Per aggiornare indica la revisione letta. Il server salva una nuova revisione solo se la base coincide ancora con l’ultima. Conserva le versioni nella cartella `.monitor` del progetto.
- Se un’altra chat ha già salvato, rileggi la bozza, confronta le scene per ID e riapplica solo le modifiche concordate. Sostituire il solo numero di revisione rischia di perdere il lavoro altrui.

### Esempio compatto senza scrittura

Con [vision_run](ai.md) leggi la bozza iniziale del planetario e controlla che la seconda scena sia `s2`. Sostituisci `studio` in entrambe le richieste e `R` con il riferimento della prima risposta. La seconda chiamata esclude quella scena in memoria e verifica la durata.

```json
{"tool":"monitor","args":{"do":"read","project":"studio","name":"montaggio"},"pick":["/revision","/draft/fixed","/draft/shots/1"]}
```

```json
{"tool":"monitor","args":{"do":"plan","project":"studio","name":"montaggio"},"edits":[{"path":"/draft","from":"R","at":"/draft"},{"path":"/draft/shots/1/off","value":true}],"path":"/plan/totalFrames"}
```

## Privacy e chiusura

Il server ascolta su `127.0.0.1`. Tieni privato l’indirizzo temporaneo. Chi lo possiede sullo stesso computer può accedere ai contenuti disponibili nella sessione, inclusi i mix locali consultabili. Camera e microfono sono disabilitati. Le richieste e risposte MCP passano al client scelto, che può inoltrarle a un modello remoto.

Chiudi le finestre e premi Ctrl+C nel terminale. Via MCP usa `{"do":"check"}` per lo stato e `{"do":"close"}` per chiudere tutte le sessioni Monitor dello stesso processo.
