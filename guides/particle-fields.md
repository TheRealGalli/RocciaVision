# Filtri per la materia di Vision

Chiama particle_fields senza parametri per leggere i cinque profili e i nomi dei venti controlli. Ogni chiave sceglie un profilo completo e può sostituire i valori di singoli controlli. I tempi sono secondi crescenti a partire da zero. Fra due chiavi i parametri interpolano con tangente nulla agli estremi.

```json
{"keys":[{"t":0,"preset":"satin","set":{"pressure":20}},{"t":3,"preset":"membrane","set":{"sweep":39,"kick":1.1}},{"t":7,"preset":"plume","set":{"coupling":0.18}}]}
```

Per una ripresa normale aggiungi source, count e camera al campo shot restituito. Passalo come elemento di shots in particle_video. Le quattro curve controllano wave, curl, release e trail di Strata. Il tempo t riparte a ogni inquadratura. Per unire due nuvole in una posa consulta particle-bond. Per restare nei limiti delle formule, spezza partiture lunghe in inquadrature brevi.

## Profili

- satin distribuisce la spinta su una superficie metallica.
- plume aumenta la coda e il rilascio, utile su ali e piume.
- glass riporta presto i punti sulla superficie di riferimento.
- membrane trasmette pressione e attacchi, come su un altoparlante.
- tide lascia muovere onde lunghe lungo la rete.

## Simulazione locale a 30 fotogrammi al secondo

Per lo stato persistente usa sampleFields(keys,frames) da engine/particle-fields.js. Produce i venti valori per fotogramma in un Float32Array. Il kernel physics di engine/particle-fields.metal applica queste impostazioni ai grani prima della proiezione. Nei due film prodotti col banco Metal la simulazione sostituisce le quattro curve semplificate. Il render standard di particle_video usa le quattro curve.

- spring è la forza di ritorno alla posizione di riposo. drag frena la velocità. coupling trasferisce lo spostamento dei vicini.
- pressure applica l’impulso verso l’esterno. swirl impone una componente tangenziale. release libera i grani più mobili. sweep fa attraversare la superficie a una fascia di pressione. radius ne controlla l’ampiezza. propagation regola il ritardo massimo in fotogrammi.
- filaments e trails pesano i segmenti fra vicini e la scia tra posizioni successive nel passaggio di disegno. strength pesa la forza totale.
- kick, bass, high, harmony, air, echo, snare e resonance controllano i guadagni degli otto inviluppi di ingresso.

La simulazione usa due buffer alternati per gli spostamenti, un terzo per la velocità e quattro indici locali per punto. Ogni passo legge solo gli spostamenti del passo precedente. I vicini devono appartenere al modello attivo. I campioni sonori sono otto float per fotogramma. Mantieni i buffer fra i fotogrammi. Ripartendo da uno stato vuoto a metà film la risposta iniziale cambia. Ricostruisci lo stato dall’inizio per una stampa definitiva.

Per una nuova scena Metal lascia FILM senza definizione o a zero e usa le strutture Grain e Cue di Vision. Specifica indice iniziale e numero di punti in base.xy, centro dell’onda in aim.xyz e raggio in aim.w. Il kernel usa indici di vicinato relativi al modello, non globali. I due film di produzione selezionano una diversa funzione di ritardo nella simulazione per le rispettive anatomie.
