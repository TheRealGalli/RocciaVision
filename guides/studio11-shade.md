# Studio 1.1 · Rame e acciaio

La luce scorre sul metallo quando cambiano l'inquadratura o le normali del pezzo. Lo studio virtuale usa cinque pannelli fissi, compresa una striscia verticale fredda e un controluce ambrato. Parti con questi da soli. Aggiungi un punto luce solo se un particolare rimane troppo scuro.

## Due materiali di partenza

```json
{
  "rame": {
    "color": "#e38b55", "metalness": 0.97, "roughness": 0.27, "emission": 0,
    "anisotropy": 0.66, "brushed": 0.4, "brushAxis": [0, 1, 0]
  },
  "acciaio": {
    "color": "#b8c5ce", "metalness": 0.94, "roughness": 0.24, "emission": 0,
    "anisotropy": 0.52, "brushed": 0.25, "brushAxis": [0, 1, 0]
  }
}
```

- `color` è un colore sRGB esadecimale a sei cifre. Con `metalness` vicino a 1 colora soprattutto i riflessi. A 0 prevale il colore diffuso.
- `roughness` va da 0 a 1. Aumentala per allargare le alte luci. Le sorgenti puntiformi mantengono un minimo di rugosità per evitare picchi infiniti.
- `anisotropy` va da −1 a 1. A 0 i riflessi si allargano in modo uniforme. Un valore positivo li allarga lungo la proiezione di `brushAxis` sulla superficie. Il segno negativo scambia gli assi.
- `brushed` va da 0 a 1 e controlla la microstruttura. Per un cilindro verticale, `brushAxis: [0,1,0]` dà segni orizzontali. Sul coperchio il dettaglio sfuma. L'asse è un vettore mondo diverso da zero.
- `emission` da 0 a 100000 moltiplica il colore lineare del pezzo e si somma alla luce riflessa. Per una spia prova 2, poi valuta il bagliore in composizione. Il pezzo emissivo non illumina i vicini.

## Prova locale

```js
import {createShader, example, run} from './engine/studio11/shade.js'
const probe = run(example)
const shade = createShader({
  camera: example.camera,
  lights: [{position:[1, 2, 1], color:'#ffe5cd', power:3}],
  time: 0
})
const rgb = shade(example.position, example.normal, example.material)
```

`run` valuta un punto e restituisce `linearRGB` e `luminance`. Il campione di rame di esempio vale circa [2.402, 0.753, 0.246]. Passa `shade` a `raster` e lascia a `compose` la conversione finale in sRGB. Tagliare i valori a 1 prima della composizione perde i riflessi intensi.

Crea il callback una volta per fotogramma. Mantieni gli stessi oggetti materiale durante la rasterizzazione, perché i coefficienti vengono calcolati al primo uso. Le posizioni sono in metri. La normale viene normalizzata e orientata verso l'occhio. `lights` aggiunge fino a 16 punti con potenza tra 0 e 100000000 e attenuazione 1/(d² + 0,01). `time` è in secondi. Il tempo da solo lascia stabili i campioni.

## Limiti

La riflessione dei pannelli usa una stima filtrata dell'ambiente. Le luci puntiformi usano GGX anisotropo, mascheramento di Smith correlato e Fresnel di Schlick. Il callback non riceve la geometria circostante, quindi ombre portate, riflessi degli altri oggetti e rifrazione richiedono un passaggio diverso. Per vetri e riflessi tracciati su primitive analitiche usa [Solid Studio](solids.md).

La grana è ancorata allo spazio mondo e può scorrere sul pezzo se lo trasli. Per primi piani in movimento riduci `brushed`, prova due fotogrammi vicini e verifica la continuità. Il filtro del dettaglio stima una ripresa alta 720 pixel.

Esegui `node tests/studio11/test-shade.js` per controllare i due metalli, l'orientamento della spazzolatura, la risposta alla luce, l'emissione e i limiti numerici.
