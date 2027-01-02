# Vision · Descrivere i solidi

Passa un oggetto JSON a `normalizeScene`, esportata da `engine/solids/schema.js`. Ricevi una scena indipendente e immutabile. Per modificarla, cambia la descrizione originale e convalidala ancora. La funzione rifiuta proprietà sconosciute, riferimenti mancanti, tipi errati, numeri fuori intervallo o non finiti.

La scena minima è `{"objects":[{}]}`. Mostra una sfera grigia al centro, illuminata da una sorgente calda. Questo esempio aggiunge una base con bordi arrotondati e inclina un anello.

```json
{
  "schema": "roccia.solids/1",
  "materials": {
    "ottone": {"color":"#d99d50","roughness":0.24,"metalness":0.9}
  },
  "objects": [
    {"id":"base","shape":"box","center":[0,-0.73,0],"size":[2,0.2,2],"round":0.04},
    {"id":"anello","shape":"torus","size":[1.2,0.2,1.2],"material":"ottone"}
  ],
  "tracks": [
    {"path":"objects.anello.rotation","keys":[[0,[0,0,0]],[2,[75,0,0]]],"ease":"smooth"}
  ]
}
```

## Misure e orientamento

Y indica l'alto. Ogni centro parte da `[0,0,0]`. Le rotazioni sono in gradi attorno al centro, prima X, poi Y, infine Z. Il campo `size` degli oggetti contiene gli ingombri totali lungo gli assi locali. Ogni componente è compresa fra 0,0001 e 1 000 000 unità. Ogni coordinata e rotazione può arrivare a ±1 000 000.

| Forma | Misura iniziale | Come interpretarla |
| --- | --- | --- |
| `sphere` | [1,1,1] | I tre diametri possono differire per formare un ellissoide. |
| `box` | [1,1,1] | `round` va da zero a metà del lato minore. È il raggio assoluto del bordo. |
| `cylinder` | [1,1,1] | L’altezza è Y. X e Z sono i diametri della base, anche ellittica. |
| `capsule` | [1,2,1] | X e Z sono uguali. Y comprende le due calotte e deve essere almeno pari a X. |
| `torus` | [1,0.25,1] | X e Z indicano lo stesso diametro esterno, maggiore del doppio di Y, il diametro del tubo. |

Usa da 1 a 512 oggetti. Se mancano forma e identificativo, il motore usa `sphere` e un nome progressivo da `object-1`. Assegna nomi espliciti alle parti animate per mantenerli stabili quando cambi l'ordine degli oggetti. Gli identificativi di oggetti e materiali ammettono da 1 a 64 caratteri ASCII, con lettere, numeri, trattino basso e trattino dopo il primo carattere. Devono essere unici nel proprio gruppo. I nomi riservati dei prototipi JavaScript sono esclusi.

## Luce e camera

Usa colori sRGB a sei cifre esadecimali. Lo sfondo iniziale è `#24222a`. La luce ambiente `ambient` parte da 0,2 e ammette 0–100. L'esposizione `exposure` parte da 0 e ammette da −20 a +20 stop.

- La camera guarda da `eye: [3,2,5]` verso `target: [0,0,0]`. Il vettore `up: [0,1,0]` orienta l'immagine. Tieni distinti occhio e bersaglio e scegli un vettore verticale non nullo e non parallelo alla direzione di vista. Il campo `fov` parte da 38° e ammette 1–175°. L'apertura `aperture` va da 0 a 10 000. La distanza di fuoco `focus` parte da 6 e ammette da 0,0001 a 1 000 000.
- Se ometti `lights` ottieni una luce a `[3,6,4]` con `color` pari a `#fff2e4`, `power` 50 e `radius` 1. Usa un elenco vuoto per spegnere le luci dirette. Inserisci fino a 16 luci con potenza tra 0 e 100 000 000 e raggio tra 0 e 1 000 000.
- Vetro liscio su CPU. Imposta `transmission` tra 0 e 1, `ior` tra 1 e 3 e `absorption` con tre coefficienti RGB da 0 a 100 000 per unità di scena. I valori iniziali sono 0, 1,5 e [0,0,0]. Per la trasmissione positiva serve metalness 0. Vedi [luci e materiali](solids-shade.md).
- Ogni materiale parte da `#dadada`, `roughness` 0,35, `metalness` 0 ed `emission` 0. Rugosità e metallicità ammettono 0–1, emissione 0–100 000. Il limite è 512 materiali. Se occupi tutti i posti e usi il nome implicito `default`, includilo nella tabella.

## Uscita

Il campo `size` alla radice indica larghezza e altezza intere in pixel, da 16 a 4096 ciascuna. La scena parte da 640 × 360, 30 fps, durata di 2 secondi, 4 campioni per pixel e seme 1. Puoi scegliere 1–60 fps anche frazionari, durata fra 0,01 e 300 secondi, 1–256 campioni interi e un seme intero fra 0 e 4 294 967 295. Parti con pochi campioni e verifica un fotogramma prima di aumentare la risoluzione. La convalida della scena non stima la memoria o il tempo di rendering.
