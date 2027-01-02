# Da una nuvola RVP a una scena di solidi

Con `solid_studio` puoi far staccare gocce di metallo da un oggetto, distribuire perle sulla sua superficie o sollevare una scia di polvere. Il parametro `layer` legge le posizioni da un modello del progetto e crea una sfera tridimensionale per ogni punto selezionato. Le sfere partecipano alle intersezioni, alle ombre e ai riflessi insieme agli altri solidi.

## Esempio · scintille dal meridiano

Segui la [prova di Orbita](solids.md) fino all’esportazione del modello. Usa il progetto e il percorso restituito da `model`. Verifica con `particle_catalog` quale parte vuoi campionare. Nell’esempio il meridiano è la parte 14. Se parti da una nuvola tua puoi omettere `part` per scegliere punti da tutto il modello.

```json
{
  "op": "validate",
  "project": "officina",
  "name": "scintille",
  "example": "orbit",
  "layer": {
    "file": "assets/orbita-v000001.rvp",
    "part": 14,
    "count": 96,
    "seed": 42,
    "radius": 0.023,
    "material": "gold",
    "drift": [0, 0.16, 0.3],
    "spread": 0.55,
    "start": 0.25,
    "end": 1.75
  }
}
```

Nel risultato, `layer.total` conta tutte le righe del file, `eligible` quelle della parte e `added` le sfere inserite. Con almeno 96 punti nel meridiano, i 72 oggetti iniziali diventano 168. `animated` conta le tracce aggiunte e `materialsAdded` i nuovi materiali.

1. Ripeti la richiesta con `op` uguale a `preview`. Aggiungi `seconds` al livello principale. Confronta 0,25 e 1,75 secondi per osservare la dispersione.
2. Torna alla richiesta di convalida, sostituisci `validate` con `save` e conserva il numero di revisione. A ogni chiamata con `layer` viene letto il file presente in quel momento.
3. Per la foto o il film usa la revisione salvata. Contiene posizioni, materiali e movimenti completi. Il rendering è indipendente dal file RVP originale.

```json
{"op":"photo","project":"officina","name":"scintille","revision":1,"seconds":1.4,"temporal":4,"shutter":0.5}
```

## Scegliere punti e movimento

| Campo | Effetto |
| --- | --- |
| `file` | Obbligatorio. Un file RVP1 o RVP2 nel progetto, sotto `assets/`, senza collegamenti simbolici o fisici aggiuntivi. |
| `part` | Un ID numerico intero da 0 a 16777215. Una parte assente genera errore. |
| `count` | Numero massimo di sfere. Di base 128, ridotto se manca spazio per oggetti o tracce. Ogni riga viene scelta al massimo una volta. |
| `seed` | Intero da 0 a 4294967295. Di base vale il seme della scena. Con lo stesso file, seme e parte, aumentando il conteggio si mantengono le prime sfere e i loro spostamenti. |
| `prefix` | Prefisso degli ID, di base `dust`. Il suffisso indica l’indice originale della riga, da zero. Scegli un prefisso libero, massimo 48 caratteri. |
| `scale`, `offset` | Ogni posizione è moltiplicata per un fattore positivo, di base 1. Poi si somma il vettore XYZ, di base zero. |
| `radius` | Raggio comune in unità di scena dopo il posizionamento, di base 0,02. Rimane costante quando cambia `scale`. |
| `material` | Nome di un materiale già in scena. Omettilo per ricavare tinta RGB e metallicità dalle righe RVP. Le normali sono quelle delle sfere e la luce è calcolata dalla scena. |
| `drift`, `spread` | Spostamento XYZ comune e raggio massimo della dispersione individuale, in unità di scena. La dispersione segue una distribuzione uniforme nel volume di una sfera. Di base entrambi valgono zero e le sfere restano ferme. |
| `start`, `end`, `ease` | Istanti in secondi, dal primo all’ultimo istante della scena come impostazione iniziale. Il moto è graduale con `smooth` oppure uniforme con `linear`. Prima e dopo il movimento la posizione resta fissa. |

## Limiti

Usa `layer` insieme a `project` e una sorgente `scene`, `example`, `build` o `extension`. Per modificare le sfere con `edit` salva prima la composizione. Il movimento è definito con due chiavi per sfera. Gli urti e il trascinamento da altre parti animate richiedono una regia separata.

La scena completa può contenere 512 oggetti, 512 materiali, 4096 tracce e 65536 chiavi. Se un conteggio esplicito supera lo spazio disponibile, riducilo. Se ci sono troppi colori diversi, scegli un materiale comune. Per nuvole dense e movimenti di massa usa il [percorso a particelle](particles.md).

Verifica locale con `node tests/solids/test-particle-layer.js`. La prova genera solo file di esempio in una cartella temporanea.
