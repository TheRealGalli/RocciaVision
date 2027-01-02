# machine_sim · Laboratorio di meccanica e materiali

Usa `machine_sim` con `{"study":{"kind":"…","input":{…}}}`. La risposta
`{kind,result}` dà gli indicatori essenziali. Aggiungi `"full":true` dentro
study per leggere campioni e geometrie. Con il profilo compatto usa vision_run
e pick per richiedere per esempio solo `/result/failedBonds`. I solutori leggono
dati, senza aprire file, avviare un render o modificare il progetto. Niente
codice nelle ricette. Tutto in SI salvo angoli contrassegnati Deg. XYZ
destrorso con Y in alto, indici da zero. Le griglie hanno X come indice veloce.

Per una verifica locale dalla cartella del motore

    node visions.js machine examples/machine-pair.json
    node visions.js machine examples/machine-coupledField.json
    node visions.js machine examples/machine-rupture.json

Tutti gli ingressi sono disponibili come oggetti in [machine-lab.js](../examples/machine-lab.js).
L'esempio minimo per l'ottica è eseguibile senza progetto.

```json
{"study":{"kind":"interfaceRay","input":{"direction":[0,0,-1],"normal":[0,0,1],"iorFrom":1,"iorTo":1.5}}}
```

Per gli array molto estesi, riduci la risoluzione o chiedi il riepilogo.
La risposta dettagliata è limitata a 300.000 valori e contenitori. Gli
esempi hanno dimensioni didattiche e dati sintetici. Verifica condizioni
al contorno, segni, bilanci e sensibilità a passi e griglia prima di attribuire
un significato fisico ai risultati. Le stime non certificano la sicurezza.

## Ingranaggi e cinematismi

- **gearMesh** riceve module in m, driver e driven in denti, pressureDeg,
  torque in N·m e phase in passi di dente. Restituisce rapporto, linea
  d'azione, ricoprimento, forze e avvisi. Con full aggiunge profili XY
  locali chiusi. I fianchi sono a evolvente, il raccordo alla radice è
  semplificato. La ripartizione statica tra coppie in presa è uniforme.
- **backlash** risolve il gioco fra due ruote esterne a partire dai raggi di
  base r1, r2, inerzie J1, J2, rigidezza stiffness in N/m, damping in N·s/m,
  gioco totale gap in m, torque e load in N·m, hz, steps, every. Una coppia
  load positiva si oppone all'uscita negativa. La dissipazione è attiva in
  avvicinamento. Non calcola usura o pressione di contatto locale.
- **pair** unisce i due modelli. Fornisci geometry senza torque e drive senza
  raggi. I raggi di base vengono dai profili. geometry.normalForce è
  nominale, final.force è la forza dinamica con segno. Per un video aggiungi
  alla radice `"detail":"video","model":{"thickness":0.008,"boreA":0.007,"boreB":0.014,"scale":6000}`.
  I fori sono raggi in m e scale indica unità Vision per metro. Copia
  video.source e video.set.motion insieme in particles o particle_video.
  Le parti 1 e 2 ruotano intorno agli assi Z delle ruote. I profili visivi
  sono nominali. Il contatto dinamico è concentrato lungo la linea d'azione.
- **piston** aggiunge alla ricetta motor e crank la massa traslante mass (kg),
  attrito della guida friction (N·s/m), forza load (N verso −Y), voltage, hz,
  steps e every. La forza e l'inerzia variabile retroagiscono sul motore.
  La biella è rigida e senza massa. Per il video usa model e linkage di
  machine-crank.json, senza reflect. Includi nel motor.inertia l'inerzia
  rotante già calcolata. La modalità machine.crank di base resta cinematica.

## Struttura, temperatura e flussi

- **solid** usa nodes in m, cells con quattro indici per tetraedro, young in
  Pa, poisson, fixed con tre booleani per nodo e forces con tre componenti
  in N per nodo. Fino a 128 nodi e 1024 celle. Elasticità lineare isotropa
  a piccole deformazioni. Vincoli insufficienti e celle degeneri sono errori.
  Con full restituisce displacements (m), reactions (N) e componenti di stress
  con vonMises (Pa) per elemento. Controlla l'equilibrio delle reazioni.
  Per applicare la soluzione ai punti passa a particles una sorgente
  `{design, fem:{mesh,amplify:1}}`. mesh è l'intero input di solid, sempre
  in metri anche con design in millimetri. Tutti i punti devono trovarsi
  nella maglia. Le normali seguono l'inversa trasposta. amplify cambia solo
  la visualizzazione. Massimo un milione di punti e 32 milioni di coppie
  punto-cella. Verifica prima una piccola nuvola. Il controllo completo
  avviene al campionamento. Evita bending sulla stessa geometria.
- **heat** richiede nodes con capacity in J/K, initial in K, area in m²,
  convection in W/(m² K), emissivity. Opzionali resistance in Ω alla
  temperatura reference (default ambient), alpha in 1/K, current in A e
  power in W. Usa links di forma [i,j,W/K], ambient in K, hz, steps, every.
  Temperatura uniforme per nodo. Irraggiamento verso un ambiente grande
  e corrente prescritta. Per la bobina puoi passare un segnale di corrente
  calcolato prima. La rete termica non ricalcola il circuito a ogni passo.
- **fluid** usa nx, ny, dx (m), dt (s), viscosity cinematica (m²/s), density
  (kg/m³, default 1), acceleration lungo X (m/s²), steps e facoltativamente
  obstacle circolare con x, y, radius in celle. Metodo reticolare D2Q9 a
  basso Mach, X periodico, pareti orizzontali ferme. Fino a 65.536 celle
  e 32 milioni di aggiornamenti. ux, uy in m/s, drag e lift in N/m di
  profondità sul cilindro all'ultimo passo. Non è flusso 3D turbolento.
- **aero** usa span, rootChord, tipChord in m, alphaDeg, twistDeg, speed
  in m/s, density in kg/m³ e stations. Linea portante per ala simmetrica
  diritta in regime lineare. lift e drag in N, cl e cd adimensionali.
  Solo resistenza indotta. Nessuna previsione di stallo o comprimibilità.

## Campi tridimensionali

- **magnet** usa shape [nx,ny,nz], dx (m), muR per cella e field (A/m)
  applicato lungo X. Potenziale scalare magnetico senza correnti libere,
  lati isolati, materiali lineari isotropi. Controlla sempre converged,
  residual e flussi in Wb. H in A/m e B in T. Nessuna isteresi o saturazione.
- **dielectric** usa shape e dx, epsilonR, charge in C per cella e fixed
  di forma [[indice,V],…]. Almeno un potenziale imposto. Restanti bordi
  isolati. Restituisce energia del campo (J), bilanci e, con full, potenziali,
  cariche agli elettrodi ed E in V/m.
- **gridFlight** prende shape, dx, E, B, particles, hz, steps, every e gravity
  facoltativa. Il centro della prima cella è [0,0,0]. Campi campionati per
  interpolazione trilineare, passo di Boris. Uscire dal dominio è un errore.
- **coupledField** usa una sola shape e dx per electric e magnetic.
  Sostituisci E e B con gli ingressi dei due solutori privi della griglia.
  La particella è una sonda senza reazione sulle sorgenti. Non si integrano
  onde, induzione mutua o collisioni con la materia.

## Frattura e ricostruzione delle parti

- **calibration** usa area (m²), length (m), elasticCount, compliance della
  macchina in m/N facoltativa, samples [apertura m, forza N]. Servono la
  curva completa fino a forza nulla e almeno tre campioni elastici. Controlla
  r2 e youngStdError. toughness è lavoro per area in J/m² secondo le ipotesi
  della prova. Non confonderlo con una tenacità in MPa√m.
- **fracture** usa nodes XYZ in m, bonds di coppie di indici, area, young,
  strength in Pa, toughness in J/m² e frames di incrementi XYZ (m) per nodo.
  Il legame fragile si rompe quando sono soddisfatte entrambe le soglie.
- **cohesive** usa gli stessi dati con legge bilineare, scarico a rigidezza
  degradata, danno irreversibile e compressione elastica. Gli spostamenti
  sono prescritti. Per equilibrare forze e inerzia usa damage.
- **damage** usa i parametri del reticolo coesivo con masses in kg e
  velocities in m/s al posto di frames, più hz, steps, every. Evoluzione
  libera per forze interne. Controlla la quantità di moto e il residuo
  energetico affinando il passo. Restano esclusi urti tra frammenti.
  Con detail video alla radice e model contenente partIds (uno per nodo)
  e scale (unità Vision per metro), video.set.motion trasla le parti della
  nuvola iniziale. Massimo 32 nodi per video. Le masse puntiformi non
  ruotano. Per il volo rigido dei gruppi usa fragments con le posizioni
  e velocità di uno stesso campione finale.
- **fragments** prende groups di indici, positions, velocities, masses,
  partIds, gravity, seconds, fps e scale. Interpreta i gruppi come corpi
  rigidi in volo libero. Con full copia set.motion su una nuvola che si
  trovi già nella posa di rilascio, con la stessa scala e origine. Controlla
  discardedEnergy per l'energia del moto interno esclusa nel passaggio.
- **rupture** unisce test (calibration), specimen (area, nodes, bonds,
  frames) e facoltativamente release (fragments senza groups e positions).
  Le velocità di rilascio sono dati separati. Non vengono ricavate dal lavoro
  di frattura. L'esempio sintetico si separa a 2 mm dissipando 0,1 J.

## Luce e superfici

**shadeSurface** usa normal, view e light rivolti verso l'esterno, color
RGB lineare, roughness e metal tra 0 e 1. Restituisce radiance lineare GGX
con fattore di incidenza per luce unitaria. **interfaceRay** usa direction
incidente, normal e gli indici iorFrom e iorTo. Restituisce le direzioni,
la riflettanza e il flag tir. Il modulo JS gemPreview in engine/machine/gem.js
campiona le faccette di un taglio di esempio con più riflessioni interne
e un ambiente di studio. Non simula caustiche sul piano o dispersione
spettrale. Non sostituisce il materiale di tutti i renderer di Vision.

## Riferimenti per ripetere i controlli

- [Ricoprimento e passo di base, Union College](https://rbb.union.edu/courses/MER419/content/data/Lectures/MER419%20L18%20Gear%20Fundementals%20III.pdf#page=5)
- [Patch test di elasticità, Abaqus](https://docs.software.vt.edu/abaqusv2026/English/SIMACAEVERRefMap/simaver-c-3dpatch.htm)
- [Moto di Poiseuille e pareti reticolari, Zou e He](https://arxiv.org/abs/comp-gas/9611001)
- [Linea portante, NACA](https://ntrs.nasa.gov/api/citations/19930084097/downloads/19930084097.pdf#page=5)
- [Potenziale magnetico scalare, COMSOL](https://doc.comsol.com/6.3/doc/com.comsol.help.acdc/acdc_ug_theory.05.51.html)
- [Danno coesivo, Abaqus](https://docs.software.vt.edu/abaqusv2026/English/SIMACAEITNRefMap/simaitn-c-cohesivebehavior.htm)
- [Superfici a microfaccette, Walter e altri](https://www.cs.cornell.edu/~srm/publications/EGSR07-btdf.pdf)
