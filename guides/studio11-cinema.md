# Vision 1.1 · Camera

Per una carrellata intorno al prodotto, fissa prima il punto da guardare. Sposta `eye` a sinistra e a destra, avvicinalo nella chiave centrale e stringi il campo con `fov`. Alza `target` per passare dalla base a un dettaglio. Mantieni lo stesso `up` nelle chiavi se vuoi usare il verticale del mondo come riferimento. Per un giro sopra il soggetto puoi omettere `up` nelle chiavi successive alla prima. La camera conserva l'orientamento trasportandolo da una chiave alla successiva.

## Esempio locale

Da `engine/studio11/cinema.js` importa `run` per il controllo e `cameraAt` per il fotogramma. L'oggetto seguente è l'input di `run`.

```json
{
  "track": [
    {"time":0, "eye":[-2,0.6,3], "target":[0,0.2,0], "up":[0,1,0], "fov":48},
    {"time":1.2, "eye":[0,1.1,2.4], "target":[0,0.45,0], "up":[0,1,0], "fov":36, "roll":7},
    {"time":3, "eye":[2,0.7,2], "target":[0,0.3,0], "up":[0,1,0], "fov":44}
  ],
  "time":1.5, "margin":0.1, "obstacles":[{"center":[0,0.4,0],"radius":0.8}]
}
```

`run(input)` restituisce `camera`, `time`, la distanza di mira in metri `focusDistance` e `clearance`. La mira orienta l'inquadratura. L'ottica e la profondità di campo dipendono dal renderer.

`cameraAt(input.track, indice / fps)` restituisce solo `{eye,target,up,fov}`. Ogni fotogramma è indipendente. Puoi saltare avanti o indietro e riprendere la stessa traiettoria. La camera mantiene la prima e l'ultima posa fuori dall'intervallo. Con una chiave resta fissa.

## Chiavi e limiti

- Da 1 a 1024 chiavi in ordine crescente, in secondi da 0 a 10 milioni, distanziate di almeno 0,1 microsecondi. Il tempo di controllo di `run` vale 0 se omesso.
- `eye` e `target` sono obbligatori, in metri XYZ, con Y verso l'alto. Ogni componente ha modulo massimo 1 milione. La prima chiave assume Y come riferimento di orientamento, Z quando guarda quasi in verticale. Un `up` esplicito deve essere diverso da zero e non parallelo alla mira.
- `fov` verticale da 1° a 175°, 45° se omesso. `roll` in gradi attorno alla direzione di sguardo secondo la mano destra, da −36000 a 36000, 0 se omesso. Usa 0 e 360 per un giro completo. L'uscita incorpora il rollio in `up`.
- Posizione, mira, campo e rollio seguono cubiche monotone per componente con velocità continua e partenza e arrivo a riposo. La velocità lungo il percorso può variare. Per un'orbita ampia aggiungi chiavi intermedie. Il controllo conservativo richiede che, su ogni tratto, la proiezione della mira sulla bisettrice delle due direzioni resti almeno 0,01 mm. Evita così di passare attraverso il bersaglio o di invertire lo sguardo in un solo tratto.

## Ostacoli

`obstacles` accetta fino a 64 sfere statiche con centro XYZ e raggio da 10⁻⁸ a 10⁶ metri. `margin` amplia i raggi da 0 a 10⁶ metri. Il controllo segue l'intera curva dell'occhio, inclusi gli intervalli fra i fotogrammi. La visibilità del soggetto, il volume dell'obiettivo e gli ostacoli mobili restano da verificare separatamente.

Procedi se `clearance.clear` è vero. Nelle segnalazioni `segment` e `obstacle` partono da zero. `contact` indica una posizione entro il raggio ampliato. `uncertain` richiede una verifica più precisa. Il controllo usa i limiti delle cubiche suddivise fino a profondità 16. A 32 segnalazioni o oltre 32768 controlli, `complete` e `clear` diventano falsi. Senza ostacoli il controllo è vuoto.
