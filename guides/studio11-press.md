# Meridiana · Pinza di trasferimento

La scena mostra una pinza che sposta una boccola di ottone fra due stazioni. Il braccio ruota di 100° attorno alla colonna e il polso ruota di altrettanto in senso inverso. La presa resta parallela all’asse X durante il trasporto.

```js
import {build} from './engine/studio11/press.js'
import {poses} from './engine/studio11/transforms.js'

const scene = build()
const sample = poses(scene.instances, 2.6)
const centre = sample.find(p => p.id === 'workpiece').matrix.slice(12, 15)
console.log(centre) // circa [0, 0.224, 0.188] metri
```

La scena dura 5,4 secondi a 30 fotogrammi al secondo. L’inquadratura fissa privilegia la lettura del movimento. Per una vista d’insieme usa un formato orizzontale da 4∶3 in su. Per una vista verticale arretra la camera e verifica i bordi.

| Secondi | Movimento | Cosa osservare |
| --- | --- | --- |
| 0–0,7 | Chiusura | Ciascuna ganascia avanza di 22 mm a partire da 0,2 s. |
| 0,8–1,5 | Sollevamento | Il fondo della boccola passa da 100 a 190 mm. |
| 1,6–3,6 | Trasferimento | Il centro descrive un arco di raggio 320 mm. A 2,6 s la pinza è in primo piano. |
| 3,7–4,4 | Discesa | Lo stelo riporta il pezzo alla quota del secondo appoggio. |
| 4,5–5,4 | Apertura e sosta | Le ganasce si aprono fino a 5 s. Il pezzo rimane sulla stazione di destra. |

## Come adattarla

Le quote in `press.js` sono in millimetri. La funzione `build()` le converte in metri. Per variare il percorso modifica `reach` e `arc`, condivisi dal braccio e dalle stazioni. Controlla la distanza dai bordi della base, la visibilità e le attese prima e dopo il contatto. Per intervenire sul diametro adatta anche le ganasce, i labbri della boccola e gli appoggi.

`hub` e `wrist` usano due giunti `hinge` opposti. Lo stelo e le ganasce combinano una corsa `slide` e una traslazione `motion` in intervalli separati. La boccola segue la testa per l’intera ripresa, anche prima della presa e dopo il rilascio, quando la testa è immobile. Per aggiungere il ritorno a vuoto occorre separare il moto del pezzo dopo il deposito.

È una dimostrazione cinematica con movimento prescritto. Attrito, forza di serraggio, deformazioni, accelerazioni reali e verifica completa delle collisioni restano fuori dal modello. Le aperture sulla corona sono dettagli di superficie.

## Verifica numerica

Esegui `node tests/studio11/test-press.js` dalla radice del motore. Il test controlla la costruzione delle mesh, la posa ai tempi chiave anche fuori sequenza, le distanze nominali di presa, l’appoggio ai due estremi e la proiezione dei vertici su cinque pose in 4∶3. Non scrive progetti né produce immagini.
