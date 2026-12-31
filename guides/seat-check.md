# Appoggio e chiusura di una sede

Usa `seat_check` per provare la discesa lungo Z di un corpo di rivoluzione, la chiusura radiale di un bordo o di più griffe e un tentativo di estrazione verticale. Il calcolo CPU usa profili lineari a tratti. Lavora in memoria e non genera file.

## Esempio sintetico

Un disco di raggio 2 si posa su una mensola anulare. Tre griffe si avvicinano al fianco e alla parte inclinata del disco. Tutte le misure sono ipotesi per la prova geometrica.

```json
{
  "unit": "mm",
  "stone": [[0, 2], [0.2, 2], [1.2, 0]],
  "seat": {"z": 0, "inner": 1.5, "outer": 2.5},
  "prongs": {
    "count": 3,
    "open": [[0, 2.4], [0.5, 2.4]],
    "closed": [[0, 2.1], [0.2, 2], [0.5, 1.4]]
  },
  "tolerance": 0.001
}
```

Qui `pass` vale `true`. Il gioco radiale minimo in discesa è 0,4 mm. La fascia piana di appoggio è larga 0,5 mm. La distanza radiale minima fra corpo e griffe passa da 0,4 a 0,2 a 0 mm. Con le griffe chiuse il controllo dell'estrazione supera la tolleranza appena oltre 0,0005 mm di sollevamento. Lo scarto radiale più negativo sul percorso ipotetico è −0,6 mm. Il sollevamento è una prova matematica contro le griffe ferme.

Per provocare un errore solo in discesa cambia `open` in `[[0,2.4],[0.4,2.4],[0.42,1.9],[0.5,2.4]]`. La posa di riposo ha spazio, ma a quota 0,42 mm la strozzatura interferisce con il disco durante il passaggio. Il controllo segnala `insertion-blocked` con scarto minimo −0,1 mm.

## Dati

- Specifica una sola unità per l'intera richiesta, a scelta fra `um`, `mm`, `cm`, `m` e `in`. Il risultato mantiene l'unità dichiarata senza conversioni automatiche. Usa un'origine locale vicina al pezzo.
- Ogni profilo contiene da 2 a 128 coppie `[quota z, raggio]`, ordinate per quota strettamente crescente. Il raggio è non negativo. I valori assoluti delle coordinate sono limitati a 10⁸. Z cresce verso l'alto.
- `stone` descrive il raggio esterno in posa finale. Il corpo è pieno fino all'asse, con basi piane dove il raggio all'estremo è positivo. `seat` descrive un appoggio anulare orizzontale alla quota `z`, con materiale al di sotto fra `inner` e `outer`.
- `open` e `closed` descrivono il raggio interno disponibile alle varie altezze. Devono coprire lo stesso intervallo Z. Possono avere nodi intermedi diversi. La chiusura interpola i raggi a quota fissa.
- Per griffe identiche ed equidistanti usa `prongs.count` da 1 a 64. Per un bordo continuo sostituisci `"count": 3` con `"rim": true`. Per griffe diverse usa `prongs` come lista di oggetti ciascuno con `angle`, `open` e `closed`. Gli angoli, in gradi da 0 incluso a 360 escluso, devono essere distinti.
- `tolerance` definisce la fascia di contatto radiale e lo scarto assiale ammesso sull'appoggio. `clearance` indica il gioco radiale minimo richiesto in discesa. Se omesso è uguale a `tolerance`. Entrambi sono non negativi e vanno scelti per la prova, senza ricavarli da valori universali.

## Interpretazione

| Campo | Lettura |
|---|---|
| `support.gap` | Distanza assiale dalla prima sezione che raggiunge l'appoggio. Positiva per un corpo sospeso, negativa per un'interferenza. Se il corpo passa interamente nel foro vale `null`. |
| `support.width` | Larghezza della fascia piana in appoggio. Un fianco inclinato può toccare il bordo interno lungo un anello di larghezza zero. |
| `insertion.minGap` | Minimo del raggio interno aperto meno il raggio del corpo sull'intera discesa. Il controllo di discesa considera anche un eventuale arresto prematuro sulla sede. |
| `closure` | Segnala griffe che penetrano oltre tolleranza durante la chiusura o mancano il contatto finale. Gli indici partono da zero. |
| `prongs[i].open`, `.half`, `.closed` | Scarto radiale minimo e quota in tre pose. Il valore `null` dell'intera misura indica assenza di un intervallo comune di altezza positiva. Il solo contatto fra basi orizzontali della griffa e del corpo è escluso. |
| `prongs[i].insertion`, `.extraction` | `gap` è lo scarto peggiore e `z` la quota sulla griffa. `lift` è un sollevamento a cui si verifica. `firstLimitLift` e `lastLimitLift` delimitano tutte le violazioni rispetto al gioco richiesto in discesa o alla tolleranza di compenetrazione in estrazione. Possono esserci finestre libere intermedie. Entrambi valgono `null` in assenza di violazioni. La discesa parte dall'alto e incontra prima il limite maggiore. |
| `retention` | Oltre al contatto si richiede che il profilo ostacoli l'estrazione in Z. Per griffe discrete il controllo richiede un intervallo angolare massimo strettamente minore di 180° fra quelle impegnate, incluso il ritorno alla prima. È un criterio geometrico di distribuzione. |
| `pass` | Tutte e quattro le verifiche superate. `issues` elenca le cause in caso contrario. |

A riposo lo scarto è lineare tra due nodi consecutivi dei profili combinati. Durante il sollevamento ogni coppia di segmenti definisce un rettangolo di quote limitato al semipiano in cui la quota della griffa è almeno quella del corpo. Lo scarto è affine e gli estremi sono sui vertici o sulla diagonale a sollevamento nullo. Si verificano anche le intersezioni con la soglia per trovare le quote limite. Nella chiusura radiale l'interpolazione lineare esclude uno scarto peggiore di entrambi gli estremi.

## Limiti

La prova considera la sola geometria coassiale. Restano fuori profili asimmetrici, griffe in rotazione, urti laterali, inclinazione, altre sedi, ancoraggio delle griffe, forze e deformazioni dei materiali. Gli scarti radiali e assiali non misurano la distanza euclidea minima fra superfici tridimensionali. Il risultato non certifica tenuta, sicurezza o fabbricabilità.

Esegui `node tests/shape/test-seat-check.js` per controllare le varianti sintetiche, 37 cambi di scala e 200 terne di profili casuali riproducibili confrontate con una griglia indipendente.
