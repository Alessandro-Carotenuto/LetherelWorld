"""Build "Il guado nel bosco", a 16 x 11 forest battlemap for two portrait A4 sheets.

Writes the editable JSON. With --render it also exports the PNG through the
editor's own renderer and a two-page PDF at one inch per tile.
"""
import argparse
import json
import math
from pathlib import Path
import random
import subprocess
import sys

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
STEM = "guado-nel-bosco"
OUT = ROOT / "output/battlemaps" / STEM
WIDTH, HEIGHT = 16, 11
BRIDGE_Y, FORD_Y = 5.0, 8.75
# Footprints that get disturbed soil below and grass over the edge: x, y, half length, half width, angle.
BASES = [(9.93, 3.75, .42, .38, 0), (5.07, 6.83, .44, .38, 0), (3.35, 7.95, .85, .36, 150), (10.8, 7.2, .68, .22, 10),
         (12.75, 4.45, 1.2, .3, 25), (14.8, 4.0, .55, .28, 150), (13.95, 7.15, .42, .40, 0), (11.6, 1.35, .38, .32, 0),
         (1.13, 2.92, .24, .22, 0), (14.38, 4.72, .22, .2, 0), (1.05, 4.86, .17, .17, 0), (5.35, 4.08, .22, .22, 0),
         (2.72, 3.98, .5, .34, 5), (3.6, 3.82, .6, .2, 5), (2.62, 5.3, .22, .2, 0), (11.7, 9.75, .34, .34, 0),
         (3.32, 1.35, .19, .17, 0), (4.95, 3.7, .25, .5, 15)]


def river(y):
    return 6.55 + .24 * y + .5 * math.sin(.85 * y + .4)


def half_width(y):
    return 1.12 + .10 * math.sin(1.9 * y) + .62 * math.exp(-((y - FORD_Y) / 1.0) ** 2)


def ribbon(center, half, start, end, steps=70):
    ys = [start + (end - start) * i / steps for i in range(steps + 1)]
    return ([(round(center(y) - half(y), 3), round(y, 3)) for y in ys]
            + [(round(center(y) + half(y), 3), round(y, 3)) for y in reversed(ys)])


def trail(route, width, wobble=.09):
    """Outline a path of roughly constant width around a polyline."""
    left, right = [], []
    for i, (x, y) in enumerate(route):
        ax, ay = route[max(0, i - 1)]
        bx, by = route[min(len(route) - 1, i + 1)]
        length = math.hypot(bx - ax, by - ay)
        nx, ny = -(by - ay) / length, (bx - ax) / length
        w = width / 2 + wobble * math.sin(2.3 * x + 1.7 * y)
        left.append((round(x + nx * w, 3), round(y + ny * w, 3)))
        right.append((round(x - nx * w, 3), round(y - ny * w, 3)))
    return left + right[::-1]


def blob(x, y, rx, ry, seed, count=14):
    rng = random.Random(seed)
    result = []
    for i in range(count):
        a, r = i / count * math.tau, rng.uniform(.82, 1.14)
        result.append((round(x + math.cos(a) * rx * r, 3), round(y + math.sin(a) * ry * r, 3)))
    return result


def on_base(base, turn, reach=1.0):
    x, y, long, short, angle = base
    a, b = math.radians(angle), math.radians(turn)
    u, v = math.cos(b) * long * reach, math.sin(b) * short * reach
    return x + u * math.cos(a) - v * math.sin(a), y + u * math.sin(a) + v * math.cos(a)


def terrain():
    earth, mud, moss, peat = (asset("terreni", name) for name in (
        "terra-battuta", "fango-umido", "muschio-su-pietra", "torbiera-paludosa"))
    shallow, deep = asset("terreni", "acqua-bassa"), asset("terreni", "acqua-profonda")
    strokes = []

    def paint(material, outline, opacity, hardness, roughness):
        strokes.append(area(material, outline, 100 + len(strokes), opacity, hardness, roughness))

    # Shaded forest floor under the thickest canopy.
    for x, y, rx, ry in [(.6, .5, 2.6, 1.5), (.5, 10.2, 2.9, 1.9), (4.6, 10.6, 1.9, 1.0), (15.2, .5, 2.3, 1.4),
                         (15.4, 10.3, 2.6, 1.6), (10.3, .4, 1.6, .9), (12.8, 7.2, 1.3, .9),
                         (9.8, 2.1, 1.1, 1.3), (12.7, 2.4, 2.5, 1.9), (14.8, 3.4, 1.4, 1.3), (2.6, 1.0, 2.2, 1.2),
                         (4.2, 9.2, 1.5, 1.0), (1.6, 5.0, 1.7, .7), (9.8, 7.3, 1.2, .8), (5.2, 3.2, .8, 1.9)]:
        paint(peat, blob(x, y, rx, ry, int(x * 10 + y)), 54, 0, 100)

    # Main road over the bridge, plus the low trail through the ford.
    paint(earth, trail([(-.6, 6.7), (1, 6.6), (2.4, 6.2), (3.9, 5.7), (5.3, 5.2), (6.4, 5.0), (7.4, 5.0),
                        (8.7, 5.0), (10, 5.1), (11.4, 5.6), (12.8, 5.9), (14.3, 5.7), (16.6, 5.3)], 1.25), 92, 24, 88)
    paint(earth, trail([(2.6, 6.3), (3.5, 7.2), (4.7, 8.1), (6.2, 8.7), (8.5, 8.8), (10.6, 8.8),
                        (11.9, 8.3), (13.2, 7.3), (14.0, 5.9)], .85), 76, 14, 95)
    # Forest trails: one links the fallen trunk to the road, one climbs the western rise.
    paint(earth, trail([(8.9, 1.8), (9.9, 2.75), (10.7, 3.4), (11.1, 4.3), (11.2, 5.5)], .75), 72, 10, 95)
    paint(earth, trail([(1.5, 6.6), (1.55, 5.5), (1.6, 4.5), (1.9, 3.6), (2.6, 2.7), (2.9, 1.8)], .8), 74, 10, 95)

    # Bare stone shows only near the cliff edge, the rest of the rise stays wooded.
    paint(moss, [(4.0, -.5), (5.1, -.5), (5.0, 1.2), (4.9, 2.6), (4.5, 3.8), (3.2, 4.1), (2.3, 4.0),
                 (2.6, 3.5), (3.4, 3.0), (3.7, 2.0), (3.8, .8)], 74, 0, 100)
    # A dark foot under the cliff makes the rise read as higher ground.
    paint(peat, [(5.0, -.5), (5.55, -.5), (5.5, 1.4), (5.45, 2.8), (5.2, 4.2), (4.4, 4.8), (2.4, 4.75),
                 (2.3, 4.3), (4.2, 4.1), (4.8, 3.2), (5.0, 1.5)], 88, 0, 90)

    for i, base in enumerate(BASES):
        rng = random.Random(i)
        outline = [on_base(base, turn, rng.uniform(1.15, 1.6)) for turn in range(0, 360, 30)]
        paint(peat, [(round(x, 3), round(y, 3)) for x, y in outline], 74 if base[2] >= .3 else 36, 0, 100)

    # River: muddy shore, shallow water, then two deep channels split by the ford.
    paint(mud, ribbon(river, lambda y: half_width(y) + .30 + .10 * math.sin(3.1 * y), -.8, 11.8), 82, 60, 92)
    paint(shallow, ribbon(river, half_width, -.8, 11.8), 100, 74, 78)
    paint(deep, ribbon(river, lambda y: max(.04, .66 * min(1, (7.6 - y) / 1.2)), -.8, 7.55), 82, 0, 70)
    paint(deep, ribbon(river, lambda y: max(.04, .62 * min(1, (y - 9.95) / .8)), 9.98, 11.8), 78, 0, 70)
    return strokes


def build():
    rng = random.Random(2212)
    objects = [dict(x=x, y=y, width=1, height=1, layer="ground", turn=0,
                    asset=asset("terreni", "prato-a-erba-bassa", rng.randrange(4)))
               for y in range(HEIGHT) for x in range(WIDTH)]

    def add(name, x, y, angle=0, scale=100, variant=0, w=1, h=1, layer="middle"):
        objects.append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, w, h))

    # Crossings: rickety bridge, fallen trunk and stepping stones in the ford.
    add("ponticelli", river(BRIDGE_Y), BRIDGE_Y, 2, 92, 3, 4, 2)
    add("tronchi-abbattuti", river(1.75) + .05, 1.75, 12, 104, 1, 4, 1)
    for dx, dy, angle, scale, variant in [(-1.25, -.15, 15, 62, 0), (-.55, .22, 80, 55, 2),
                                          (.15, -.12, 160, 64, 0), (.85, .20, 25, 56, 3), (1.45, -.10, 100, 60, 2)]:
        add("ciottoli-piatti", river(FORD_Y) + dx, FORD_Y + dy, angle, scale, variant)
    add("rocce", river(7.1) + .75, 7.05, 40, 80, 3)
    add("rocce", river(3.35) - .65, 3.3, 200, 68, 0)

    # West rise: a cliff line enters from the north edge, turns at the river and dies into the woods.
    for x, y, angle, scale, variant in [(4.75, .35, 92, 78, 0), (4.0, 2.75, 180, 140, 1), (2.75, 4.0, 6, 50, 0)]:
        add("rocce-compatte", x, y, angle, scale, variant, 2, 2)
    # Fallen blocks at the foot and outcrops on top tie the cliff to the ground.
    for x, y, angle, scale, variant in [(5.4, 2.15, 30, 34, 0), (5.35, 4.1, 110, 48, 3), (4.55, 4.65, 200, 34, 2),
                                        (2.3, 4.6, 60, 32, 3), (3.35, 1.35, 20, 44, 2), (1.05, 4.85, 280, 36, 0),
                                        (1.15, 2.95, 130, 56, 2)]:
        add("rocce", x, y, angle, scale, variant)
    for x, y, kind, scale in [(4.15, 3.95, "felci", 50), (4.95, 1.35, "felci", 46), (3.0, 3.35, "erba-alta", 58),
                              (3.75, 1.75, "erba-alta", 52), (.75, 3.4, "felci", 66), (1.75, 1.75, "cespugli", 66),
                              (5.3, 3.35, "cespugli", 46), (3.55, 4.6, "cespugli", 50), (2.35, 2.05, "erba-alta", 60)]:
        add(kind, x, y, rng.randrange(360), scale, rng.randrange(4))

    # East wood: an ancient oak, its roots and a tangle of fallen timber and undergrowth.
    for x, y, angle, scale, variant in [(11.75, 3.0, 200, 125, 3), (13.35, 3.85, 95, 120, 3), (14.2, 2.0, 340, 110, 2),
                                        (12.2, 1.2, 250, 95, 1)]:
        add("radici-affioranti", x, y, angle, scale, variant)
    add("tronchi-abbattuti", 12.75, 4.45, 14, 92, 0, 3, 1)
    add("tronchi-caduti", 14.85, 3.95, 118, 82, 2, 2, 1)
    add("rocce", 11.6, 1.35, 60, 74, 3)
    add("rocce", 14.35, 4.75, 210, 52, 2)
    add("ceppi", 10.2, 1.35, 45, 56, 1)
    for x, y, kind, scale in [(11.95, 3.9, "felci", 70), (13.9, 3.2, "felci", 74), (14.55, 2.75, "cespugli", 74),
                              (11.0, 2.35, "erba-alta", 70), (11.35, .85, "cespugli", 62), (13.9, 1.05, "felci", 72),
                              (13.75, 4.95, "erba-alta", 60), (12.05, 4.85, "erba-alta", 54)]:
        add(kind, x, y, rng.randrange(360), scale, rng.randrange(4))

    # Cover along the road and the southern flank.
    add("tronchi-caduti", 3.35, 7.95, 150, 92, 0, 2, 1)
    add("tronchi-caduti", 10.75, 7.15, 28, 95, 1, 2, 1)
    add("rocce-compatte", 9.95, 3.75, 20, 44, 2, 2, 2)
    add("rocce-compatte", 5.05, 6.85, 200, 46, 2, 2, 2)
    add("rocce", 13.9, 7.15, 70, 92, 3)
    add("ceppi", 2.6, 5.35, 30, 62, 2)
    add("ceppi", 11.7, 9.75, 80, 78, 3)

    # Glowing mushroom hollow in the south-east, an optional hazard or reward.
    for x, y, scale, variant, angle in [(13.65, 9.05, 88, 0, 20), (14.25, 8.6, 54, 3, 80), (13.15, 9.6, 46, 0, 150)]:
        add("funghi-giganti-luminosi", x, y, angle, scale, variant)

    for x, y, angle, scale, variant in [(10.5, 2.5, 40, 78, 3), (4.95, 9.65, 80, 82, 1), (13.45, 6.45, 300, 68, 3),
                                        (10.3, 8.05, 20, 70, 2)]:
        add("radici-affioranti", x, y, angle, scale, variant)

    # Undergrowth: fern and tall grass patches give light concealment.
    for x, y, kind, scale in [
            (.45, 4.85, "felci", 70),
            (5.35, .8, "felci", 82), (4.7, .45, "erba-alta", 80), (8.85, 2.5, "erba-alta", 78), (9.1, 2.95, "felci", 66),
            (5.35, 7.75, "erba-alta", 72), (2.1, 8.6, "felci", 88), (2.7, 9.0, "erba-alta", 82), (1.4, 8.1, "erba-alta", 74),
            (6.0, 9.95, "felci", 76), (11.3, 6.65, "erba-alta", 72), (12.0, 6.95, "felci", 78), (10.6, 9.9, "felci", 84),
            (12.45, 10.35, "erba-alta", 88), (15.2, 7.5, "felci", 86), (15.45, 4.3, "erba-alta", 82), (15.05, 3.75, "felci", 76),
            (9.7, 4.4, "felci", 54), (9.65, 6.15, "erba-alta", 72), (4.3, 4.75, "erba-alta", 58), (.7, 7.65, "felci", 72)]:
        add(kind, x, y, rng.randrange(360), scale, rng.randrange(4))
    for x, y, scale, variant in [(1.6, 7.55, 86, 1), (8.95, 1.15, 58, 2), (12.0, 7.75, 84, 1),
                                 (15.35, 6.6, 84, 0), (10.3, 10.45, 86, 3), (5.95, 3.7, 50, 0)]:
        add("cespugli", x, y, rng.randrange(360), scale, variant)
    for x, y, scale, variant in [(3.9, 6.75, 42, 3), (13.4, 5.2, 42, 0)]:
        add("aiuole-di-fiori-selvatici", x, y, rng.randrange(360), scale, variant)
    for y, side, scale, variant in [(.6, 1, 66, 0), (2.7, -1, 56, 2), (3.9, 1, 58, 1), (6.3, -1, 62, 3),
                                    (6.55, 1, 58, 0), (7.45, -1, 60, 1), (10.1, 1, 66, 2), (10.35, -1, 62, 0)]:
        add("canneti", river(y) + side * (half_width(y) + .14), y, rng.randrange(360), scale, variant)

    # Small tufts overlap the foot of rocks and logs.
    tufts = random.Random(77)
    for base in BASES:
        if base[2] < .3:
            continue
        for i in range(2 + round(base[2] * 1.6)):
            x, y = on_base(base, i * 137.5 + tufts.uniform(-25, 25), tufts.uniform(1.06, 1.24))
            add("erba-alta", x, y, tufts.randrange(360), tufts.randrange(26, 40), tufts.choice((1, 2, 3)))

    # Canopy: closed at the corners, with a few isolated trees that break sight lines.
    for x, y, scale, variant in [
            (.35, .45, 118, 1), (1.75, .1, 96, 0), (3.6, -.15, 92, 3), (.15, 2.1, 104, 2),
            (10.7, -.2, 98, 1), (12.6, -.35, 92, 2), (14.7, .15, 112, 3), (15.9, 1.6, 112, 0), (15.95, 3.1, 78, 1),
            (.15, 9.2, 112, 3), (1.35, 10.5, 118, 0), (3.2, 10.65, 108, 1), (4.95, 10.95, 96, 2),
            (15.85, 8.9, 112, 2), (15.0, 10.55, 118, 1), (13.35, 11.0, 94, 0), (11.7, 11.15, 84, 3),
            (12.85, 2.4, 152, 2), (2.35, .95, 86, 3), (.35, 5.6, 66, 1), (9.75, 7.65, 78, 2), (12.85, 6.95, 74, 3),
            (5.35, .05, 78, 0), (9.05, .1, 80, 3), (9.85, 1.95, 84, 1), (4.25, 9.25, 88, 0), (6.15, 11.0, 78, 3),
            (10.05, 11.0, 84, 0), (15.95, 7.35, 88, 3), (.1, 4.3, 84, 0)]:
        add("alberi", x, y, rng.randrange(360), scale, variant, 2, 2, "upper")

    details = [dict(kind="gravel", x=x, y=y, size=.7, angle=rng.randrange(360), opacity=.5)
               for x, y in [(1.1, 6.5), (2.7, 6.1), (4.6, 5.4), (10.4, 5.2), (12.2, 5.8), (14.6, 5.6), (1.6, 5.2), (5.4, 8.5)]]
    return dict(
        format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=WIDTH, height=HEIGHT),
        grid=dict(position=1, color="#3d3729", opacity=46, width=1, style="solid"),
        joins=dict(terrain="soft", linear=False, continuous=True), shadows=32,
        visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True),
        depth=dict(enabled=True, direction=55, length=14, strength=30, ambient=30, contact=80, occlusion=False),
        water=dict(enabled=True, immersion=50, ripples=45, clarity=65, flow=75),
        terrainStrokes=terrain(), exportSettings=None, objects=objects, details=details,
        lights=[dict(x=13.7, y=9.05, color="#4fe0d0", radius=1.75, intensity=36)])


def write_pdf(png, pdf):
    """Place each 8 x 11 inch half at the centre of a portrait A4 page."""
    from PIL import Image
    with Image.open(png) as source:
        image = source.convert("RGB")
    dpi = image.width // WIDTH
    if image.size != (WIDTH * dpi, HEIGHT * dpi):
        raise ValueError(f"Unexpected export size {image.size}")
    page_size = round(210 / 25.4 * dpi), round(297 / 25.4 * dpi)
    pages = []
    for i in range(2):
        half = image.crop((i * 8 * dpi, 0, (i + 1) * 8 * dpi, HEIGHT * dpi))
        page = Image.new("RGB", page_size, "white")
        page.paste(half, ((page_size[0] - half.width) // 2, (page_size[1] - half.height) // 2))
        pages.append(page)
    pages[0].save(pdf, save_all=True, append_images=pages[1:], resolution=dpi, quality=94)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    parser.add_argument("--render", action="store_true", help="Also write the PNG and the two-page PDF")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    target = OUT / f"{STEM}.json"
    with target.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(build(), file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(target)
    if args.render:
        png = target.with_suffix(".png")
        command = [sys.executable, str(ROOT / "scripts/render_battlemap.py"), str(target), str(png)]
        subprocess.run(command + (["--replace"] if args.replace else []), check=True)
        write_pdf(png, target.with_suffix(".pdf"))
        print(target.with_suffix(".pdf"))


if __name__ == "__main__":
    main()
