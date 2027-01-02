# Vision 1.0 · dal progetto al film

Lavora con un solo server locale, `node mcp/server.js`. [vision_toolkit](toolkit.md) è uno strumento dello stesso server. Chiamalo senza argomenti per scoprire le nove aree. Pianifica e calcola, mentre [solid_studio](solids.md) salva e produce. Nel profilo compatto usa `vision_run` con `tool` e `args`.

## Prima prova

Chiedi «Crea un progetto di prova, mostrami l’orbita e controlla la camera. Salva la scena. Prepara la foto e il film senza avviare il film». Usa `project` con un nome libero, qui `studio01`. Poi esegui le seguenti chiamate a `solid_studio` una alla volta.

```json
{"op":"save","project":"studio01","name":"orbita","example":"orbit"}
```

Per le chiamate successive usa il numero restituito da save.

```json
{"op":"preview","project":"studio01","name":"orbita","revision":1,"seconds":0.5}
```

```json
{"op":"preflight","project":"studio01","name":"orbita","revision":1,"seconds":0.5,"cacheMiB":64}
```

Controlla [fotocamera, avvisi e costi](solids-preflight.md). Per una revisione salvata, `next` contiene le richieste complete per le uscite senza blocchi. Scegli `next.photo` per la foto o `next.film` per il film. La cache proposta tiene conto dello spazio libero. La memoria è stimata e il driver GPU si verifica al render. Controlla prima un dettaglio 1:1. Usa `job` con l’ID restituito da un’esportazione MCP. Evita esportazioni pesanti simultanee.

## Riprendere un lavoro

```json
{"op":"inventory","project":"studio01"}
```

[L’inventario](solids-inventory.md) legge le revisioni dei solidi e le ricevute. Controlla reperibilità e impronte registrate. Per confermare la qualità apri anche l’uscita. Con `edit.revision` e `edit.set` modifica solo i campi necessari e salva una nuova revisione. Per rifare un’uscita usa la richiesta replay verificata. Per riusare i parametri in un altro progetto crea un [template](solids-extensions.md) e usa la [libreria locale](solids-library.md). Mantieni separati materiali privati e pacchetti. Per passare tra due distribuzioni vedi [aggiornamento e ripristino](solids-update.md).

## Scegliere il percorso

- **Gioielli e prodotto**. Per volumi chiusi e separati usa materiali con transmission fra 0 e 1, metalness 0, ior fra 1 e 3 e absorption RGB non negativa. Prova prima un ritaglio. Il vetro liscio usa CPU, rifrazione, riflessione e assorbimento. I raggi hanno limiti di profondità e di numero. Evita intersezioni fra vetri. Mancano dispersione, caustiche e illuminazione globale completa.
- **Particelle**. Per aggiungere pochi dettagli tridimensionali a una superficie usa [layer](solids-particle-layer.md) su una nuova sorgente. I punti diventano sfere, entro 512 solidi totali. Per nuvole dense esporta il modello RVP, consulta particle_catalog e usa [particle_video](particles.md).
- **Sincronizzazione**. Per guidare il movimento usa [build.sync](solids-build.md) e una mappa verificata. Il film di solidi viene prodotto muto. Per aggiungere una traccia già disponibile nel progetto usa [soundtrack](solids-soundtrack.md) con FFmpeg e ffprobe compatibili. Il nuovo MP4 conserva il flusso video. Verifica durata e sincronismo. Conserva gli originali.
