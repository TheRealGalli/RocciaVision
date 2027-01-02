# Intersezioni dei solidi

`buildWorld(scene.objects)` prepara una copia delle geometrie normalizzate. Ricostruiscila dopo aver valutato le tracce di ogni fotogramma. Mantieni i raggi nel sistema mondo e normalizza il vettore direzione per ottenere distanze in unità mondo.

```js
import {buildWorld} from './engine/solids/geometry.js'
const world = buildWorld(scene.objects)
const h = world.hit([0,0,4], [0,0,-1])
if (h) console.log(scene.objects[h.index].id, h.t, h.point, h.normal)
```

- `hit(origin,dir,tMin=1e-5,tMax=Infinity)` restituisce il primo punto dell'intervallo chiuso oppure `null`. La normale è unitaria, rivolta all'esterno anche in uscita. Su una coincidenza esatta prevale l'indice più basso dell'elenco iniziale.
- `occluded(origin,dir,tMin,tMax)` usa gli stessi limiti e si ferma alla prima intersezione utile per l'ombra. Per il segmento verso una luce conviene arretrare il limite superiore di una piccola distanza e spostare l'origine fuori dalla superficie.
- `prepare(object,index)` fornisce al backend GPU gli stessi ingombri, le semidimensioni e la matrice di rotazione dal mondo al sistema locale. I test delle intersezioni CPU usano numeri JS in doppia precisione.

## Come viene calcolato il profilo

La gerarchia di ingombri allineati agli assi (BVH) divide i centri sulla direzione più estesa e attraversa per primo il ramo orientato verso l'origine del raggio. I nodi foglia contengono fino a tre forme. Le query riutilizzano uno spazio di lavoro interno sincrono.

L'ellissoide e il cilindro ellittico vengono risolti tramite la distanza minima della retta dal centro nel sistema normalizzato. Il cilindro considera anche le basi. Il raccordo di un parallelepipedo è l'insieme dei punti a distanza costante dal nucleo interno. Tra due attraversamenti dei sei piani del nucleo la distanza al quadrato è una quadratica. Lo stesso metodo vale per la capsula quando il nucleo diventa un segmento.

Il toro ha asse Y. Il raggio del tubo è metà della seconda dimensione e il raggio principale è metà della differenza fra prima e seconda dimensione. La retta è traslata rispetto al punto più vicino al centro. La derivata della quartica individua intervalli monotoni. Ai loro estremi si controlla anche la tangenza. All'interno si usa Newton limitato con bisezione sulla distanza dalla circonferenza principale. Un raggio può attraversare quattro superfici in ordine.

## Verifica e limiti

`node tests/solids/test-geometry.js` copre le cinque forme, raggi obliqui con verifica indipendente tramite distanza, rotazioni XYZ, tangenti, raggi interni, ombre limitate e confronto della BVH con oggetti singoli. La posizione di uno spigolo vivo non determina una normale unica. Il parallelepipedo privilegia la faccia attraversata più frontalmente, il cilindro la base. I raccordi più piccoli della precisione delle semidimensioni sono trattati come spigoli vivi. Per dettagli minuscoli rispetto alle coordinate della scena, avvicina l'insieme all'origine. Geometrie animate sovrapposte restano solidi indipendenti.
