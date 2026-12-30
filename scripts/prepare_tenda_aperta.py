"""Create open-tent artwork from the project's tent, bedroll and sack sprites."""
import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "media/tavolo/mappe/battlemaps/asset-propri/elementi"
DEST = ASSETS / "tende-aperte-varianti-2x2.png"


def sprite(name, index):
    sheet = Image.open(ASSETS / f"{name}-varianti-2x2.png").convert("RGBA")
    w, h = sheet.width // 2, sheet.height // 2
    x, y = index % 2 * w, index // 2 * h
    image = sheet.crop((x, y, x+w, y+h))
    box = image.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    return image.crop(box)


def place_shadowed(base, sprite_image, xy):
    shadow = Image.new("RGBA", base.size)
    shade = Image.new("RGBA", sprite_image.size, (34, 24, 15, 0))
    shade.putalpha(sprite_image.getchannel("A").point(lambda a: round(a*.48)))
    shadow.alpha_composite(shade, (xy[0]+3, xy[1]+4))
    base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(2)))
    base.alpha_composite(sprite_image, xy)


def build():
    # Keep the original tent's coordinates for the roof and the guy ropes.
    sheet = Image.open(ASSETS / "tende-da-campo-varianti-2x2.png").convert("RGBA")
    w, h = sheet.width//2, sheet.height//2
    tent = sheet.crop((w, 0, 2*w, h))
    base = Image.new("RGBA", tent.size)
    mask = Image.new("L", tent.size)
    draw = ImageDraw.Draw(mask)
    draw.polygon([(286,130),(400,157),(468,447),(431,501),(286,474)], fill=255)
    texture = tent.crop((314,185,389,402)).resize((190,390), Image.Resampling.LANCZOS)
    texture = ImageEnhance.Brightness(ImageEnhance.Color(texture).enhance(.8)).enhance(.72)
    texture.putalpha(255)
    base.paste(texture, (283, 125), mask.crop((283,125,473,515)))
    d = ImageDraw.Draw(base)
    d.line([(300,151),(398,172),(456,443),(429,486),(305,462)], fill=(108,87,62,255), width=3)

    roof_mask = Image.new("L", tent.size)
    d = ImageDraw.Draw(roof_mask)
    d.rectangle((0,0,292,h), fill=255)
    d.line([(398,158),(429,500)], fill=255, width=11)
    d.line([(398,158),(429,126)], fill=255, width=23)
    d.line([(429,500),(459,540)], fill=255, width=23)
    roof = tent.copy()
    roof.putalpha(ImageChops.multiply(tent.getchannel("A"), roof_mask))
    base.alpha_composite(roof)
    # A rolled edge marks the folded-back half of the canvas.
    d = ImageDraw.Draw(base)
    d.line([(290,132),(291,235),(288,355),(287,469)], fill=(89,68,46,255), width=13, joint="curve")
    d.line([(289,132),(290,235),(287,355),(286,469)], fill=(178,151,110,255), width=8, joint="curve")
    d.line([(287,133),(288,235),(285,355),(284,469)], fill=(211,183,139,255), width=3, joint="curve")
    for y in (190, 335, 434):
        d.line((281,y,296,y+2), fill=(105,78,46,255), width=3)
    bed = sprite("letti", 3)
    bed.thumbnail((76, 158), Image.Resampling.LANCZOS)
    place_shadowed(base, bed, (320, 218))
    sack = sprite("sacchi-di-grano", 0)
    sack.thumbnail((64, 43), Image.Resampling.LANCZOS)
    place_shadowed(base, sack, (358, 397))

    result = Image.new("RGBA", (w*2, h*2))
    for i in range(4):
        variant = base.copy()
        if i >= 2:
            alpha = variant.getchannel("A")
            variant = ImageEnhance.Brightness(variant).enhance(.9)
            variant.putalpha(alpha)
        if i % 2:
            variant = variant.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        result.alpha_composite(variant, ((i%2)*w, (i//2)*h))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    with DEST.open("wb" if args.replace else "xb") as file:
        build().save(file, format="PNG")
    print(DEST)


if __name__ == "__main__":
    main()
