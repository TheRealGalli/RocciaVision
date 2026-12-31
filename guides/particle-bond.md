# Due soggetti uniti da fibre 3D

Usa `particle_bond` per comporre un nuovo RVP con due nuvole e una giuntura di particelle. Importa prima i file nel progetto con `asset` o creali con `particles`. Misura le parti con `particle_catalog`.

```json
{
  "project":"studio",
  "name":"arco",
  "a":{"file":"assets/sinistra.rvp","part":2,"anchor":[170,0,0],"scale":0.55,"translate":[-280,0,0]},
  "b":{"file":"assets/destra.rvp","part":4,"anchor":[-170,0,0],"scale":0.55,"rotate":[0,15,0],"translate":[280,0,0]},
  "bridge":{"fibers":12,"samples":512,"radius":16,"bend":[0,115,40],"twist":0.75,"color":[0.09,0.68,1]}
}
```

Per ciascun soggetto `part` limita il contatto a una parte originale. `anchor` indica un punto XYZ locale, prima della posa. Il punto effettivo è il campione più vicino della parte. Omettendo l’ancora, il programma cerca il lato rivolto all’altro attacco o al centro della parte opposta. `scale` e `rotate` agiscono attorno a `pivot`, di base l’origine. La rotazione destrorsa segue X, Y, Z in gradi, poi si applica `translate` nello spazio della scena.

La prima fibra tocca esattamente i due campioni scelti. Le successive usano punti vicini entro `radius`, ordinati attorno all’asse. `bend` sposta la sezione centrale e `twist` misura i giri. La curvatura aggiuntiva e il raggio si annullano con tangente nulla alle estremità. Colore, posizione, normale e luminosità dei due estremi coincidono con i grani della superficie. Ogni fibra ha una propria parte. Se `bridge.longestStep` supera la distanza visiva desiderata tra i punti, aumenta `samples`.

L’output comprende `file`, i dizionari originali → nuovi ID `a.mapping` e `b.mapping`, gli intervalli di parti distinti e una ricetta `shot` pronta per `particle_video.shots`. Le giunture appartengono alla posa salvata. Anima l’insieme in un unico sistema di riferimento per mantenere il contatto. Spostando le due parti separatamente a video, le fibre non vengono ricalcolate.

Le coordinate finali devono rientrare tra −900 e +900. Il file ammette fino a due milioni di punti. La ricetta video usa al massimo il primo milione, distribuito fra soggetti e fibre. Per mostrare tutti gli estremi anche nel film, limita prima i due `count` e conserva il totale entro un milione. I due file iniziali restano invariati e ogni esecuzione richiede un nome libero.
