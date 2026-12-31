# Profilo a sezione variabile

Usa `profile_path` per trasformare una linea aperta in una superficie 3D articolabile, per esempio un braccio rastremato, un cavo o un supporto. Il comando calcola la ricetta in memoria. Per conservarla come nuvola usa `particles`.

## Prova con due tratti

Invia questi argomenti a `profile_path`.

```json
{
  "points": [[0,0,0],[0,30,0],[22,52,8]],
  "radii": [4,3,1],
  "firstPart": 5,
  "unit": "mm",
  "color": "#ebb35c"
}
```

1. Controlla `warnings`. Passa l'oggetto restituito in `source` al campo omonimo di `particles` con il tuo `project`, un `name` libero, `count:4096`, `storage:"exact"` e `material:"original"`. Usa `particle_catalog` sul file ottenuto. Le parti attese sono 5 e 6.
2. In uno shot di `particle_video` usa il percorso RVP oppure la stessa `source` inline. Imposta `set.motion` all'array `motion` restituito, `effect:"still"` e `material:"original"`. Scegli `direction:"manual"` per controllare direttamente il moto. Il campo `motion` dello shot governa la camera.
3. Per piegare il secondo tratto, modifica soltanto `set.motion[1].rotate` in `[0,0,"16*sin(2*t)"]`. La rotazione è in gradi attorno al perno normalizzato del secondo tratto. L'articolazione eredita anche le trasformazioni della prima. Prova il contatto fra i bordi da due angoli con `vision_preview` prima di salvare.

Per una sezione ellittica prova questi argomenti.

```json
{
  "points": [[0,0,0],[10,0,3],[16,8,7],[20,14,0],[30,12,-2]],
  "radii": [1,[1.5,0.9],0.8,[0.4,1],1],
  "unit": "cm",
  "up": [0,1,0],
  "caps": false
}
```

## Misure e perni

- `points` contiene da 2 a 33 punti XYZ distinti dai vicini, su un percorso aperto. Evita inversioni di 180°. La curva cubica passa per ciascun punto. Ogni intervallo riceve un ID a partire da `firstPart` (0 di default), anche dove la curva richiede più superfici.
- `radii` assegna a ciascun punto un raggio o due semiassi positivi nella stessa unità delle coordinate. Se omesso, il raggio è 1 ovunque. `up` fissa il primo semiasse tramite proiezione sul piano normale al primo tratto. Se omesso, il motore sceglie un asse trasversale. Il riferimento locale segue la tangente per rotazioni minime tra i campioni. I raggi variano con raccordo morbido.
- `caps` chiude le estremità con due dischi per impostazione predefinita. I dischi appartengono alle parti terminali. `color` accetta #RRGGBB e `metal` un valore da 0 a 1.
- `unit` è un'etichetta facoltativa. Il motore conserva in `joints[].point` le coordinate originali e in `joints[].pivot` quelle normalizzate. La conversione è `(point - frame.center) * frame.scale`. Cambiare la griglia, aggiungere superfici o modificare la forma richiede di ricalcolare i perni. `axis` indica il primo semiasse locale unitario. `incoming` e `outgoing` indicano le parti adiacenti.
- La stessa ricetta produce gli stessi ID di parte e lo stesso prefisso di particelle al variare del conteggio. Per animare i perni conserva la nuvola di riposo. Una nuova geometria può cambiare il campionamento per area e richiede una verifica delle corrispondenze prima di usare `paired`.

## Controlli e limiti

Le sezioni sono esatte ai nodi e approssimate fra i nodi. Su sette campioni interni per superficie laterale, `metrics.maxAxisError` misura lo scarto massimo della lunghezza degli assi rispetto a 1 prima dell'applicazione dei raggi. `metrics.maxDot` misura il massimo prodotto scalare assoluto fra i due assi o tra ciascun asse e la tangente unitaria. Sopra 0,01 o 0,02 rispettivamente, il comando suggerisce di ridurre la curvatura o dividere il percorso.

Un avviso di curva stretta segnala che il semiasse maggiore raggiunge il raggio di curvatura locale in almeno un campione. Il controllo è locale. Restano da verificare le collisioni fra tratti lontani, le eventuali aperture delle giunzioni durante una rotazione rigida e le tolleranze fisiche. Per i test CPU esegui `node tests/shape/test-profile-path.js`.
