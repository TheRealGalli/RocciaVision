# Aggiungere una registrazione al film

Con `solid_studio` scegli un film muto già esportato e un file audio locale che hai il diritto di usare. Vision copia il video H.264 senza ricomprimerlo e salva un nuovo MP4 con la traccia AAC. Il film originale e la registrazione rimangono intatti.

## Dalla ricevuta al film

1. Recupera `receipt.revision` dall’esito di `film` a lavoro concluso. È il numero dell’esportazione. La stessa revisione della scena può avere più esportazioni. Controlla la ricevuta con `op:"receipt"` e quel numero in `exportNumber`. Verifica che `op` nella ricevuta sia `film`.
2. Individua il file della registrazione dentro `assets/` o `audio/` nel progetto Vision. Usa il percorso relativo esatto. Sono supportati WAV, FLAC, AIFF, MP3, M4A e OGG. Usa soltanto file regolari, senza collegamenti. Per il taglio più prevedibile scegli un WAV a 48 kHz.
3. Invia la richiesta. Adatta nome progetto, scena, numero e percorso. Per la CLI usa `node visions.js solid richiesta.json`.

```json
{"op":"soundtrack","project":"officina","name":"perno","exportNumber":3,"audio":"assets/Take 02.wav","startSeconds":0.25}
```

Qui il primo suono del film corrisponde al secondo 0,25 della registrazione. `startSeconds` può valere da zero a 86.400 secondi e vale zero se omesso. Si usa la prima traccia audio. Vision converte a 48 kHz e arrotonda inizio e durata al campione più vicino. La durata segue il video esportato, compreso l’arrotondamento dei fotogrammi. La traccia in eccesso viene tagliata. Se la parte disponibile è troppo breve, scegli un inizio precedente o una registrazione più lunga. Il motore evita di completare il film con silenzio o ripetizioni.

## Cosa controllare

Attendi la risposta dell’operazione, che include `file` per il nuovo MP4 e `sidecar` per la scheda tecnica JSON. I due file sono nella cartella `film/` del progetto, per esempio `film/perno-av-v000001.mp4` e `film/perno-av-v000001.json`. Ogni nuova consegna usa un altro numero. La scheda conserva i percorsi relativi, la revisione, le dimensioni in byte, i tempi di modifica e il taglio. Mantienila nell’archivio privato.

`startSample` è il primo campione scelto dopo la conversione, contando da zero. `samples` è la durata della traccia alla frequenza `sampleRate`. Il video mantiene i fotogrammi e la durata originali. FFprobe controlla le durate dichiarate e il numero di fotogrammi prima della consegna. L’AAC stereo a 256 kbit/s è compresso con perdita. Alcuni lettori possono mostrare anche il riempimento dei blocchi AAC. Ascolta il punto di attacco e la chiusura prima di consegnare.

Serve una distribuzione completa di FFmpeg con encoder AAC, ffprobe e protocollo `fd` in entrambi i programmi. La copia ridotta inclusa in alcune installazioni di Audio può essere priva di ffprobe. L’operazione usa soltanto gli ingressi locali scelti nel progetto Vision. La mappa AV per animare la scena resta un passaggio distinto, descritto in [Sincronizzazione della scena](solids-build.md).
