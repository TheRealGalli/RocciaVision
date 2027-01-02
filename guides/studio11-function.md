# Vision 1.1 · Sequenze funzionali

Il modulo `engine/studio11/function.js` espone `run(input)` ed `example`. A ogni chiamata costruisce in memoria una sequenza di azioni e calcola stati e segnali al tempo richiesto. Lo stesso comportamento può essere riutilizzato su più scene collegando gli ID delle parti e i nomi dei segnali ai relativi controlli.

## Esempio · macchina a tamburo immaginaria

Si fissa il telaio, si monta il tamburo con il riparo aperto, si chiude il riparo e si porta il tamburo a regime prima di fermarlo. I valori di velocità, alzata e chiusura sono comandi normalizzati per una scena sintetica.

```js
import { example, run } from './engine/studio11/function.js'

const plan = run(example)
const stop = run({ ...example, time: 7 })
const earlier = run({ ...example, time: 2 })
```

La sequenza è `anchor → mount → close → spin → stop` e dura 7 secondi. A 5 secondi, tempo di `example`, l’azione `spin` è a metà. Il segnale `plan.signals.drum.speed` vale 0,5 e lo stato del tamburo resta `mounted` fino a 6 secondi. A 7 secondi `stop.states.drum` vale `stopped`. Tornando a 2 secondi, `earlier.signals.drum.lift` vale 0,5 e il riparo è aperto.

## Schema di ingresso

Un esempio JSON autonomo mostra come far dipendere l’avvio dalla chiusura di un riparo.

```json
{
  "parts": [
    {"id":"guard","states":["open","closed"],"initial":"open","signals":{"closure":0}},
    {"id":"drum","states":["idle","running"],"initial":"idle","signals":{"speed":0}}
  ],
  "actions": [
    {"id":"start","part":"drum","from":"idle","to":"running","duration":2,
     "after":["close"],"requires":{"guard":"closed"},"signals":{"speed":1},"easing":"smooth"},
    {"id":"close","part":"guard","from":"open","to":"closed","duration":1,"signals":{"closure":1}}
  ],
  "time":2
}
```

- `parts` contiene da 1 a 64 parti con `id` univoco, da 1 a 32 nomi distinti in `states` e uno di questi in `initial`. La mappa facoltativa `signals` dichiara fino a 8 canali numerici per parte e i loro valori iniziali.
- `actions` contiene da 1 a 128 azioni con `id` univoco, `part`, stato di partenza `from`, stato finale `to` e `duration` in secondi. Durata da 0,000001 a 86.400 secondi, in microsecondi interi. Per una pausa o una variazione del solo segnale, usare lo stesso stato nei due campi.
- `after` elenca fino a 16 ID distinti di azioni che devono essere terminate. `requires` associa fino a 16 ID di parti allo stato necessario all’avvio. Entrambi sono facoltativi. Se la parte interessata compare anche in `requires`, il suo stato deve coincidere con `from`.
- `signals` nell’azione indica i valori finali di canali già dichiarati sulla parte. Gli altri conservano il valore raggiunto. `easing` accetta `linear` (predefinito), `smooth` con curva 3u² − 2u³ oppure `step` con salto al termine.
- `time` è il tempo assoluto in secondi da 0 a 10⁹, predefinito 0. I tempi oltre la durata restituiscono l’ultimo stato. Per andare a ritroso inviare tempi decrescenti. Non occorre conservare le risposte intermedie.

## Ordine e uscita

Ogni azione si esegue una volta, in serie. Si prova per primo l’ID disponibile più piccolo in ordine ASCII. Se la scelta impedisce di terminare, il pianificatore torna alla decisione precedente. Un ciclo in `after`, riferimenti sconosciuti o una sequenza impossibile generano un errore. La ricerca si ferma dopo 4.096 prefissi non conclusi. Se si raggiunge il limite, aggiungere vincoli `after` per ridurre le alternative. Il raggiungimento del limite lascia aperta la possibilità di un ordine valido.

| Campo | Contenuto |
|---|---|
| `sequence`, `duration` | ID in ordine di esecuzione e durata totale in secondi |
| `timeline` | Per azione, `id`, `part`, `from`, `to`, estremi `start` ed `end` in secondi, `easing` e coppie `{from,to}` dei segnali modificati |
| `constraints` | Per azione, `id`, `after` e `requires` con lo stato di partenza incluso |
| `time`, `active`, `progress` | Tempo campionato, ID dell’azione attiva e frazione lineare trascorsa. A fine sequenza l’ID vale `null` e la frazione vale 1 |
| `states`, `signals` | Stato di ogni parte e mappa dei valori correnti per parte e canale |

Ogni intervallo include l’inizio ed esclude la fine. Lo stato cambia all’istante finale, quando l’azione successiva può iniziare. I tempi di confine sono sommati in microsecondi interi. L’interpolazione usa numeri in virgola mobile.

## Limiti

Solo dati JSON ordinari, con campi chiusi, fino a 20.000 valori, profondità 8 dalla radice, 64 chiavi per oggetto e 128 elementi per array. ID e nomi di stato o canale hanno da 1 a 48 caratteri ASCII, iniziano con una lettera e ammettono lettere, cifre, trattino e underscore. I nomi del prototipo di Object e `prototype` sono riservati. Tutti i numeri in ingresso devono essere finiti entro ±10⁹. Le unità dei canali sono definite da chi compone la scena.

Il modulo pianifica stati discreti e segnali. Non simula forze, collisioni, sovrapposizioni di azioni o sicurezza di macchinari reali. Nessun accesso a file, rete, dispositivi o codice dinamico.
