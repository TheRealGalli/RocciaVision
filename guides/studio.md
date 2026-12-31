# Roccia Vision 0.4 · Studio 3D e VFX

Per ogni inquadratura parti dagli asset e dalla performance disponibili sul Mac. Cerca con `references`. Verifica sagoma, articolazioni, luce e punti di contatto prima di scegliere un servizio. La regia e la resa in glifi restano in [Cinema](cinema.md). Le lavorazioni musicali rimangono nel progetto musicale esistente.

## Scelta del percorso

| Lavoro | Prima scelta | Verifica |
|---|---|---|
| Foto, personaggio o modello già disponibile | `studio_plan` con `available:true`, poi `asset` | Mantieni il GLB originale. Una foto documenta una sola vista |
| Modello mancante | [Atlas](atlas.md) con `task:"model"` o `"character"` | Tripo H3.1, verifica parti, texture e ossa prima del movimento |
| Studio fotografico mancante | Atlas con `task:"photo"` o `"expression"` | Seedream 4.5, Edit con un riferimento autorizzato |
| Movimento reale del viso | `performance`, [face_curves](face-curves.md), [rig_pair](rig.md) | Misura la presa corretta. Verifica occhi, bocca e mappatura sinistra/destra |
| Passaggio tra pose | [rig_pair](rig.md) e `particle_video` | Verifica a metà gesto. Usa pose più vicine per rotazioni grandi |
| Impatto | [impact](impact.md) | Geometria radiale, onda, gravità e ritorno sull’accento |
| Simulazione o scena | Ambiente procedurale, Blender, [blender_shot](blender-shot.md) | Prima una posa locale, poi il confronto su una breve sequenza |
| Consegna | [quality](quality.md), `sheet`, `render`, [delivery](delivery.md) | Leggi il rapporto, verifica gli avvisi, confronta il master con inizio e fine |

`studio_plan` è locale. Restituisce una sequenza condizionata di operazioni per il client. `studio_probe` usa il programma Codex per verificare l’inventario MCP e, per Atlas, interroga solo il modello con `atlas_get_model_info`. All’esterno passa l’ID di catalogo. I nomi dei file e le istruzioni artistiche rimangono locali durante questa verifica. Il protocollo app-server è sperimentale. Se manca o cambia, usa direttamente il catalogo MCP del client. Confronta gli schemi reali con i campi del piano.

```sh
node visions.js plan character --input assets/posa.png
node visions.js probe character --input assets/posa.png
node visions.js plan performance
node visions.js plan impact
```

Per una generazione richiesta usa il server Atlas del client e il flusso di preventivo della [guida Atlas](atlas.md). La verifica del catalogo controlla nomi, campi esterni e disponibilità del modello. Il prezzo predefinito può cambiare con i parametri. Verifica la spesa completa prima dell’invio. Il piano non autorizza pagamenti né trasferimenti.

## Quando coinvolgere Higgsfield

Menzionalo nel progetto soltanto indicando quale capacità manca dopo la prova in locale e la verifica Atlas. Scegli un solo valore `gap`. Nessun passaggio automatico se una richiesta fallisce. Il profilo di questa versione esclude generazione di video, musica, pubblicazione e gestione dell’account.

| gap | Caso preciso | Rientro |
|---|---|---|
| `identity` | Coerenza di identità insufficiente tra fotografie, oppure personaggio Soul esistente | Una singola foto per il confronto e l’eventuale modellazione. Per i movimenti conserva la ripresa locale |
| `full-body-rig` | Rig del corpo mancante su bipede intero verificato con `fullBody:true` | GLB con scheletro da controllare. Escludi busti, mani isolate e volti. Le espressioni richiedono canali dedicati |
| `editable-scene` | Scena modificabile con più asset, fondale e camera da restituire allo studio | Conserva il .blend. Richiedi anche un GLB autonomo, verifica il sistema di coordinate e importa il GLB in Vision |
| `gpu-capacity` | Una prova documenta il limite di tempo o memoria per Cycles, compositing o simulazione | [Pacchetto](blender-shot.md), un fotogramma, poi la sequenza autorizzata. Confronta camera, scala e posa |

```sh
node visions.js plan expression --gap identity --prompt "Stessa luce, lieve tensione nella palpebra inferiore"
node visions.js plan rig --gap full-body-rig --fullBody --input assets/corpo.glb
node visions.js plan render --gap gpu-capacity --minutes 12 --creditsPerHour 90 --limitCredits 30
node visions.js probe scene --gap editable-scene
```

I valori nell’esempio di costo sono ipotetici. Il calcolo considera solo i minuti GPU. Il tetto guida la decisione e non arresta la macchina. Il client verifica prezzo e risorse complessive prima del noleggio, rilegge lo stato durante il lavoro, raccoglie i risultati, interrompe il noleggio anche in caso di errore e verifica che sia fermo. In Blender Studio salva in `/project`. Il percorso persistente delle macchine Compute è `/workspace`. Evita di inviare librerie di progetto, riprese o musica non necessarie. I kernel Metal rimangono sul Mac.

Il [connettore ufficiale](https://higgsfield.ai/mcp) richiede accesso al proprio account. Per Codex, `node mcp/session.js` apre una sessione con Vision locale e conserva i server già configurati. `node mcp/session.js --specialist` aggiunge alla sessione il profilo ristretto. Con `--list` controlli la configurazione senza aprire la chat. Solo al momento di collegare l’account in Codex, `node mcp/session.js --specialist --login` apre la procedura OAuth ufficiale. Il client gestisce la sessione. La configurazione globale rimane invariata. Un plugin collegato in ChatGPT e l’accesso OAuth del client Codex possono richiedere autenticazioni distinte. `notLoggedIn` indica che la verifica effettiva del profilo richiede accesso. Controlla la disponibilità degli strumenti nella sessione in uso.

Percorsi ufficiali per [modelli e rig](https://github.com/higgsfield-ai/cli/blob/main/MODELS.md), [GPU e persistenza](https://higgsfield.ai/blog/higgsfield-gpu-harness) e [Bridge Blender](https://higgsfield.ai/blog/higgsfield-blender-plugin). Il Bridge interattivo è opzionale. Il percorso locale di questa versione avvia Blender in background.

## Standard della produzione

1. Preserva l’asset approvato. Verifica contorni e posa in tre istanti, compreso il punto di massima piega. Una conversione generica conserva una posa. Solo `rig_pair` mantiene gli stessi indirizzi fra due pose campionate.
2. Nei primi sei secondi fai leggere il soggetto, un gesto, una variazione luminosa e il primo accento. Verifica su schermo piccolo. Alterna forma matematica e personaggio secondo la regia. Per Sigillo usa `direction:"sigillo"` e controlla che metà del tempo sia dedicata agli ambienti.
3. Per la consegna specifica `target:"post"` o `"reel"` alla radice di `particle_video`. Controlla `quality.reviewTimes` con `sheet`, poi `quality` con `measure:true`. Riesamina a vista i punti critici. Il profilo generico mantiene utilizzabili studi muti e progetti precedenti.
4. Controlla la consegna MP4 con `delivery`. Verifica separatamente mix e sincronismo. Tratta `review` come un invito a esaminare gli intervalli indicati. Un rapporto sui dati di regia da solo non certifica la qualità delle immagini.
5. Sul Mac con 8 GB procedi in sequenza. Controlla lo spazio prima delle cache. Una coppia di 32.768 punti richiede circa 3 MiB. Per sequenze lunghe considera anche spazio per i fotogrammi, il file temporaneo e il montaggio finale.

Per le verifiche di versione usa `npm run test:studio`, `npm test` e `npm run check:package`. La prova Cycles richiede Blender disponibile e `ROCCIA_TEST_BLENDER=1`. I test ordinari non richiedono account né crediti.
