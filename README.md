# LetherelWorld

Sito statico per l’archivio della campagna D&D ambientata nel Regno di Letherel. 

## Pagine

- La Confraternita
- Bacheca delle missioni
- Distretti e Distretto Rovere
- Cassa Distretto
- Regno di Letherel
- Giochi da taverna
- Registro avventure
- Casate
- Players

## Pubblicazione con GitHub Pages

Gli script di pubblicazione restano in `scripts/`, con gli strumenti WebP in `scripts/publishing/`. I generatori e il renderer delle battlemap si trovano in `scripts/battlemap/` e si avviano dalla radice con `python -m scripts.battlemap.NOME_MODULO`. La manutenzione audio è in `scripts/media/`. I test si trovano in `tests/` e accanto alla dashboard musicale per le verifiche audio.

La pubblicazione esclude dalla copia pubblica le tracce presenti nella libreria locale fuori da `ost/` e `Personal Mood Themes/`, segnalando i riferimenti durante l’export. I riferimenti originali restano nei dati locali.

Il sito usa solo HTML, CSS e JavaScript. Nelle impostazioni del repository, apri **Settings → Pages** e scegli **GitHub Actions** come sorgente. Da **Actions → Pubblica Letherel → Run workflow** puoi pubblicare la copia filtrata con le immagini ottimizzate in WebP.

Per riprodurre lo stesso export in locale, installa Pillow con `python -m pip install -r scripts/requirements-pages.txt` e avvia `python scripts/export_public.py output/sito-pubblico --webp`, scegliendo una cartella di destinazione nuova.

La copia filtrata omette schede, avventure e missioni della Bacheca con occhiello chiuso e aggiorna gli elenchi che le referenziano. Il repository sorgente, la cronologia e i file multimediali restano accessibili secondo le impostazioni del repository e del sito. Conserva eventuali contenuti riservati fuori dal repository pubblico.

## Verifiche

Dalla radice del progetto si possono eseguire i test principali con i comandi seguenti.

```powershell
python -B scripts/check_media.py
python -B scripts/check_campaign.py
python -B -m unittest discover -s tests -p 'test_*.py'
node --test tests/*.mjs
python -B tests/mapmaker/render-probes.py
```

Il rendering delle battlemap richiede Edge e Node.js 22 o successivo per il client WebSocket. Le verifiche nel browser usano Edge o Chrome. I test di stampa richiedono Pillow e i probe richiedono anche NumPy. I probe scrivono i risultati in `output/verification/mapmaker/`. Le anteprime grafiche per lo sviluppo si trovano in `tests/visual/`.

L’export controlla anche i riferimenti tra i dati della campagna e gli URL statici della copia pubblica sotto un sottopercorso. Il workflow **Verifica Letherel** esegue questi controlli senza pubblicare il sito.

## Anteprima locale

Per provare il sito sul computer, avvia `Avvia-LetherelWorld.bat`. Il browser deve aprire il sito tramite l'indirizzo locale che appare, perché non può caricare i file JSON se apri `index.html` direttamente come `file://`.

## Media della campagna

I dati modificabili del sito sono in `assets/data/`. Le schede dei personaggi hanno un indice in `player-cards/index.json` e un elenco per rango in `player-cards/roster.json`. Local Admin aggiorna questi riferimenti durante il salvataggio.

Per aggiungere materiali, usare le cartelle seguenti e selezionare il file dall’editor che lo utilizza.

- `media/sito/` contiene immagini e mappe usate dal sito.
- `media/luoghi/` riunisce immagini, schemi e progetti in una cartella per luogo. L’export include le immagini collegate ai contenuti pubblici.
- `media/tavolo/mappe/` contiene progetti e librerie di asset per gli strumenti cartografici.
- `media/tavolo/battlemap-pronte/` raccoglie progetti, PNG e PDF pronti per il tavolo.
- `media/tavolo/stampa/` contiene i fogli e i materiali da stampare.
- `media/libreria-locale/` ospita tutta la musica e le atmosfere. L’export copia da `musica/Personal Mood Themes/` e `musica/ost/` i brani collegati alle schede e alle avventure visibili. Git ignora gli altri brani e gli export temporanei in `output/`.

Negli editor di Local Admin usa **Scegli immagine** o **Scegli audio** per inserire il percorso relativo. Per trovare dove viene usato un file, cerca il suo nome nei JSON e nel codice, ad esempio `rg -n -F "Garisid Full.png" assets local-admin`. Il comando `python scripts/check_media.py` verifica i riferimenti locali nei dati del sito e nei preset. La pubblicazione esegue lo stesso controllo sulla copia filtrata.

L’export genera le immagini WebP a partire dai master nel repository. Le basi cartografiche usate da World Mapmaker per calcolare i territori vengono pubblicate in PNG.

## Modificare la Bacheca

I testi e le missioni della Bacheca sono in `assets/data/bacheca.json`. In Local Admin l’occhiello controlla la visibilità (`visible`) e la spunta **Missione in corso** sceglie la card in evidenza (`currentMissionId`). Le altre card seguono l’ordine in `missions`. Per aggiungere una missione direttamente al JSON, copia un oggetto e assegna un `id` univoco. I dati sono raggruppati per immagine (`artwork`), contratto (`contract`), compagni (`companions`), profilo (`profile`), ricompensa (`reward`) e durata (`duration`).

Il renderer legge direttamente questi gruppi: `companions.fixed` e `companions.alternatives`, le metriche `{ label, value, maximum }` in `profile`, e i dettagli della ricompensa in `reward`. I campi immagine, compagni e durata possono essere omessi quando non servono.

La card viene generata da `createMissionCard` e inserita da `insertMissionCard` in `assets/js/bacheca.js`. Il conteggio nella navigazione si aggiorna dal JSON. Il sito resta statico: GitHub Pages serve direttamente questi file senza un server applicativo.

## World Mapmaker

Apri `mapmaker/index.html` per usare il preset cartografico di Letherel, con i confini colorati e le etichette delle 20 casate e della Confraternita. Il tool è autonomo rispetto alla dashboard in `local-admin`; dettagli in `mapmaker/README.md`.

## Battlemap Editor

Guida rapida per persone e AI in [battlemap-editor/GUIDA.md](battlemap-editor/GUIDA.md).

Avvia il sito con `Avvia-LetherelWorld.bat` e apri **Battlemap Editor** da Local Admin. Crea una mappa a tile, scegli un livello e piazza gli asset del catalogo locale. Salva il progetto JSON per riaprirlo con la stessa libreria. Esporta il PNG e caricalo in **Battlemap Printer** per la stampa.

- **Rettangolo** e **Riempi** usano asset di 1 × 1 tile. Riempi segue la zona contigua dello stesso terreno, anche se contiene varianti diverse.
- **Terreno** dipinge sul Ground Level con un pennello a mano libera. Scegli un asset della categoria Terreni e pavimenti e regola raggio, durezza, irregolarità e opacità. Maiusc o **Gomma terreno** rimuove il terreno dipinto.
- **Area terreno** disegna un contorno per vertici. Chiudi l’area con Invio o con il pulsante dedicato. Durezza e irregolarità regolano il bordo.
- **Gruppi** distribuisce l’asset selezionato con raggio, quantità, distanza minima, scala e rotazione regolabili. Attiva **Varia** per usare anche le altre varianti della famiglia.
- **Posa libera** permette di trascinare gli asset tra le tile e impostare scala e angolo. **Seleziona** modifica scala e angolo anche dopo la posa.
- **Collega come parete** unisce asset di 1 × 1 tile al 100% su Middle o Upper Level. Puoi collegare anche asset già piazzati dalla barra di selezione. I raccordi formano estremità, angoli e biforcazioni.
- **Seleziona** sposta, duplica o ruota gli asset. Attiva **Tutti i livelli visibili** per salvare anche gruppi su più livelli come timbri. Il browser conserva i timbri e li rende disponibili nelle altre mappe.
- **Scala disegno** cambia le dimensioni visive di asset nuovi o già selezionati mantenendo la posa in tile. Usa il 125% o il 150% per avvicinare lastroni di ghiaccio, rocce e chiome.
- **Raccordi automatici** offre bordi morbidi e rocciosi tra terreni adiacenti sullo stesso livello. I sentieri compatibili includono **Kenney · Scribble Dungeons**. I raccordi usano asset di 1 × 1 tile al 100%.
- **Texture continue** mantiene un orientamento comune per ogni materiale sullo stesso livello e sfuma le giunzioni tra tile adiacenti. Scegli **Morbidi** o **Rocciosi** per raccordare anche materiali diversi. L'impostazione è salvata nel progetto.
- **Ombre di contatto** regola l’opacità delle ombre sotto gli oggetti rialzati di Middle e Upper Level. L’effetto compare nell’anteprima e nel PNG. Imposta 0% per disattivarlo.
- **Rocce nell’acqua** integra automaticamente le rocce sopra l’acqua dipinta o posata sul Ground Level. Regola immersione, increspature, chiarezza e direzione della corrente nelle impostazioni. La profondità diminuisce vicino alla riva. Con **Seleziona**, il campo **Acqua** permette di attivare o disattivare l’effetto sul singolo asset. L’effetto è incluso nel PNG e si aggiorna quando sposti le rocce.
- **Ombre e luce ambientale** regola direzione, lunghezza, intensità e oscuramento alla base. **Occlusione al suolo** scurisce il terreno attorno agli oggetti e fonde la base di rocce, tronchi e ceppi con il suolo; richiede **Ombre direzionali** e a 0% è disattivata. Con **Ostacoli alle luci** le pareti e gli oggetti di Upper Level attenuano la luce locale.
- **Dettagli** dipinge brina, ghiaia, crepe e impronte sopra il pavimento. La densità controlla quante tile vengono decorate. Usa **Gomma dettagli** o tieni premuto Maiusc per cancellare i segni.
- Per le **Impronte** trascina lungo il percorso. Passo e usura regolano l’alternanza dei piedi e lo sbiadimento progressivo.
- **Luce** aggiunge bagliori locali con colore, raggio e intensità regolabili. Clicca una luce esistente per modificarla o trascinala per spostarla. Luci e dettagli restano nel progetto JSON e compaiono nel PNG.
- **Esportazione** offre preset per stampa e VTT. Colore, opacità e spessore della griglia esportata sono regolabili separatamente dall’anteprima e vengono salvati nel JSON. Le impostazioni valgono anche per **Invia al Printer**, alla scala di un pollice per tile.

La revisione di esempio di Garisid si trova in `output/battlemaps/garisid-caverna-ghiacciata-sala-del-bivacco-v5.json` e nel PNG omonimo. Per rigenerare il JSON dalla v4 usa `python -m scripts.battlemap.build_garisid_v5`. Il foglio delle impronte si rigenera con `python -m scripts.battlemap.make_battlemap_tracks`, che richiede Pillow, NumPy e SciPy.

## Battlemap Printer

Apri `battlemap-printer/index.html` per dividere una o più battlemap in tessere A4 stampabili in scala reale. Seleziona un quadretto da 1 pollice per calibrare la mappa; ogni PDF contiene una tessera per pagina, con segni di ritaglio. Spunta **Fogli A4 orizzontali** per usare tessere da 11″ × 8″. Il tool calcola i fogli minimi; puoi chiedere fogli extra, che restano vuoti. Attiva il toggle per aggiungere una pagina reference numerata. Stampa le tessere al 100%, senza adattamento alla pagina. Il collegamento è disponibile nella dashboard di `local-admin`.

## Modificare i personaggi

Ogni scheda è un JSON in `assets/data/player-cards/`. Per mostrarla nel Rovere, aggiungi il file anche a `assets/data/player-cards/index.json` e il nome esatto al rango corrispondente in `assets/data/player-cards/roster.json`.

## Players

In Local Admin puoi salvare il ritratto di un player, assegnargli PG già presenti e ritagliare i loro headshot. Il sito raggruppa i PG per giocatore. Le avventure sotto ciascun PG derivano dai partecipanti del Registro.
