# Vision 1.1 · Riutilizzare una scelta creativa

Parti dal brief. Identifica cosa resta costante e cosa deve poter cambiare. Costruisci una forma, prova il materiale o anima un singolo gesto. Gli esempi sono punti di partenza modificabili. Se serve un effetto personale, scegli tu profilo, tempi, colori e comportamento.

Il server `vision_studio` archivia ricette numeriche nel progetto selezionato, in `Studio11Recipes`. Una ricetta è un frammento di parametri con unità e dipendenze dichiarate. Ogni salvataggio aggiunge una revisione immutabile. Per riusarla serve un riferimento esplicito a progetto, nome e revisione. Entrambi i progetti devono già esistere.

## Esempio di effetto personale

```json
{"op":"saveRecipe","project":"studio-a","name":"Filo","input":{"kind":"strands","params":{"points":[[0,0,0],[0.5,1,0],[1,0.5,0]],"start":0.1,"duration":0.8,"color":"#1155aa","pulse":0.15,"bundles":1,"strands":2,"samples":12}}}
```

```json
{"op":"recipes","project":"studio-a"}
```

```json
{"op":"readRecipe","recipe":{"project":"studio-a","name":"Filo","revision":1}}
```

Quando hai scelto una variante, salva solo il risultato parametrico nel nuovo progetto. Gli override sostituiscono interi campi al primo livello. Per modificare una sola chiave di `ambient` o un punto della traiettoria, rileggi prima tutti i valori di quel campo.

```json
{"op":"saveRecipe","project":"studio-b","name":"Filo","recipe":{"project":"studio-a","name":"Filo","revision":1,"overrides":{"pulse":0.9}}}
```

Collega l'effetto alla tua scena con `bindings`. Qui si usa un esempio tecnico. Le coordinate del filo sono relative al mondo, quindi controlla l'allineamento nella nuova scena.

```json
{"op":"preview","example":"press","bindings":[{"project":"studio-b","name":"Filo","revision":1}],"settings":{"time":0.6,"width":480,"height":360}}
```

Usa gli stessi `bindings` con `op: "save"`, `project` e `name`, senza `settings`. Per una scena di partenza già salvata specifica anche la sua `revision`. La nuova revisione contiene i parametri risolti. Cambiare o rimuovere in seguito la ricetta non aggiorna le revisioni precedenti. Esegui `preflight` sulla nuova revisione prima di esportare.

## Cosa passa da un progetto all'altro

| kind | Parametri | Applicazione |
|---|---|---|
| `geometry` | `box`, `ring`, `cylinder`, `sphere` o `sweep`, misure in metri | `target` è la chiave di una geometria esistente. Tutte le sue istanze ricevono la variante |
| `material` | Colore esadecimale, metallicità, rugosità, emissione e spazzolatura | `target` è il materiale opaco da sostituire |
| `light` | Posizione, colore e potenza relativa | Aggiunge una luce alla scena |
| `motion` | `start`, `end` in secondi, `offset` in metri, `spin` in gradi | `target` è l'ID di un'istanza esplicita, senza trasferire lo scheletro |
| `camera` | `track` con posizioni, obiettivi, tempi e angoli | Sostituisce la traiettoria. Verifica ingombri, durata e inquadratura |
| `strands` | Percorso in metri, tempo in secondi, rotazioni in giri, frequenza in Hz | Aggiunge filamenti luminosi indipendenti |
| `environment` | `environment` e `ambient` numerico con le unità fornite da `particle_catalog` | Leggi con `readRecipe` e inserisci `params` nella ripresa `particle_video`. Questo percorso usa il motore particellare |

Per esempio, per una bruma usa `{"kind":"environment","params":{"environment":"fog","ambient":{"density":1.6}}}`. Adatta l'altezza alla scena. Per altre varianti verifica prima i controlli disponibili con `particle_catalog` e `controls`. Conserva un eventuale seed solo se il generatore lo accetta effettivamente. I filamenti Studio sono deterministici a parità di parametri e tempo.

Le ricette sono limitate a 64 KiB di parametri e 16 collegamenti per richiesta. Sono esclusi percorsi di file, mesh esplicite, immagini, film, RVP, codice, ricerche, identificatori di persone e mappe AV. Se una scena usa questi materiali, mantienili nel progetto e ricollegali solo quando autorizzato. Esamina i valori numerici prima di riusarli. Possono descrivere forme o traiettorie riservate. `imports` continua a operare sui gruppi dello stesso progetto. Le ricette portabili non trasferiscono montaggi interi o rig complessi.

Nel repository `node tests/studio11/test-portable.js` verifica le sette famiglie su due cartelle temporanee, controlla il cambio di pulsazione, il riuso e il rifiuto di riferimenti non ammessi.
