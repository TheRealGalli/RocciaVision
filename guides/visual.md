# Roccia Vision · Visual

Server MCP locale per regia musicale, nuvole di punti, geometrie e disegno delle scene. I modelli conservano colore, normale e parte. Un punto può reagire alla musica mentre il modello e la camera seguono traiettorie indipendenti.

## Avvio

Richiede Node.js 20 o successivo, npm, FFmpeg e un dispositivo WebGPU compatibile per i rendering. Installa le dipendenze con `npm install` nella cartella estratta. Avvia `node mcp/visual.js` tramite un client MCP su stdio. Nel pacchetto dedicato funzionano anche `node mcp/server.js` e `npm run --silent mcp`. Per avviare il collaudo locale esegui `npm test` nella cartella estratta.

La cartella predefinita è `~/Roccia Visual/projects`. Per cambiarla imposta `VISIONS_HOME` nel client. Usa solo percorsi e registrazioni autorizzati. Per importare una partitura di Roccia Audio indica il percorso in `song`. I due motori restano installazioni indipendenti.

## Prima inquadratura

1. Crea un progetto con `project` e `{"name":"studio"}`. Per importare un modello locale usa `asset` con `project` e `path`. In alternativa crea un vinile con `particles` e `{"project":"studio","name":"disco","source":{"disc":true},"count":8192}`.
2. Interroga `particle_catalog` con `{"project":"studio","file":"assets/disco.rvp"}`. Identifica i gruppi da tenere rigidi. Cerca gli ambienti con `{"kind":"environment"}` e gli effetti con `{"kind":"effect"}`.
3. Apri la guida `strata`. Gli strati interno, superficie e scia usano gli stessi punti. Per sovrapporre una seconda geometria imposta `environment` o `layers`. Per testo e segni disegnati usa `lettering` e `pennino`. Per correggere un tratto usa `pennino_edit` e salva con un nome nuovo.
4. Questa ricetta di `particle_video` prova una sequenza muta. Per un video musicale usa `song` con un progetto locale oppure importa il file con `asset` e analizzalo con `music`. Inserisci `music.file` e `music.timing` effettivi al posto della mappa di prova.

```json
{"project":"studio","name":"prova","direction":"manual",
"video":{"size":[640,640],"fps":24,"duration":4,"music":{"timing":{"hits":{"kick":[0.5,1.5,2.5,3.5]}}}},
"shots":[{"source":"assets/disco.rvp","count":8192,"effect":"strata","camera":"orbit","motion":{"turn":[-30,55]},
"environment":"floor","set":{"firstPart":1,"lastPart":24,"waveTrack":0,"trailTrack":0},
"curves":[{"target":"set.release","keys":[[0,0],[0.44,0.65],[0.84,0],[1,0]]}]}]}
```

5. Verifica gli accenti con `cue_sheet`, poi apertura, picco e ritorno con `vision_bozza`, `sheet` e `quality`. Usa `render` con `as:"film"`, segui `job` e controlla il file con `delivery`. Per un fotogramma usa `as:"frame"` e `time`.
