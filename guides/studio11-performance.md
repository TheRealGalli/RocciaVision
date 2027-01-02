# Vision 1.1 · Performance

`engine/studio11/performance.js` espone `run(input)` ed `example`. Il calcolo è sincrono e lavora su dati JSON in memoria. Produce controlli numerici per una scena. Non legge file, genera audio o esegue render.

## Prima prova

Dalla radice del motore, in un modulo ESM, eseguire il codice seguente.

```js
import { run, example } from './engine/studio11/performance.js'
const { samples, time, values, units } = run(example)
console.log(samples.length, time, values, units)
```

L'esempio campiona due secondi a 24 fps. Il primo impulso inizia a 0,25 s e raggiunge il massimo a 0,30 s, tra i fotogrammi 7 e 8. La richiesta completa è riproducibile con questo JSON.

```json
{
  "duration": 2, "fps": 24, "time": 0.3,
  "cues": [0.25, [1.25, 0.5]],
  "mappings": [
    {"target":"rotation.y","amp":45,"attack":0.05,"decay":0.35,"shape":"smoothstep"},
    {"target":"scale","amp":0.15,"attack":0.05,"decay":0.25},
    {"target":"particles.intensity","amp":0.8,"attack":0.05,"decay":0.3},
    {"target":"light.0.power","base":2,"amp":8,"attack":0.05,"hold":0.05,"decay":0.1}
  ]
}
```

Si ottengono 48 campioni. A `time = 0.3` la rotazione Y vale 45°, la scala 1,15, l'intensità delle particelle 0,8 e la potenza della prima luce 10.

## Ingresso e sorgenti

Scegliere una sola sorgente. In entrambi i casi servono `mappings` e, facoltativamente, `time`, `fromFrame` e `frames`. I tempi sono espressi in secondi.

- **Cue locali.** Specificare `duration` tra 0,001 e 36.000 s e `fps` tra 1 e 240, anche frazionario, predefinito 30. Il totale dei fotogrammi è `Math.round(duration * fps)` e deve essere positivo. `cues` accetta una lista, associata a `tap`, oppure un oggetto di liste come `{"open":[0,0.5],"close":[[0.75,0.4]]}`. Ogni elemento è un secondo locale di livello 1 oppure una coppia `[secondo, livello]` con livello da 0 a 1.000.000. L'ordine è crescente con ripetizioni ammesse. Si accettano tempi da zero a durata inclusa. Un cue esattamente alla fine appartiene al taglio successivo e viene escluso prima dei ritardi. Una lista vuota mantiene il valore di riposo.
- **Mappa AV.** Passare `av: {version, score, verification, timing}` con gli oggetti già deserializzati della [partitura AV](av-score.md). La versione esplicita, per esempio `v7`, è distinta dalla revisione. L'orologio proviene da `score.clock`. Omettere `duration` e `fps` alla radice. Il lettore comune di [Sync](toolkit-sync.md) controlla esito senza anomalie, revisione, versione, riferimenti, orologio e impronte. Gli oggetti devono riprodurre le impronte originali con `JSON.stringify`. Un file con spaziatura differente può richiedere la conservazione dei byte originali a monte. Performance rifiuta la discrepanza. Il chiamante deve avere già ottenuto un riscontro fidato da `av_score.verify`. La verifica su disco della catena resta a monte.

Con gli oggetti AV già disponibili, si possono distinguere due origini temporali.

```js
const result = run({
  av: { version, score, verification, timing },
  time: 0, fromFrame: 0, frames: 1,
  mappings: [
    {target:'rotation.z',event:'apertura',amp:15,decay:0.4},
    {target:'light.1.power',hit:'flash',base:2,amp:5}
  ]
})
```

Questo esempio presuppone che `score.events` contenga l'ID `apertura` e che `timing.hits` abbia il canale `flash`. Un `event` usa il valore locale `at` della partitura con livello 1. Per un `hit` AV si sottrae `clock.start` una sola volta dal tempo assoluto. Gli impulsi esterni al taglio vengono scartati. I due selettori sono alternativi e, se omessi, si usa `hit: "tap"`. I segnali continui di `timing.signals` si campionano con Sync.

## Mappatura e unità

Ogni elemento di `mappings` richiede un `target` distinto. Le chiavi sono piatte. Il chiamante applica i valori al soggetto desiderato in coordinate XYZ con Y verso l'alto.

| Destinazione | Unità in uscita | Base predefinita | Intervallo finale |
| --- | --- | ---: | --- |
| `rotation.x`, `rotation.y`, `rotation.z` | `deg`, angolo in gradi | 0 | da −360.000 a 360.000 |
| `scale` | `factor`, scala uniforme | 1 | da 0,001 a 1.000 |
| `particles.intensity` | `normalized`, intensità relativa | 0 | da 0 a 1 |
| `light.0.power` fino a `light.31.power` | `scenePower`, potenza della scena | 0 | da 0 a 1.000.000 |

`base` deve essere nell'intervallo finale. `amp` è la variazione per unità di inviluppo, tra −1.000.000 e 1.000.000, predefinita 1. I valori vengono limitati dopo il calcolo di `base + amp × inviluppo`. La potenza è un controllo del motore senza conversione fotometrica.

- `delay` anticipa o ritarda l'impulso tra −3.600 e 3.600 s, predefinito 0. Un anticipo conserva la fase già trascorsa al tempo zero.
- `attack` e `hold` vanno da 0 a 3.600 s, predefiniti 0. L'attacco nullo porta subito al picco. `decay` scende a zero tra 1 ns e 3.600 s, predefinito 0,2 s.
- `shape` accetta `linear` o `smoothstep`, con curva cubica `u²(3−2u)`. `combine` accetta `max` o `sum` per impulsi sovrapposti. I primi valori sono quelli predefiniti. Gli inviluppi usano tempi arrotondati al nanosecondo.

## Risultato e limiti

`run` restituisce `{schema,source,clock,units,time,values,samples}`. Lo schema è `roccia.performance/1`. `source.kind` vale `cues` oppure `av`. Nel secondo caso sono presenti anche nome, versione, revisione, impronte e indicatore `synthetic`. `clock` contiene inizio assoluto, durata, fps e numero totale di fotogrammi. Ciascun elemento di `samples` contiene `{frame,time,values}`, con indice da zero e secondi locali `frame / fps`. Il campo principale `values` è calcolato direttamente a `time` tra zero incluso e durata esclusa, anche fuori pagina. Il tempo predefinito è zero.

- `fromFrame` è il primo indice intero, predefinito 0. `frames` è la lunghezza della pagina, predefinita fino alla fine. Usare pagine di massimo 4.096 fotogrammi con 1–32 mappature e al massimo 65.536 valori campionati per pagina.
- Massimo 128 canali con nomi validi per Sync, 50.000 impulsi totali, 50.000 eventi di partitura e 1.048.576 visite a impulsi attivi per richiesta. Per sovrapposizioni eccessive ridurre la pagina o il numero di impulsi.
- Solo JSON finito con profondità massima 20 e fino a 300.000 nodi. I limiti del lettore AV sono 2.000.000 byte per la revisione e 4.000.000 per la mappa. Campi sconosciuti della richiesta, selettori mancanti, valori fuori intervallo o dati incoerenti producono un errore con prefisso `performance:`.

Eseguire la prova locale con `/opt/homebrew/bin/node tests/studio11/test-performance.js`.
