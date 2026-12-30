"""Build "Il covo sul fiume sotterraneo", a 22 x 16 cave battlemap for four landscape A4 sheets.

One believable place: natural caves around an underground river, used as a hideout.
Writes the editable JSON. With --render it also exports the PNG and a four-page PDF.
"""
import argparse
import json
from pathlib import Path
import random
import subprocess
import sys

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed
from build_guado_bosco import ROOT, blob, trail
from cave_outline import HEIGHT, WIDTH, carve, make_abyss, rim, smooth_curve, write_pdf

STEM = "covo-sul-fiume-sotterraneo"
OUT = ROOT / "output/battlemaps" / STEM

# Open space as capsules: x0, y0, x1, y1, radius.
ROOMS = [
    (2.3, 7.9, 3.4, 8.1, 1.75),      # guard cave
    (5.0, 2.9, 6.3, 3.0, 1.75),      # old mine face
    (8.8, 7.6, 11.8, 7.9, 2.35),     # great cave
    (18.1, 8.0, 18.9, 8.2, 2.05),    # living cave
    (18.4, 2.9, 19.3, 2.9, 1.65),    # chief's cave
    (17.6, 13.0, 18.8, 12.9, 1.95),  # mushroom cave
    (7.9, 13.2, 10.3, 13.3, 1.95),   # lake
    (3.3, 12.5, 3.6, 12.5, 1.45),    # store
    (3.3, 14.75, 3.3, 14.8, .85),    # cell
]
TUNNELS = [
    (-2, 8.2, 2, 8.0, 1.15), (4, 8.0, 7, 7.7, 1.0),             # west entrance to the great cave
    (2.9, 7, 4.2, 3.9, .95), (6.6, 3.9, 8.0, 5.9, 1.0),         # around the mine face
    (3.1, 9, 3.3, 11.5, .95), (4.6, 12.7, 6.8, 13.1, .95),      # store and dock
    (15.4, -2, 14.9, 2.4, 1.6), (14.9, 2.4, 13.6, 6.0, 1.6),    # river
    (13.6, 6.0, 13.0, 9.6, 1.75), (13.0, 9.6, 11.0, 12.4, 1.55),
    (13, 7.9, 16.5, 8.0, 1.1), (15.4, 2.8, 17.6, 2.9, .9),      # east bank
    (18.8, 4.2, 18.6, 6.4, .9), (18.3, 9.8, 18.1, 11.4, .95),
    (12, 13.5, 16, 13.2, .95), (19.3, 13.9, 20.6, 18, 1.1),     # south passage and back exit
]
RIVER = [(15.4, -1.5), (15.2, .6), (14.85, 2.6), (14.0, 4.5), (13.55, 6.2), (13.3, 8.0), (12.85, 9.8), (11.9, 11.3), (10.6, 12.6), (9.7, 13.2)]


def terrain():
    names = ("cenere-e-fuliggine", "abisso", "roccia-viva-fratturata", "terra-battuta", "ghiaione", "muschio-su-pietra",
             "fango-umido", "acqua-bassa", "acqua-profonda")
    ash, abyss, rock, earth, rubble, moss, mud, shallow, deep = (asset("terreni", name) for name in names)
    strokes = []

    def paint(material, outline, opacity=100, hardness=20, roughness=95):
        strokes.append(area(material, [(round(x, 3), round(y, 3)) for x, y in outline], 900 + len(strokes),
                            opacity, hardness, roughness))

    # Cut the caves out of solid rock; islands of rock are painted back on top.
    carve(paint, ROOMS + TUNNELS, ash, rock, abyss)

    # Trodden earth links the places people use.
    for route, width in [([(-1.5, 8.2), (1, 8.1), (3.4, 8.0), (5.5, 7.9), (8, 7.8), (10.5, 8.0), (13.2, 8.0), (15.5, 8.0), (18, 8.1)], 1.15),
                         ([(3.0, 8.4), (3.2, 10), (3.4, 12), (5, 12.7), (6.6, 13.1)], .85),
                         ([(18.5, 7.4), (18.7, 5.5), (18.8, 3.6)], .8), ([(18.3, 9), (18.1, 11), (18.4, 12.6), (19.6, 14.2), (20.4, 16.8)], .8)]:
        paint(earth, trail(smooth_curve(route), width, .12), 62, 0)
    for x, y, rx, ry in [(18.4, 8.2, 1.5, 1.3), (18.9, 2.9, 1.2, .9), (3.4, 12.4, 1.0, .9)]:
        paint(earth, blob(x, y, rx, ry, int(x * 9)), 56, 0)
    for x, y, rx, ry in [(5.6, 2.8, 1.6, 1.0), (7.4, 5.2, .7, .8), (13.6, 13.4, 1.4, .5), (9.6, 6.2, 1.3, .5)]:
        paint(rubble, blob(x, y, rx, ry, int(x * 9)), 58, 0)
    for x, y, rx, ry in [(18.2, 13.0, 1.8, 1.4), (15.5, 13.2, .9, .5), (6.7, 14.3, .8, .5), (11.4, 14.2, .8, .6)]:
        paint(moss, blob(x, y, rx, ry, int(x * 9)), 66, 0)

    # Underground river feeding a deep lake.
    flow = smooth_curve(RIVER)
    paint(mud, trail(flow, 2.2, .1), 82, 30)
    paint(mud, blob(9.4, 13.4, 2.25, 1.4, 41, 20), 82, 30)
    paint(shallow, trail(flow, 1.6, .12), 100, 74, 80)
    paint(shallow, blob(9.4, 13.4, 1.95, 1.15, 41, 20), 100, 74, 80)
    paint(deep, trail(flow[:50], .75, .08), 80, 0, 70)
    paint(deep, blob(9.45, 13.45, 1.4, .72, 42, 16), 90, 0, 70)
    return strokes


def build():
    rng = random.Random(3391)
    objects = [dict(x=x, y=y, width=1, height=1, layer="ground", turn=0, asset=asset("terreni", "abisso", rng.randrange(4)))
               for y in range(HEIGHT) for x in range(WIDTH)]

    def add(name, x, y, angle=0, scale=100, variant=0, w=1, h=1, layer="middle"):
        objects.append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, w, h))

    def scatter(name, items, w=1, h=1):
        for x, y, scale, variant in items:
            add(name, x, y, rng.randrange(360), scale, variant, w, h)

    # Crossings first, so wall rocks may overlap their ends.
    add("ponticelli", 13.3, 8.0, 0, 82, 2, 3, 2)
    add("ponticelli", 14.85, 2.75, 4, 88, 3, 3, 1)
    for x, y, scale, variant in [(11.35, 11.0, 50, 0), (11.75, 11.4, 54, 2), (12.2, 11.75, 50, 3)]:
        add("ciottoli-piatti", x, y, rng.randrange(360), scale, variant)
    add("ponticelli", 7.45, 13.3, 3, 84, 0, 3, 1)

    # Rocky rim along every wall.
    for x, y, angle in rim(ROOMS + TUNNELS, rng):
        variant = rng.choice((0, 0, 3, 2))
        add("rocce-compatte", x, y, angle + rng.uniform(-12, 12) + (38 if variant == 3 else 0) + rng.choice((0, 180)),
            rng.randrange(42, 58), variant, 2, 2)

    # Guard cave: barricade facing the entrance.
    add("staccionate", 1.75, 7.35, 84, 62, 0, 2, 1)
    add("casse-da-trasporto", 1.85, 8.85, 12, 60, 1)
    add("focolari-da-campo", 3.35, 7.35, 0, 66, 2)
    add("sedie-sgabelli-panche", 3.95, 7.0, 0, 38, 0)
    add("botti-e-barili", 3.9, 8.85, 0, 58, 2)

    # Old mine face: veins, tools and a broken cart.
    scatter("vene-minerali", [(4.5, 1.85, 82, 0), (6.1, 1.75, 74, 2), (7.35, 2.6, 62, 0)])
    add("attrezzi-da-miniera", 5.15, 2.75, 30, 62, 0)
    add("attrezzi-da-miniera", 6.75, 3.55, 300, 56, 3)
    add("carri-abbandonati", 5.4, 3.75, 160, 72, 1, 2, 2)
    scatter("rocce", [(4.1, 3.0, 44, 3), (6.55, 2.55, 38, 0), (7.45, 4.6, 40, 2)])

    # Great cave: natural pillars and stalagmites break the lines of sight.
    for x, y, angle, scale, variant in [(9.35, 7.25, 20, 66, 2), (9.75, 6.95, 200, 50, 0)]:
        add("rocce-compatte", x, y, angle, scale, variant, 2, 2)
    scatter("stalagmiti", [(7.75, 9.05, 88, 0), (8.45, 9.4, 58, 2), (11.3, 6.2, 84, 3), (10.6, 9.55, 74, 2), (11.75, 9.35, 50, 1),
                           (8.0, 6.35, 56, 1), (12.0, 6.95, 52, 2)])
    scatter("rocce", [(10.35, 7.5, 38, 1), (6.4, 8.35, 34, 0), (9.6, 9.8, 38, 3)])
    scatter("mucchi-di-ossa", [(11.35, 7.15, 46, 0)])

    # Living cave: fire, table, bedrolls.
    add("focolari-da-campo", 18.4, 8.2, 0, 84, 3)
    add("tavoli-imbanditi", 19.7, 7.25, 90, 62, 0, 2, 1)
    add("sedie-sgabelli-panche", 19.15, 7.25, 90, 46, 2, 2, 1)
    add("letti", 16.95, 8.75, 80, 86, 3)
    add("letti", 17.05, 7.2, 100, 86, 3)
    add("letti", 19.6, 9.1, 160, 86, 2)
    add("botti-e-barili", 17.75, 6.55, 0, 62, 3)
    add("sacchi-di-grano", 20.15, 8.45, 20, 60, 1)

    # Chief's cave: bed, desk and strongbox at a dead end with a second way out.
    add("tappeti-decorati", 18.75, 3.05, 90, 74, 0, 2, 2)
    add("letti", 20.0, 2.5, 0, 104, 1)
    add("scrivanie-con-calamaio", 18.6, 1.95, 0, 92, 0)
    add("scrigni-ferrati", 20.05, 3.75, 180, 66, 2)
    add("casse-da-trasporto", 17.2, 2.0, 10, 50, 3)

    # Mushroom cave: natural light, soft ground and old bones.
    scatter("funghi-giganti-luminosi", [(16.75, 12.1, 86, 0), (17.3, 11.75, 50, 0), (19.6, 12.2, 78, 0), (17.0, 14.25, 72, 0)])
    scatter("funghi-cavernicoli", [(19.95, 13.0, 54, 3), (16.3, 12.85, 50, 0), (17.85, 14.4, 56, 1), (18.9, 11.7, 44, 3), (14.4, 13.0, 44, 0)])
    scatter("stalagmiti", [(18.15, 13.4, 78, 0), (18.75, 13.75, 48, 2), (15.0, 13.85, 50, 1)])
    scatter("mucchi-di-ossa", [(17.6, 12.75, 58, 2), (13.2, 13.8, 46, 3)])

    # Dock on the lake.
    add("casse-da-trasporto", 6.75, 12.3, 6, 58, 0)
    add("casse-da-trasporto", 7.35, 12.05, -10, 48, 3)
    add("botti-e-barili", 6.45, 14.15, 0, 56, 0)
    add("attrezzi-da-miniera", 6.6, 13.0, 20, 46, 2)
    scatter("stalagmiti", [(10.95, 14.35, 66, 2), (8.0, 14.75, 50, 1)])
    scatter("rocce", [(10.6, 12.85, 46, 0), (13.35, 9.55, 40, 3), (14.7, 1.1, 42, 0), (13.35, 5.35, 38, 2), (8.8, 12.4, 36, 3)])
    scatter("funghi-giganti-luminosi", [(11.5, 13.9, 48, 0), (9.2, 11.65, 46, 0)])

    # Store, with a barred cell at the back.
    for x, y, angle, scale, variant in [(2.45, 11.85, 4, 72, 0), (2.4, 12.6, -5, 58, 1), (4.35, 11.75, 10, 58, 2)]:
        add("casse-da-trasporto", x, y, angle, scale, variant)
    add("botti-e-barili", 2.6, 13.35, 0, 60, 3)
    add("sacchi-di-grano", 4.3, 12.95, 0, 62, 3)
    add("cancelli-a-grata", 3.3, 14.0, 0, 78, 0, 2, 1)
    add("letti", 3.05, 14.95, 80, 66, 3)

    # Webs only where nobody passes.
    add("ragnatele", 7.0, 1.85, 90, 58, 0)
    add("ragnatele", 14.0, 14.15, 180, 48, 2)

    details = [dict(kind="gravel", x=x, y=y, size=.65, angle=rng.randrange(360), opacity=.5)
               for x, y in [(.8, 8.1), (5.4, 7.9), (9.8, 8.6), (15.6, 8.1), (18.7, 5.4), (18.2, 10.6), (3.2, 10.2), (15.6, 13.3), (20.2, 15.3)]]

    def light(x, y, radius, intensity, color="#ffa24f"):
        return dict(x=x, y=y, color=color, radius=radius, intensity=intensity)
    glow = "#45e0d0"
    return dict(
        format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=WIDTH, height=HEIGHT),
        grid=dict(position=1, color="#11100e", opacity=48, width=1, style="solid"),
        joins=dict(terrain="soft", linear=False, continuous=True), shadows=38,
        visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True),
        depth=dict(enabled=True, direction=55, length=15, strength=36, ambient=32, contact=80, occlusion=False),
        water=dict(enabled=True, immersion=50, ripples=42, clarity=62, flow=200),
        terrainStrokes=terrain(), exportSettings=None, objects=objects, details=details,
        lights=[light(3.35, 7.35, 2.25, 42), light(18.4, 8.2, 2.75, 48), light(18.6, 2.1, 2.25, 38), light(6.7, 12.9, 1.75, 28),
                light(16.9, 12.2, 2.25, 38, glow), light(19.5, 12.4, 2, 34, glow), light(17.0, 14.2, 1.75, 28, glow),
                light(11.4, 13.7, 1.5, 24, glow)])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    parser.add_argument("--render", action="store_true", help="Also write the PNG and the four-page PDF")
    args = parser.parse_args()
    make_abyss()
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
