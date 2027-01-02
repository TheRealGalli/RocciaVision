# Strands · Fasci luminosi su un percorso 3D

`engine/studio11/strands.js` esporta `run(input)` ed `example`. Ogni chiamata calcola un fotogramma in memoria a partire dal tempo assoluto. Puoi campionare in qualunque ordine e tornare allo stesso fotogramma senza conservare stato.

## Esempio · Telaio di luce

Due bocche di una macchina immaginaria si fronteggiano lungo X. Tre fasci escono dall'apertura sinistra, si sollevano e si intrecciano in profondità, poi convergono all'apertura destra. Il colore passa dall'azzurro all'ambra. È un effetto grafico procedurale. La geometria della macchina resta a cura della scena.

```json
{
  "points":[[-1.4,0,0],[-0.85,0.04,0.12],[-0.22,0.42,-0.18],[0.56,0.24,0.14],[1.4,0,0]],
  "time":2.5, "duration":2, "bundles":3, "strands":5, "samples":241,
  "spread":0.115, "width":0.024, "radius":0.009, "twist":1.75, "speed":0.18,
  "color":"#59e5ff", "endColor":"#ffb45c", "intensity":1.6, "pulse":0.75, "frequency":1.2
}
```

```js
import {run, example} from './engine/studio11/strands.js'
const complete = run(example)                       // 3 615 punti
const halfway = run({...example, time:1})           // 1 815 punti
const frame = i => run({...example, time:i/30})    // 30 fotogrammi al secondo
```

## Ingresso JSON

Sistema XYZ destrorso con Y verso l'alto. Scegli una stessa unità mondo per percorso, distanze e raggi. Tutti i numeri devono essere finiti. Il modulo rifiuta i campi sconosciuti.

| Campo | Valore iniziale | Significato e limiti inclusivi |
| --- | --- | --- |
| `points` | obbligatorio | Da 2 a 256 terne [x,y,z] ordinate, coordinate entro ±1 000 000, distanza fra punti consecutivi almeno 10⁻⁸ |
| `time` | 0 | Tempo in secondi, da 0 a 1 000 000 |
| `duration` | 0 | Secondi di crescita, da 0 a 1 000 000. Zero rende subito disponibile il percorso intero |
| `growth` | 1 | Quota visibile da 0 a 1, moltiplicata per `min(time / duration, 1)` quando la durata è positiva |
| `bundles` | 3 | Numero intero di fasci, da 1 a 64 |
| `strands` | 4 | Filamenti per fascio, intero da 1 a 64 |
| `samples` | 161 | Punti per filamento completo, intero da 2 a 40 000, estremi inclusi |
| `spread` | 0,1 | Raggio massimo dell'orbita dei fasci attorno alla curva, da 0 a 10 000 |
| `width` | 0,025 | Raggio locale dei filamenti nel fascio, da 0 a 10 000. Con un solo filamento vale di fatto zero |
| `radius` | 0,008 | Raggio di ciascun punto in unità mondo, da 10⁻⁹ a 10 000 |
| `twist` | 2 | Giri lungo l'intero percorso, da −100 a 100 |
| `speed` | 0,2 | Giri al secondo, da −100 a 100. Il segno inverte la rotazione |
| `color` | `#72e5ff` | Colore iniziale sRGB in formato `#rrggbb` |
| `endColor` | come `color` | Colore finale sRGB. La sfumatura interpola in RGB lineare |
| `intensity` | 1 | Intensità massima per punto, da 0 a 10 000 |
| `pulse` | 0,5 | Profondità della modulazione luminosa da 0 a 1. Zero mantiene la luce uniforme |
| `frequency` | 1 | Frequenza da 0 a 100 Hz. Zero ferma il movimento dell'onda luminosa |

## Uscita e limiti

Il risultato è `{points:[{position:[x,y,z],color:'#rrggbb',radius:numero,intensity:numero}, …]}`. I punti sono ordinati per fascio, filamento e distanza dall'origine. A crescita nulla la lista è vuota. Per una frazione visibile positiva `g` ogni filamento ha `1 + ceil(g × (samples − 1))` punti, con correzione degli arrotondamenti sugli interi. La punta avanza tra due campioni aumentando d'intensità. I campioni precedenti mantengono le proprie coordinate lungo il percorso. Gli indici globali dei filamenti successivi cambiano durante la crescita.

Il prodotto `bundles × strands × samples` deve essere al massimo **40 000**, anche a crescita parziale. Un valore maggiore genera un errore prima della costruzione della curva. Un punto ha raggio costante in unità mondo. Per un filo continuo aumenta i campioni se la distanza tra punti adiacenti supera il diametro.

Il percorso interpola i controlli con una curva Catmull–Rom centripeta, approssimando la lunghezza con 32 intervalli per tratto. Un riferimento trasportato lungo la curva mantiene la sezione orientata anche sui tratti verticali. Il gruppo locale ruota in senso opposto al doppio della velocità angolare dei fasci. Le distanze laterali si annullano alle due bocche, dove più punti coincidono. Inversioni esatte del percorso possono produrre cuspidi. Il modulo non calcola collisioni, auto-intersezioni o dinamica fisica.

Per fermare ogni movimento dopo la crescita usa `speed:0` e `frequency:0`. Per controllare a mano la lunghezza imposta `duration:0` e varia `growth`. Esegui `node tests/studio11/test-strands.js` per le prove numeriche.
