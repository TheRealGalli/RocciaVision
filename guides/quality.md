# Qualità delle sequenze a particelle

Usa `quality` sulla sequenza salvata da `particle_video` o `write`. Richiedi il profilo della regia originale. Un video già compilato può contenere tutti gli atti senza conservare il nome della regia.

~~~json
{"project":"studio","name":"montaggio","direction":"sigillo","target":"post"}
~~~

- `direction` accetta `cinema` come impostazione iniziale, `sigillo` per il trittico o `manual` per rispettare scelte come gli stacchi netti e le pose ferme.
- `target` accetta `generic` per lo studio libero. I riferimenti interni per Instagram sono `post` a 1080 × 1350 e `reel` a 1080 × 1920, entrambi a 30 fps. Il rapporto evidenzia anche l’assenza del mix nei due profili di consegna. Si tratta di scelte di studio.
- `measure` è disattivato di default. Con `true` Vision usa anche `check` sulla GPU locale e riporta gli avvisi dei fotogrammi campionati, compresi luce, immobilità e raccordo fotografico dove applicabili. Esegui una verifica per volta sui Mac con poca memoria.

## Interpretare il risultato

`pass` indica che i controlli richiesti non hanno trovato avvisi o errori. `review` indica un avviso da valutare. `fail` indica una violazione della struttura o dei vincoli Sigillo. Ogni voce di `issues` indica campo, motivo e intervento suggerito. I rapporti sono consultivi e lasciano il progetto intatto.

- `metrics.intro` cerca formule o velocità per camera, movimento del modello e luce negli atti che iniziano entro i primi sei secondi. Rileva anche i raccordi che iniziano entro la stessa finestra. Sono indizi di regia. Una formula può comunque produrre una posa ferma o attivarsi più tardi. Controlla il gesto e la leggibilità sul provino.
- Una permanenza del modello di almeno sei secondi senza gesto esplicito merita una verifica. I raccordi sotto sei fotogrammi sono segnalati. Fra due impostazioni angolari costanti della camera, controlla il salto se supera 45° e la variazione supera 120° al secondo di raccordo. Le traiettorie animate, la deformazione delle mani e le collisioni richiedono un’ispezione visiva.
- Gli attacchi di cassa sono contati in tempo video, sottraendo `music.start`, ignorando intensità nulle e l’estremo finale. `matched` indica i punti di sincronizzazione effettivamente agganciati tra i `cues` richiesti. Verifica gli accenti mancanti con `cue_sheet`. Una mappa da sola consente un provino muto.
- Sigillo richiede lettere, campionamento principale costante e passaggi continui. L’obiettivo è metà durata per gli ambienti entro un fotogramma. Il conteggio separa atti con e senza modello, anche nei mondi misti. Controlla a vista forma frattale, densità dei glifi e continuità dei campioni.

## Prima della consegna

Passa `reviewTimes` a `sheet.times` per vedere una selezione di massimo 24 istanti tra apertura, accenti, primi passaggi e ultimo fotogramma. Per ogni altra transizione usa `sheet` con `passage` uguale all’indice dell’atto entrante. Verifica il primo e ultimo fotogramma accanto alla copertina, poi guarda sei secondi con la base e la voce. Controlla infine il file codificato. Il rapporto si riferisce alla regia e, se richiesto, al campionamento locale. L’MP4 finale richiede una verifica separata.

Test locale senza rendering con `node tests/studio/test-quality.js`.
