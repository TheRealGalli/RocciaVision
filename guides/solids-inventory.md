# Solidi · ritrovare una versione e rifare un’uscita

Apri un progetto già creato con [Solidi](solids.md). Chiedi a Claude «Mostrami tutte le scene di officina, da quali revisioni vengono i film e quali file mancano». Per la prima lettura basta una chiamata a `solid_studio`.

```json
{"op":"inventory","project":"officina"}
```

Con il profilo compatto usa `vision_run` con `tool` uguale a `solid_studio` e la richiesta in `args`. Da terminale salva la richiesta in un JSON e usa `node visions.js solid richiesta.json`. La lettura non crea file e non avvia esportazioni.

## Leggere il risultato

`counts` riassume scene, revisioni, ricevute valide e avvisi. In `scenes` trovi i nomi in ordine alfabetico. Ogni scena contiene due elenchi, dal numero più alto al più basso.

- `revisions` riporta il file della scena, il numero di revisione, le dimensioni, la durata in secondi, i fotogrammi al secondo, il numero di oggetti e l’impronta della scena normalizzata.
- `exports` riporta una voce per ricevuta con la sua posizione `receiptFile`, il tipo di uscita, la revisione sorgente, l’impronta registrata, il percorso del risultato e la richiesta `replay` quando verificabile. `available` indica se il file è presente, regolare e non vuoto. Vision non apre i contenuti del video, della foto o del modello.

Per esempio, una terza esportazione può usare la prima revisione della scena e produrre il secondo film. Per recuperare i dettagli usa il numero della ricevuta. Per aprire la scena usa il numero della revisione. Sostituisci i numeri e i nomi con quelli trovati.

```json
{"op":"receipt","project":"officina","name":"orbita","exportNumber":3}
```

```json
{"op":"read","project":"officina","name":"orbita","revision":1}
```

## Rifare una foto, un film o un modello

Con `missing_output` cerca la voce corrispondente per nome ed `exportNumber`. Se `replay` contiene una richiesta, passala per intero a `solid_studio` quando vuoi esportare di nuovo. Vision conserva il numero di revisione, le impostazioni visive e il processore usato quando registrato. Ripete la lavorazione secondo le regole di numerazione dell’archivio. I titoli vanno eventualmente assegnati con `label`. Cambi di motore, processore o codificatore possono modificare i pixel o il file prodotto.

Con `missing_revision`, `revision_mismatch` o `invalid_settings` la richiesta resta nulla. Verifica prima la sorgente e la ricevuta. La presenza di un’altra versione identica non autorizza a cambiarne il numero.

## Limiti e letture parziali

L’inventario riguarda le revisioni in `Solidi/<nome>/` e le ricevute in `exports/`. Un media senza ricevuta non viene associato per somiglianza del nome. Un file presente può essere stato sostituito dopo l’esportazione. L’impronta verifica la scena, non il contenuto del media.

Con `complete:false` controlla `alerts` prima di interpretare i conteggi. Un file illeggibile o collegato, un percorso non sicuro oppure una ricevuta corrotta possono rendere parziale il risultato. Una revisione illeggibile ha impronta nulla. Durante un salvataggio attendi la fine del lavoro e rileggi l’inventario.

La lettura si ferma con `scan_limit` oltre 128 cartelle di scena candidate, 512 documenti, 32 MiB complessivi di JSON o 16.384 voci di directory, incluse quelle estranee nelle cartelle visitate. Il limite per ciascun JSON è 8 MiB. Per verificare una versione specifica usa direttamente `read` o `receipt` con il numero esatto.
