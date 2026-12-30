# Terreni per le battlemap

Ogni scheda da 1024 × 1024 px contiene quattro varianti dello stesso terreno. Taglia a 512 px sia in orizzontale sia in verticale. I quadranti sono tile da 512 × 512 px senza margine. Disponili a contatto, mantenendo l’orientamento originale. Puoi usare qualunque variante accanto a qualsiasi altra dello stesso terreno.

## Raccordi tra terreni

I PNG in [raccordi](raccordi/) si dividono allo stesso modo. Ogni scheda contiene un tratto dritto in alto a sinistra, un angolo esterno in alto a destra, un angolo interno in basso a sinistra e un tratto sinuoso in basso a destra. Ruota i singoli raccordi per cambiare direzione.

1. Posiziona le tile del terreno di base.
2. Posiziona sopra le tile del secondo terreno e usa il canale alpha del raccordo come maschera. La parte bianca lascia visibile il secondo terreno. La parte trasparente mostra il terreno di base.
3. Usa il bordo morbido per terra, sabbia, fango, ghiaia, muschio e brina. Usa il bordo roccioso per stacchi più netti su lastricato e roccia.

Per una riva, metti l’acqua sotto e applica `riva-acqua-4-raccordi.png` al terreno sopra. Se vuoi evidenziare il bordo bagnato, sovrapponi lo stesso quadrante di `dettaglio-riva-4-raccordi.png`, con la stessa posizione e rotazione. Per passare da acqua bassa ad acqua profonda usa il bordo morbido.
