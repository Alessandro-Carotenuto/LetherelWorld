"""Build "La tela sull'abisso gelato", a 22 x 16 ice cave battlemap for four landscape A4 sheets.

A giant web spans a glacial chasm: the web itself is the battlefield. Draws the web
as a transparent asset and writes the editable JSON. With --render it also exports the PNG and a four-page PDF.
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
from cave_outline import HEIGHT, WIDTH, carve, field, make_abyss, rim, smooth_curve, write_pdf

STEM = "tela-sull-abisso-gelato"
OUT = ROOT / "output/battlemaps" / STEM
CX, CY = 11, 7.7
HUB = 10.55, 8.05, 1.25
WEB = "media/tavolo/mappe/battlemaps/asset-propri/elementi/tela-gigante.png"

# Open space as capsules: x0, y0, x1, y1, radius.
CAVE = [
    (8.2, 7.95, 13.8, 7.2, 4.9),                                   # chasm hall
    (-2, 7.3, 4, 7.7, 1.3), (1.9, 7.6, 2.5, 7.7, 1.7),         # entrance camp
    (3.4, 2.7, 4.6, 2.5, 1.45), (4.8, 3.3, 6.0, 5.0, 1.0),        # larder
    (3.3, 13.1, 4.0, 13.2, 1.6), (3.7, 12.2, 5.0, 10.2, 1.05),   # frozen pool
    (4.6, 13.9, 6.6, 14.7, .64), (6.6, 14.7, 8.6, 14.3, .6), (8.6, 14.3, 10.7, 14.75, .6),   # broken gallery
    (10.7, 14.75, 12.8, 14.2, .6), (12.8, 14.2, 14.9, 14.7, .6), (14.9, 14.7, 17.0, 13.7, .64),
    (8.3, 12.0, 8.5, 14.0, .68), (10.8, 12.0, 10.7, 14.4, .85), (13.2, 11.2, 12.9, 13.9, .7),  # windows on the chasm
    (18.2, 13.0, 18.9, 13.0, 1.65), (18.3, 9.6, 18.2, 12.0, 1.0), (16.6, 10.2, 17.8, 11.6, .9),  # hatchery
    (19.2, 8.0, 19.5, 8.3, 2.05),                                # queen's nest
    (18.2, 2.7, 19.0, 2.7, 1.5), (16.2, 5.0, 17.6, 3.5, 1.0), (19.2, 2.2, 20.4, -2, 1.05),  # hoard and shaft
]
# Four anchors hold the web: angle on the lip.
ANCHORS = [183, 286, 6, 101]
SPIRES = [(8.75, 5.35, .66), (14.6, 5.75, .82), (14.5, 10.15, .68), (7.85, 10.3, .6)]
# Where the gallery floor and the ledges beside the nest have fallen away: centre lines and widths.
VOIDS = [([(8.15, 11.6), (8.4, 12.7), (8.6, 13.6)], .95), ([(10.8, 11.6), (10.75, 13.2), (10.7, 14.95)], 1.3),
         ([(13.4, 10.9), (13.0, 12.4), (12.85, 13.5)], 1.0), ([(14.6, 15.15), (14.95, 15.0), (15.25, 14.95)], .6),
         ([(6.3, 15.1), (6.55, 15.05), (6.9, 15.0)], .5),
         ([(4.35, 9.6), (4.6, 9.9), (4.75, 10.3)], .6), ([(4.55, 5.55), (4.85, 5.8), (5.2, 5.9)], .55),
         ([(17.2, 6.5), (18.0, 6.3), (18.75, 6.2)], 1.0), ([(17.6, 9.2), (18.3, 9.8), (18.95, 10.05)], 1.2)]
# Torn openings in the web: x, y, half sizes.
HOLES = [(14.8, 5.7, 1.7, 1.35), (7.8, 10.5, 1.45, 1.2), (8.7, 5.3, 1.1, .95), (14.6, 10.3, 1.25, 1.0), (11.6, 4.6, .55, .45), (9.6, 11.2, .4, .45)]


def edge(degrees):
    """Point on the chasm lip, which reaches the cave wall north and south and eats into the east ledge."""
    a = math.radians(degrees)
    r = 1 + .05 * math.sin(3 * a + .5) + .035 * math.sin(7 * a) + .02 * math.sin(11 * a + 2)
    for centre, width, extra in [(287, 17, .45), (92, 34, .42), (9, 30, .45), (40, 22, .46)]:
        r += extra * math.exp(-(((degrees - centre + 180) % 360 - 180) / width) ** 2)
    u, v, tilt = math.cos(a) * 5.4 * r, math.sin(a) * 3.95 * r, math.radians(-9)
    dx, dy = u * math.cos(tilt) - v * math.sin(tilt), u * math.sin(tilt) + v * math.cos(tilt)
    reach = 1.0
    ledge = .55 * max(0, math.cos(math.radians(degrees - 22))) ** 2 if degrees < 62 or degrees > 300 else .02
    while field(CAVE, CX + dx * reach, CY + dy * reach) > -ledge or CY + dy * reach > 12.75:
        reach -= .01
    return CX + dx * reach, CY + dy * reach


def lip(factor=1.0, grow=0.0):
    points = []
    for degrees in range(0, 360, 4):
        x, y = edge(degrees)
        dx, dy = x - CX, y - CY
        scale = factor + grow / math.hypot(dx, dy)
        points.append((CX + dx * scale, CY + dy * scale))
    return points


def anchor(degrees):
    x, y = edge(degrees)
    length = math.hypot(x - CX, y - CY)
    return x + (x - CX) / length * .12, y + (y - CY) / length * .12


def torn(x, y):
    return any(((x - hx) / rx) ** 2 + ((y - hy) / ry) ** 2 < 1 + .22 * math.sin(5 * math.atan2(y - hy, x - hx) + hx)
               for hx, hy, rx, ry in HOLES)


def draw_web():
    """Draw the web as a transparent image and return its box in map tiles."""
    from PIL import Image, ImageDraw, ImageFilter
    rng = random.Random(64)
    unit, fine = 192, 2
    x0, y0, x1, y1 = 4.2, 1.8, 20.2, 13.8
    size = round((x1 - x0) * unit * fine), round((y1 - y0) * unit * fine)
    sheet, lines = Image.new("L", size, 0), Image.new("L", size, 0)
    fill, pen = ImageDraw.Draw(sheet), ImageDraw.Draw(lines)

    def pixel(p):
        return (p[0] - x0) * unit * fine, (p[1] - y0) * unit * fine

    def thread(points, width, tone=235):
        pen.line([pixel(p) for p in points], fill=tone, width=max(1, round(width * unit * fine)), joint="curve")

    hx, hy, hub = HUB
    count = 34
    angles = [360 * i / count + rng.uniform(-3.2, 3.2) for i in range(count)]
    ends = [edge(a) for a in angles]

    def point(i, t):
        ex, ey = ends[i % count]
        length = math.hypot(ex - hx, ey - hy)
        start = hub * .8 / length
        k = start + (1 - start) * t
        return hx + (ex - hx) * k, hy + (ey - hy) * k

    # Silk trails the spider keeps in repair: west to the hub, hub to the nest.
    def busy(i):
        a = (angles[i % count] + 360) % 360
        return 158 < a < 205 or a < 24 or a > 344
    rings = 17
    for i in range(count):
        dense = busy(i) and busy(i + 1)
        for ring in range(1, rings + 1):
            t = (ring + rng.uniform(-.12, .12)) / (rings + .3)
            points = []
            for k in range(13):
                p, q = point(i, t), point(i + 1, t)
                sag = .045 * math.sin(math.pi * k / 12)
                x, y = p[0] + (q[0] - p[0]) * k / 12, p[1] + (q[1] - p[1]) * k / 12
                points.append((x + (hx - x) * sag, y + (hy - y) * sag))
            if any(torn(x, y) for x, y in points):
                if rng.random() < .3 and not torn(*points[0]):
                    x, y = points[0]
                    thread([points[0], (x + rng.uniform(-.1, .1), y + .14), (x + rng.uniform(-.15, .15), y + .3)], .016, 200)
                continue
            if not dense and rng.random() < .12:
                continue
            thread(points, .026 if dense else .02, 235 if dense else 205)
            if dense:
                p, q, m, n = point(i, t), point(i + 1, t), point(i, t - 1 / rings), point(i + 1, t - 1 / rings)
                fill.polygon([pixel(v) for v in (p, q, n, m)], fill=rng.randrange(62, 88))
                if rng.random() < .75:
                    thread([p, n] if rng.random() < .5 else [q, m], .014, 190)
            elif rng.random() < .16:
                p, q, m, n = point(i, t), point(i + 1, t), point(i, t - 1 / rings), point(i + 1, t - 1 / rings)
                fill.polygon([pixel(v) for v in (p, q, n, m)], fill=34)
    for i in range(count):
        run = []
        width = .055 if busy(i) else rng.uniform(.032, .046)
        for step in range(101):
            t = -.12 + 1.2 * step / 100
            x, y = point(i, t)
            x += .018 * math.sin(t * 9 + i)
            if torn(x, y):
                if len(run) > 14:
                    thread(run, width)
                run = []
            else:
                run.append((x, y))
        if len(run) > 14:
            thread(run, width)
    # Cables cross the holes: each spire is tied to the lip and to two spots on the web.
    knots = [point(i, ring / rings) for i in range(count) for ring in range(2, rings)]
    for sx, sy, _ in SPIRES:
        near = sorted((p for p in knots if not torn(*p)), key=lambda p: math.dist(p, (sx, sy)))
        targets = [min(ends, key=lambda p: math.dist(p, (sx, sy))), near[0]]
        first = math.atan2(near[0][1] - sy, near[0][0] - sx)
        targets.append(next(p for p in near if math.cos(math.atan2(p[1] - sy, p[0] - sx) - first) < .1))
        for tx, ty in targets:
            thread([(sx + (tx - sx) * k / 12, sy + (ty - sy) * k / 12 + .09 * math.sin(math.pi * k / 12)) for k in range(13)], .036)

    # Anchors: heavy cables gather the web into four knots.
    for degrees in ANCHORS:
        kx, ky = anchor(degrees)
        order = sorted(range(count), key=lambda i: math.dist(ends[i], (kx, ky)))[:4]
        for i in order:
            bx, by = point(i, .62)
            thread([(kx + (bx - kx) * k / 12, ky + (by - ky) * k / 12) for k in range(13)], .07, 250)

    # Frost: soft glow around the silk, darker rim for contrast, pale core.
    lines = lines.resize((size[0] // fine, size[1] // fine), Image.LANCZOS)
    sheet = sheet.resize(lines.size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(5))
    halo = lines.filter(ImageFilter.GaussianBlur(4)).point(lambda v: v * .55)
    art = Image.new("RGBA", lines.size, (0, 0, 0, 0))
    for colour, mask in [((168, 200, 222), sheet), ((96, 134, 162), halo), ((233, 243, 250), lines)]:
        layer = Image.new("RGBA", lines.size, colour + (0,))
        layer.putalpha(mask)
        art = Image.alpha_composite(art, layer)
    left, top, right, bottom = art.getchannel("A").point(lambda v: 255 if v > 8 else 0).getbbox()
    art.crop((left, top, right, bottom)).save(ROOT / WEB, optimize=True)
    return x0 + left / unit, y0 + top / unit, x0 + right / unit, y0 + bottom / unit


def make_paper():
    """Write a plain white ground tile sheet for areas that should not be printed."""
    from PIL import Image
    target = ROOT / asset("terreni", "carta-bianca").split("#")[0]
    if not target.exists():
        with Image.open(ROOT / asset("terreni", "abisso").split("#")[0]) as image:
            Image.new("RGB", image.size, "white").save(target, optimize=True)


def make_icicles():
    """Draw four hanging icicles, seen from above with their cast shadow."""
    from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps
    target = ROOT / asset("elementi", "stalattiti-di-ghiaccio").split("#")[0]
    rng, cell = random.Random(12), 640
    with Image.open(ROOT / asset("terreni", "ghiaccio-e-brina").split("#")[0]) as image:
        frost = image.convert("L").crop((0, 0, image.width // 2, image.height // 2)).resize((cell * 2, cell * 2), Image.LANCZOS)
    frost = ImageOps.autocontrast(frost, cutoff=2)
    sheet = Image.new("RGBA", (cell * 2, cell * 2), (0, 0, 0, 0))
    for index in range(4):
        cx, cy, radius, sides = 250, 240, rng.randrange(165, 195), rng.randrange(17, 23)
        tip = cx + rng.uniform(-.2, .05) * radius, cy + rng.uniform(-.25, .0) * radius
        rings = []
        for scale in (1, .62, .3):
            ring = []
            for i in range(sides):
                a = math.tau * (i + rng.uniform(-.25, .25)) / sides
                reach = radius * scale * rng.uniform(.7, 1.12)
                blend = 1 - scale
                ring.append((cx * (1 - blend) + tip[0] * blend + math.cos(a) * reach, cy * (1 - blend) + tip[1] * blend + math.sin(a) * reach))
            rings.append(ring)
        rings.append([tip] * sides)
        shadow = Image.new("L", (cell, cell), 0)
        ImageDraw.Draw(shadow).polygon([(x + 95, y + 115) for x, y in rings[0]], fill=165)
        art = Image.new("RGBA", (cell, cell), (4, 12, 20, 0))
        art.putalpha(shadow.filter(ImageFilter.GaussianBlur(16)))
        big = Image.new("RGBA", (cell * 2, cell * 2), (0, 0, 0, 0))
        pen = ImageDraw.Draw(big)
        for depth in range(3):
            for i in range(sides):
                j = (i + 1) % sides
                quad = [rings[depth][i], rings[depth][j], rings[depth + 1][j], rings[depth + 1][i]]
                a = math.tau * (i + .5) / sides
                light = .5 - .42 * math.cos(a - math.radians(55)) + rng.uniform(-.1, .1) + depth * .09
                light = max(0, min(1, light))
                colour = tuple(round(low + (high - low) * light) for low, high in ((38, 176), (78, 212), (98, 222)))
                pen.polygon([(x * 2, y * 2) for x, y in quad], fill=colour + (255,))
                pen.line([(x * 2, y * 2) for x, y in (quad[0], quad[3])], fill=(206, 232, 238, 110), width=2)
        pen.line([(x * 2, y * 2) for x, y in rings[0] + rings[0][:1]], fill=(34, 62, 80, 255), width=7, joint="curve")
        # Soften the facets and break them up with real frost.
        alpha = big.getchannel("A")
        tone = big.convert("RGB").filter(ImageFilter.GaussianBlur(5))
        grain = frost.rotate(index * 90).point(lambda v: 105 + v * 150 // 255)
        tone = ImageChops.multiply(tone, Image.merge("RGB", (grain, grain, grain)))
        glint = frost.rotate(index * 90 + 90).point(lambda v: max(0, v - 190) * 2)
        tone = ImageChops.screen(tone, Image.merge("RGB", (glint, glint, glint)))
        big = tone.convert("RGBA")
        big.putalpha(alpha)
        art = Image.alpha_composite(art, big.resize((cell, cell), Image.LANCZOS))
        sheet.paste(art, (index % 2 * cell, index // 2 * cell))
    sheet.save(target, optimize=True)


def terrain():
    names = ("cenere-e-fuliggine", "abisso", "roccia-viva-fratturata", "neve-compatta", "ghiaccio-e-brina", "ghiaione", "acqua-profonda")
    ash, abyss, rock, snow, ice, rubble, deep = (asset("terreni", name) for name in names)
    strokes = []

    def paint(material, outline, opacity=100, hardness=20, roughness=95):
        strokes.append(area(material, [(round(x, 3), round(y, 3)) for x, y in outline], 1500 + len(strokes),
                            opacity, hardness, roughness))

    carve(paint, CAVE, ash, rock, ash, halo=.25)
    for x, y, rx, ry, opacity in [(1.0, 7.4, 2.3, 1.2, 96), (4.6, 7.2, 1.0, 2.2, 74), (3.6, 2.6, 1.7, 1.1, 76), (5.6, 4.4, 1.0, .9, 58),
                                  (3.6, 13.1, 1.8, 1.3, 80), (8.6, 14.75, 2.2, .5, 60), (14.0, 14.7, 1.8, .5, 60), (18.6, 13.0, 1.7, 1.3, 70),
                                  (17.4, 7.8, .9, 2.4, 70), (19.5, 8.2, 1.5, 1.4, 52), (18.6, 2.7, 1.7, 1.1, 76), (8.3, 3.4, 1.6, .4, 60), (14.3, 2.9, 1.4, .4, 60),
                                  (20.2, .3, .9, 1.4, 66)]:
        paint(snow, blob(x, y, rx, ry, int(x * 9 + y)), opacity, 0)
    paint(rubble, blob(2.1, 7.8, 1.0, .8, 91), 56, 0)
    paint(ice, smooth_curve(blob(3.6, 13.25, 1.25, .85, 92, 12), True), 100, 72, 90)

    # Glazed ledges: only the north-east corner stays bare rock.
    for x, y, rx, ry, opacity in [(18.9, 8.3, .8, 2.1, 96), (18.0, 11.0, 1.0, 1.5, 96), (18.6, 13.1, 1.5, 1.1, 70), (5.0, 9.6, .8, 1.9, 88),
                                  (6.2, 11.7, 1.6, .9, 94), (5.3, 5.6, .8, 1.3, 70), (7.6, 3.6, 1.5, .6, 84), (16.1, 11.1, 1.1, .8, 96), (4.7, 11.6, .9, .9, 88)]:
        paint(ice, blob(x, y, rx, ry, int(x * 5 + y)), opacity, 10)
    paint(ice, trail(smooth_curve([(4.8, 13.9), (6.6, 14.7), (8.6, 14.3), (10.7, 14.75), (12.8, 14.2), (14.9, 14.7), (17.0, 13.7)]), 1.15, .08), 94, 20)

    # The chasm and its arms: icy lip, blue depth, black bottom.
    arms = [(smooth_curve(route), width) for route, width in VOIDS]
    for grow, material, hardness in [(.28, ice, 40), (.09, ash, 70), (0, abyss, 92)]:
        paint(material, lip(1, grow), 100, hardness)
        for route, width in arms:
            paint(material, trail(route, width + 2 * grow, .15), 100, hardness)
            x, y = route[-1]
            paint(material, blob(x, y, width * .56 + grow, width * .42 + grow, int(x * 17), 9), 100, hardness)
    paint(ice, lip(.86), 24, 0)
    paint(deep, lip(.93), 44, 0)
    for route, width in arms:
        paint(ice, trail(route, width * .6, .05), 24, 0)
        paint(deep, trail(route, width * .8, .05), 48, 0)
    paint(abyss, lip(.55), 62, 0)

    # Spires rise from the dark; the middle one anchors the web.
    for index, (x, y, r) in enumerate(SPIRES + [HUB]):
        seed = int(x * 13)
        bare = index == 1
        paint(deep, blob(x + .1, y + .14, r * 1.32, r * 1.25, seed), 70, 0)
        paint(ash, blob(x, y, r * 1.1, r * 1.02, seed), 100, 92)
        paint(rock if bare else ice, blob(x, y, r * .98, r * .9, seed), 100, 80)
        paint(rubble if bare else snow, blob(x, y, r * .66, r * .58, seed), 70, 0)

    return strokes


def build():
    rng = random.Random(8080)
    # White paper outside the walls, to save ink.
    objects = [dict(x=x, y=y, width=1, height=1, layer="ground", turn=0, asset=asset("terreni", "carta-bianca", rng.randrange(4)))
               for y in range(HEIGHT) for x in range(WIDTH)]

    def add(name, x, y, angle=0, scale=100, variant=0, w=1, h=1, layer="middle"):
        objects.append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, w, h))

    def scatter(name, items, w=1, h=1):
        for x, y, scale, variant in items:
            add(name, x, y, rng.randrange(360), scale, variant, w, h)

    def cocoon(x, y, angle, scale):
        add("cumuli-di-neve", x, y, angle, scale, 2)
        add("ragnatele", x, y, angle + 20, round(scale * .72), 3)

    # The web goes first, so rocks cover its anchors.
    x0, y0, x1, y1 = draw_web()
    w, h = math.ceil(x1 - x0), math.ceil(y1 - y0)
    scale = round(100 * max((x1 - x0) / w, (y1 - y0) / h), 3)
    objects.append(placed((x0 + x1) / 2, (y0 + y1) / 2, 0, scale, WEB + "#0", "middle", w, h))

    for x, y, angle in rim(CAVE, rng):
        pile = rng.random() < .22
        add("rocce-compatte-gelate", x, y, angle + rng.uniform(-12, 12) + rng.choice((0, 180)),
            rng.randrange(34, 42) if pile else rng.randrange(46, 60), int(pile), 2, 2)

    # Entrance camp: the expedition stopped here.
    add("focolari-da-campo", 2.2, 7.75, 0, 70, 1)
    add("tende-aperte", 1.9, 6.6, 350, 96, 0)
    add("casse-da-trasporto", 1.6, 8.7, 8, 56, 1)
    add("botti-e-barili", 2.5, 8.85, 0, 52, 0)
    add("attrezzi-da-miniera", 3.2, 8.75, 30, 50, 2)

    # Larder: wrapped prey.
    for x, y, angle, scale in [(3.0, 2.0, 20, 92), (4.1, 1.8, 95, 84), (5.3, 2.2, 160, 88), (3.2, 3.45, 70, 76)]:
        cocoon(x, y, angle, scale)
    add("mucchi-di-ossa", 4.0, 3.05, 40, 58, 1)

    # Frozen pool.
    scatter("cristalli-glaciali", [(2.35, 13.0, 84, 2), (4.9, 12.5, 58, 0)])
    add("blocchi-di-ghiaccio", 3.6, 14.4, 30, 62, 1)
    scatter("rocce", [(5.2, 11.4, 40, 0)])

    # Hatchery.
    for x, y, scale, variant in [(17.75, 12.3, 84, 1), (19.6, 12.2, 92, 3), (19.45, 13.75, 76, 0), (18.1, 14.1, 72, 2)]:
        add("uova-di-mostro", x, y, rng.randrange(360), scale, variant)
    cocoon(18.75, 13.1, 35, 74)

    # Queen's nest.
    add("nidi-sotterranei", 20.1, 8.35, 10, 108, 3)
    scatter("mucchi-di-ossa", [(20.1, 6.85, 50, 1), (20.0, 9.45, 48, 0), (20.95, 9.3, 46, 3)])
    cocoon(20.75, 7.1, 60, 66)

    # Hoard below the shaft: what fell in, or was dragged here.
    add("scrigni-ferrati", 17.65, 2.0, 15, 66, 2)
    add("carri-abbandonati", 18.75, 3.15, 200, 72, 3, 2, 2)
    scatter("blocchi-di-ghiaccio", [(18.75, 1.75, 76, 0), (17.25, 3.1, 54, 2)])
    scatter("cumuli-di-neve", [(20.15, .9, 60, 3)])

    # Spires: cover on each, a prisoner at the heart of the web.
    cocoon(HUB[0] + .1, HUB[1] - .1, 25, 104)
    scatter("cristalli-glaciali", [(9.85, 8.6, 46, 0), (14.65, 5.55, 70, 2), (7.85, 10.25, 52, 0)])
    scatter("blocchi-di-ghiaccio", [(8.75, 5.3, 56, 3)])
    scatter("rocce", [(14.55, 10.15, 50, 0), (3.75, 5.9, 38, 3)])

    # Anchors: silk knotted around rock. Cutting them brings the web down.
    for degrees in ANCHORS:
        x, y = anchor(degrees)
        add("rocce-compatte-gelate", x, y, degrees, 34, 1, 2, 2)
        add("ragnatele", x, y, degrees, 74, 3)

    # Caught in the web: a wreck and five identical cocoons.
    add("carri-abbandonati", 14.05, 7.75, 24, 88, 1, 2, 2)
    add("ragnatele", 14.35, 7.6, 40, 86, 2)
    for x, y, angle in [(7.75, 7.6, 15), (11.75, 4.35, 80), (17.1, 8.35, 170), (10.9, 11.3, 100), (12.75, 9.75, 50)]:
        cocoon(x, y, angle, 66)

    # The queen's burrows open at the foot of the walls.
    for x, y, angle in [(2.45, 2.55, 0), (2.4, 14.0, 90), (20.0, 3.75, 200), (21.0, 8.35, 120), (20.15, 13.05, 300)]:
        add("voragini", x, y, angle, 66, 0)
        add("ragnatele", x + .1, y - .1, angle, 58, 2)

    # Icicles hang over the web.
    for x, y, scale, variant in [(9.1, 6.35, 88, 0), (12.75, 6.6, 96, 1), (16.05, 7.2, 84, 2), (8.75, 9.35, 80, 3), (12.0, 11.0, 86, 0)]:
        add("stalattiti-di-ghiaccio", x, y, 0, scale, variant, layer="upper")

    # Smaller webs where walls meet, thicker towards the nest.
    for x, y, angle, scale, variant in [(2.55, 1.85, 0, 78, 0), (5.6, 1.6, 90, 66, 0),
                                        (20.85, 6.85, 90, 92, 0), (20.95, 9.7, 180, 88, 0), (17.1, 14.1, 270, 72, 0),
                                        (20.1, 11.85, 90, 84, 0), (17.25, 1.65, 0, 72, 0), (10.75, 14.75, 8, 100, 1), (18.6, 6.15, 75, 96, 1), (18.75, 10.1, 110, 104, 2), (5.7, 12.0, 200, 58, 2)]:
        add("ragnatele", x, y, angle, scale, variant)

    details = [dict(kind=kind, x=x, y=y, size=size, angle=angle, opacity=opacity) for kind, x, y, size, angle, opacity in [
        ("track", .4, 7.3, .42, 90, .7), ("track", 1.1, 7.5, .42, 96, .6), ("track", 3.4, 7.7, .42, 92, .7), ("track", 4.3, 7.5, .42, 88, .65),
        ("crack", 3.5, 13.2, .9, 40, .85), ("crack", 9.4, 3.1, .7, 90, .7), ("crack", 4.9, 6.6, 1.0, 20, .9), ("crack", 4.9, 8.0, 1.1, 75, .9), ("crack", 5.1, 9.1, .9, 130, .9), ("crack", 5.5, 10.7, .8, 40, .85), ("crack", 5.6, 5.1, .7, 160, .85), ("crack", 18.2, 11.4, .7, 120, .8), ("crack", 8.6, 14.55, .6, 10, .85), ("crack", 12.9, 14.45, .6, 200, .85), ("crack", 14.2, 14.4, .6, 60, .8),
        ("crack", 7.2, 14.5, .6, 100, .8), ("gravel", 16.6, 4.8, .8, 40, .6)]]

    def light(x, y, radius, intensity, color="#7fdcff"):
        return dict(x=x, y=y, color=color, radius=radius, intensity=intensity)
    return dict(
        format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=WIDTH, height=HEIGHT),
        grid=dict(position=1, color="#1b2630", opacity=50, width=1, style="solid"),
        joins=dict(terrain="soft", linear=False, continuous=True), shadows=36,
        visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True),
        depth=dict(enabled=True, direction=55, length=15, strength=34, ambient=30, contact=70, occlusion=False),
        water=dict(enabled=True, immersion=50, ripples=20, clarity=60, flow=0),
        terrainStrokes=terrain(), exportSettings=None, objects=objects, details=details,
        lights=[light(2.2, 7.75, 2.25, 40, "#ff9c48"), light(CX, CY, 5, 30, "#2f8fe0"), light(7.8, 9.5, 2.5, 22, "#2f8fe0"),
                light(14.2, 6, 2.5, 22, "#2f8fe0"), light(10.75, 13.6, 1.75, 26, "#2f8fe0"), light(8.4, 13.2, 1.25, 24, "#2f8fe0"), light(13.0, 13.0, 1.5, 24, "#2f8fe0"),
                light(17.2, 8.4, 2.75, 26, "#2f8fe0"), light(20.2, .8, 2.25, 30, "#dcebff"), light(2.8, 13, 2, 26), light(19.6, 8.3, 2.25, 20, "#c9a6ff")])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    parser.add_argument("--render", action="store_true", help="Also write the PNG and the four-page PDF")
    args = parser.parse_args()
    make_abyss()
    make_paper()
    make_icicles()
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
