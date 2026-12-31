# Battlemap pronte

Ogni cartella contiene il PDF da stampare, il PNG e il JSON da aprire nel Battlemap Maker.
Stampa al **100%**, senza «Adatta alla pagina»: 1 quadretto = 1 pollice.
Le regole qui sotto sono suggerimenti non testati, da adattare al livello del gruppo.

| Mappa | Quadretti | Fogli A4 | Script |
|---|---|---|---|
| Il guado nel bosco | 16 × 11 | 2 verticali | `python -m scripts.battlemap.build_guado_bosco` |
| Il covo sul fiume sotterraneo | 22 × 16 | 4 orizzontali | `python -m scripts.battlemap.build_covo_sotterraneo` |
| La tela sull'abisso gelato | 22 × 16 | 4 orizzontali | `python -m scripts.battlemap.build_ragnatela_ghiaccio` |
| La seconda tela | 11 × 8 | 1 orizzontale | `python -m scripts.battlemap.build_tela_inferiore` |

Ordine dei 4 fogli: alto sinistra, alto destra, basso sinistra, basso destra.
Gli script con `--render --replace` riscrivono la copia in `output/battlemaps/`, non questa.

## Il guado nel bosco
- Tre passaggi sul fiume: tronco a nord, ponte al centro, guado con pietre a sud (terreno difficile).
- Ponte: CA 13, 25 PF. Se crolla, TS Destrezza CD 13 o si finisce in acqua.
- Acqua profonda: a fine turno la corrente trascina di 2 quadretti verso sud.
- Altura a nord-ovest: mezza copertura e vista sul ponte. Dal lato del fiume si scala con Atletica CD 12.

## Il covo sul fiume sotterraneo
- Ingressi: posto di guardia a ovest, grotta dei funghi a sud-est, fiume da nord.
- Sul fiume: ponte centrale, passerella a nord verso la stanza del capo, pietre a sud.
- Prigioniero nella cella a sud-ovest, forziere nella stanza del capo a nord-est.
- Il nero è roccia piena, non una buca.

## La tela sull'abisso gelato
- **Tela:** terreno difficile. Chi scatta fa un TS Destrezza CD 12 o resta trattenuto. Il ragno sente chi la tocca.
- **Taglio e fuoco:** CA 10, 5 PF a quadretto se rada, 15 se fitta. Il fuoco si propaga ai quadretti vicini il round dopo.
- **Caduta:** TS Destrezza CD 13 per afferrare un filo, altrimenti si finisce sulla seconda tela con 2d6 danni.
- **Ancoraggi (4):** CA 12, 20 PF. Ognuno che cede rende instabile il suo lato; al terzo crolla tutto.
- **Stalattiti (5):** CA 13, 10 PF. Se cadono, TS Destrezza CD 13 o 3d6 danni, e la tela sotto si rompe.
- **Bozzoli:** 1d6. 1-2 ragnetti, 3-4 vuoto, 5 tesoro, 6 superstite.
- **Cunicoli (5):** la regina entra in uno ed esce da un altro nel turno dopo.
- **Relitto:** mezza copertura. Con più di due creature sopra, precipita.
- **Tunnel a sud:** il varco centrale si salta con Atletica CD 12; chi fallisce fa un TS Destrezza CD 13 per aggrapparsi.
- **Vento** (facoltativo): all'iniziativa 20, 1d4 per la direzione. TS Forza CD 12 o ci si sposta di un quadretto.
- **Uova** (facoltativo): se ne schiude una ogni 2 round, ogni round con fuoco o rumore forte.

## La seconda tela
Livello sospeso sotto la mappa precedente, per chi cade.
- Si atterra vicino allo strappo grande, trattenuti: TS Forza CD 12 per liberarsi.
- L'uscita in alto a sinistra porta allo stagno gelato, quella in basso a destra alla stanza delle uova. Circa 2 round di salita.
- **Strisce fitte:** movimento normale, ma la regina sente subito chi ci passa. Il resto è terreno difficile.
- **Carro e ghiaccio:** tagliando i fili (CA 10, 10 PF) precipitano e aprono uno strappo di 2 × 2 quadretti.
- Chi cade anche da qui finisce sulla tela più in basso: 2d6 danni e 2 round per risalire.
