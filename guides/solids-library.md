# Libreria personale dei solidi

«Metti l’anello di atelier nella mia libreria locale. Riprendilo in catalogo e prova una finitura blu.» La libreria conserva una copia della scena parametrica per gli altri progetti che usano la stessa cartella Vision. Le copie restano indipendenti. Nessuna chiamata di rete, sincronizzazione o esecuzione di codice.

## Conserva un template

Parti dal template `anello` del progetto `atelier` nella guida [Estensioni locali](solids-extensions.md). Prima di condividerlo controlla che la scena, i titoli e le descrizioni siano adatti al riuso. Invia ogni richiesta separatamente a `solid_studio`. Con la CLI salva ogni richiesta come JSON e usa `node visions.js solid richiesta.json`.

```json
{"op":"library","action":"share","project":"atelier","extension":"anello"}
```

Per vedere gli ID, i titoli e il numero di parametri disponibili usa l’elenco. Un elemento con `error` richiede un controllo del JSON prima dell’importazione.

```json
{"op":"library","action":"list"}
```

## Riparti in un altro progetto

Usa un progetto esistente. Per crearne uno vuoto invia `{"name":"catalogo"}` allo strumento `project`. Importa il template e leggi i parametri nella copia del progetto.

```json
{"op":"library","action":"import","project":"catalogo","extension":"anello"}
```

```json
{"op":"extensions","project":"catalogo","extension":"anello"}
```

Controlla la variante prima di chiedere un’anteprima. Per vederla sostituisci `validate` con `preview`. Per conservarla usa `save` e aggiungi `"name":"blu"` alla stessa richiesta.

```json
{"op":"validate","project":"catalogo","extension":"anello","params":{"tinta":"#144a60"}}
```

## Dove restano i dati

Il percorso della libreria è `.vision-library/extensions/` nella radice dei progetti (`VISIONS_HOME`). Nel progetto la copia appare in `extensions/`. Viene copiato soltanto il JSON `roccia.solids.extension/1`, con i valori iniziali e i parametri. Le foto, i film e le revisioni restano nel progetto di origine.

Ogni copia mantiene il proprio ID, comprese le maiuscole. Se esiste già a destinazione, verifica la copia presente oppure crea un template con un nuovo ID nel progetto di origine. Ogni catalogo ammette 64 definizioni e 4 MiB complessivi, con un limite di 512 KiB per definizione e per scena espansa. Usa file regolari senza collegamenti.
