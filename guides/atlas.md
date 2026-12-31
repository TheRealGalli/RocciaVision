# Atlas Cloud per Roccia Vision

Usa prima `references` e il catalogo locale. Se manca un modello o una vista, questo adattatore prepara un piano per il [server MCP ufficiale di Atlas](https://github.com/AtlasCloudAI/mcp-server). Il client gestisce autenticazione e chiamate. Il piano rimane sul Mac e non avvia lavori.

## Cosa prepara

| task | Con riferimento | Solo testo | Risultato da verificare |
|---|---|---|---|
| `model`, `character` | [Tripo H3.1 da immagine](https://www.atlascloud.ai/docs/more-models/tripo-h3.1/image-to-3d/generateImage) | [Tripo H3.1 da testo](https://www.atlascloud.ai/docs/more-models/tripo-h3.1/text-to-3d/generateImage) | GLB, obiettivo 220.000 facce, texture e geometria dettagliate, PBR e triangoli |
| `photo`, `expression` | [Seedream 4.5 Edit](https://www.atlascloud.ai/docs/more-models/bytedance/seedream-v4.5-edit/generateImage) | [Seedream 4.5](https://www.atlascloud.ai/docs/more-models/bytedance/seedream-v4.5/generateImage) | Un’immagine di studio |

Per il personaggio scegli un’inquadratura in posa neutra, con le dita separate e luce leggibile sulle articolazioni. Se fornisci una foto a Tripo, il testo rimane un’indicazione per il controllo locale. Il modello riceve `image_url` e i parametri della mesh. Per un’espressione scrivi quale parte cambia e quali elementi devono rimanere fermi. Un’immagine generata documenta una proposta artistica. Per animare i muscoli sulla performance vera usa [la ripresa locale](performance.md).

## Prova offline

Dalla cartella del motore puoi stampare i passaggi senza leggere file e senza inviare dati.

```sh
node --input-type=module <<'JS'
import {atlasPlan} from './engine/atlas.js'
console.log(JSON.stringify(atlasPlan({task:'character',input:'assets/armatura.png'}),null,2))
console.log(JSON.stringify(atlasPlan({task:'expression',input:'assets/maschera.png',
  prompt:'Alza appena il sopracciglio sinistro. Mantieni sguardo, luce e prospettiva.'}),null,2))
JS
```

## Esecuzione nel client quando richiesta

Gli elementi di `steps` sono modelli di chiamata condizionati. Il campo `requires` specifica quando usarli. I campi con il prefisso `$` richiedono dati della risposta precedente. Evita di inviare segnaposto o eseguire l’elenco in blocco.

1. Confronta gli schemi del server con il piano. Cerca l’ID esatto con `atlas_list_models` di tipo `Image` anche per il 3D. Scorri le pagine e verifica `atlas_get_model_info`. Se i parametri sono cambiati, aggiorna il piano prima di procedere. Il prezzo predefinito può differire dalla combinazione scelta.
2. Usa un riferimento approvato. Puoi indicare un file sotto `assets/`, un percorso assoluto, un URL HTTPS pubblico privo di parametri o `asset://ID`. Per un file locale controlla percorso effettivo, contenuto, dimensioni e metadati. Il client può inviare la sola immagine autorizzata attraverso `atlas_get_upload_url` del server ospitato. Sostituisci `$upload.url` con il valore `url` restituito dal POST. Mantieni il ticket temporaneo nel client.
3. **La prima chiamata a `atlas_generate_image` può già spendere crediti.** Il [pacchetto MCP 2.11.10](https://www.npmjs.com/package/atlascloud-mcp/v/2.11.10) prevede configurazioni con avvio automatico. Se questa opzione è attiva o ignota, fermati al catalogo salvo spesa già autorizzata e importo verificato. Il profilo ospitato esaminato non espone `dry_run`.
4. Quando arriva `confirmation_required`, verifica il costo per i parametri scelti, eventuali componenti escluse e la scadenza. Mostra il preventivo e attendi l’autorizzazione specifica. Solo allora usa `submit` con gli stessi parametri, `idempotency_key` e `confirmation_token` del preventivo. Conserva questi ultimi soltanto nel client. Evita rilanci automatici su duplicato, errore o risposta incerta.
5. Con `submitted`, `starting` o `processing` continua con `atlas_get_prediction` sullo stesso identificatore. Con `completed` o `succeeded` controlla se il trasferimento è finito, poi verifica `outputs`, formato e addebito. Il modulo esporta anche `atlasResult(risposta)` per distinguere attesa, controllo, approvazione e arresto.
6. Importa il risultato locale scelto con `asset`. Per il GLB controlla articolazioni, retro, silhouette, UV e colori. Una mesh unica può richiedere rig e suddivisione in Blender. Usa `particle_catalog` e [particle_video](particles.md) per preparare un breve passaggio in punti. Mantieni la foto di riferimento separata dalla geometria.

Esegui `node tests/studio/test-atlas.js` per ricontrollare i piani e le risposte simulate senza contattare Atlas.
