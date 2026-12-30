"""Build "La seconda tela", an 11 x 8 mid-air battlemap for one landscape A4 sheet.

A lower level of the shaft in "La tela sull'abisso gelato": three webs woven into one
hang between the walls, with more abyss below. There is no floor, only four ledges.
Draws the web as a transparent asset and writes the editable JSON. With --render it
also exports the PNG and a one-page PDF.
"""
import argparse
import json
import math
import random
import subprocess
import sys

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed
from build_guado_bosco import ROOT, blob, trail
from build_ragnatela_ghiaccio import make_paper
from cave_outline import carve, contours, field, make_abyss, rim, smooth_curve

STEM = "seconda-tela"
WIDTH, HEIGHT = 11, 8
OUT = ROOT / "output/battlemaps" / STEM
WEB = "media/tavolo/mappe/battlemaps/asset-propri/elementi/tela-fitta.png"

# Open space as capsules: x0, y0, x1, y1, radius.
CAVE = [
    (3.8, 4.0, 7.2, 3.9, 3.35),                                 # the shaft
    (-2, 1.55, 1.1, 1.7, .75), (13, 6.4, 9.9, 6.3, .75),        # climbs to the pool and the hatchery
    (9.4, 1.4, 9.55, 1.5, .85), (1.35, 6.55, 1.5, 6.5, .85),    # hollows
]
# Icy ledges stuck to the walls: centre, half sizes.
LEDGES = [(.95, 1.75, 1.35, .85), (10.05, 6.25, 1.35, .85), (9.4, 1.55, 1.05, .9), (1.5, 6.45, 1.05, .9)]
# Web centres, each with the number of spokes.
HUBS = [(3.15, 3.65, 26), (7.6, 3.3, 28), (5.6, 5.85, 22)]
# Torn openings: x, y, half sizes. The large one is where things fall through from above.
HOLES = [(5.35, 2.85, .75, .62), (8.75, 5.05, .5, .42), (2.35, 5.3, .42, .36), (4.0, 1.4, .42, .32), (7.3, 6.6, .4, .32)]
# Silk trails the spider keeps in repair: ledge to ledge, through the web centres.
TRAILS = [[(1.35, 2.0), (3.15, 3.65), (5.6, 5.85), (9.6, 6.15)], [(9.15, 1.9), (7.6, 3.3), (5.6, 5.85)], [(1.75, 6.2), (3.15, 3.65)]]


def torn(x, y):
    return any(((x - hx) / rx) ** 2 + ((y - hy) / ry) ** 2 < 1 + .22 * math.sin(5 * math.atan2(y - hy, x - hx) + hx)
               for hx, hy, rx, ry in HOLES)


def trail_distance(x, y):
    best = 9
    for route in TRAILS:
        for (ax, ay), (bx, by) in zip(route, route[1:]):
            dx, dy = bx - ax, by - ay
            t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
            best = min(best, math.hypot(x - ax - dx * t, y - ay - dy * t))
    return best


def reach(hub, angle, hubs):
    """Follow a spoke until it meets the wall, the middle of a ledge or a neighbouring web."""
    hx, hy = hub[:2]
    r, dx, dy = .3, math.cos(angle), math.sin(angle)
    while r < 14:
        x, y = hx + dx * r, hy + dy * r
        if field(CAVE, x, y) > .05 or any(math.dist((x, y), other[:2]) < r for other in hubs if other is not hub):
            break
        if any(((x - lx) / rx) ** 2 + ((y - ly) / ry) ** 2 < .92 for lx, ly, rx, ry in LEDGES):
            break
        r += .02
    return r


def draw_web():
    """Draw the web as a transparent image and return its box in map tiles."""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter
    rng = random.Random(77)
    unit, fine = 192, 2
    size = WIDTH * unit * fine, HEIGHT * unit * fine
    small = WIDTH * unit, HEIGHT * unit

    def pixel(p):
        return p[0] * unit * fine, p[1] * unit * fine

    def weave(hubs, rings_per_tile, tears, main):
        sheet, lines = Image.new("L", size, 0), Image.new("L", size, 0)
        fill, pen = ImageDraw.Draw(sheet), ImageDraw.Draw(lines)

        def thread(points, width, tone=235):
            pen.line([pixel(p) for p in points], fill=tone, width=max(1, round(width * unit * fine)), joint="curve")

        for hub in hubs:
            hx, hy, count = hub
            angles = [math.tau * (i + rng.uniform(-.27, .27)) / count for i in range(count)]
            length = [reach(hub, a, hubs) for a in angles]

            def point(i, r):
                i %= count
                r = min(r, length[i])
                return hx + math.cos(angles[i]) * r, hy + math.sin(angles[i]) * r

            for i in range(count):
                longest = max(length[i], length[(i + 1) % count])
                r, previous = .28, .1
                while r < longest:
                    p, q = point(i, r), point(i + 1, r)
                    points = []
                    for k in range(13):
                        x, y = p[0] + (q[0] - p[0]) * k / 12, p[1] + (q[1] - p[1]) * k / 12
                        sag = min(.09, .16 * math.dist(p, q)) * math.sin(math.pi * k / 12)
                        d = math.hypot(x - hx, y - hy) or 1
                        points.append((x - (x - hx) / d * sag, y - (y - hy) / d * sag))
                    middle = points[6]
                    if not (tears and any(torn(x, y) for x, y in points)) and field(CAVE, *middle) < .1:
                        dense = main and trail_distance(*middle) < .5
                        if dense or rng.random() > .07:
                            thread(points, .028 if dense else .021, 240 if dense else 212)
                            m, n = point(i, previous), point(i + 1, previous)
                            if dense:
                                fill.polygon([pixel(v) for v in (p, q, n, m)], fill=rng.randrange(74, 104))
                                if rng.random() < .6:
                                    thread([p, n] if rng.random() < .5 else [q, m], .014, 190)
                            elif rng.random() < .34:
                                fill.polygon([pixel(v) for v in (p, q, n, m)], fill=rng.randrange(28, 50))
                    elif tears and rng.random() < .3 and not torn(*points[0]):
                        x, y = points[0]
                        thread([points[0], (x + rng.uniform(-.1, .1), y + .14), (x + rng.uniform(-.15, .15), y + .3)], .016, 200)
                    previous, r = r, r + rng.uniform(.85, 1.15) / rings_per_tile
            for i in range(count):
                run, width = [], rng.uniform(.036, .05)
                stop = length[i] + .12
                for step in range(121):
                    r = stop * step / 120
                    x, y = hx + math.cos(angles[i]) * r, hy + math.sin(angles[i]) * r
                    if tears and torn(x, y):
                        if len(run) > 8:
                            thread(run, width)
                        run = []
                    else:
                        run.append((x, y))
                if len(run) > 8:
                    thread(run, width)
        if main:
            # Seams where two webs meet, then the thick trail cables.
            for a, b in ((0, 1), (0, 2), (1, 2)):
                (ax, ay, _), (bx, by, _), other = hubs[a], hubs[b], hubs[3 - a - b]
                mx, my, d = (ax + bx) / 2, (ay + by) / 2, math.dist((ax, ay), (bx, by))
                ux, uy = -(by - ay) / d, (bx - ax) / d
                run = []
                for step in range(-400, 401):
                    x, y = mx + ux * step * .03, my + uy * step * .03
                    if field(CAVE, x, y) < .05 and math.dist((x, y), other[:2]) > math.dist((x, y), (ax, ay)) and not torn(x, y):
                        run.append((x, y))
                    else:
                        if len(run) > 8:
                            thread(run, .055)
                        run = []
                if len(run) > 8:
                    thread(run, .055)
            for route in TRAILS:
                for (ax, ay), (bx, by) in zip(route, route[1:]):
                    d = math.dist((ax, ay), (bx, by))
                    ux, uy = -(by - ay) / d * .34, (bx - ax) / d * .34
                    for side in (-1, 1):
                        thread([(ax + (bx - ax) * k / 24 + ux * side * (1 - .35 * math.sin(math.pi * k / 24)),
                                 ay + (by - ay) * k / 24 + uy * side * (1 - .35 * math.sin(math.pi * k / 24))) for k in range(25)], .062, 250)
        return sheet.resize(small, Image.LANCZOS), lines.resize(small, Image.LANCZOS)

    art = Image.new("RGBA", small, (0, 0, 0, 0))

    # Nothing may show beyond the walls, and the lower web stays hidden under the ledges.
    shaft = Image.new("L", small, 0)
    for loop in contours(CAVE, .06):
        ImageDraw.Draw(shaft).polygon([(x * unit, y * unit) for x, y in loop], fill=255)
    below = shaft.copy()
    for index in range(len(LEDGES)):
        ImageDraw.Draw(below).polygon([(x * unit, y * unit) for x, y in ledge(index, .1)], fill=0)

    def lay(colour, mask, limit=shaft):
        nonlocal art
        mask = ImageChops.multiply(mask, limit)
        layer = Image.new("RGBA", small, colour + (0,))
        layer.putalpha(mask)
        art = Image.alpha_composite(art, layer)

    # Another web hangs far below: small, dim and out of focus.
    _, lines = weave([(4.7, 4.7, 20), (8.5, 4.1, 16), (2.1, 2.8, 14), (6.5, 1.8, 14)], 3.8, False, False)
    lay((92, 140, 172), lines.filter(ImageFilter.GaussianBlur(5)).point(lambda v: v * .62), below)
    sheet, lines = weave(HUBS, 3.7, True, True)
    # A dark drop shadow lifts the upper web off the lower one.
    lay((2, 8, 14), lines.filter(ImageFilter.GaussianBlur(7)).point(lambda v: min(255, int(v * .8))))
    lay((168, 200, 222), sheet.filter(ImageFilter.GaussianBlur(5)))
    lay((96, 134, 162), lines.filter(ImageFilter.GaussianBlur(4)).point(lambda v: v * .5))
    lay((233, 243, 250), lines)
    left, top, right, bottom = art.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    art.crop((left, top, right, bottom)).save(ROOT / WEB, optimize=True)
    return left / unit, top / unit, right / unit, bottom / unit


def ledge(index, grow=0):
    """Outline a ledge, trimmed so that it never crosses the cave wall."""
    x, y, rx, ry = LEDGES[index]
    result = []
    for px, py in smooth_curve(blob(x, y, rx + grow, ry + grow, 41 + index, 13), True):
        for _ in range(60):
            if field(CAVE, px, py) < .05:
                break
            px, py = px + (x - px) * .04, py + (y - py) * .04
        result.append((px, py))
    return result


def terrain():
    names = ("cenere-e-fuliggine", "abisso", "roccia-viva-fratturata", "neve-compatta", "ghiaccio-e-brina", "acqua-profonda")
    ash, abyss, rock, snow, ice, deep = (asset("terreni", name) for name in names)
    strokes = []

    def paint(material, outline, opacity=100, hardness=20, roughness=95):
        strokes.append(area(material, [(round(x, 3), round(y, 3)) for x, y in outline], 2100 + len(strokes),
                            opacity, hardness, roughness))

    carve(paint, CAVE, ash, abyss, ash, halo=.25)
    # The shaft: blue near the walls, black in the middle.
    paint(deep, blob(5.5, 4, 4.7, 3.0, 5, 20), 52, 0)
    paint(abyss, blob(5.6, 3.9, 2.8, 1.7, 6, 18), 62, 0)
    for route in ([(-.6, 1.55), (1.0, 1.7)], [(11.6, 6.35), (10.0, 6.3)]):
        paint(rock, trail(route, 1.35, .04), 100, 60)
    for index, (x, y, rx, ry) in enumerate(LEDGES):
        paint(ash, ledge(index, .1), 100, 85)
        paint(ice, ledge(index), 100, 80)
        paint(snow, blob(x, y, rx * .55, ry * .5, 50 + index), 72, 0)
    return strokes


def build():
    rng = random.Random(515)
    # White paper outside the walls, to save ink.
    objects = [dict(x=x, y=y, width=1, height=1, layer="ground", turn=0, asset=asset("terreni", "carta-bianca", rng.randrange(4)))
               for y in range(HEIGHT) for x in range(WIDTH)]

    def add(name, x, y, angle=0, scale=100, variant=0, w=1, h=1, layer="middle"):
        objects.append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, w, h))

    def cocoon(x, y, angle, scale):
        add("cumuli-di-neve", x, y, angle, scale, 2)
        add("ragnatele", x, y, angle + 20, round(scale * .72), 3)

    x0, y0, x1, y1 = draw_web()
    w, h = math.ceil(x1 - x0), math.ceil(y1 - y0)
    objects.append(placed((x0 + x1) / 2, (y0 + y1) / 2, 0, round(100 * max((x1 - x0) / w, (y1 - y0) / h), 3), WEB + "#0", "middle", w, h))

    for x, y, angle in rim(CAVE, rng):
        pile = rng.random() < .22
        add("rocce-compatte-gelate", x, y, angle + rng.uniform(-12, 12) + rng.choice((0, 180)),
            rng.randrange(34, 42) if pile else rng.randrange(46, 60), int(pile), 2, 2)

    # Ledges.
    add("voragini", 9.75, 1.2, 0, 52, 0)
    add("scrigni-ferrati", 8.95, 1.3, 15, 42, 0)
    add("voragini", 1.15, 6.85, 0, 52, 0)
    add("uova-di-mostro", 1.95, 6.8, 20, 50, 1)
    add("cristalli-di-ghiaccio", .6, 2.2, 40, 38, 0)
    add("cristalli-di-ghiaccio", 10.4, 6.75, 200, 36, 1)

    # Everything the web has caught, held in mid-air.
    add("carri-abbandonati", 6.6, 4.65, 205, 72, 1, 2, 2)
    add("ragnatele", 6.8, 4.5, 40, 74, 2)
    add("blocchi-di-ghiaccio", 4.4, 4.75, 30, 66, 0)
    add("ragnatele", 4.4, 4.75, 10, 60, 2)
    add("mucchi-di-ossa", 3.3, 2.3, 110, 46, 1)
    for x, y, angle in [(2.0, 4.1, 20), (4.35, 6.35, 75), (9.4, 4.0, 60), (6.6, 1.35, 170)]:
        cocoon(x, y, angle, 56)
    # Eggs hang in the middle of the web, where the queen can guard them.
    add("uova-di-mostro", 7.6, 3.3, 80, 64, 1)
    add("ragnatele", 3.15, 3.65, 0, 60, 3)
    add("ragnatele", 5.6, 5.85, 0, 56, 3)
    # Silk knots where the trails meet the ledges.
    for x, y in [(1.4, 2.05), (9.1, 1.95), (1.8, 6.1), (9.55, 6.15)]:
        add("ragnatele", x, y, rng.randrange(360), 58, 3)

    def light(x, y, radius, intensity, color="#7fdcff"):
        return dict(x=x, y=y, color=color, radius=radius, intensity=intensity)
    return dict(
        format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=WIDTH, height=HEIGHT),
        grid=dict(position=1, color="#1b2630", opacity=50, width=1, style="solid"),
        joins=dict(terrain="soft", linear=False, continuous=True), shadows=40,
        visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True),
        # Short shadows: there is no floor, and long ones would throw the web past the walls.
        depth=dict(enabled=True, direction=55, length=2, strength=30, ambient=32, contact=70, occlusion=False),
        water=dict(enabled=True, immersion=50, ripples=20, clarity=60, flow=0),
        terrainStrokes=terrain(), exportSettings=None, objects=objects, details=[],
        lights=[light(3.15, 3.65, 2.25, 26, "#2f8fe0"), light(7.6, 3.4, 2.25, 26, "#2f8fe0"), light(5.6, 5.85, 1.75, 24, "#2f8fe0"),
                light(5.35, 2.85, 1.25, 24, "#cfe6ff")])


def write_pdf(png, pdf):
    """Centre the map at one inch per tile on a landscape A4 page."""
    from PIL import Image
    with Image.open(png) as source:
        image = source.convert("RGB")
    dpi = image.width // WIDTH
    if image.size != (WIDTH * dpi, HEIGHT * dpi):
        raise ValueError(f"Unexpected export size {image.size}")
    page = Image.new("RGB", (round(297 / 25.4 * dpi), round(210 / 25.4 * dpi)), "white")
    page.paste(image, ((page.width - image.width) // 2, (page.height - image.height) // 2))
    page.save(pdf, resolution=dpi, quality=94)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    parser.add_argument("--render", action="store_true", help="Also write the PNG and the one-page PDF")
    args = parser.parse_args()
    make_abyss()
    make_paper()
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
