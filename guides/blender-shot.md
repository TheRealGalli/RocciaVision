# Controllare una posa 3D con Blender

Usa `blender_shot` per controllare una deformazione, preparare una prova di luce o confrontare una breve sequenza VFX su due macchine. Il controllo è locale. La modalità `package` scrive i file per una prova esterna e termina, senza aprire sessioni cloud o caricare dati.

## Prima il rig

1. Importa un GLB autonomo con `asset`. Tieni sia il GLB originale sia la conversione RVP. Usa `convert:false` per la sola copia del GLB quando serve una verifica dell’importatore.
2. Scegli il GLB sotto `assets/`. Richiedi una posa e controlla nel rapporto `active`, `actions`, `bones`, `keys` e `bounds`. La posa segue le azioni attivate dall'importatore glTF di Blender. Se ci sono più animazioni, verifica quella attiva o esporta prima la sola presa scelta.
3. Per la versione a punti usa [particles](particles.md), `particle_catalog`, `particle_video`, `sheet` e `check`. Confronta la posa con il provino Blender. Gli assi e il sistema di luci sono quelli di Blender. Una conversione RVP conserva una posa.

```json
{"project":"studio","file":"assets/attore.glb","mode":"inspect","time":1.25,"fps":30}
```

Per verificare le espressioni usa [face_curves](face-curves.md). `time` indica i secondi sia dall'inizio del GLB sia dall'inizio dell'estratto facciale. Le curve si interpolano al tempo preciso. I nomi delle shape key sono sensibili alle maiuscole. Usa `aliases` soltanto per i nomi diversi. Vedi `matched` e `unmatched`. In assenza di corrispondenze la prova si interrompe. Rimuovi `curves` e `aliases` per usare soltanto le curve del GLB.

```json
{"project":"studio","file":"assets/attore.glb","mode":"frame","name":"posa-01","time":1.25,"fps":30,
 "curves":"assets/presa.face-curves.json","aliases":{"jawOpen":"OpenJaw"},
 "yaw":-15,"pitch":5,"lens":55,"width":384,"height":480,"samples":8}
```

Il PNG trasparente `out/posa-01.png` usa Cycles su CPU, luce da studio e inquadratura automatica della posa. In modalità locale la camera si adatta a ogni singolo fotogramma. Per mantenere la camera fissa su più fotogrammi prepara un pacchetto. Il movimento di camera continuo e la resa ASCII restano in Vision. La prova non include effetti Metal, simulazioni non salvate o bordi e linee privi di superficie renderizzabile in Cycles.

## Preparare la stessa prova su GPU

Crea il pacchetto soltanto quando il controllo locale mostra una necessità concreta, ad esempio un provino molto costoso di un personaggio complesso. Mantieni le stesse impostazioni, incluse le curve se le hai usate.

```json
{"project":"studio","file":"assets/attore.glb","mode":"package","name":"prova-01","time":1.25,"fps":30,"frames":15,
 "curves":"assets/presa.face-curves.json","aliases":{"jawOpen":"OpenJaw"},
 "yaw":-15,"pitch":5,"lens":55,"width":1080,"height":1350,"samples":64}
```

In `out/prova-01/` trovi solo `model.glb`, `shot.json` e `shot.py`. Il GLB è **integrale**, comprese eventuali texture, altre animazioni e metadati incorporati. Dalle curve esterne entrano solo i valori ricampionati per le pose richieste. Il manifesto include l'impronta SHA-256 del modello. Controlla contenuto, diritti, preventivo e consenso prima di qualsiasi trasferimento. Per l'eventuale sessione GPU Higgsfield, dopo aver trasferito la cartella approvata in `/project/prova-01`, usa il comando restituito.

```sh
cd /project/prova-01 && blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python shot.py -- frame gpu
```

In modalità `package`, `frames` va da 1 a 240 e vale 1 se omesso. Se vale 15, il pacchetto richiede 15 pose ai tempi `time + i / fps` per i da 0 a 14. Nel caso sopra servono mezzo secondo e una traccia facciale che includa l'ultima posa a 1,7167 secondi. I canali facciali indicati sostituiscono le chiavi corrispondenti. Gli altri controlli del GLB conservano l'animazione. Il file originale delle curve e i percorsi della macchina restano fuori dal pacchetto.

Il primo comando, restituito in `command`, valuta gli ingombri di **tutte le pose** per fissare camera e luci, poi renderizza solo `frame.png`. L'inquadratura può risultare più larga del provino locale di una sola posa. Per una verifica senza render sostituisci `frame gpu` con `inspect cpu`. Per ripetere localmente il calcolo usa `frame cpu`. Il comando GPU cerca OptiX, CUDA, Metal o HIP e fallisce se non trova un dispositivo. Verifica risultato, tempo, spazio e preventivo prima di procedere. 

Per almeno due fotogrammi è disponibile anche `sequenceCommand`. Se la sequenza è autorizzata, esegui il secondo comando nella stessa cartella.

```sh
cd /project/prova-01 && blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python shot.py -- sequence gpu
```

La sequenza riparte dalla prima posa con la stessa inquadratura della prova. Scrive PNG trasparenti in `frames/0001.png` fino a `frames/0015.png` in questo esempio. Per una prova su CPU usa `sequence cpu`. La prova rifiuta un `frame.png` già presente e la sequenza rifiuta una cartella `frames/` esistente, anche se incompleta. Se un calcolo si interrompe, conserva la cartella e riparti in una nuova directory contenente solo i tre file del pacchetto. Conserva la riga `RVSHOT` del log, recupera i risultati e chiudi la risorsa esterna dopo il controllo. Scegli la stessa versione di Blender per risultati confrontabili. Il rumore e i tempi possono differire tra CPU e GPU.

## Limiti e verifica

Blender 5.3 è stato provato su Mac. Il motore cerca l'eseguibile nelle cartelle Applicazioni dell'utente e di sistema, poi nel PATH. Per indicarlo direttamente imposta `ROCCIA_BLENDER` con un percorso assoluto. I pacchetti si preparano anche senza Blender. Usa GLB fidati con risorse incorporate fino a 256 MiB e intestazione JSON fino a 16 MiB. Il nome di uscita deve essere nuovo. L'esecuzione locale ha un limite di 180 secondi. I provini locali arrivano a 1080 × 1350 e 32 campioni, il pacchetto a 4096 per asse e 512 campioni.

```sh
node tests/studio/test-blender-shot.js
ROCCIA_TEST_BLENDER=1 ROCCIA_BLENDER="$HOME/Applications/Blender.app/Contents/MacOS/Blender" node tests/studio/test-blender-shot.js
```
