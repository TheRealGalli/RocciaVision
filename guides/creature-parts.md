# Parti mobili di una creatura

Usa questo modulo locale prima di assegnare movimenti alle particelle. È facoltativo e si importa da Node. La riproduzione e il server MCP non lo caricano.

## Raccogliere le prove

1. Apri il modello con `asset` o `particles`. Richiedi a `particle_catalog` gli ID e le dimensioni locali. Conserva anche i nomi originali da `partsByName`, dal rig o dal sorgente. Un ID numerico o una sagoma cilindrica da soli non indicano la funzione anatomica.
2. Per ogni appendice recupera dal sorgente una linea centrale ordinata dalla radice alla punta. Usa la stessa trasformazione dell'RVP per le coordinate. Fornisci un raggio di tolleranza che copra lo spessore misurato e l'errore di approssimazione della curva. Una tolleranza eccessiva può far coincidere parti diverse.
3. Controlla prima il file completo. Un prefisso a bassa densità può escludere un'articolazione. La riga di ciascuna particella va mantenuta nello stesso ordine tra analisi e animazione.

## Esempio locale

Questo esempio sintetico usa due antenne speculari sullo stesso ID. Gli indici del modello originale rimangono invariati. Esegui dalla radice di Vision con Node in modalità modulo.

```js
import {creatureParts,creaturePose} from './engine/core/creature-parts.js'

const rows = new Float32Array(
  [-1,1].flatMap(x => [0,.5,1,1.5,2].flatMap(y =>
    [x,y,0,1,0,0,1,0,1,1,1,14]))
)
const guides = [-1,1].map(x => ({
  id:14, name:x<0?'antenna_L':'antenna_R',
  joints:[[x,0,0],[x,1,0],[x,2,0]], radius:.08
}))
const map = creatureParts(rows,{guides})
console.log(map.groups, map.sources)
const pose = creaturePose(map,{
  seconds:.12, bpm:120,
  sample:t => Math.max(0,1-5*t)
})
console.log(pose)
```

Per un modello salvato, importa `readParticles` da `./engine/particle-pack.js` e passa `readParticles(file)` come primo argomento. Le righe native hanno dodici float, XYZ all'inizio e ID alla posizione 11. Per sorgenti intercalate puoi impostare `stride` e `idOffset` in float, con indici a partire da zero.

## Leggere la mappa

- `partsByName` è un dizionario nome → ID facoltativo. Se il nome della guida compare nel dizionario, puoi omettere il suo ID. I nomi italiani o inglesi di antenne, zampe e ali danno una categoria candidata. Un nome ambiguo resta `unknown`. Senza una guida geometrica il nome compare solo in `sources`, senza perno di rotazione.
- `guides` ammette fino a 64 guide di 2–65 punti. Ogni punto del modello viene confrontato solo con guide dello stesso ID. Il controllo esclude punti esterni o compatibili con più guide e registra i totali in `unmatched` e `ambiguous`. Questi casi bloccano le proposte di moto per quell'ID. Il metodo presuppone che le linee centrali non si ripieghino su se stesse.
- `groupAt[i]` è l'indice della guida per la particella i. `segmentAt[i]` è il segmento più vicino, `u[i]` la proiezione longitudinale locale tra 0 e 1. Un indice −1 significa che il punto non è stato assegnato. Questa coordinata è una stima geometrica. Conserva sempre un parametro originale più preciso quando il generatore lo offre.
- In `groups` controlla `status`, `samples`, `maxDistance` e gli ingombri `min` e `max`. Per `ready` servono almeno tre punti, un campione per segmento, radice e punta coperte entro il primo e ultimo quarto dei rispettivi segmenti. `anchor` riprende la radice dichiarata. Una guida con dati mancanti o insufficienti resta bloccata. Verifica visivamente che il perno aderisca davvero alla creatura.
- La simmetria predefinita usa il piano X = 0 e dorsale +Z. Con `origin`, `lateral` e `dorsal` puoi spostare il piano e orientare il modello. I due vettori devono essere ortogonali. Il lato deriva dalle coordinate. `mirror` è l'indice della guida opposta soltanto per una corrispondenza reciproca univoca, con catene speculari e medie dei punti compatibili.

## Dalla musica alla posa

`creaturePose` campiona ad ogni chiamata una curva normalizzata da 0 a 1. Il callback riceve secondi, categoria e indice di gruppo. Collega l'inviluppo dello strumento scelto in `music.timing.signals`. In silenzio la rotazione è zero. I ritardi sono espressi in battiti e diventano secondi tramite il BPM fornito. Sono suggerimenti modificabili in `suggestion`, come gli angoli in gradi.

`motion` è la posa istantanea compatibile con un giunto di `set.motion` per un ID esclusivo e un asse cartesiano. Per un asse obliquo applica `axis` e `angle` con un rig appropriato. Se più appendici condividono l'ID, `motion` rimane nullo. Conserva la mappa esterna o separa i gruppi in una nuova copia del modello prima di animarli. Non assegnare all'intero ID la rotazione di una sola zampa. Proteggi il contatto dei piedi con i vincoli di [motion_rig](motion-rig.md). Controlla i fotogrammi chiave in `vision_preview` prima di salvare con `particle_video`.

Il test CPU `node tests/particles/test-creature-parts.js` verifica input RVP raw, exact e compact, silenzio, ritardi, simmetrie, parti mancanti e gruppi sovrapposti.
