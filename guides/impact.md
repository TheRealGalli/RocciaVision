# Impatto radiale in 3D

Usa `impact` come inquadratura dentro `particle_video`. La camera si avvicina al disco durante la carica. All’accento la prima onda attraversa le due corone, seguita da una scia più lenta. Ogni frammento parte al passaggio dell’onda sul suo centro. La camera arretra per seguire le traiettorie e si riavvicina quando gli stessi punti ricompongono la superficie.

## Prova locale

Con un progetto di prova esistente, passa questi argomenti a `particle_video`. L’esempio genera una ricetta muta di sei secondi con un segnale di controllo al fotogramma 48, contando da zero.

```json
{
  "project":"studio",
  "name":"urto",
  "direction":"cinema",
  "video":{
    "size":[1080,1350],
    "fps":30,
    "duration":6,
    "marks":{"cell":[6,8]},
    "music":{"timing":{"hits":{"kick":[1.6]}}}
  },
  "shots":[{"impact":{"shards":20,"strength":1,"seed":17,"signal":"kick","at":0.26,"count":65536}}]
}
```

Per una partitura reale usa `music.file`, `music.timing` e l’eventuale `music.start` del progetto. Leggi `timeline[].cue`, `at` e `frame` nella risposta. Con `cue:"none"` l’apertura resta alla frazione indicata. Controlla l’arrivo del fronte sui frammenti, l’altezza del volo, il rimbalzo e il rientro con `sheet` ai tempi 0, 1.66, 2.1, 2.5, 4 e 5.92 in questo esempio.

- `shards` è il numero **pari** di frammenti da 8 a 30. A questi si sommano due parti per il fronte e la scia.
- `seed` è un intero da 0 a 65535. Mantienilo uguale per riprendere la stessa frattura.
- `strength` va da 0.35 a 1.4. Cambia altezza e gittata. Verifica gli estremi in camera.
- `at` va da 0.12 a 0.55 della durata dell’inquadratura. Il motore cerca l’accento più forte entro 0.35 secondi, riducendo la finestra vicino ai limiti del piano.
- `signal` accetta `kick`, `snare`, `impact`, `rise`, `energy`, `voice` o `auto`. La ricerca usa la partitura importata. Il tempo dei segnali audio resta invariato.
- `count` è il numero di campioni della superficie da 2048 a 1000000. Omettilo per ereditare il valore del profilo. Con Sigillo il piano conta come modello. Abbinalo a un ambiente frattale e controlla che il conteggio dei campioni coincida negli altri piani.

Per inserire l’urto dopo un altro piano usa per esempio `{"from":6,"impact":{"seed":28},"travel":{"seconds":1.1,"path":"river"}}`. Puoi sostituire la regia con `camera` e `motion`, oppure le curve con `curves`. Per intervenire sulle superfici chiama lo strumento `impact` con `expand:true` e modifica il campo `shot` prima di passarlo a `particle_video`. I dati salvati contengono sempre le formule espanse. La forma compatta evita di trascriverle nella conversazione.

## Limiti

La gravità comune ai frammenti è calcolata in funzione del progresso dell’inquadratura. Allungare il piano rallenta l’azione. Il secondo volo parte al 22% della velocità verticale iniziale. Il piano di contatto è analitico, senza collisioni tra i frammenti. Il rientro è coreografato. La posa finale del disco coincide con quella iniziale, la camera continua il suo arco. Per una chiusura identica alla copertina prevedi il piano di ritorno dedicato. Per fratturare una mesh arbitraria o calcolare contatti reali serve un’altra simulazione.
