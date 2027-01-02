# Luci e materiali dei solidi

Per un prodotto in metallo comincia con una sorgente larga di lato, sopra l’oggetto. Ruota il pezzo e controlla che il riflesso si sposti sul bordo smussato. Una seconda luce più debole dal lato opposto può distinguere il bordo dal fondo. Per vedere oggetti riflessi, disponili nella scena. Per uno sfondo uniforme basta `background`.

```json
{
  "objects": [
    {"id":"anello","shape":"torus","size":[2,0.28,2],"material":"oro","center":[0,0.14,0]},
    {"id":"base","shape":"box","size":[12,0.2,12],"center":[0,-0.1,0],"material":"ardesia"}
  ],
  "materials": {
    "oro":{"color":"#ffcb71","metalness":1,"roughness":0.19},
    "ardesia":{"color":"#404048","metalness":0,"roughness":0.78}
  },
  "camera":{"eye":[2,2,3],"target":[0,0.1,0]},
  "lights":[
    {"position":[-2,3,1],"radius":1,"power":35,"color":"#fff7ec"},
    {"position":[1,2,-3],"radius":0.6,"power":14,"color":"#dceaff"}
  ],
  "ambient":0.1,
  "samples":16
}
```

- `metalness` vale 0 per un dielettrico opaco e 1 per un metallo. Il colore del metallo tinge il riflesso. Per il dielettrico la riflettanza frontale è 0,04.
- `roughness` controlla la larghezza dei riflessi. A zero il raggio secondario segue la direzione dello specchio. Sul metallo levigato prova valori fra 0,1 e 0,3.
- `radius` è il raggio della sorgente in unità di scena. A zero le ombre hanno un bordo netto. Un raggio elevato rende più ampia la penombra e allarga il riflesso diretto. Se la penombra rimane granulosa aumenta `samples`.
- `power` segue la legge `power / (d² + 0.01)`. `ambient` illumina il colore di base in modo uniforme. `emission` rende visibile il materiale anche al buio e negli specchi. Per una lampada che illumini il soggetto, posiziona anche una sorgente in `lights`.

## Modello e limiti

`makeShader(scene, world)` riceve una scena normalizzata e i solidi all’istante scelto. La funzione restituita accetta origine, direzione unitaria e generatore pseudocasuale. Il colore è RGB lineare HDR. Esposizione, compressione delle alte luci e conversione in sRGB avvengono successivamente.

La luce diretta combina diffusione lambertiana, GGX, mascheramento di Smith correlato e Fresnel di Schlick. Il disco luminoso è orientato verso ciascun punto. La visibilità viene campionata sul disco. Per le superfici opache e ruvide il contributo diretto usa il centro della sorgente e allarga il lobo speculare in base alla sua dimensione angolare. Per i metalli lucidi il riflesso si estende sulla superficie apparente della lampada. La transizione dipende da metallicità, rugosità e dimensione angolare. Il modello approssima la penombra e mantiene gestibili i picchi con pochi campioni. Per calcolare il riflesso sugli altri solidi si campiona una microfaccetta GGX visibile. Il secondo punto riceve illuminazione diretta, ambiente ed emissione. Se il raggio esce dalla scena, raccoglie il colore del fondo.

Per gli opachi il calcolo termina dopo un rimbalzo speculare. Restano esclusi caustiche, trasporto diffuso fra oggetti e riflessi ricorsivi fra più specchi.

## Vetro liscio su CPU

Con `transmission` positiva usa solidi chiusi, separati o annidati. Rifrazione di Snell, riflessione totale interna e Fresnel determinano i percorsi. L’assorbimento di Beer-Lambert dipende dallo spessore. Il limite è di 12 interfacce e 64 raggi per percorso primario. Le ombre colorate seguono il segmento verso la luce. Non è simulata la dispersione. I valori sono per la resa visiva e usano unità relative.

Per ricontrollare la risposta fotometrica del modello esegui `node tests/solids/test-shade.js`.


## Verifica delle sorgenti a disco

Il calcolo su CPU e GPU integra una distribuzione normalizzata che approssima il lobo GGX attorno alla direzione di specchio. Usa il raggio apparente della lampada e un'impronta circolare di area equivalente per le viste oblique. Rimane un solo raggio d'ombra per sorgente e campione. Una lampada puntiforme conserva il comportamento precedente. La forma del riflesso resta approssimata soprattutto agli angoli radenti e quando il centro della sorgente scende sotto l'orizzonte.

`node tests/solids/test-area-light.js` confronta 260 configurazioni con un'integrazione numerica su 64 anelli e 128 settori della lampada. La prova usa metallo bianco, nessun ostacolo, rugosità 0,16 e 0,25 e due rapporti fra raggio e distanza. L'errore assoluto sommato, diviso per la somma dei valori di riferimento, è passato dal 36,87% al 6,50% su questo insieme di prova. Per una vista frontale è sceso dal 20,12% all'1,37%, per la più obliqua dal 65,85% al 13,42%. Questi dati riguardano il solo riflesso diretto. Se WebGPU è disponibile, tre scene da 32 × 24 pixel verificano anche la corrispondenza fra i due motori.
