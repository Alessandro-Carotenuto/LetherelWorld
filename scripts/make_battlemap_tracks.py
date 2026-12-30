"""Extract individual bootprints from the locally created ground-detail sheet."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[1]
ART = ROOT / "media/tavolo/mappe/battlemaps/asset-propri/elementi"
SOURCE = ART / "dettagli-suolo-varianti-2x2.png"
DEST = ART / "impronte-stivale-varianti-2x2.png"


def main():
    sheet = Image.open(SOURCE).convert("RGBA")
    w, h = sheet.size
    boots = sheet.crop((w // 2, h // 2, w, h))
    rgba = np.asarray(boots).copy()
    labels, count = ndimage.label(rgba[:, :, 3] > 40)
    if not count:
        raise ValueError("No bootprints found")
    sizes = np.bincount(labels.ravel())
    largest = np.argsort(sizes[1:])[-2:] + 1
    if min(sizes[largest]) < 1000:
        raise ValueError("Two distinct bootprints are required")
    masks = [labels == label for label in largest]
    distances = [ndimage.distance_transform_edt(~mask) for mask in masks]
    nearest = np.argmin(distances, axis=0)
    prints = []
    for i in range(2):
        pixels = rgba.copy()
        pixels[:, :, 3][(nearest != i) | (distances[i] > 8)] = 0
        image = Image.fromarray(pixels)
        image = image.crop(image.getbbox()).rotate(12, Image.Resampling.BICUBIC, expand=True)
        image = image.crop(image.getbbox())
        prints.append(image)
    left = prints[0]
    right = ImageOps.mirror(left)
    worn_left = prints[1]
    if np.asarray(worn_left.getchannel("A")).sum() == 0:
        raise ValueError("Empty bootprint")
    worn_right = ImageOps.mirror(worn_left)
    output = Image.new("RGBA", (640, 800))
    for i, image in enumerate((left, right, worn_left, worn_right)):
        image.thumbnail((260, 360), Image.Resampling.LANCZOS)
        x, y = (i % 2) * 320, (i // 2) * 400
        output.alpha_composite(image, (x + (320 - image.width) // 2, y + (400 - image.height) // 2))
    output.save(DEST, optimize=True)
    print(DEST)


if __name__ == "__main__":
    main()
