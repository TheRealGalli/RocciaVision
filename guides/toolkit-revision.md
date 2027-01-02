# Vision · Confrontare due revisioni in memoria

`run({before,after})` confronta due descrizioni dello stesso progetto. Indica quali risorse, geometrie, oggetti, inquadrature e fotogrammi possono essere riusati. Accetta due manifesti oppure [due scene native di solid_studio](#scene-native-di-solid_studio). La funzione è sincrona, restituisce JSON e lascia intatti gli ingressi. Non legge file, non esegue ricette e non avvia render.

Per verificare le esportazioni disponibili nel progetto usa anche [le ricevute di archivio](#ricevute-di-archivio).

## Esempio con manifesti

Un arco compare in due riprese. La seconda ripresa cambia posa. Il progetto conserva la nuvola e i primi 60 fotogrammi.

```js
import { run } from './engine/toolkit/revision.js'

const before = {
  id: 'cortile', revision: 1, fps: 30, duration: 5,
  dependencies: [{ id: 'arco.rvp', version: 3 }],
  objects: [{ id: 'arco', dependsOn: ['arco.rvp'] }],
  shots: [
    { id: 'campo', from: 0, objects: ['arco'] },
    { id: 'dettaglio', from: 2, objects: ['arco'] }
  ]
}
const after = structuredClone(before)
after.revision = 2
after.shots[1].poses = [{ id: 'arco', rotation: [0, 15, 0] }]

const plan = run({before, after})
// plan.geometry.reuse             ['arco']
// plan.shots.regenerate           ['dettaglio']
// plan.timeline.frames.reuse      [[0, 60]]
// plan.timeline.frames.regenerate [[60, 150]]
```

Per una prova minima è disponibile anche `run(info.example)`. Importare `info` dallo stesso modulo.

## Come preparare i manifesti

Ogni revisione deve fornire almeno uno degli array `dependencies`, `objects`, `shots`. Gli altri due sono vuoti se assenti. Usare un manifesto ridotto e risolvere eventuali battute e sezioni in secondi prima del confronto. Le ricette Vision complete contengono campi ulteriori che il validatore rifiuta.

- **Identità**. Se presente, `id` del progetto dev'essere uguale in entrambe le revisioni. Ogni elemento dei tre array richiede un ID stabile, univoco nella propria categoria e sensibile alle maiuscole. Da 1 a 64 caratteri ASCII. Iniziare con una lettera o cifra, poi sono ammessi anche punto, trattino e trattino basso. `label` è facoltativa. Il cambio di etichetta e il riordino per ID preservano il riuso. Un nuovo ID è una nuova identità, anche a parità di nome e forma.
- **Versioni**. La `revision` del progetto è informativa. Ogni dipendenza richiede almeno `version` o `digest`. I numeri di versione e revisione sono interi non negativi rappresentabili esattamente, oppure stringhe. Il digest è un testo fornito dal chiamante. Cambiando uno dei due dati della dipendenza si invalidano i suoi consumatori. Mantenere lo stesso tipo per le versioni. Il numero 3 e il testo "3" sono distinti.
- **Legami**. `dependsOn` contiene ID di dipendenze in tutte e tre le categorie. L'ordine è irrilevante. Indicare esplicitamente le dipendenze dei materiali, delle mappe temporali, delle sorgenti e delle elaborazioni. Includere una versione aggiornata anche per ogni cambiamento esterno che influenza i risultati. Un riferimento mancante, doppio o ciclico genera un errore.
- **Oggetti**. `shape` accetta box, sphere, cylinder, capsule o torus. Si può omettere per un oggetto con una sorgente in `dependsOn`. Sono facoltativi `center`, `size`, `rotation` e `material`. Il materiale è un nome. Centro e rotazione omessi valgono [0,0,0]. Usare XYZ destrorso con Y alto, un'unità spaziale coerente fra le revisioni e rotazioni Euler XYZ in gradi. Le dimensioni sono larghezza, altezza e profondità positive.
- **Inquadrature**. Usare intervalli `start`, `end` con inizio incluso e fine esclusa, anche sovrapposti. In alternativa usare esclusivamente `from` con tempo esplicito, primo taglio a zero e `duration` obbligatoria. I tagli sono ordinati per tempo. `objects` contiene gli ID visibili. Se omesso include tutti gli oggetti, se vuoto nessuno. `poses` accetta per ciascun ID visibile una sola posa con `center`, `rotation` o entrambi. `layer` è un intero fra −1024 e 1024, di default zero. Dichiarare i cambi di ordine visivo tramite questo campo. La posizione nell'array non stabilisce un ordine di composizione.
- **Camera e luci**. La camera generale è sostituibile per inquadratura. Fornire `eye`, `target`, `up` come vettori XYZ e `fov` verticale in gradi da 0,01 a 179,99. Le direzioni di vista e verticale devono essere non parallele. Ogni luce globale richiede `position`, `color` in esadecimale #rrggbb, `power` da 0 a 10¹² e `radius` da 0 a 10⁹. Le luci si confrontano in ordine.
- **Uscita**. `size` del progetto è [larghezza,altezza] in pixel da 1 a 32768. `fps` da 1 a 240, predefinito 30. `duration` da 0 a 86400 secondi, almeno fino all'ultima fine. Se omessa vale l'ultima fine oppure zero. A durata zero si confronta un'immagine. Senza inquadrature esplicite gli oggetti formano una scena unica. Con intervalli espliciti le lacune rappresentano uno sfondo vuoto.

## Leggere il piano dei manifesti

I campi `dependencies`, `objects` e `shots` separano gli ID aggiunti, rimossi, modificati direttamente e rietichettati in `added`, `removed`, `changed` e `relabeled`. Ogni ID di destinazione appare una sola volta fra `regenerate` e `reuse`. Le dipendenze da rigenerare sono in ordine di costruzione. Per ogni ID da rigenerare, `reasons` riporta i campi cambiati e le cause immediate. Seguire le cause fino alla risorsa sorgente. `globals` elenca le variazioni di camera, luci, dimensioni d'uscita, frequenza e durata.

`geometry` distingue il riuso della forma dal riuso dell'oggetto completo. Spostare un oggetto, ruotarlo o cambiarne il nome del materiale conserva la forma. Un cambiamento delle sue dipendenze esplicite comporta per prudenza la rigenerazione della geometria. Se un cambiamento riguarda soltanto un taglio, inserirlo nella sua posa o nelle sue dipendenze locali.

`output.kind` distingue image e video. `output.action` vale reuse, trim per una coda da eliminare senza ricalcolare il prefisso, oppure regenerate. Per i video leggere anche `timeline`.

| Campo | Significato |
|---|---|
| `edits` | ID e intervalli prima e dopo lo spostamento di un taglio. null sul lato assente |
| `regenerate`, `reuse` | Intervalli disgiunti del composito di destinazione, in secondi |
| `removed` | Coda oltre la nuova durata, in secondi |
| `frames` | Numero di fotogrammi e intervalli di indici da rigenerare o conservare, a partire da zero |

Ogni intervallo è semiaperto. Per esempio [60,150) copre gli indici da 60 a 149. L'invalidazione interessa tutta l'inquadratura modificata e il suo vecchio intervallo se viene spostata o rimossa. Le altre inquadrature sovrapposte possono restare riutilizzabili come livelli. Si considera ogni fotogramma il cui intervallo interseca una modifica, arrotondando il totale per eccesso. Se la produzione usa una diversa convenzione, adeguare il conteggio alla consegna reale. Cambiare frequenza o risoluzione rigenera l'uscita.

## Limiti dei manifesti e verifica

Per revisione si accettano 256 dipendenze, 512 oggetti, 256 inquadrature, 32 luci. Sono ammessi 32768 riferimenti complessivi nei due manifesti, inclusi gli oggetti impliciti. Testi fino a 160 caratteri, componenti XYZ finite di valore assoluto massimo 10⁹ e dimensioni spaziali minime 10⁻⁹. Si richiedono dati JSON senza campi sconosciuti o accessori. Gli errori lanciano `TypeError` con il percorso del dato.

Il piano presuppone che i risultati precedenti siano disponibili e che i riferimenti dichiarati siano completi. Prima di riusarli, il chiamante verifica i file effettivi. Transizioni e simulazioni con memoria devono dichiarare le dipendenze anche sulle riprese successive interessate. Il modulo non deduce cambiamenti dai file o da formule.

Eseguire `node tests/toolkit/test-revision.js` dalla radice del motore. I dati dei test sono sintetici.

## Scene native di solid_studio

Passa a `run` due scene con `schema: "roccia.solids/1"` esplicito, oppure le due risposte di `solid_studio` con operazione `read`, ciascuna nel formato `{revision,scene}`. Una scena può essere già normalizzata. La funzione usa direttamente [lo schema dei solidi](solids-schema.md) e il [campionatore delle tracce](solids-motion.md). Non richiede una connessione al progetto. Il chiamante seleziona due revisioni della stessa opera. I numeri di revisione da soli non ne identificano il progetto.

### Cambiare un tratto di movimento

```js
import { run } from './engine/toolkit/revision.js'

const scene = {
  schema: 'roccia.solids/1', duration: 8, fps: 30,
  objects: [{id:'piastra',shape:'box',size:[2,0.3,1],round:0.08}],
  tracks: [{
    path: 'objects.piastra.rotation', ease: 'smooth',
    keys: [[0,[0,0,0]],[2,[0,2,0]],[4,[0,4,0]],[6,[0,6,0]],[8,[0,8,0]]]
  }]
}
const next = structuredClone(scene)
next.tracks[0].keys[2][1] = [0,7,0]
const plan = run({
  before: {revision:3,scene},
  after: {revision:4,scene:next},
  seconds: 0
})
// plan.tracks.changed              ['objects.piastra.rotation']
// plan.geometry.reuse              ['piastra']
// plan.timeline.regenerate         [[2,6]]
// plan.timeline.frames.regenerate  [[60,180]]
// plan.timeline.frames.reuse       [[0,60],[180,240]]
// plan.solids.model                'reuse'
// plan.solids.photo                'reuse'
```

A 0 secondi la posa coincide. Ripetendo il confronto con `seconds:4`, `model` e `photo` passano a `regenerate`. La forma locale continua a essere riutilizzabile.

### Interpretare le decisioni

- `source` vale `roccia.solids/1`. I campi `before` e `after` riportano le revisioni quando disponibili. `id` è null perché la scena non contiene il nome del progetto.
- `dependencies` descrive i materiali, compreso il materiale implicito default. `objects` tiene conto dei cambiamenti dei materiali assegnati. Un materiale inutilizzato resta visibile nel confronto senza invalidare le immagini.
- `geometry` riguarda le forme locali. Cambiare forma, dimensioni, smusso o la traccia delle dimensioni invalida la forma interessata. Traslazione e rotazione conservano la forma.
- `tracks` usa il percorso come identità. `shots` è vuoto perché una scena di solidi è continua. Gli ID in `changed` descrivono le definizioni modificate. I cambiamenti dei valori di base coperti da tracce assolute possono lasciare i fotogrammi invariati.
- `output.action` decide per il **film**. Usare `timeline.frames` per gli indici operativi e `timeline` per gli intervalli in secondi. `solids.evenForFilm` segnala se larghezza e altezza sono pari, requisito dell'esportazione video.
- `solids.photo` decide per la **foto** all'istante selezionato. Confronta la posa, i materiali e gli ingressi visivi alle esposizioni effettive.
- `solids.model` decide per il **modello RVP** all'istante selezionato. Dipende da ordine e ID delle parti, geometria, posa, colore, metallicità e seme. Una sola modifica di rugosità o luce può richiedere la foto e lasciare intatto l'RVP. Il numero di punti richiesto all'esportazione deve essere uguale.
- `solids.partIds` è la nuova sequenza di ID, con parte RVP numero 1 in posizione zero. Riordinare oggetti espliciti conserva la geometria associata a ogni ID ma può cambiare indici RVP e precedenze in caso di superfici coincidenti. Per prudenza il piano rigenera nuvola e film. `solids.implicitIds` elenca gli ID generati per posizione nei due ingressi grezzi. Se la normalizzazione è già avvenuta non è possibile dedurne l'origine. Assegnare ID espliciti prima di riordinare. Le luci sono identificate per indice.

### Tempo, limiti e riuso

Passare come proprietà di primo livello `seconds` fra zero e la minore delle durate, `temporal` intero da 1 a 8 e `shutter` da 0 a 1. I valori iniziali sono 0, 1 e 0,5. Si applicano a entrambe le scene. Gli intervalli sono semiaperti. Le tracce hold mantengono il valore fino alla chiave successiva. Le tracce lineari e smooth invalidano per prudenza i segmenti la cui interpolazione cambia, anche quando due curve si incontrano in un singolo istante. Prima della prima chiave e dopo l'ultima vale il valore più vicino.

Per il film si usa `filmFrames` del motore, con minimo un fotogramma e arrotondamento alla soglia del mezzo fotogramma. A 30 fps una durata di 2,05 s produce 62 fotogrammi. Un fotogramma entra nel piano di rigenerazione se almeno un campione dell'otturatore cade in un tratto interessato o se l'indice viene aggiunto. Per un film brevissimo viene verificato anche il campione limitato alla durata finale. Un cambiamento fra due esposizioni può lasciare il film intatto e cambiare una foto presa in quell'intervallo. In caso di frequenza diversa si rigenerano tutti gli indici della nuova griglia.

Si applicano i limiti nativi di 512 oggetti, 512 materiali, 16 luci, 4096 tracce e 65536 chiavi complessive per scena. Scene e manifesti non sono intercambiabili nello stesso confronto. Per identificare la scena fornire sempre lo schema esplicito. La funzione convalida i dati e campiona gli istanti richiesti, senza verificare ogni posa intermedia possibile, i vincoli di esportazione RVP o la disponibilità dei file.

Il piano stima il lavoro necessario a parità di dispositivo, versione del motore, trattamento fotografico e impostazioni esterne. Verificare sempre i file e le condizioni di produzione. La cache nativa può usare una chiave per l'intera scena. Il confronto non trasferisce checkpoint fra revisioni e non modifica file o ricevute.

## Ricevute di archivio

Con due scene native puoi aggiungere `archive` a `run`. Senza questa opzione il risultato resta quello delle versioni precedenti. Il piano della scena indica quali dati potrebbero restare uguali. Le decisioni in `archive.entries` riguardano invece esportazioni precise della revisione di partenza. Ogni voce rappresenta una consegna da valutare. L'originale resta nell'archivio in tutti i casi.

1. Scegli nello **stesso progetto** le due risposte di [solid_studio](solids.md) con operazione `read`. Usa le risposte intere per controllare anche la revisione.
2. Per ogni uscita di partenza recupera la ricevuta completa con operazione `receipt` ed `exportNumber`. Il riferimento restituito subito dopo il render indica quale ricevuta chiedere. Il numero della ricevuta, quello del file e la revisione della scena sono indipendenti.
3. Il chiamante verifica i media nel progetto autorizzato. Fornisce separatamente l'esito della verifica. L'impronta SHA-256 nella ricevuta riguarda la **scena normalizzata**. Non attesta la presenza o l'integrità dei byte PNG, MP4 o RVP.
4. Confronta solo esportazioni dello stesso ambiente se vuoi confermare il riuso. Non occorre passare percorsi assoluti o contenuto multimediale.

### Esempio con tre uscite

La funzione seguente riceve le due risposte `read`, tre ricevute complete e l'esito dei controlli esterni. `verifiche` contiene una voce per tipo, per esempio `{file:'images/anello-v000012.png',status:'verified',bytes:52360}`. Ricavare i byte dal controllo effettivo del file. Usare `verified` solo se il controllo lo identifica come l'originale integro nel progetto corretto. La dimensione da sola è insufficiente.

```js
import { run } from './engine/toolkit/revision.js'

function confronta(before, after, ricevute, verifiche, stessoAmbiente) {
  const entries = ['photo','film','model'].map(op => ({
    op,
    receipt: ricevute[op] ?? null,
    ...(verifiche[op] ? {media: verifiche[op]} : {})
  }))
  return run({
    before, after,
    archive: {name: 'anello', sameEnvironment: stessoAmbiente, entries}
  }).archive
}
```

Per esempio, se la nuova revisione modifica soltanto la trasmissione ottica di un materiale visibile e tutte le verifiche sono positive, il piano indica due `regenerate` per foto e film e un `reuse` per il modello. Se il modello è privo di verifica, il suo esito diventa `unknown`.

### Leggere ogni decisione

Ogni elemento mantiene l'indice originale a partire da zero e riporta `op`, `action` e `reason`. Il percorso viene riportato solo dopo aver verificato la coerenza della ricevuta. `counts` conta le decisioni per voce.

| Azione | Significato e passo successivo |
|---|---|
| `reuse` | `verified-match` conferma che scena, impostazioni, ambiente e verifica esterna permettono di mantenere quel file. |
| `regenerate` | Serve una nuova uscita per la consegna richiesta. Esempi di motivi sono `scene-impact`, `export-settings-changed`, `backend-changed`, `media-missing`, `media-invalid` e `byte-count-mismatch`. Conservare il file precedente. |
| `unknown` | Mancano prove oppure ci sono incompatibilità. Controllare per esempio `receipt-missing`, `scene-mismatch`, `revision-mismatch`, `invalid-path`, `file-mismatch`, `media-unverified`, `environment-unconfirmed`, `backend-unknown`, `invalid-camera` o `target-out-of-range` prima di decidere. |

Un taglio della sola coda può valere `trim` nel piano delle immagini. Per l'MP4 completo vale `regenerate` perché la consegna richiede un file nuovo. `previousCacheHits` riporta il dato storico `result.reused` del film, quando presente. Non identifica gli indici dei fotogrammi, la loro provenienza o la disponibilità attuale dei checkpoint.

### Opzioni e limiti

- `archive.name` è il nome tecnico della scena. `sameEnvironment:true` richiede conferma del chiamante sulla compatibilità di motore, dispositivo, trattamento ed eventuale codifica. Una ricevuta nativa non contiene tutti questi dettagli.
- `media.status` accetta `verified`, `missing`, `invalid`, `unknown`. `media.file` deve essere esattamente il percorso relativo della ricevuta. Il riuso richiede anche `media.bytes`. Omettere `media` se non si dispone di verifiche. La ricevuta del modello deve confermare conteggio, ordine delle parti e RVP2 exact.
- In assenza di richieste diverse, ogni uscita conserva le impostazioni della propria ricevuta. Le opzioni esplicite `seconds`, `temporal` e `shutter` alla radice prevalgono dove applicabili. Per una singola uscita, `entry.target` ha precedenza su entrambe. Il modello accetta `points` e `seconds`, la foto `seconds`, `temporal`, `shutter`, `grade`, `backend`, il film gli stessi campi della foto tranne `seconds`. Il valore di `grade` sostituisce l'intero profilo applicando i valori predefiniti ai campi omessi. `backend` può essere cpu, gpu o auto. Con auto non si può confermare il backend futuro. Conta quello effettivo riportato dal risultato, anche se il motore ha ripiegato sulla CPU.
- I parametri devono essere dati JSON. Massimo 16 voci per confronto, 131072 valori di metadati, profondità 20 e 2097152 unità UTF-16 nei valori testuali. Le opzioni malformate producono errore. Una ricevuta incompleta o incompatibile viene classificata separatamente senza invalidare le altre.
- Il confronto non apre file, non rinomina, non cancella, non esegue render e non verifica la provenienza delle dichiarazioni del chiamante. L'esito riguarda il riuso della singola uscita. Prima di rigenerare vanno comunque controllate le condizioni fisiche di esportazione e la disponibilità di spazio.

Prove isolate dalla radice del motore con `/opt/homebrew/bin/node --test --test-concurrency=1 tests/toolkit/test-revision.js tests/toolkit/test-revision-archive.js`.
