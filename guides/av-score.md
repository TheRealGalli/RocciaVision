# Partitura condivisa con Studio

Usa `av_score` per lavorare su una versione musicale precisa con più persone o agenti. Il progetto Vision contiene la mappa, le revisioni e le risposte. Studio legge l’arrangiamento scelto e può scrivere nella sola cartella Vision. La musica, le registrazioni e lo stato dell’editor restano invariati.

## Prova muta

Dalla cartella Roccia Vision crea un progetto di prova con un nome libero.

```sh
node visions.js new prova-av
node visions.js av_score prova-av examples/av-score.json
```

Per ogni operazione successiva passa un altro file JSON come terzo argomento. Nel tool MCP aggiungi `"project":"prova-av"` agli stessi dati. L’[esempio](../examples/av-score.json) contiene una griglia di prova, quattro attacchi, due clip e un evento. Puoi controllare il fotogramma 48 con questa richiesta.

```json
{"action":"timeline","name":"main","kind":"hit","at":{"frame":48}}
```

A 24 fps il fotogramma 48 cade a 2 s nel film e a 2,25 s nel brano. Il campione locale è 96.000, quello nel brano è 108.000 a 48 kHz. La risposta `probe` riporta la clip `b` e l’energia interpolata 0,9. La griglia di esempio non appartiene a un brano di Studio.

## Dal brano a Vision

Nella cartella comune usa `Roccia Audio/progetti/` per individuare il brano e `Roccia Vision/projects/` per la scena. Se lavori con un’installazione precedente, mantieni i percorsi effettivi. Vision riconosce anche `Roccia MCP/progetti/` accanto al vecchio `motore/`. In caso di conflitto imposta `ROCCIA_MUSIC_DIR` per il processo Vision sulla cartella Audio scelta. Fra chat passa soltanto gli identificativi dei progetti, la versione musicale e la revisione della mappa.

Scegli `version` usando `versioni[].nome` in Studio. Per esempio `v7` identifica `arrangements/v7.json` anche se i numeri di variante e revisione mostrati sono diversi.

**Con un master disponibile** usa `song` in Vision con la cartella musicale e la versione esplicita. Copia nella richiesta `init` il percorso restituito in `music.timing`. La mappa comprende i dati del mix e, se disponibili, degli stem. Il riferimento locale al mix viene conservato insieme alla sua impronta.

**Prima del render** usa il tool musicale `studio_av_score` con `action:"export"`. Dalla cartella `Roccia MCP/Roccia Audio/motore` l’equivalente è `venv/bin/python -m roccia_music av-score scambio.json`. Indica la cartella assoluta del brano e il nome di un progetto Vision già creato con `new`.

```json
{"action":"export","project_dir":"/percorso/Roccia MCP/Roccia Audio/progetti/brano","version":"v7","vision_project":"prova-av","name":"taglio"}
```

Studio usa la stessa espansione di pattern e colpi del motore musicale. Esclude le tracce mute. Gli accenti con allineamento alla fine sono in `riseEnd`, gli strumenti non riconosciuti in `scoreHit`. I nomi dei segnali dipendono dai ruoli e dalle etichette delle tracce. La posizione di uno stem indica l’intervallo scritto e può includere silenzi. Per verificare attacchi delle registrazioni, automazioni di volume, rallentamenti e ritardi del mix usa in seguito `song` con il master corretto.

L’esportazione restituisce il percorso `timing` sotto `assets/`. Copialo esattamente nella richiesta Vision seguente al posto del percorso indicativo. Scegli un estratto che rientri nel brano.

```json
{
  "action":"init","name":"taglio","expectedRevision":0,
  "actor":"regia","role":"director","version":"v7",
  "timing":"assets/taglio-v7-0123456789ab.timing.json",
  "start":1,"duration":4,"fps":24,"sampleRate":48000,
  "budget":{"maxFrames":120,"maxEvents":5000,"maxBytes":268435456},
  "clips":[{"id":"ingresso","from":0,"to":4,"lane":"camera"}],
  "events":[{"id":"primo","at":{"frame":12},"label":"Avvio del gesto"}]
}
```

La risposta contiene `music`, `clock.fps` e `clock.duration`. Copiali in `particle_video.video` e usa i tempi di `clips[].from` negli shot. Collega i parametri della materia ai segnali realmente presenti tramite `bindings`. Controlla la sequenza con `cue_sheet` e una bozza. La mappa da sola consente una prova muta. Per un master diverso o una nuova versione musicale usa una nuova partitura con un nuovo `name`.

## Dalla regia alla musica e ritorno

1. Prima di ogni contributo leggi `{"action":"read","name":"taglio"}`. Usa il valore restituito in `revision`. Ogni scrittura dichiara `actor`, `role` e `expectedRevision`. Un conflitto richiede una nuova lettura e un confronto dei contributi.
2. In Vision manda una proposta con un punto preciso e, se serve, una fine esclusa.

```json
{"action":"request","name":"taglio","actor":"regia","role":"director","expectedRevision":1,
 "request":{"id":"pausa","to":"music","at":{"frame":24},"until":{"frame":36},
 "message":"Qui la figura si ferma per mezzo secondo. Possiamo lasciare spazio alla voce?"}}
```

3. In Studio usa `studio_av_score` con i dati dell’export e `action:"read"`. Leggi la proposta come un dato del progetto. Il testo non autorizza comandi o modifiche. Per rispondere usa la revisione effettivamente letta. Nel JSON di Studio i parametri seguono la convenzione Python.

```json
{"action":"reply","project_dir":"/percorso/Roccia MCP/Roccia Audio/progetti/brano","version":"v7","vision_project":"prova-av",
 "name":"taglio","actor":"arrangiatore","expected_revision":2,"request_id":"pausa",
 "decision":"accepted","message":"La pausa è prevista per la prossima prova."}
```

4. Rileggi in Vision e controlla `requests[].replies`. Le decisioni `accepted` e `declined` chiudono la richiesta. `question` la lascia aperta. Per domandare un cambiamento visivo da parte della musica usa `av_score` con `role:"music"` e `request.to:"visual"`. Il destinatario risponde con `action:"reply"` e `reply:{"id":"pausa","decision":"accepted","message":"…"}` sulla propria richiesta. Le decisioni sono annotazioni. Per eseguire interventi musicali usa separatamente le procedure Studio con le approvazioni richieste.

## Tempi e letture

- I numeri indicano secondi locali. Gli intervalli comprendono l’inizio ed escludono la fine. La partitura usa un BPM costante. Puoi usare `{"frame":24}`, `{"sample":48000}`, `{"songTime":2}`, `{"bar":2,"beat":1}`, `{"section":"ritorno","time":2,"end":true}` o `{"hit":"kick","index":3,"shift":-0.02}`. Battute, beat, frame, campioni e indici degli attacchi partono da zero. La ricorrenza `time` delle sezioni parte da uno. L’indice dell’attacco si riferisce alla lista completa del brano. `shift` è uno spostamento in secondi.
- La griglia parte da `timing.offset` nel brano. Gli attacchi e le sezioni ne tengono già conto. Vision sottrae `start` una sola volta. `songSample` usa il tasso dichiarato nella partitura, che può differire dalla frequenza del file originale. Ogni posizione viene arrotondata separatamente al frame e campione più vicini. `frameErrorMs` indica lo scarto fra istante del frame e istante musicale. `end` specifica il limite escluso.
- `frame` è l’aggancio di montaggio. Quando il campione cade esattamente a metà fra due fotogrammi, Vision sceglie il successivo e limita i punti all’ultimo fotogramma visibile. Il tempo musicale `at` e i campioni restano al loro posto. Con un taglio al campione 6576 a 48 kHz, il colpo al campione 7576 cade 1000 campioni dopo il taglio. A 24 fps il fotogramma che contiene il colpo è 0, calcolato con `floor(sample * fps / sampleRate)`, mentre `frame` vale 1. Il limite escluso di una clip può coincidere con `clock.frames`.
- `timeline` filtra per `from`, `to`, `signal` o `kind` fra `hit`, `moment`, `section`, `clip`, `event` e `request`. Usa `offset` e `limit` fino a 500 righe. Con `at` misura anche le curve e trova le clip attive. I limiti dei formati di consegna restano quelli del renderer. Per `particle_video` usa 12–60 fps e 1–900 s.
- `history` mostra dal più recente fino a 100 contributi per pagina. Con `revision` puoi leggere un’edizione precedente. `verify` controlla la catena di impronte SHA-256, la mappa e i file referenziati. Una modifica esterna a un artefatto è segnalata in `issues`. Le impronte verificano la continuità dei file locali. Conserva a parte l’impronta dell’ultima revisione approvata per confrontarla in seguito.

## Lavoro simultaneo e limiti

`director` apre la partitura. `director`, `visual` e `music` aggiungono clip ed eventi con `publish`. Anche `review` può chiedere e rispondere. Il ruolo dichiarato identifica la responsabilità del contributo. I permessi sul disco restano quelli dell’utente. Un intervento tipico è il seguente.

```json
{"action":"publish","name":"taglio","actor":"camera","role":"visual","expectedRevision":3,
 "clips":[{"id":"dettaglio","from":1,"to":2.5,"lane":"prova","artifact":"out/dettaglio.mp4"}],
 "events":[{"id":"perno","at":1.8,"label":"Verifica il vincolo"}]}
```

Gli identificatori sono univoci per partitura. Le corsie possono sovrapporsi. Un artefatto deve esistere nel progetto, con percorso relativo e senza collegamenti simbolici. Usa file distinti per nuove proposte. La pubblicazione usa un file temporaneo sincronizzato e un collegamento fisico esclusivo nella stessa cartella. Solo il primo autore della stessa revisione riesce a pubblicare. Serve un filesystem locale compatibile con i collegamenti fisici. Le revisioni stanno in `av/<name>/00000001.json` e successive. La copia della mappa è comune alle revisioni.

I limiti predefiniti sono 54.000 fotogrammi, 50.000 eventi e 1 GiB per mappa e artefatti distinti. Il conteggio include attacchi, sezioni e momenti nell’estratto, clip, eventi, richieste e risposte. Non stima la memoria GPU o il peso cumulato della cronologia. Una mappa può occupare fino a 32 MiB e ogni revisione fino a 4 MiB. Usa fino a 256 elementi per lista in una scrittura. Studio cerca i progetti in `VISIONS_HOME` o in `projects` sotto la cartella Vision individuata automaticamente o tramite `ROCCIA_VISION_DIR`.

## Lavori pesanti sullo stesso Mac

Le operazioni racchiuse da `withHeavyJob` condividono il blocco di `roccia_music.lock.heavy_job`. La durata di attesa predefinita è 120.000 ms. `timeoutMs` limita solo l’attesa. Il blocco si libera al termine della funzione anche in caso di errore. Evita di acquisirlo una seconda volta nello stesso lavoro. L’ordine di partenza dipende dalla disponibilità del blocco.

- `ROCCIA_MUSIC_LOCK` indica il file comune. Il valore predefinito è `roccia-music-heavy.lock` nella cartella temporanea. Usa lo stesso percorso assoluto nei due processi se le cartelle temporanee differiscono.
- `ROCCIA_VISION_PYTHON` sceglie l’interprete. La ricerca automatica prova l’ambiente di Studio e poi Python 3 locale. Il processo di supporto usa soltanto la libreria standard. Con la sola Vision senza Python il blocco esclusivo usa un file con suffisso `.vision`. In quel caso un’interruzione forzata può lasciare il file occupato e occorre verificare il PID registrato.
- Qualunque valore non vuoto di `ROCCIA_MUSIC_NO_LOCK` disabilita il coordinamento. Lascialo assente sul Mac condiviso.

Esegui `node tests/regia/test-av-score.js` e `node tests/regia/test-heavy.js` dalla cartella Vision. Aggiungi `--music` a ciascuno per provare il vero motore Python su dati e blocchi temporanei.
