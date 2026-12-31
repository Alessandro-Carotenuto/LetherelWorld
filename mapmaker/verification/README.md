# Risultati storici delle verifiche

Questa cartella conserva le immagini e i dump RGBA delle precedenti verifiche cartografiche. Alcuni dump differiscono dai risultati della verifica attuale e `clean-map.rgba` non viene prodotto dalla procedura corrente. I file restano disponibili per confronti storici.

Il runner si trova in `tests/mapmaker/`. Dalla radice del progetto eseguire `python -B tests/mapmaker/render-probes.py`. Le immagini e il riepilogo vengono scritti in `output/verification/mapmaker/`. I dati di lavoro vengono creati in una directory temporanea.

## Inventario delle immagini

Nel confronto con la procedura attuale, le immagini prodotte con lo stesso nome hanno gli stessi pixel RGBA. Queste immagini restano disponibili come risultati storici.

Le immagini seguenti non vengono prodotte dalla procedura attuale e sono conservate per consultazione.

- `project-replay-full.png` e `project-replay-fringe-full.png` contengono risultati di replay.
- `screenshot-vs-project-replay.png`, `merge-zoom-before-after.png` e `user-export-vs-fixed.png` sono confronti visivi.
- `coordinate-guide.png`, `river-lines-highlighted.png` e `river-west-zoom.png` sono immagini di consultazione.
- `erase-painted-extension-full.png` conserva un risultato di cancellazione non rigenerato dal runner attuale. La procedura originale non è stata verificata.
