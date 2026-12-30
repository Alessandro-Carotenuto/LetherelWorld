# Battlemap Editor

## Uso

1. Avvia `Avvia-LetherelWorld.bat`. Apri **Local Admin → Battlemap Editor**.
2. Imposta H × W in tile. Scegli livello, asset e variante.
3. **Piazza** (P) e **Gomma** (E) funzionano anche trascinando. **Terreno** (T) dipinge sul Ground Level. **Area terreno** usa vertici.
4. **Rettangolo** (B) e **Riempi** (F) usano tile 1 × 1. **Gruppi** (G) distribuisce asset. **Varia** cambia variante.
5. **Seleziona** (V) sposta o modifica asset. **Pipetta** (I) li preleva. R ruota. Spazio + trascina sposta la vista.
6. Salva il JSON per modificare la mappa. Esporta PNG o invialo al **Battlemap Printer**.

I livelli superiori coprono quelli inferiori dove l’asset è opaco. Sposta GRID tra i livelli. In **Rocce nell’acqua** regola immersione, increspature, chiarezza e corrente.

## Per un’AI

- Usa `battlemap-editor/project.js` per `newProject` e `parseProject`. Il formato è `letherel-battlemap`, versione 1.
- Recupera gli ID reali da `/api/battlemap-assets`, campo `families[].variants[].id`. Non inventare percorsi.
- `objects[]` contiene `x,y,width,height,turn,layer,asset`. Coordinate in tile, origine in alto a sinistra. `turn` va da 0 a 3, in scatti da 90°.
- `layer` può essere `ground`, `middle`, `upper` o `icon`. `scale` è la scala visiva in percentuale. `offsetX`, `offsetY` e `angle` consentono la posa libera.
- Mantieni le altre impostazioni del progetto. Valida con `parseProject` prima di salvare. Apri il JSON nell’editor ed esporta il PNG.
