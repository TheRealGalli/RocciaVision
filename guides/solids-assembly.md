# Da un assieme parametrico a una scena di solidi

`fromAssembly(assembly, base = {})` riceve il risultato di `run` del toolkit. Restituisce una scena normalizzata e una mappa dagli identificativi originali a quelli pronti per le tracce. Le verifiche meccaniche e gli avvisi rimangono nel risultato del toolkit. Consultali prima di usare la scena per valutare l'assieme. Puoi visualizzare anche un accoppiamento che ha fallito un controllo.

```js
import {run,info} from './engine/toolkit/assembly.js'
import {fromAssembly} from './engine/solids/assembly.js'
import {sceneAt} from './engine/solids/motion.js'

const assembly = run(info.example)
console.log(assembly.pass, assembly.checks, assembly.warnings)
const {idMap} = fromAssembly(assembly)
const pin = idMap['pair[1]/pin']
const {scene} = fromAssembly(assembly,{
  size:[960,540],
  materials:{steel:{roughness:.22}},
  tracks:[{
    path:'objects.'+pin+'.center',
    keys:[[0,[.03,0,0]],[1,[.03,0,.01]]],
    ease:'smooth'
  }]
})
const pose = sceneAt(scene,.5)
console.log(pose.objects.find(o=>o.id===pin).center)
```

Nell'esempio il secondo perno trasla di 10 mm lungo Z nel primo secondo. A metà corsa il suo centro è a 5 mm dal piano iniziale. È una dimostrazione di movimento. Le verifiche dell'assieme originale riguardano la sola posa calcolata da `run`.

## Convenzioni

- `mm`, `cm` e `m` dell'assieme vengono convertiti in metri per centri e dimensioni. Le rotazioni assolute restano in gradi XYZ. Posizioni di camera, luci e chiavi geometriche fornite in `base` sono già in metri. I tempi sono in secondi.
- I nomi semplici rimangono uguali. Percorsi annidati, nomi riservati e ripetizioni hanno un alias leggibile con suffisso stabile, indipendente dall'ordine delle parti. Un identificativo letterale ha priorità in caso di collisione. Usa sempre `idMap` dopo aver cambiato la struttura.
- In assenza di istruzioni, la camera inquadra gli ingombri iniziali considerando il formato orizzontale o verticale. Le due sorgenti morbide seguono la scala dell'assieme. `base.camera` può sostituire i singoli campi. `base.lights` sostituisce tutte le luci, anche con una lista vuota. Per un'esplosione che supera il volume iniziale, scegli manualmente la camera o animala.
- `steel`, `rubber`, `aluminum`, `aluminium`, `brass`, `copper` e `gold` hanno finiture visive iniziali. Gli altri nomi mantengono materiali distinti con aspetto neutro. `base.materials` consente di specificare anche solo un campo usando il nome originale. Per animare un materiale usa l'identificativo trasformato dalla proprietà `material` del solido. Le finiture non definiscono proprietà meccaniche.
- `base.objects` è escluso. Le primitive provengono dall'assieme già risolto. Valgono i limiti dello schema, inclusi 512 solidi dopo l'espansione e 0,1 mm come dimensione minima. Se le coordinate di camera o luci automatiche superano il dominio dello schema, specifica un'inquadratura valida o avvicina l'assieme all'origine.

Raccordi sovrapposti dei tubi, settori dei manicotti e fasce dei profili torniti mantengono l'approssimazione prodotta dal toolkit. La conversione non valuta operazioni booleane e non aggiunge una simulazione dei vincoli. Per ripetere le verifiche di conversione esegui `node tests/solids/test-assembly.js`.
