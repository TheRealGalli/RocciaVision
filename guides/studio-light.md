# Riflessi su faccette e metallo

Con `particle_catalog` cerca il materiale `studio`. Per una superficie con normali e colori usa questo shot in `vision_preview` o in `particle_video` con regia manuale. Sostituisci la sorgente con il modello del progetto.

```json
{"source":"assets/form.rvp","material":"studio","effect":"still","camera":"locked","motion":{"turn":[-22,28]},"set":{"softbox":{"strength":1,"roughness":0.22},"bright":0.82,"spin":0,"dust":0}}
```

La direzione riflessa dipende dalla normale e dall’osservatore. Una luce ampia, una striscia, il riflesso posteriore e una zona scura seguono la lampada. La metallicità del punto regola il peso del colore. La resa è additiva e approssimata. Non simula rifrazione, occlusione fra punti o proprietà certificate di una lega.

- `set.softbox` è un oggetto costante per inquadratura. `strength` fra 0 e 1 miscela la luce di base con i nuovi riflessi. A zero si ritrova la luce di base con gli stessi parametri. `roughness` fra 0 e 1 ammorbidisce i bordi. Indicare entrambi per una resa ripetibile.
- Per un’inquadratura in movimento regola `light` e `high` in set per orientare la lampada, `shine` per il riflesso e `bright` per il livello. Il materiale usa `worldLight:1`. I controlli speciali di viso, ritratto incorporato e penna sono incompatibili con softbox.
- Controlla fronte, profilo e dettaglio. In profilo molti punti si sovrappongono, perciò riduci la luminosità se perdi dettaglio. In macro controlla prima la densità della superficie nel campo visivo. Aumentare il guadagno da solo può bruciare i pochi punti visibili.
- Per rallentare la camera prima di un secondo accento usa [motion_phrase](motion-phrase.md). Per una sezione variabile usa [profile_path](profile-path.md).

## Riflessi direzionali

In `particle_catalog` cerca i materiali `brushed` per metallo spazzolato e `vinyl` per solchi concentrici. Per una finitura personalizzata usa il modello con `material: "studio"` e passa tutta la configurazione in `set.softbox`.

```json
{"material":"studio","set":{"softbox":{"strength":1,"roughness":0.27,"anisotropy":0.68,"grain":"circular"}}}
```

- `anisotropy` da 0 a 1 accentua la differenza di larghezza del riflesso nelle due direzioni. A zero, valore predefinito, il trattamento precedente rimane identico. Il campo è costante per inquadratura.
- `grain` può essere `parallel` (predefinito), con asse X locale proiettato sulla superficie, oppure `circular`, tangente a cerchi nel piano XY intorno a Z. Centra il disco sull’origine. La direzione segue la rotazione del modello. Vicino all’asse o dove la tangente si annulla torna gradualmente la luce normale.
- Per controllare la finitura muovi lentamente la lampada a camera fissa, poi ruota la camera. Il massimo di luce deve scorrere sulla superficie. Se si perde la tinta, riduci `shine` prima di aumentare la densità.
- La forma del riflesso si ispira al [modello a microfaccette di PBRT](https://www.pbr-book.org/4ed/Reflection_Models/Roughness_Using_Microfacet_Theory) con picco limitato per particelle additive. Non genera solchi geometrici, tangenti UV o rifrazione. Sulle parti articolate la direzione è riferita al modello complessivo. I campi aggiuntivi usano lo stesso spazio dei parametri di luce, con 10 bit di rugosità e 8 di anisotropia quando attiva.

## Profondità delle particelle

Per contenere i riflessi dei punti posteriori lungo una carrellata usa `video.occlusion` in `particle_video`. Nella ricetta nativa il campo è alla radice, accanto a `size`. Esempio di impostazioni del video e della luce di una presa con modello colorato.

```json
{"video":{"size":[640,800],"duration":4,"fps":24,"occlusion":{"strength":0.75,"depth":2.1,"threshold":0.09}}}
```

```json
{"light":{"exposure":1.45,"pointShoulder":0.95,"glow":0.05,"whiteGlow":0}}
```

- `occlusion` vale per tutto il video. Se assente o con `strength:0` conserva la somma tradizionale senza memoria aggiuntiva. Con un oggetto vuoto i valori sono intensità 1, profondità 4 e soglia 0,08. Tutti i valori sono numeri costanti.
- Il primo passaggio conserva per ogni pixel la profondità del punto visibile più vicino fra quelli con peso bilineare almeno pari a `threshold` (0–1). Il secondo usa gli stessi punti e lo stesso otturatore. Sopra la prima superficie e fino a `depth` unità di spazio camera dietro di essa, la luce resta piena. Tra `depth` e il doppio si attenua gradualmente. Oltre quella distanza rimane una frazione 1 − `strength` (0–1). `depth` va da 0,001 a 1.000.000, nelle unità del mondo dopo le trasformazioni.
- Il rapporto indica la memoria di profondità in `depthBytes`, quattro byte per pixel. La seconda proiezione aumenta il tempo GPU. Riduci l’intensità se vuoi mantenere parte della trasparenza o se il movimento fa scintillare i bordi.
- La profondità riguarda i punti luminosi della scena. I fondali, gli strati sovrapposti, i punti assegnati ai titoli e il passaggio separato dei segni conservano il loro trattamento. Nei vuoti della nuvola si vedono ancora le superfici posteriori. Una luce su una nuvola rada richiede un controllo visivo del prima e del dopo.
- `light.pointShoulder` (0–1, predefinito 0) comprime le alte luci del colore proprio dei punti prima della saturazione dei canali in modalità luce. Un solo coefficiente per i tre canali preserva la tinta. Si può animare come gli altri controlli di luce. `light.shoulder` è il controllo separato dei segni.
