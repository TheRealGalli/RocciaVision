# Pennino • disegno e animazione 2D

**[Roccia Vision 0.5 · Banco](banco.md)**. Per volumi e scorci usa prospettiva. Per rifare un tratto usa pennino_edit con nome nuovo. Per le anteprime video ridotte usa vision_bozza. Per copie RVP indipendenti usa vision_lod. Conserva gli originali e verifica il master prima della consegna.

L’agente decide la scena e disegna per coordinate. Pennino conserva i gesti, calcola il profilo dei tratti e consegna le tavole al lettore Ink di Vision. Ogni posa resta modificabile. Per una prova da zero ometti `reference`. Non occorrono foto, modelli, generatori o servizi esterni.

## Una prova pronta

Dalla cartella di Roccia Vision, con nomi nuovi

```sh
node visions.js new quaderno
node visions.js pennino quaderno arco examples/pennino/gesto.pen.json
node visions.js look quaderno arco --time 0.5
node visions.js sheet quaderno arco --times 0,0.5,1,1.5,1.95
node visions.js render quaderno arco --as frame --time 1
node visions.js render quaderno arco --as film
```

Per MCP usa `project` per creare il progetto, poi `pennino` con un oggetto come questo.

```json
{"project":"quaderno","name":"curva","recipe":{"size":[640,360],"layers":[{"name":"inchiostro","paths":[{"points":[[80,200,0],[260,74,1],[451,132,0.36],[548,182,0]],"width":16,"stroke":"#171526"}]}]}}
```

`assets/curva.pen.json` conserva la ricetta e `assets/curva.ink.json` i contorni vettoriali. Il video `curva.json` usa Ink come sorgente e il compositore standard di Vision a scala 1. Il nome interno del mondo è photo anche quando tutta la sorgente è disegnata. Riapri con `look`, `sheet`, `check`, `render` e `job`. Ogni nuova compilazione prende un nome libero, così i lavori precedenti rimangono disponibili. Una tavola fissa usa un secondo di posa e si esporta come frame.

## Costruzione

1. Scrivi l'azione in una frase. Fissa linea degli occhi, direzione dello sguardo, centro di gravità, orizzonte e spazio libero. Per una mano disegna prima palmo, opposizione del pollice e ventaglio delle nocche. Verifica le cinque punte e l'ordine degli incroci. Per un viso controlla cranio, asse orecchio–occhio, mandibola e volume della palpebra. Il lato nascosto richiede un altro disegno.
2. Usa `grid` nella prova e omettilo nella copia pulita. Esempio `{"step":64,"vanishing":[[420,206]],"axes":[[[100,110],[470,148]]]}`. Sono linee nella pagina, visibili anche in esportazione. Per distribuire pali o piastrelle in profondità usa `perspective(fuga,primo,i*passo)` di engine/pennino.js per ogni estremità.
3. Definisci `anchors` come nomi associati a [x,y]. `measures` contiene righe [nomeA,nomeB,distanza,tolleranza] per verificare la costruzione a riposo. Per due punti mobili aggiungi ad esempio
   `"contacts":[{"a":{"layer":"dito","at":[200,90]},"b":{"layer":"ala","at":[240,70],"target":[200,90]},"from":18,"end":31,"tolerance":1}]`.
   Il risultato tracking indica scarto massimo e fotogramma peggiore nell'intervallo. I punti seguono traslazione, rotazione e interpolazione tra at e target. Sono misure dichiarate in unità di disegno prima della camera. Verifica anche il contorno visibile, gli ancoraggi da soli non rilevano errori anatomici.
4. Metti in movimento il segno prima delle ombre. Controlla in piccolo la lettura delle sagome e ingrandisci occhi, dita e contatti. Controlla i fotogrammi ai due lati di ogni cambio e il ritorno. Aggiungi luce e tratteggio sulla medesima costruzione. Per il pelo o la grafite usa un seme costante e una densità legata al volume.
5. Per archiviare un disegno utile aggiungi i percorsi della ricetta, dell'Ink o del film a references/index.json con le parole chiave del soggetto, della posa e del tratto. Vedi [references](references.md). Riprendi misure e tecniche solo quando il progetto lo consente. Per una prova senza referenza inventa anche le proporzioni.

## Strumenti

- `size` in pixel, lati 256–2160, larghezza multipla di 8, altezza pari, massimo 3,7 milioni di pixel. `fps` intero 12–60, predefinito 24. `frames` copre da 1 a 900 secondi. Origine in alto a sinistra. `paper` è il fondo.
- I livelli in `layers` sono ordinati dal fondo verso l'osservatore. Ciascuno contiene `paths`. Un gesto usa `points` con 2–2000 campioni [x,y,pressione]. Pressione predefinita 1, zero per la punta, `width` per il diametro, `stroke` per il colore. `angle` orienta il pennino ellittico in gradi, `flatness` da oltre zero a 1 regola il rapporto fra gli assi. `target` ridisegna con altrettanti campioni. Per un bordo uniforme o una campitura usa una curva SVG `d` con `stroke`, `width`, `fill`, `alpha` e facoltativamente `to`. Gradienti e maschere seguono [drawing](drawing.md).
- `pose` usa righe [secondi,dx,dy,gradi,mix] intorno a `pivot`. Il mix da 0 a 1 interpola i due disegni. Per cambi di sagoma usa nuovi livelli con `expose` in fotogrammi. Ad esempio `[[0,3],[8,11]]` mostra il livello sui fotogrammi 0, 1, 2 e 8, 9, 10. Primo incluso, ultimo escluso. Per capelli e pendenti `spring(valori,fps,{k:260,damping:13})` simula un canale periodico dopo tre giri di assestamento. Controlla gli estremi del ciclo.
- Per una referenza autorizzata importa una PNG, JPEG o WebP locale con `asset`. Specifica ad esempio `"reference":{"file":"assets/posa.png","levels":16,"style":"warm","origin":"studio personale"}`. Si ottengono contorni per fasce luminose sotto i nuovi segni. Il campionamento arriva a 640 sul lato lungo. Funziona meglio con soggetto isolato su nero o trasparenza. Scegli warm o silver, da 4 a 48 livelli. Usa camera in coordinate dell'originale se la pagina ha dimensioni diverse. L'Ink risultante è autonomo. Conserva l'originale per nuove estrazioni.
- Massimo 128 livelli, 8000 tracciati, 4 MB per l'Ink. Per sequenze lunghe suddividi il film in inquadrature. Le curve e le sostituzioni di disegno vengono dalle scelte dell'autore. Pennino non apprende un nuovo modello dai file archiviati.

## Parti componibili

Per i disegni da codice usa anche `engine/pennino-parts.js`. `resolvePart(archivio,nome)` risolve base, values, palette e tags. `nearestParts(archivio,tags)` ordina per numero di etichette condivise. `assembleParts({nodes,unit,frames,fps,palette})` restituisce layers per Pennino e pins per ogni fotogramma. Una lunghezza locale di 100 diventa unit pixel. Un nodo richiede name e può usare parent, socket oppure at, scale, sockets, paths e keys [fotogramma, dx, dy, gradi, mix]. La gerarchia conserva posizione, scala e angolo. Assegna i colori con @nome. Per i contatti controlla la forma effettiva oltre alle coordinate nominali. Il prototipo privato è in projects/pennino-atlante.

## Retina e matita

In MCP chiama `pennino_prova` su un lavoro creato da pennino. Esempio di anteprima d'insieme con `{"project":"quaderno","name":"arco","size":384}`. Aggiungi `"region":[160,40,256,256],"size":256` per ispezionare un quadrato. La regione usa pixel sul fotogramma originale. Per provare un nuovo segno includi `"paths":[{"points":[[180,91,0],[214,72,1],[236,87,0]],"width":3}]` in coordinate di disegno. La risposta indica camera e dimensioni. Il server conserva le ultime due viste della stessa tavola per riprovare velocemente i tratti. Ogni richiesta riparte dall'originale. Rimanda i tratti che desideri mantenere. Solo con saveAs salvi una nuova opera, con il livello aggiunto su tutti i fotogrammi, su originale senza griglia e senza reference. Per il disegno su una sola posa usa expose nella ricetta. Il test locale è in projects/pennino-luce/studio/retina.mjs.

## Tavole ridisegnate a ogni fotogramma

Usa questo metodo per gesti con sovrapposizioni e contatti che cambiano. Il disegno nasce in un modulo JS locale. Il server MCP legge esclusivamente le tavole compilate. Vedi projects/pennino-eclisse/scena.mjs e genera.mjs nell'installazione di lavoro.

- `articulate(points,turn,project)` somma le variazioni di angolo in gradi lungo la catena. Le lunghezze a riposo restano costanti con fattori di proiezione pari a 1. Fattori tra 0 escluso e 1 incluso permettono scorci disegnati.
- `shapeFrame(points,widths)` restituisce una funzione per centro. Il primo argomento è lo spostamento lungo la tangente in unità di pagina, il secondo è lo spostamento normale in multipli del raggio locale.
- `digitContour({p,r,scale})` usa quattro centri, quattro raggi e un fattore opzionale per le maniglie Bézier. A scala 1 le falangi di riferimento misurano circa 150, 90 e 55 unità. Restituisce shape, line e gli assi F per unghie e pieghe. Le curve possono incrociarsi in scorci o flessioni estremi. Controlla prima il profilo.
- `writeCels(P,project,name,{size,fps,frames,draw})` chiama draw(i) a partire da zero, compila ogni ricetta e scrive assets/nome-0000.ink.json e le successive. Richiede un nome libero, almeno un secondo e al massimo 4096 tavole. Le misure sulle ancore sono controllate in ciascuna tavola. Per i contatti tra fotogrammi usa un controllo dedicato come verifica.mjs. Conserva il modulo sorgente accanto all'opera.
- Usa pennino_prova con frame, region e paths per ispezionare e fare prove temporanee sulle sequenze. Per conservarle, modifica il sorgente e compila una nuova opera. saveAs vale solo per la pagina singola. Usa sheet, check e render per la revisione completa.
