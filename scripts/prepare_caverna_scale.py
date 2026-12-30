"""Adapt the local stone stairs sprite into broad glacial cave steps."""
from pathlib import Path

from PIL import Image, ImageEnhance

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "media/tavolo/mappe/battlemaps/asset-propri/elementi"


def main():
    source = Image.open(ASSETS/"scale-varianti-2x2.png").convert("RGBA")
    w, h = source.size
    stair = source.crop((0,0,w//2,h//2))
    stair = stair.crop(stair.getchannel("A").getbbox()).resize((414,434), Image.Resampling.LANCZOS)
    alpha = stair.getchannel("A")
    rgb = stair.convert("RGB")
    cold = Image.new("RGB", stair.size, (85,130,160))
    rgb = Image.blend(rgb, cold, .30)
    stair = rgb.convert("RGBA")
    stair.putalpha(alpha)
    sheet = Image.new("RGBA", (1024,1024))
    for i, brightness in enumerate((1.0, .90, 1.08, .96)):
        variant = ImageEnhance.Brightness(stair).enhance(brightness)
        if i % 2:
            variant = variant.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        sheet.alpha_composite(variant, ((i%2)*512+49, (i//2)*512+39))
    sheet.save(ASSETS/"scale-glaciali-varianti-2x2.png")


if __name__ == "__main__":
    main()
