# Costruire una scena dalla durata del brano

Se passi `sync` a `build` senza impostare `base.duration`, la scena eredita la durata in secondi dell’estratto AV verificato. Il tempo iniziale all’interno del brano e l’ultimo campione richiesto non cambiano la durata. Senza `sync` o durata esplicita vale il valore ordinario della scena, due secondi.

## Usa la mappa AV del progetto

In `solid_studio` puoi collegare una revisione verificata senza incollare la partitura e la mappa dei tempi nella chat. Per prima cosa chiama `av_score` con `action` uguale a `verify`, lo stesso `project`, il `name` della partitura e una `revision` precisa. Controlla che `ok` sia vero, `issues` vuoto e `version` quella concordata. Ferma il lavoro se la verifica fallisce.

Esempio per una partitura con un segnale `travel` in un estratto di un secondo. In `verification` inserisci l’intero risultato della verifica. Per modificare la richiesta in seguito mantieni lo stesso numero di revisione AV e la stessa impronta.

```js
const sync = {
  local: true, version: 'v7', verification,
  bindings: [{target:'object.pin.center.y', signal:'travel', amp:0.02}],
  grid: {cues:true}
}
const richiesta = {
  project:'officina', name:'ritmo', op:'validate',
  build:{base:{fps:24,objects:[{id:'pin'}]}, sync}
}
```

Ripeti con `preview` o `detail`, poi con `save`. In risposta trovi `av` con gli identificativi e le due impronte. La scena salvata contiene le tracce calcolate. Per riprodurre la scelta conserva anche la richiesta e il riscontro nel progetto privato. Se cambiano file o riferimenti, ripeti la verifica prima di creare una nuova versione.

## Lettura e limiti della mappa locale

Con `sync.local` il motore legge soltanto la revisione richiesta e la sua mappa nella cartella `av` dello stesso progetto. Verifica le impronte sui byte originali anche nei JSON con spazi. La verifica della catena e degli altri file resta a `av_score.verify`. Il riscontro deve quindi provenire da una verifica affidabile e recente.

I limiti sono 2.000.000 byte per la revisione e 4.000.000 per la mappa. Il totale serializzato per Sync deve restare entro 4 MiB. Usa il solo `local:true` con `version`, `verification`, `bindings` e la griglia o gli istanti scelti. Ometti `score` e `timing`. Le altre modalità restano disponibili con entrambi i dati in memoria, anche per `vision_toolkit`. Consulta [Sync](toolkit-sync.md) per canali e limiti di campionamento.

## Prova in memoria

```js
import {build} from './engine/solids/build.js'
import {filmFrames} from './engine/solids/frame-count.js'
import {info} from './engine/toolkit/sync.js'

const sync = structuredClone(info.example)
delete sync.times
sync.grid = {cues:true}
const base = {objects:[{id:'pin'}]}
const {scene, warnings = []} = await build({base, sync})
const frames = filmFrames(scene)
```

Il controllo sintetico copre un secondo a 24 fps. La scena conserva i propri 30 fps e il film conta 30 fotogrammi. La scelta vale anche per le geometrie prodotte con `assembly` o `recipes`. Per usare un’altra frequenza imposta `base.fps` tra 1 e 60.

## Quando avvisare chi monta

`build` restituisce `scene`, l’eventuale `idMap` dell’assieme e, solo se necessario, un elenco di stringhe `warnings`. Gli avvisi rimangono fuori dalla scena salvata. Chi integra il modulo può mostrarli prima della conferma del montaggio.

- Una durata esplicita diversa dall’estratto AV ha priorità e produce un avviso. I tempi delle chiavi rimangono invariati. Prima della prima chiave e dopo l’ultima il controllo mantiene il valore più vicino. Per aggiungere una coda animata prepara le sue chiavi.
- Per una scena più corta seleziona i campioni compresi nel taglio con `sync.grid` o `sync.times`. Se una chiave o un movimento della camera supera la durata, il montaggio si interrompe con un errore. Nessuna chiave viene eliminata automaticamente.
- Se la durata non è rappresentabile con un numero intero di fotogrammi, un avviso riporta il tempo effettivo del film. A 30000/1001 fps, per esempio, 30 fotogrammi durano 1,001 secondi. Il film ha sempre almeno un fotogramma. Alla soglia di mezzo fotogramma si arrotonda in avanti, quindi 2,05 s a 30 fps producono 62 fotogrammi. Se la mappa AV verificata ne dichiara 61 il motore segnala lo scarto e conserva la mappa originale.

## Limiti

La scena accetta da 0,01 a 300 secondi. Per un estratto esterno a questi limiti scegli un altro intervallo oppure indica una durata valida in `base.duration` e campioni compatibili. Il [ponte di sincronizzazione](solids-timing.md) importa fino a 4096 campioni per risultato. Una pagina parziale di `grid` mantiene la durata dell’intero estratto, anima la parte campionata e segnala l'intervallo in `warnings`. Se scegli singoli istanti con `times`, controlla tu la copertura temporale. Scegli tempi che coprano il movimento desiderato.

La verifica riguarda tempi e tracce numeriche. Il collegamento non inserisce una registrazione audio nel film. Per il controllo dedicato esegui `node tests/solids/test-av-duration.js` nella radice di Vision.
