"""Normalize the locally generated Garisid sprite sheets for the asset catalog."""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / "media/tavolo/mappe/battlemaps"
SOURCE = BASE / "produzione-garisid"
DEST = BASE / "asset-propri/elementi"


def prepare(source, destination, cell):
    image = Image.open(source).convert("RGBA")
    w, h = image.size
    cw, ch = cell
    sheet = Image.new("RGBA", (cw * 2, ch * 2))
    for i in range(4):
        x, y = i % 2, i // 2
        tile = image.crop((x * w // 2, y * h // 2, (x + 1) * w // 2, (y + 1) * h // 2))
        alpha = tile.getchannel("A")
        box = alpha.point(lambda a: 255 if a > 32 else 0).getbbox()
        if not box:
            raise ValueError(f"Empty sprite {i}")
        tile = tile.crop(box)
        tile.putalpha(tile.getchannel("A").point(lambda a: max(0, min(255, round((a - 16) * 255 / 239)))))
        tile.thumbnail((round(cw * .91), round(ch * .88)), Image.Resampling.LANCZOS)
        sheet.alpha_composite(tile, (x * cw + (cw - tile.width) // 2, y * ch + (ch - tile.height) // 2))
    sheet.save(destination, optimize=True)


if __name__ == "__main__":
    prepare(SOURCE / "pareti-glaciali-source.png", DEST / "pareti-glaciali-varianti-2x2.png", (768, 384))
    prepare(SOURCE / "lastroni-glaciali-source.png", DEST / "lastroni-glaciali-varianti-2x2.png", (768, 512))
    prepare(SOURCE / "cristalli-glaciali-source.png", DEST / "cristalli-glaciali-varianti-2x2.png", (512, 512))
