"""Create a source-to-battlemap gallery for the complete Caverna Gelata set."""
import html
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

from . import build_caverna_gelata_completa as build

OUT = build.OUT


def font(size):
    try:
        return ImageFont.truetype("arial.ttf", size)
    except OSError:
        return ImageFont.load_default()


def overview(manifest):
    original, plan, _, groups, _ = build.source_plan()
    image = original.copy()
    draw = ImageDraw.Draw(image)
    locations = [(i+1, x, y, True) for i,(x,y) in enumerate(build.OLD_SEEDS)]
    for zone, (group, _) in zip(manifest["zones"], plan):
        ys, xs = np.where(groups == group)
        i = np.argmin((xs-xs.mean())**2 + (ys-ys.mean())**2)
        locations.append((zone["id"], int(xs[i])*2, int(ys[i])*2, False))
    for number, x, y, old in locations:
        color = "#28734e" if old else "#155c9a"
        r = 36
        draw.ellipse((x-r,y-r,x+r,y+r), fill=color, outline="white", width=4)
        draw.text((x,y), f"{number:02}", font=font(31), fill="white", anchor="mm")
    image.thumbnail((1800,2000), Image.Resampling.LANCZOS)
    image.save(OUT/"mappa-indice.jpg", quality=94)


def comparison_sheets(zones):
    """Make compact source and result comparisons for browsing outside the gallery."""
    names = []
    for start in range(0, len(zones), 8):
        batch = zones[start:start+8]
        sheet = Image.new("RGB", (1460, 350*((len(batch)+1)//2)+46), "#17202b")
        draw = ImageDraw.Draw(sheet)
        draw.text((18, 8), "Caverna Gelata · fonte e battlemap", font=font(25), fill="white")
        for i, zone in enumerate(batch):
            x, y = 12+(i%2)*728, 46+(i//2)*350
            draw.rectangle((x, y, x+712, y+338), fill="#263442")
            draw.text((x+10, y+5), f"Zona {zone['id']:02}  ·  Fonte", font=font(18), fill="white")
            draw.text((x+360, y+5), "Battlemap", font=font(18), fill="white")
            paths = [OUT/zone["sourceReference"], OUT/f"anteprime/zona-{zone['id']:02}.jpg"]
            for col, path in enumerate(paths):
                with Image.open(path) as source:
                    thumb = source.convert("RGB")
                    thumb.thumbnail((342, 300), Image.Resampling.LANCZOS)
                    left = x+10+col*350+(342-thumb.width)//2
                    top = y+32+(300-thumb.height)//2
                    sheet.paste(thumb, (left, top))
        name = f"confronti-{batch[0]['id']:02}-{batch[-1]['id']:02}.jpg"
        sheet.save(OUT/name, quality=92)
        names.append(name)
    return names


def main():
    manifest = json.loads((OUT/"manifest.json").read_text(encoding="utf-8"))
    (OUT/"anteprime").mkdir(exist_ok=True)
    overview(manifest)
    cards = []
    for zone in manifest["zones"]:
        number = zone["id"]
        png = OUT/zone["png"]
        with Image.open(png) as check:
            check.verify()
        with Image.open(png) as image:
            expected = (zone["bounds"]["width"]*192, zone["bounds"]["height"]*192)
            assert image.size == expected, (png, image.size, expected)
            thumb = image.convert("RGB")
            thumb.thumbnail((760,760), Image.Resampling.LANCZOS)
            preview = f"anteprime/zona-{number:02}.jpg"
            thumb.save(OUT/preview, quality=92)
        reference = html.escape(zone["sourceReference"], quote=True)
        project = html.escape(zone["project"], quote=True)
        pngname = html.escape(zone["png"], quote=True)
        w, h = zone["bounds"]["width"], zone["bounds"]["height"]
        x, y = zone["sourceOriginPixels"]
        cards.append(f"""<section id="zona-{number:02}">
          <h2>Zona {number:02} · {w} × {h} tile</h2>
          <p>Origine sulla fonte in pixel ({x:g}, {y:g}). L’azzurro indica il pavimento usato.</p>
          <div class="pair">
            <figure><a href="{reference}"><img loading="lazy" src="{reference}" alt="Fonte della zona {number:02}"></a><figcaption>Mappa originale, sagoma evidenziata</figcaption></figure>
            <figure><a href="{pngname}"><img loading="lazy" src="{preview}" alt="Battlemap zona {number:02}"></a><figcaption>Battlemap Editor</figcaption></figure>
          </div>
          <p><a href="{project}">JSON modificabile</a> · <a href="{pngname}">PNG completo</a> · <a href="{reference}">Fonte</a></p>
        </section>""")
    sheets = comparison_sheets(manifest["zones"])
    sheet_links = " · ".join(f'<a href="{name}">{name.removesuffix(".jpg").replace("confronti-", "Zone ")}</a>' for name in sheets)
    nav = " ".join(f'<a href="#zona-{z["id"]:02}">{z["id"]:02}</a>' for z in manifest["zones"])
    document = """<!doctype html><html lang="it"><meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>Caverna Gelata · Zone e fonti</title>
      <style>
      *{box-sizing:border-box}body{margin:0 auto;max-width:1400px;padding:24px;background:#17202b;color:#e5edf5;font:16px/1.5 system-ui,sans-serif}
      a{color:#a7d8ff}nav{display:flex;flex-wrap:wrap;gap:12px}section{margin:28px 0;padding:20px;background:#222e3b;border-radius:12px}
      .pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}figure{margin:0}img{display:block;width:100%;height:auto;border-radius:5px}
      figcaption{color:#adbfce;padding:6px 0}h1,h2{line-height:1.2}.overview{max-width:1000px}
      @media(max-width:700px){.pair{grid-template-columns:1fr}body{padding:10px}}
      </style><h1>Caverna Gelata · Zone rimanenti</h1>
      <p>Ogni scheda affianca il ritaglio della mappa originale e il PNG esportato dall’Editor. Le aree si sovrappongono per mostrare i raccordi.</p>
      <p>I numeri verdi indicano le cinque zone già prodotte. Quelli blu indicano le nuove zone.</p>
      <a href="mappa-indice.jpg"><img class="overview" src="mappa-indice.jpg" alt="Mappa originale con indice delle zone"></a>
      <p><a href="manifest.json">Coordinate e raccordi in JSON</a></p>
      <p>Confronti in immagini · """ + sheet_links + "</p><nav>" + nav + "</nav>" + "\n".join(cards) + "</html>"
    (OUT/"index.html").write_text(document, encoding="utf-8")
    print(f"Galleria pronta · {len(cards)} zone verificate")


if __name__ == "__main__":
    main()
