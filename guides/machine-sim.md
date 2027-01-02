# machine_sim · Dal pezzo alla macchina

Per una macchina elettromeccanica parti da una prova piccola. Scegli quote,
materiali e vincoli con design_3d. Dichiara i parametri del motore e collega ogni
parte rotante a un albero. Verifica prima le misure e poi il movimento. Per una
scena cinematografica puoi usare direttamente il montaggio a gruppi qui sotto.

## Laboratorio fisico

Per il contatto fra denti, il ritorno del pistone sul motore, i solidi
elastici, la termica, i flussi, i campi 3D, la frattura e l'ottica consulta
[le ricette di studio](machine-lab.md) con `guide(topic="machine-lab")`.
La chiave study del comando machine_sim seleziona il calcolo. La chiave
study della sorgente di particles continua a indicare una posa.

## Avvio

Il comando MCP machine_sim è di sola lettura. Il suo argomento equivale al
contenuto di uno dei file JSON. In locale puoi usare anche il terminale.

    node visions.js machine examples/machine-flywheel.json
    node visions.js machine examples/machine-field.json
    node visions.js machine examples/machine-circuit.json
    node visions.js machine examples/machine-crank.json

Prova minima di misura di un campo statico.

```json
{"machine":{"field":{"magnetic":[0,0,1]},"probes":[[0,0,0]]},"steps":0}
```

Per confrontare un motore a vuoto e sotto carico ripeti cambiando load da 0
a 0.02. Il carico è una coppia firmata sottratta all'albero, anche da fermo.

```json
{
 "machine":{"hz":480,"voltage":3,"load":0,
  "motor":{"resistance":2,"inductance":0.02,"k":0.08,"inertia":0.0002,"friction":0.0005}},
 "steps":480
}
```

## Ingressi

Usa il SI nel simulatore. XYZ destrorso, Y verso l'alto. Solo **design**
conserva le sue unità mm, cm o m. La conversione usa il riferimento di Vision.
Fornisci almeno un motore, una sonda o particelle.

- **hz** vale 240 se omesso. Da 1 a 1000000 passi/s. **steps** vale 1, da
  0 a 100000. Il tempo finale in secondi è steps/hz. **every** è il numero
  di passi tra campioni di uscita, da 1. Il primo e l'ultimo sono inclusi.
- **motor** a magneti permanenti. resistance in Ω, inductance in H, k in
  N·m/A e V·s/rad, inertia in kg·m², friction opzionale in N·m·s/rad.
  I primi quattro valori sono positivi. **initial** con angle in rad,
  omega in rad/s, current in A, tutti a zero se omesso. **voltage** in V,
  **load** in N·m. Entrambi possono essere costanti o fino a 256 coppie
  [secondi,valore] ordinate, interpolate linearmente, mantenute agli estremi.
  Campionamento al centro del passo. Zero volt corrisponde al circuito chiuso.
- **transmission** contiene fino a 32 uscite ideali con id, ratio firmato
  rispetto a motor, offset in rad, inertia e friction locali facoltativi.
  Il rapporto entra al quadrato nei carichi riflessi. **crank** ha radius e
  length in m, length maggiore di radius, phase opzionale in rad. Manovella
  sull'asse motore in un piano XY locale, pistone lungo +Y. Solo cinematica.
- **thermal** è un corpo unico. capacity in J/K, conductance in W/K, ambient
  e initial in K. Riceve tutte le perdite resistive e viscose calcolate.
  Nessuna variazione di resistenza con temperatura. L'energia stored include
  avvolgimento e rotori. input, load, loss e residual sono in J.
- **field** ammette electric in V/m, magnetic in T, charges con at in m e q
  in C, dipoles con at e moment in A·m². softening in m regolarizza i nuclei.
  **coil** aggiunge il campo della corrente del motore con center e radius
  in m, axis, turns, segments (64), wireRadius opzionale per regolarizzare
  il filo. La spira è una sonda di campo ideale. Non modifica l'induttanza.
  **probes** contiene fino a 32 posizioni in m, restituisce E e B in ordine.
- **particles** contiene fino a 4096 oggetti con id stringa univoca, mass
  positiva in kg, charge in C, position in m, velocity in m/s.
  **gravity** è un vettore in m/s², nullo se omesso. Le particelle di prova
  seguono il campo senza modificarlo. Nessuna collisione fra sonde.
  **trails** a livello di richiesta ammette scale e maxPoints. Converte solo
  le posizioni delle scie. Per i tratti di Vision usa trailSource in trails.js.
- **model** a livello di richiesta contiene design e bindings. Ogni binding
  ha part (nome risolto), shaft (motor o un ID), axis (x, y o z in assi
  del mondo), pivot facoltativo come hub.center. Con reflect attivo la
  densità di ogni parte in kg/m³ determina il carico aggiuntivo. Evita di
  sommare di nuovo un'inerzia già compresa nei dati del motore. I volumi
  sovrapposti contano due volte. Scegli assi fisicamente coerenti.

## Risultati e riuso

**detail** vale summary, con final e warnings. frames aggiunge la serie
temporale. pose restituisce anche la posa statica. video produce video.source
e video.set.motion compatibili con una ripresa di particle_video. Copia entrambi
nella stessa ripresa, con durata final.time e origine del tempo a zero. La
modalità video usa la geometria a riposo all'inizio. Parti con angle e offset
nulli. Riduci every per evitare rotazioni di mezzo giro fra due campioni.
Campiona più spesso se il moto può invertirsi fra campioni. Per riprese
successive mantieni lo stesso orologio. Limiti di 4096 campioni, 32768
elementi conteggiati e budget di lavoro per chiamata. Per interrogazioni AI
preferisci summary e chiedi il dettaglio solo del tratto necessario.

Per un meccanismo biella-manovella, vedi examples/machine-crank.json.
Con detail video, linkage contiene i nomi rod e slider. Il primo binding
del motore su Z stabilisce l'origine. Predisponi il modello a un punto morto,
con il centro della biella a metà fra i due perni e il centro del pistone
sull'asse Y. Il controllo riguarda i centri XY. Verifica lunghezze e spessori
dei pezzi nel progetto. La chiusura dei perni è calcolata sui campioni.
Fra due campioni l'interpolazione può introdurre uno scarto. Riduci every
per i primi piani. Inerzia della biella, attrito delle guide e reazione del
pistone sul motore non sono calcolati.

Per il gioco o un visual importa compileMachine da engine/machine/runtime.js.
Usa step(n) per avanzare di n passi oppure realtimeMachine(machine, maxSteps)
e passa i secondi trascorsi ad ogni aggiornamento. Il secondo argomento
dell'aggiornamento accetta voltage, load e brake istantanei. Il freno viscoso brake si aggiunge alla viscosità del motore in N·m·s/rad. Verifica droppedSeconds
quando il dispositivo è in ritardo. Il calcolo è indipendente dalla camera.
Per un inviluppo esterno usa envelopeSignal in controls.js.

Se non ci sono sorgenti locali o spire, il simulatore precalcola i coefficienti
per massa e carica. Per animare direttamente una nuvola in un gioco usa
anche `uniformStepper(particles, dt, {E,B}, gravity)` in uniform.js. La
funzione restituita avanza di n passi a ogni chiamata. Con zero restituisce
una copia dello stato. Per campi variabili usa il percorso generale.

## Circuito e attuatore lineare

La seconda modalità di machine_sim accetta machine.hz e uno o entrambi
i blocchi seguenti. Le reti sono lineari. Il motore rotante ha il suo
avvolgimento separato e resta nella prima modalità.

- **circuit.elements** elenca rami con id univoco, kind, a, b e value.
  Massa "0", tensione Va meno Vb, corrente positiva da a verso b. R in Ω,
  C in F, L in H, V in V e I in A. Le sorgenti V e I accettano anche
  coppie [secondi,valore]. Limiti di 32 nodi inclusa la massa e 64 rami.
  Eulero implicito, condensatori e induttori inizialmente scarichi.
  A t=0 circuit è null. Dal primo passo trovi volts per nodo e amps per
  ramo. Le sorgenti sono lette a fine passo. Verifica la convergenza dei
  transitori perché questo metodo introduce smorzamento numerico.
- **actuator** richiede mass in kg, spring in N/m, friction in N·s/m,
  k in N/A, resistance in Ω e inductance in H. **initial** opzionale
  contiene position in m, velocity in m/s e current in A. load è una forza
  resistente con segno in N. Senza rete dai voltage direttamente. Il carico
  e la tensione diretta sono campionati al centro del passo.
- Con entrambi, **circuit.output** indica il nodo del ramo aggiuntivo
  @actuator verso massa. Riservagli uno dei 64 rami. Il risolutore include
  la forza controelettromotrice. La corrente del ramo è quella media del
  passo implicito al punto medio, mentre actuator.current è la corrente
  finale. energy riguarda solo l'attuatore, anche se la rete contiene
  altri componenti. Nell'esempio a regime la linea da 2 Ω e la bobina da
  2 Ω assorbono 1 A a 4 V. Con 2 N/A e 200 N/m la corsa è 10 mm.
- Usa summary o frames per le misure. Per animare un cursore con **video**
  usa model.design e model.bindings con part, shaft "actuator" e axis
  "x", "y" o "z". Parti da position zero e specifica la massa dell'intero
  gruppo mobile. Il simulatore converte i metri nella scala del modello.
  Non sono presenti finecorsa o urti. Aumenta la frequenza dei campioni
  per rappresentare le inversioni rapide.

## Montaggio, particelle e ambiente

- examples/machine-build.json è una **source** per particles, non un
  argomento machine_sim. Varia study.progress fra 0 e 1. stages identifica
  gruppi di ID numerici, con start, end, from in coordinate locali di Vision
  e turn opzionale in gradi attorno al centro dei campioni del gruppo.
  Mantieni lo stesso numero di punti. I percorsi di regia non controllano
  gli urti. Per verificare l'inserimento usa explode.path o motionCheck
  in [design_3d](design-3d.md) entro i rispettivi limiti.
- Per generare il movimento nativo passa a machine_sim il solo oggetto
  **build** con design, stages, seconds e fps. Copia design e study.stages
  dall'esempio. Con turn aggiungi count, fino a 262144 punti. Riprendi
  video.source, video.set.motion e video.count invariati nella ripresa per
  mantenere gli stessi centri di rotazione. Il progresso p va da 0 a 1.
  Sono consentiti 32 intervalli di parti contigue. La risposta restituisce
  anche seconds e fps per la regia. Il montaggio usa una curva di quinto
  grado per fermare ogni pezzo senza scatti di velocità o accelerazione.
- Per ricomporre una superficie usa al posto di stages un oggetto reveal con
  axis, thickness, dispersion e seed. Per esempio
  `"study":{"progress":0.6,"reveal":{"axis":[0,1,0],"seed":7}}`.
  Fino a un milione di punti. Per campionare più istanti compila una volta
  compileBuild o compileReveal sul buffer nativo, poi passa il progresso
  assoluto. Puoi usare anche una nuvola importata, senza cambiare l'originale.
- compileHabitat e instantiateHabitat in habitat.js distribuiscono copie
  con un corridoio libero in XZ, distanza fra centri e budget totale.
  Usa metri anche per il modello locale. compileFocus in macro.js interpola
  chiavi time, eye, target. partCentroid ricava un bersaglio dai punti.
  Sono API JavaScript per comporre scene, non filtri fotorealistici.

## Controlli e limiti

Raddoppia hz e steps insieme e confronta angolo, corrente, picchi, temperatura
e traiettorie agli stessi istanti. Per le spire aumenta anche segments.
Controlla warnings e il bilancio di energia. Un piccolo residuo da solo
non garantisce convergenza. I campi sono imposti, statici o quasi statici,
senza induzione mutua o retroazione delle particelle. Modello non relativistico.
Nessuna verifica strutturale, termica o elettrica di sicurezza. Per progetti
reali servono dati misurati, un modello adatto al fenomeno e prove esterne.

Riferimenti tecnici per le ipotesi e le equazioni

- [Motore DC, University of Michigan](https://ctms.engin.umich.edu/CTMS/index.php?example=MotorSpeed&section=SystemModeling)
- [Campo di una spira, OpenStax](https://openstax.org/books/university-physics-volume-2/pages/12-4-magnetic-field-of-a-current-loop)
- [Integrazione di Boris, WarpX](https://warpx.readthedocs.io/en/25.11/theory/pic.html)
