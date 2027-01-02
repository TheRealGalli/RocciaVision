# Vision 1.1 · Presa sullo strumento

`engine/studio11/grasp.js` esporta `run(input)` e `example`. Il calcolo è sincrono, deterministico e in memoria. Usa metri, gradi e assi XYZ destrorsi con +Y in alto. Tutti i punti sono assoluti nello stesso spazio dello strumento, salvo gli attacchi locali delle dita.

## Esempio a due contatti

Il pollice si appoggia sotto un manico e l'indice raggiunge un punto sopra il manico. Per utilizzare questo esempio, passa l'oggetto a `run`. Per la presa completa a cinque dita usa `run(example)`.

```json
{
  "shoulder": [0, 1.30, 0],
  "wristTarget": [0.48, 1.10, 0],
  "elbowPole": [0.2, 0.7, -0.12],
  "armLengths": [0.30, 0.26],
  "elbowLimitsDeg": [0, 150],
  "handDirection": [1, 0, 0],
  "palmNormal": [0, 1, 0],
  "wristMaxDeg": 75,
  "fingers": [
    {
      "id": "pollice",
      "base": [0.04, -0.015, 0.043],
      "lengths": [0.046, 0.035],
      "limitsDeg": [[0, 120]],
      "target": [0.575, 1.042, 0.022],
      "pole": [0.55, 0.99, 0.06]
    },
    {
      "id": "indice",
      "base": [0.083, 0, 0.027],
      "lengths": [0.043, 0.025, 0.018],
      "target": [0.61, 1.07, 0.027]
    }
  ]
}
```

Entrambi i contatti sono raggiungibili. Il gomito risulta circa in [0,2212 m, 1,0990 m, −0,0253 m] con flessione di 43,69°. La mano devia di 5,59° dall'avambraccio. La posa comprende nove segmenti.

## Schema di ingresso

Tutti i vettori hanno tre numeri finiti con componenti comprese fra −10 000 e 10 000. Ogni lunghezza ossea va da 0,00001 a 10 m. Un intervallo angolare è una coppia ordinata inclusiva fra 0° e 180°. Zero indica l'estensione rettilinea. Per bloccare un'articolazione usa due valori uguali.

| Campo | Valore |
| --- | --- |
| `shoulder`, `wristTarget` | Posizione fissa della spalla e posizione desiderata del polso |
| `elbowPole` | Punto che seleziona il lato del gomito rispetto alla retta spalla–polso |
| `armLengths` | Lunghezze del braccio e dell'avambraccio, in quest'ordine |
| `elbowLimitsDeg` | Facoltativo, di base `[0,150]` |
| `handDirection` | Direzione desiderata dal polso alle nocche, di base quella dell'avambraccio |
| `wristMaxDeg` | Deviazione massima rispetto all'avambraccio, da 0° a 180°, di base 80° |
| `palmNormal` | Riferimento per orientare il dorso della mano, di base `[0,1,0]`. Entrambe le direzioni esplicite richiedono norma oltre 10⁻¹⁰ |
| `fingers` | Array obbligatorio con 0–5 dita. Usa `[]` per il solo braccio |

Per ogni dito indica i seguenti campi.

| Campo | Valore |
| --- | --- |
| `id` | Stringa univoca di 1–40 caratteri, esclusi nomi composti solo da spazi |
| `base` | Offset dal polso effettivo nella terna `[forward,up,across]`. Norma nulla oppure da 0,000001 a 10 m |
| `target` | Punto di contatto desiderato del centro dell'estremità del dito |
| `lengths` | Due o tre lunghezze dalla nocca alla punta |
| `limitsDeg` | Un intervallo per giuntura interna, di base `[[0,120]]` o `[[0,105],[0,70]]`. Somma dei massimi entro 180° |
| `pole` | Punto opzionale che sceglie il lato di piega del dito. In sua assenza si usa la direzione `up` della mano |

Il polso limita prima la direzione della mano. Il calcolo proietta la normale sul piano perpendicolare alla direzione ottenuta, poi ricava `across` con il prodotto vettoriale `forward × up`. Per invertire il lato del pollice modifica la coordinata trasversale e i relativi contatti. Le dita partono sempre dal polso effettivo.

## Risultato e limiti

- `shoulder`, `elbow`, `wrist` sono punti pronti per la scena. `elbowDeg`, `wristDeg` e la terna `hand` descrivono la posa. Confronta `wristTarget` con `wrist` tramite `wristErrorM`, `wristReachable` e l'intervallo radiale `wristReachM`.
- `segments` contiene al massimo 22 elementi `{a,b,radius}` in metri. Prima i due tratti del braccio, poi per ogni dito il collegamento polso–nocca se di lunghezza positiva e infine le falangi. I raggi servono alla visualizzazione.
- Ogni elemento di `fingers` espone `id`, `target`, `joints` dalla base alla punta, `tip`, `flexDeg`, `reachM`, `errorM`, `reachable` e `reason`. Il massimo errore ammesso sul contatto è 10⁻⁸ m.
- `reachable` vale vero se polso, direzione e tutte le dita rispettano la richiesta. `unreachable` elenca gli scarti con `part`, eventuale `id` e motivo `tooFar`, `tooClose` oppure `wristLimit`. Gli errori lineari sono in `errorM`, quello angolare in `errorDeg` con tolleranza 10⁻⁸°. La posa rimane visualizzabile al limite raggiungibile. Dati malformati e chiavi sconosciute generano un errore `grasp`.
- Ogni catena si piega in un piano. Le giunture interne di un dito condividono la stessa frazione di flessione fra i rispettivi estremi. Il limite complessivo di 180° rende monotona la portata e permette di risolverla in al massimo 54 bisezioni. Le rotazioni alla spalla e alle nocche sono libere. Quando il polo è allineato alla mira viene scelto un asse deterministico. Per una sequenza continua evita di attraversare questa configurazione e aggiorna i contatti a ogni posa dello strumento.
- Il modello descrive solo la geometria. Non verifica collisioni, attrito, sforzo, stabilità meccanica o plausibilità clinica. I punti di presa sono forniti da chi prepara la scena.

Esegui le prove dalla radice del motore con `/opt/homebrew/bin/node tests/studio11/test-grasp.js`.
