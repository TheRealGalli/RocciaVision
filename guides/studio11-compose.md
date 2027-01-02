# Lumi sulle superfici e particelle nello spazio

Usa `compose` per unire scintille, fili luminosi o una nuvola di punti al fotogramma delle superfici. Il motore conserva il colore lineare fino alla fine della composizione. Un punto dietro una parete può apparire solo nei pixel dove la parete si interrompe.

## Prova la profondità

Questi argomenti per la verifica `run` simulano un piano a tre metri dalla camera. Il punto arancione è davanti, quello azzurro dietro.

```json
{
  "width": 64,
  "height": 40,
  "camera": {"eye":[0,0,3],"target":[0,0,0],"up":[0,1,0],"fov":48},
  "background": "#10131b",
  "plane": 3,
  "bloom": 0.2,
  "exposure": 0,
  "points": [
    {"position":[-0.55,0,0.4],"radius":0.19,"color":"#ef721a","intensity":3},
    {"position":[0.55,0,-0.4],"radius":0.19,"color":"#34bcff","intensity":3}
  ]
}
```

Leggi `stats.visible` e `stats.occluded`. Valgono entrambi 1. Porta `plane` a 4 per vedere entrambi i punti, oppure omettilo per misurare la scena senza ostacoli. Il risultato include il pixel più brillante, con origine in alto a sinistra. La prova accetta fino a 512 pixel per lato.

## Comporre un fotogramma

Usa le stesse dimensioni e la stessa camera del raster. Il piano della prova è sostituito dalle distanze delle superfici reali.

```js
import {raster} from './engine/studio11/raster.js'
import {compose} from './engine/studio11/compose.js'

const {rgb,depth} = raster({width,height,camera,draws,shade,background})
const {rgba,stats} = compose({width,height,camera,rgb,depth,points,bloom:0.15,exposure:0})
```

- `position` e `radius` sono in metri. La dimensione proiettata varia con la distanza lungo l’asse della camera. La copertura è integrata sul pixel anche quando il punto è più piccolo di un pixel.
- `color` è un colore sRGB esadecimale. `intensity` moltiplica la sua luce lineare. Le particelle sommano luce tra loro. Per oggetti opachi che si nascondono a vicenda usa le mesh.
- `exposure` in EV varia da −20 a +20. Un incremento di 1 raddoppia la luce prima della compressione delle alte luci. Il valore iniziale è zero.
- `bloom` da 0 a 2 aggiunge un alone alle zone brillanti dopo la verifica della profondità. Parti da zero, controlla il profilo e aumenta gradualmente. Il contributo al filtro è limitato a 16 per canale. L’alone può oltrepassare il bordo di una superficie anche se la sorgente resta visibile solo in parte.

Il risultato `rgba` usa quattro byte per pixel, colori sRGB e alfa opaco. I buffer di ingresso restano invariati. `rgb` contiene tre canali lineari non negativi e `depth` contiene profondità positive o infinito per lo sfondo, entrambi in `Float32Array`. La profondità è la distanza lungo la direzione di vista. A parità di profondità prevale la superficie.

## Leggere il costo

`visible` conta i punti che superano il test di profondità in almeno un pixel. `partial` è la parte di questi punti coperta da geometria in alcuni pixel. `occluded` conta i punti interamente nascosti e `clipped` quelli fuori quadro o prima del piano vicino, a un centimetro dalla camera. I conteggi geometrici includono anche i punti di intensità zero.

Il limite è di 4096 pixel per lato, 9 milioni di pixel totali e 100000 punti. `tests` somma le aree proiettate da controllare, con un tetto di 33554432 pixel per fotogramma. `contributions` conta i pixel dei punti che superano la profondità. Se il limite viene raggiunto avvicinando la camera, riduci il raggio o il numero delle particelle.

Esegui `node tests/studio11/test-compose.js` per controllare i bordi, la prospettiva, l’occlusione parziale, l’alone e la conversione del colore.
