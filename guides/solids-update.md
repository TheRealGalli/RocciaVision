# Aggiornare Vision offline

Lo strumento confronta due versioni di Roccia Vision e aggiorna solo i file di distribuzione elencati nel manifesto. Usa Node.js e il disco locale. Non scarica dipendenze, non avvia il server e non esegue il codice del pacchetto da installare.

## Prima di cominciare

- Chiudi i server Vision, gli editor e i render della cartella da aggiornare. Conserva una copia di sicurezza indipendente. Lavorare su un disco locale con collegamenti fisici e cartelle stabili è necessario.
- Esegui i comandi da una copia **già verificata** di Vision che contiene `engine/solids/update-cli.js` e `engine/solids/save-lock.js`. Evita di avviare l'utility da una versione appena ricevuta e ancora da verificare.
- Procurati la cartella estratta della nuova distribuzione, il manifesto del passaggio tra le due versioni e la sua impronta SHA-256 confermata da una fonte fidata indipendente. Se disponi solo del pacchetto e di un'impronta inclusa al suo interno, l'origine rimane da verificare.
- Indica la cartella del motore che contiene `package.json`, `visions.js` e `mcp/server.js`. Il percorso di installazione e quello della nuova distribuzione devono essere separati. La distribuzione estratta deve essere pulita, senza progetti, file nascosti o `node_modules`.

## Simulazione e aggiornamento

Sostituisci i percorsi di esempio e il valore di `SHA` prima di procedere. Le virgolette mantengono gli spazi nei nomi delle cartelle.

```sh
INSTALLED="$HOME/Desktop/Roccia MCP/Roccia Vision"
NEW="$HOME/Downloads/vision-nuova/package"
DELTA="$HOME/Downloads/vision-delta.json"
SHA="impronta_confermata_di_64_cifre_esadecimali_minuscole"
node engine/solids/update-cli.js plan "$INSTALLED" "$NEW" "$DELTA" "$SHA"
```

`plan` legge soltanto. Verifica le impronte del manifesto, dei file distribuiti già installati e di quelli nuovi. Controlla la versione di partenza e segnala eventuali aggiunte, sostituzioni e rimozioni. Leggi ogni voce prima di procedere. Una collisione con un file locale o una modifica locale a un file gestito richiede una verifica manuale. Non sono disponibili opzioni per forzare la sovrascrittura.

Con il piano approvato e spazio sufficiente per copia temporanea e backup, esegui il comando seguente.

```sh
node engine/solids/update-cli.js apply "$INSTALLED" "$NEW" "$DELTA" "$SHA"
```

`apply` ripete i controlli sotto un blocco locale dell'aggiornamento. Prepara i file, sposta gli originali in una cartella privata, pubblica i nuovi nomi in esclusiva e verifica di nuovo i contenuti. Il file `package.json` viene aggiornato per ultimo. Conserva il valore `backup` restituito. Il percorso relativo è `.cache/vision-updates/<backup>/`. Non svuotare questa cartella finché ti serve il ripristino.

## Tornare alla versione precedente

Usa l'identificatore del backup restituito da `apply` e la **stessa** impronta del manifesto. Simula prima di confermare. Se dopo l'aggiornamento hai modificato file gestiti, il controllo si ferma.

```sh
ID="identificatore_restituito_da_apply"
node engine/solids/update-cli.js plan-rollback "$INSTALLED" "$ID" "$SHA"
node engine/solids/update-cli.js rollback "$INSTALLED" "$ID" "$SHA"
```

Il ripristino controlla anche le impronte delle copie conservate. Durante il ripristino i file rimossi vengono accantonati sotto un nuovo identificatore per eventuali verifiche manuali. Per ripetere l'aggiornamento usa nuovamente `plan` e `apply`.

## Preparare il manifesto di una distribuzione

Solo chi prepara la distribuzione esegue questo passaggio. Parti da due cartelle di pacchetti estratti puliti, verificati e indipendenti. Evita la cartella personale e il repository di sviluppo. Salva il manifesto in un file nuovo esterno a entrambi i pacchetti.

```sh
node engine/solids/update-cli.js manifest "precedente/package" "nuova/package" > "vision-delta.json"
```

Il JSON `roccia.vision.update/1` contiene `from`, `to` e `files`. Ogni voce dichiara `file`, `before` e `after`. Un valore nullo indica che il percorso manca sul lato corrispondente. L'impronta del manifesto completo, inclusa la terminazione di riga, viene scritta sul canale degli errori. Verifica i contenuti prima di distribuire il manifesto e fornisci l'impronta attraverso un canale fidato.

## Protezioni e limiti

- Sono ammessi solo percorsi della distribuzione. Gli altri file nell'installazione, incluse le cartelle dei progetti e delle estensioni locali, restano fuori dal piano. File privati nel pacchetto, link, nomi ambigui e dipendenze diverse interrompono i controlli. Non includere dati personali in file sorgente destinati al pacchetto. Il manifesto controlla i contenuti mediante impronte, senza classificare il significato dei dati.
- Il limite del pacchetto è 64 MiB per i contenuti, con un massimo di 16 MiB per file, 8192 voci e 4 MiB per il manifesto. Le impronte verificano i byte. Proprietà, ACL, attributi estesi e date non fanno parte del contratto. Le directory vuote appena create possono restare.
- Ogni file ha una fase di sostituzione separata. Il blocco coordina le altre esecuzioni dell'utility. Il sistema presuppone che nessuno sostituisca le directory durante il lavoro. Non usare su cartelle condivise o in sincronizzazione.
- Se un errore intercetta una modifica concorrente, lo strumento tenta di ripristinare in ordine inverso e conserva i conflitti nel backup. In caso di `manual recovery needed`, spegnimento o arresto forzato, non rilanciare il motore prima di aver confrontato i file con il manifesto e con la copia di sicurezza. La cartella `before/` contiene gli originali già spostati. Un backup incompleto richiede verifica manuale. Il ripristino automatico richiede un aggiornamento completato.
