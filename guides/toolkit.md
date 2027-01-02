# Strumenti locali per progettare e verificare

## Chiamare gli strumenti

Nel profilo compatto chiama `vision_run` con `tool` uguale a `guide` e `args` uguale a `{"topic":"toolkit-brief","section":"index"}`. Scegli un titolo dell’indice e usalo al posto di `index` per ricevere l’esempio completo. Per le altre aree sostituisci `brief` con il nome dell’area.

Chiama `vision_toolkit` con `{}` per elencare le aree, poi con `{"area":"camera"}` per ottenere un esempio. Ripassa l’esempio come input con la stessa area. Con la CLI usa `node visions.js toolkit richiesta.json`. Il toolkit calcola dati in memoria. I piani vanno esaminati prima di eseguirne i passaggi. Per un flusso ripetibile salva le richieste nel progetto e usa [solid_studio](solids.md) per generare le uscite.

## Le nove aree

| Area | Uso |
| --- | --- |
| [brief](toolkit-brief.md) | Dal soggetto al piano, con sorgenti, controlli e vincoli |
| [recipes](toolkit-recipes.md) | Parametri, varianti, migrazione e confronto delle ricette |
| [assembly](toolkit-assembly.md) | Istanze, gruppi, torniture, percorsi e ingombri |
| [camera](toolkit-camera.md) | Binari di ripresa, ottiche, fuoco e continuità |
| [lighting](toolkit-lighting.md) | Illuminazione da studio e prove di contrasto |
| [sync](toolkit-sync.md) | Campionamento dei segnali AV e legame con movimenti e luci |
| [budget](toolkit-budget.md) | Stime di memoria e tempi per lavori in particelle |
| [continuity](toolkit-continuity.md) | Analisi di griglie RGB per tagli, lampi e fermi |
| [revision](toolkit-revision.md) | Differenze tra manifesti e dipendenze da aggiornare |

## Limiti ed estensioni

L’interfaccia accetta input e risultati fino a 4 MiB ciascuno. Tieni piccole le prove nella chat e dividi le sequenze lunghe. Per estendere il sistema in un progetto prova prima i [template dichiarativi](solids-extensions.md). Per una nuova area del motore aggiungi un modulo puro in engine/toolkit, esporta info con description ed example e una funzione run(input), registrala nell’elenco esplicito, aggiungi test e guida. Esegui `node tests/run.js toolkit solids` e `node scripts/check-package.js`. Il motore non esegue script trovati negli archivi e non invia gli studi locali a un server.
