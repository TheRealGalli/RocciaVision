# Individuare un contatto fra due fotogrammi

Usa `sweep_check` per muovere una sfera di controllo contro una o più sfere ferme. Puoi provare un perno in traslazione, il movimento di una punta rispetto a un fermo o il passaggio di un oggetto di gioco davanti a un bersaglio. Il comando opera in memoria e non genera file.

## Movimento lineare

```json
{
 "unit":"mm",
 "probe":{"center":[0,0,0],"radius":0.01},
 "stops":[{"center":[5.2,0,0],"radius":0.01}],
 "motion":{"shift":[10,0,0]},
 "duration":1,"fps":24,"easing":"linear"
}
```

La sfera percorre 10 mm in un secondo. L’intervallo di interferenza inizia a 0,518 s e finisce a 0,522 s. I campioni di inizio fotogramma sono a 0,500 e 0,54167 s. Il risultato include il contatto in `first` e riporta `firstSample` e `lastSample` nulli perché nessuno dei due campioni cade nell’intervallo.

## Movimento intorno a un asse

```json
{
 "unit":"m",
 "probe":{"center":[1,0,0],"radius":0.05},
 "stops":[{"center":[0,1,0],"radius":0.05}],
 "motion":{"pivot":[0,0,0],"axis":[0,0,1],"degrees":180},
 "easing":"smooth","duration":2,"fps":30
}
```

L’asse passa per `pivot` nella direzione `axis`. Una rotazione positiva segue la regola della mano destra. Qui il centro passa per il bersaglio a un secondo. Inverti il segno dei gradi per percorrere la semicirconferenza opposta. Controlla tutta la corsa anche se l’inizio e la fine sono liberi.

- Specifica una sola unità di lunghezza, a scelta tra `mm`, `cm`, `m`, `in` e `unit`. Non avvengono conversioni. Usa XYZ e una scala locale. Coordinate entro ±1.000.000. Raggi e margine `clearance` da 0 a 1.000.000. Da 1 a 64 ostacoli.
- Fornisci uno spostamento non nullo oppure una rotazione non nulla entro ±360°. Una sola traiettoria per richiesta. Puoi percorrerla più volte, invertirla e fermarti con le chiavi descritte sotto.
- Durata da 0,001 a 900 secondi, predefinita 1. Da 1 a 240 fps, predefiniti 24. `linear` è il moto uniforme predefinito. `smooth` interpola il progresso con 3t² − 2t³ sul tempo normalizzato. Le curve libere, la deformazione, l’otturatore e le oscillazioni musicali aggiuntive non sono incluse nel calcolo. Usa tempi coerenti con il gesto effettivamente animato.
- `minGap` è la minima distanza fra i centri meno la somma dei raggi. Negativo indica sovrapposizione delle sfere. `at` è il tempo in secondi di un minimo, `position` il centro della sfera mobile a quel tempo. `index` parte da zero.
- La soglia degli intervalli è `clearance`, di base zero. Un intervallo può segnalare solo una violazione del margine se è stata richiesta una distanza positiva. `inside` indica che il minimo è sotto la soglia, `outside` sopra e `boundary` un contatto limite entro la precisione numerica. Anche le tangenze rendono `clear` falso. Gli estremi temporali sono inclusi nel controllo, mentre l’ultimo fotogramma inizia prima di `duration`.
- Il calcolo usa la distanza dalla retta o dall’arco, senza campionare il percorso per trovare gli urti. Le sfere rappresentano solo gli ingombri dichiarati. Un esito libero per una sfera interna non esclude urti sul resto del pezzo. Per una sede assiale consulta [seat_check](seat-check.md).

## Chiusura, sosta e ritorno

Una sfera si appoggia al fermo al primo accento. Resta in contatto per tre quarti di secondo e torna al punto di partenza.

```json
{
 "unit":"mm",
 "probe":{"center":[0,0,0],"radius":0.01},
 "stops":[{"center":[10.02,0,0],"radius":0.01}],
 "motion":{"shift":[10,0,0]},
 "duration":6,"fps":30,"easing":"c2",
 "keys":[[0,0],[1.5,1],[2.25,1],[6,0]]
}
```

Il contatto comincia a 1,50 s e termina a 2,25 s. I fotogrammi interessati vanno dal 45 al 67 compresi. Sposta il fermo a 5,2 mm per ottenere due passaggi separati. Leggi `pairs[0].intervals` per vederli entrambi. Il campo `first` riassume il primo evento.

Le due coordinate di ogni chiave sono i secondi locali e il progresso fra 0 e 1. Usa da due a otto chiavi, partendo dal tempo zero e terminando a `duration`, con distanze fra i tempi di almeno un microsecondo. Lo zero del progresso indica la posizione della sonda e 1 l’intera traslazione o rotazione. Vengono considerati solo i valori raggiunti. Senza chiavi la corsa è completa e in avanti.

Le interpolazioni `linear`, `smooth`, `pchip` e `c2` corrispondono alle curve di `particle_video` con `time:"t"`. Per usare un gesto di [motion_phrase](motion-phrase.md), copia `keys` ed `easing` di un asse che descriva il progresso normalizzato. Per un asse in gradi, sottrai a ogni valore l’angolo iniziale della sonda e dividi per i gradi con segno della corsa. Usa la stessa durata e frequenza. Verifica a parte la lunghezza della formula nel compilatore.

Il calcolo trova prima gli intervalli geometrici e poi inverte la curva monotona di ogni tratto. Una sosta sulla soglia vale per tutta la sua durata. In prossimità delle tangenze contano gli arrotondamenti. Usa un’origine vicina al modello e dichiara il margine geometrico necessario.

I numeri dei campioni riguardano il percorso locale con tempi di inizio inferiori alla durata. Il renderer arrotonda il prodotto di durata e frequenza al numero intero più vicino. Quando la durata contiene frazioni di fotogramma, confronta l’ultimo indice con `frames - 1` della ripresa compilata.
