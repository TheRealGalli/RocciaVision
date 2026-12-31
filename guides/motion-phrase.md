# Due accenti in una sola inquadratura

Usa `motion_phrase` per far rallentare un movimento sul primo accento e farlo ripartire sul secondo. Ad esempio, la camera può continuare ad avvicinarsi mentre la rotazione si arresta e la materia tiene una posa.

```json
{
  "duration": 6,
  "first": 2,
  "second": 3,
  "fps": 30,
  "axes": {
    "camera.turn": [-24, 32, -8],
    "camera.distance": [1780, 1580, 1560, 1700],
    "set.morph": [0, 0.5, 1]
  }
}
```

1. Scegli due eventi reali sulla [partitura](av-score.md). Indica le posizioni in secondi dall’inizio dell’inquadratura. Per eventi espressi in secondi di brano sottrai l’inizio dell’estratto e il tempo di ingresso dell’inquadratura. Vale `0 < first < second < duration`. La durata riguarda il singolo gesto, fino a 900 s. Usa gli stessi fotogrammi al secondo del video, da 12 a 60. Il valore predefinito è 30.
2. Scegli i valori in `axes`. Tre valori definiscono partenza, posa tenuta tra gli accenti e arrivo. Quattro definiscono partenza, posizione al primo accento, posizione al secondo e arrivo. Una piccola differenza tra le due posizioni centrali mantiene un moto residuo. Se cambia il verso, la velocità passa per zero.
3. Copia l’elenco `curves` restituito dentro lo shot di [particle_video](particles.md), con `direction:"manual"` nella ricetta. Imposta `camera:"locked"` ed `effect:"still"` come base neutra. L’esempio con `set.morph` richiede una sorgente e un bersaglio compatibili, indicati in `source` e `target`. Separa gli eventuali segnali aggiuntivi dai controlli che devono mantenere la posa.
4. In `vision_preview` guarda l’istante prima e quello dopo ciascun accento. Nell’esempio la rotazione arriva a 32° sul fotogramma locale 60, resta lì fino al 90 e torna verso −8°. Nel frattempo la distanza scende da 1580 a 1560. Se usi la profondità di campo, assegna a `camera.focus` una curva di fuoco esplicita per seguire il soggetto.

## Controlli e misure

- `camera` accetta `turn`, `tilt`, `roll`, `x`, `y`, `z`, `distance`, `lens` e `focus`. Le angolazioni sono in gradi continui. Per passare da 350° a 10° con un piccolo arco crescente indica 370° come destinazione.
- `set` agisce sul primo livello. Accetta `turn`, `tilt`, `roll`, `x`, `y`, `z`, `scale` e, sui modelli, `morph`, `scatter`, `ring`, `coil`, `wave` tra 0 e 1.
- `clock.firstFrame` e `clock.secondFrame` sono i fotogrammi locali più vicini, numerati da zero. Le chiavi conservano i tempi esatti. Il termine `duration` è il confine di uscita. Per vedere l’ultima posa piena lascia una coda prima del taglio.
- In `metrics` ogni asse riporta la tenuta centrale in `hold`, le quattro velocità con segno in `velocity` e i massimi assoluti di velocità dei tre intervalli in `peakSpeed`. Le unità sono quelle del controllo per secondo. I massimi sono calcolati sulla curva continua. In `warnings` controlla se manca un intervallo leggibile o se il moto centrale è troppo veloce per dare un effetto di rallentamento.
- Le curve PCHIP in tempo locale `t` raccordano posizione e velocità. L’accelerazione può cambiare bruscamente. Le misure descrivono i controlli prima della proiezione, delle transizioni e delle eventuali modulazioni aggiuntive. Il comando produce solo dati e non modifica il brano o la durata del film.

Esegui `node tests/shape/test-motion-phrase.js` per verificare il piano con il compilatore nativo e misurare la velocità da entrambi i lati di ciascuna chiave, senza rendering.

## Opzione per una posa sospesa

Aggiungi `"easing":"c2"` a `motion_phrase` per far arrivare l’accelerazione a zero da entrambi i lati di ogni chiave. Il valore predefinito resta `"pchip"`. La quintica limita le tangenti condivise per evitare di oltrepassare le pose. Il moto residuo può rallentare rispetto a PCHIP. Controlla `metrics` prima della ripresa. Nell’esempio la velocità di rotazione massima passa da 42 a 52,5 gradi al secondo. Se due accenti sono troppo vicini, allontanali o riduci la corsa.

Puoi anche indicare `easing:"c2"` su una singola curva di `particle_video`. La continuità vale nel parametro scelto, secondi locali con `time:"t"` o avanzamento con `time:"p"`. Rimappare l’avanzamento su un accento o sommare un segnale può modificare la continuità nel tempo reale. Il limite complessivo resta di 2.000 caratteri per formula compilata, modulazioni incluse. Se lo superi, semplifica le chiavi. Le versioni precedenti del compilatore non riconoscono questa opzione.

Per controllare un fermo sferico durante un gesto di rotazione o traslazione, passa il progresso normalizzato con le stesse chiavi temporali a [sweep_check](sweep-check.md). La prova include soste e inversioni. Una modulazione ulteriore del movimento richiede una verifica separata.
