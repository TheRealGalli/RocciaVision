# Studio di una ripresa dalle osservazioni

Usa `study` per ordinare gli appunti su una ripresa prima di costruire la scena. L’analisi usa esclusivamente il testo e i tempi che fornisci. Il modulo non apre video, non legge cartelle e non verifica le fonti. `direct` può aiutarti a scegliere il percorso creativo a partire dal brief.

## Esempio locale

```js
import {run, example} from './engine/studio11/study.js'
const study = run(example)
console.log(study.subjects, study.phases, study.missing)
```

Nell’esempio la leva è descritta a 0 e 1 secondo. Puoi provare lo stesso modello in entrambe le pose. A 1 secondo la compressione della molla resta un’ipotesi. Prima di animarla, verifica la posizione dell’attacco. Il ritorno a 2 secondi è una proposta e il finale resta da documentare.

## Come preparare gli appunti

```json
{
  "brief": "Confronta il profilo del gioiello durante la rotazione.",
  "duration": 1,
  "fps": 24,
  "maxGap": 0.5,
  "observations": [
    {"time": 0, "phase": "Apertura", "subject": "anello", "shape": "fascia smussata", "material": "metallo satinato", "motion": "fermo", "camera": "frontale", "basis": "observed", "source": "nota A"},
    {"time": 1, "subject": "anello", "motion": "ruota verso sinistra", "camera": "frontale", "basis": "observed", "source": "nota B"},
    {"time": 1, "subject": "pietra", "motion": "segue la fascia", "dependsOn": ["anello"], "basis": "inferred", "confidence": 0.6, "source": "nota B"}
  ]
}
```

Il piano segnala la distanza tra le due osservazioni. Aggiungi un appunto a 0,5 secondi per chiarire il passaggio. Tieni la camera fissa nel primo provino. Verifica la traiettoria della fascia prima di vincolare la pietra.

- `brief` richiede un testo fino a 2.048 caratteri. `observations` accetta da 0 a 256 note. Un elenco vuoto segnala che manca il riferimento.
- Ogni nota richiede `time` in secondi, da 0 a 36.000, e `subject`, un ID stabile fino a 64 caratteri. Inizia con una lettera ASCII, poi usa lettere ASCII, cifre, trattini e trattini bassi. I nomi riservati ai prototipi sono esclusi.
- Se specifichi `duration` tra 0,001 e 36.000 secondi, l’ultimo istante ammesso è la durata stessa. `fps` da 1 a 240 aggiunge la posizione temporale espressa in fotogrammi. La posizione può essere frazionaria. A 24 fps il limite di chiusura di un secondo è 24, dopo il fotogramma 23.
- `phase` è un titolo facoltativo di 80 caratteri. Descrivi ciò che serve con `shape`, `material`, `motion`, `camera`, `lighting`, `effect` e `source`, fino a 240 caratteri per voce. Valgono 64.000 caratteri in tutto per questi testi e i titoli, misurati in unità UTF-16. Usa `source` come riferimento agli appunti originali.
- Distingui `basis` tra `observed` per un’osservazione dichiarata, `inferred` per un’ipotesi e `proposed` per una scelta creativa. Il valore predefinito `unspecified` chiede chiarimento. `confidence` da 0 a 1 è la tua valutazione facoltativa. Sotto 0,8 compare un avviso. Il grado di fiducia non cambia la provenienza.
- `dependsOn` indica fino a otto ID distinti da verificare prima del soggetto nella stessa fase. Non inserire l’ID del soggetto stesso. `maxGap` da 0,001 a 36.000 secondi imposta il massimo intervallo desiderato tra istanti osservati nell’intera ripresa.

## Come leggere il piano

`evidence` conserva le note ordinate per tempo. Tutti gli indici rimandano alla posizione originale da zero. `phases` raggruppa tempi identici senza arrotondare e conserva titoli diversi. `order` ordina le dipendenze dichiarate, comprese quelle ipotetiche. `blocked` raccoglie i soggetti che dipendono da riferimenti mancanti o da un ciclo. Una dipendenza vale solo all’istante specificato.

`subjects` segnala le ricorrenze a tempi distinti. `reuseCandidate` richiede almeno due istanti marcati `observed`. Verifica scala e silhouette prima di riutilizzare una parte. `changedDescriptions` confronta il testo presente e univoco a due istanti osservati consecutivi del soggetto. Descrizioni diverse possono indicare anche parole diverse per la stessa cosa.

`missing` raccoglie le fonti assenti, i dettagli da documentare, la carenza di almeno due campioni di movimento e gli intervalli da controllare. `uncertainty` segnala ipotesi, proposte, disaccordi e vincoli ciclici. `routes` suggerisce controlli nei moduli di Studio usando i campi compilati. Ogni suggerimento riporta gli indici delle note da consultare prima di procedere. Lo studio non crea asset o animazioni.

Prova rapida con `node tests/studio11/test-study.js`.
