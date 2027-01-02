# Studio 1.1 · archivio di scene

Ogni scena ha una sequenza indipendente di revisioni nel progetto locale. La prima revisione di `Orbita` si trova in `Studio11/Orbita/v000001.json`. L’archivio è separato dalle versioni di Solidi e dalle uscite multimediali.

## Salva e riapri la stessa revisione

Il modulo interno `engine/studio11/archive.js` espone tre funzioni sincrone. Il progetto deve già esistere. In questo esempio `scene` è la scena preparata dal motore.

```js
import {save, load, list} from './engine/studio11/archive.js'

const saved = save('officina', 'Orbita', scene)
const exact = load('officina', saved.name, saved.revision)
const history = list('officina')
```

Conserva `name`, `revision`, `sha256` e `file` restituiti da `save`. Il percorso è relativo al progetto. Per ripetere una lavorazione passa sempre il numero della revisione. Omettendolo, `load` sceglie la revisione più recente. Restituisce la scena, senza i dati dell’archivio. Una modifica in memoria diventa una nuova revisione solo con un nuovo salvataggio.

`list` verifica le revisioni e restituisce gli stessi quattro campi per ciascuna, in ordine di nome e poi dalla revisione più alta alla più bassa. Se l’archivio è vuoto restituisce un elenco vuoto. La lettura non crea cartelle.

## Integrità e limiti

Il nome della scena inizia con una lettera ASCII, seguita da lettere ASCII, cifre, trattini o trattini bassi, per un massimo di 64 caratteri. Usa la grafia esatta anche su Mac. Le revisioni vanno da 1 a 999999.

Il contenuto è un oggetto JSON di soli dati. Per una mesh usa normali array di numeri finiti. La verifica geometrica spetta al motore. L’archivio rifiuta codice, campi dinamici, chiavi del prototipo, collegamenti esterni nel filesystem e array con elementi mancanti. I percorsi eventualmente contenuti nelle stringhe restano testo.

L’impronta SHA-256 usa i byte UTF-8 di `JSON.stringify(scene)`. La lettura confronta anche progetto, nome, revisione e formato esatto del documento. Riscrivere un file a mano, formattarlo o spostarlo sotto un altro nome interrompe la verifica. L’impronta rileva alterazioni accidentali e non certifica l’autore.

Il salvataggio verifica l’ultima revisione e pubblica il nuovo file senza sovrascrivere una versione già presente. Se due processi tentano lo stesso numero, rileggi la cronologia prima di riprovare. Un errore di integrità richiede il controllo della copia originale.

Ogni revisione, compresi i metadati, può occupare al massimo 8 MiB. La scena ha profondità massima 48 e un milione di valori. Una singola operazione esamina al massimo 32.768 voci di directory e legge al massimo 1024 revisioni e 64 MiB. In caso di limite l’operazione segnala un errore. Per un archivio grande apri direttamente la revisione desiderata.
