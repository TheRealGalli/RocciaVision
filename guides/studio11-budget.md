# Vision 1.1 · Preventivo di una ripresa

Usa `run(input)` per controllare una foto o un film prima di costruire i buffer di lavoro. Il calcolo usa soltanto i numeri forniti e restituisce JSON. La stessa richiesta dà lo stesso risultato su ogni macchina. Non legge la memoria del computer, i file o i progetti. Non avvia il render.

## Un film di tre secondi

```json
{
  "width": 1920, "height": 1080, "frames": 72, "fps": 24,
  "instances": 40, "triangles": 28000, "vertices": 16200, "points": 1200,
  "ss": 2, "temporal": 2, "ramMiB": 8192
}
```

Dalla cartella del motore puoi provare l'esempio in un modulo ESM.

```js
import {run, example} from './engine/studio11/budget.js'
const plan = run(example)
console.log(plan.pass, plan.internal, plan.work, plan.memory)
const heavy = run({...example, ss:3})
if (heavy.fallback) console.log(heavy.reasons, run(heavy.fallback).pass)
```

La prima richiesta usa 3840 × 2160 pixel interni. I 72 fotogrammi richiedono 144 passaggi temporali e 1.194.393.600 campioni di pixel. Il preventivo di memoria è di 777.405.952 byte. Con `ss:3` il lato lungo sale a 5760 pixel. La seconda richiesta restituisce `pass:false` e propone `ss:2` a parità di formato, durata e geometria.

## Come preparare i dati

- `width` e `height` sono le dimensioni finali in pixel. `frames:1` indica una foto. Da 2 a 18.000 fotogrammi l'[esportatore](studio11-export.md) crea un film e richiede entrambi i lati pari e di almeno 16 pixel. Passa sempre `fps` da 1 a 60, anche frazionario.
- `ss` moltiplica entrambi i lati per 1, 2 o 3. Con 2 il numero di pixel interni quadruplica. Ogni lato interno deve rimanere entro 4096 e il prodotto entro 9.000.000. `temporal` indica i passaggi effettivi per fotogramma, da 1 a 8.
- Calcola i dati geometrici della posa più impegnativa. Conta in `instances` ogni istanza disegnata e somma i suoi triangoli e vertici in `triangles` e `vertices`, anche se riusi la stessa mesh. Dieci copie di un pezzo da 600 triangoli contano 6000 triangoli. Il limite complessivo è di 16.384 istanze, 2 milioni di triangoli, 2 milioni di vertici e 100.000 particelle in `points`. Con sole particelle passa zero per istanze, triangoli e vertici.
- `ramMiB` è la memoria totale in MiB. Se manca, il calcolo assume 8192 MiB e lo segnala in `warnings`. Salvo `fps`, tutti i campi richiedono interi. Chiavi sconosciute, quantità negative o dati non numerici producono un errore. Per poter segnalare anche richieste eccessive il diagnostico accetta in ingresso fino a 16.384 per lato finale, 100.000 fotogrammi, 240 fps, 100 milioni per contatore geometrico e 4.194.304 MiB di RAM. Restano validi i limiti di render più bassi.

## Come leggere il preventivo

`pass` indica il rispetto dei limiti numerici e della quota prudenziale di memoria. Leggi `reasons` se è falso. `fallback` contiene una nuova richiesta completa da controllare e applicare esplicitamente. La proposta prova prima a ridurre i campioni, poi la risoluzione. Verifica le proporzioni dopo gli arrotondamenti ai lati pari. La proposta mantiene la geometria, il numero di fotogrammi e la loro frequenza. Se la scena richiede interventi su questi elementi, oppure la memoria risulta insufficiente anche al formato minimo, `fallback` è nullo. Per ridurre i triangoli consulta i [livelli di dettaglio](studio11-lod.md).

`memory.workingBytes` stima un solo lavoro alla volta. Comprende 192 MiB di base, 1024 byte per istanza, 128 per vertice, 48 per triangolo e 256 per punto. Per pixel interno riserva 44 byte per colore HDR, profondità e composizione, più 12 con accumulo temporale. Per pixel finale aggiunge 12 byte se si riduce la risoluzione e 16 per l'uscita fotografica o 40 per il film. I passaggi temporali riutilizzano i buffer e i fotogrammi passano all'encoder in sequenza. `allowanceBytes` riserva al lavoro un quarto della RAM fino a 8 GiB inclusi, poi la metà. `deficitBytes` indica lo sforamento della quota. Processi concorrenti, memoria degli oggetti JavaScript e codec possono cambiare il picco reale.

`work.seconds` è la durata del film, nulla per una foto. `rawRgbaBytes` esprime il peso di tutti i fotogrammi grezzi. Il peso del file compresso e il tempo di elaborazione dipendono dalla scena. `warnings` richiama anche i limiti verificabili solo durante la preparazione e il disegno, come i 262.144 vertici per singola mesh, la copertura proiettata delle particelle e la sovrapposizione dei triangoli. Prova il fotogramma più denso prima di avviare un film lungo.

La stima di Studio distingue i campioni temporali in `work.passes` dai passaggi di geometria in `work.geometryPasses`. Il campo facoltativo `lights` conta le luci da 0 a 16. In modalità automatica occorrono almeno 8 luci, 128 istanze e 262.144 pixel interni per attivare il passaggio preliminare di profondità. La sua attivazione richiede due visite. Se manca il numero delle luci, il preventivo isolato assume il disegno diretto. Nel server la scena fornisce il numero delle luci configurate, comprese le due del fascio quando presente. Per confrontare entrambi i percorsi usa `settings.visibility` con `direct` o `prepass`. Vertici, triangoli e istanze sono conteggi lordi prima dello scarto dei pezzi fuori campo. I campioni di colore e i punti si contano una volta per posa. Vedi anche [il confronto tra macchine](studio11-comparisons.md).
