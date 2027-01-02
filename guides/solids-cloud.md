# Dai solidi alle particelle

Una posa di `roccia.solids/1` diventa un modello RVP con una parte indipendente per oggetto. Anche le superfici nascoste rimangono nel modello. Questo permette di separare un assieme e filmare l’interno. Due solidi sovrapposti conservano entrambe le superfici.

## Campionare una posa

Esempio interno dalla radice del motore.

```js
import {normalizeScene} from './engine/solids/schema.js'
import {sceneAt} from './engine/solids/motion.js'
import {sampleSolids} from './engine/solids/cloud.js'

const scena = normalizeScene({
  seed: 73,
  objects: [
    {id:'asse', shape:'cylinder', size:[80,400,80]},
    {id:'anello', shape:'torus', size:[160,40,160]}
  ],
  tracks: [{path:'objects.anello.center', keys:[[0,[0,0,0]], [1,[0,140,0]]]}]
})
const posa = sceneAt(scena, .5)
const righe = sampleSolids(posa, 32768, scena.seed)
```

Il limite è di 100–1.000.000 punti, almeno uno per ogni oggetto. Il primo punto di ogni parte ne garantisce la presenza. Gli altri si distribuiscono secondo l’area. Per ellissoidi e cilindri ellittici il peso fra parti usa una quadratura numerica. Sulla singola superficie la selezione corregge la densità secondo il fattore di area locale, anche sul lato interno del toro.

La sequenza dipende dal seme intero a 32 bit. Omettendolo, `sampleSolids` usa 1. Campionare meno punti con lo stesso seme restituisce esattamente il prefisso. Per associare due pose punto a punto, conserva seme, numero, ordine e geometrie degli oggetti. Traslazioni e rotazioni preservano questa corrispondenza. Le modifiche di dimensione possono ridistribuire i campioni.

## Salvare e riusare

`await saveCloud(posa, 32768, file)` usa il seme della scena. Solo il gestore interno di archiviazione fornisce il percorso assoluto temporaneo con estensione `.rvp`. Il salvataggio esclusivo RVP2 `exact` restituisce nome base, quantità, formato, byte, limiti dei punti e `partIds`. Il gestore pubblica la revisione completa in `assets/`. Usa il percorso finale relativo al progetto come sorgente in `particle_catalog` e `particle_video`.

Le righe contengono dodici float32. I primi tre sono le coordinate mondo con Y verso l’alto. Seguono luce neutra a 1, normale unitaria esterna, metallicità, canali sRGB da 0 a 1 e numero di parte. La parte 1 corrisponde a `partIds[0]`. Il RVP conserva gli indici numerici. Mantieni la scena e la tabella per ritrovare nomi, superfici, rugosità, emissione, luci e animazione.

L’assieme deve rientrare fra −900 e +900 su ciascun asse. Se serve, ridimensiona e trasla l’intero assieme in modo uniforme, conservando la conversione per le misure e scegliendo l’inquadratura in base alle dimensioni ottenute. Il campionamento mantiene la scala originale. Per dimensioni piccole lontane dall’origine considera la precisione delle coordinate float32.

Verifica il passaggio completo con `node tests/solids/test-cloud.js`.

## Dal catalogo a un movimento senza musica

Esempio MCP per un progetto esistente `studio`. Usa un nuovo nome per ogni prova. Invia le richieste in ordine. Per salvare l'asse e l'anello chiama `solid_studio`.

```json
{"op":"save","project":"studio","name":"cursore","scene":{"seed":73,"objects":[{"id":"asse","shape":"cylinder","size":[80,400,80]},{"id":"anello","shape":"torus","size":[160,40,160]}]}}
```

Per ottenere il modello richiama `solid_studio` con la revisione appena restituita.

```json
{"op":"model","project":"studio","name":"cursore","revision":1,"points":4096}
```

Attendi la conclusione con `job`. Usa il percorso RVP finale del risultato in `particle_catalog`. Il percorso seguente corrisponde alla prima esportazione.

```json
{"project":"studio","file":"assets/cursore-v000001.rvp"}
```

Associa ogni `parts[].id` del catalogo al nome in `partIds[id-1]` dell'esportazione. In questo esempio l'asse ha ID 1 e l'anello ID 2. Usa lo stesso ID dell'anello per entrambi i limiti di movimento in `particle_video`.

```json
{"project":"studio","name":"scorrimento","direction":"manual","video":{"size":[320,320],"fps":24,"duration":2},"shots":[{"source":"assets/cursore-v000001.rvp","count":4096,"effect":"still","camera":"locked","set":{"motion":[{"firstPart":2,"lastPart":2,"shift":[0,"120*sin(pi*T)",0]}]}}]}
```

La ricetta salva 48 fotogrammi pianificati. L'asse rimane fermo e l'anello scorre su Y, con spostamenti di +120 a 0,5 s e −120 a 1,5 s. L'avviso di video silenzioso è previsto. Per controllare le posizioni sui punti effettivi senza render esegui `node tests/solids/test-cloud-workflow.js`.
