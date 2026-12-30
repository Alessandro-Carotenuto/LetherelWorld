"""Prepare flattened pebbles and fallen-tree sprites from local artwork."""
import argparse
from pathlib import Path

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "media/tavolo/mappe/battlemaps/asset-propri/elementi"


def sprite(name, index):
    sheet = Image.open(ASSETS / f"{name}-varianti-2x2.png").convert("RGBA")
    w, h = sheet.width//2, sheet.height//2
    x, y = index%2*w, index//2*h
    image = sheet.crop((x,y,x+w,y+h))
    box = image.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    return image.crop(box)


def sheet_from(sprites):
    size = 627
    sheet = Image.new("RGBA", (size*2,size*2))
    for i, image in enumerate(sprites):
        sheet.alpha_composite(image, ((i%2)*size+(size-image.width)//2, (i//2)*size+(size-image.height)//2))
    return sheet


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    logs = []
    for variant, height in [(2,185),(1,180),(3,150),(0,140)]:
        log = sprite("tronchi-caduti", variant).resize((575,height), Image.Resampling.LANCZOS)
        logs.append(log)
    stones = []
    for variant, angle, size in [(0,0,(380,190)),(1,0,(410,155)),(0,30,(345,180)),(0,-25,(305,170))]:
        stone = sprite("rocce", variant).rotate(angle, Image.Resampling.BICUBIC, expand=True)
        alpha = stone.getchannel("A")
        stone = ImageEnhance.Color(stone).enhance(.58)
        stone.putalpha(alpha)
        stones.append(stone.resize(size, Image.Resampling.LANCZOS))
    for name, images in [("tronchi-abbattuti",logs),("ciottoli-piatti",stones)]:
        dest = ASSETS / f"{name}-varianti-2x2.png"
        with dest.open("wb" if args.replace else "xb") as file:
            sheet_from(images).save(file, format="PNG")
        print(dest)

if __name__ == "__main__":
    main()
