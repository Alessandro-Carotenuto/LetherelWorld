"""Build the stream, fallen tree and open-tent revision of the forest camp."""
import argparse
import json
import math
from pathlib import Path

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/accampamento-banditi-foresta"
STEM = "accampamento-banditi-foresta"


def center(obj):
    return (obj["x"] + obj["width"]/2 + obj.get("offsetX", 0),
            obj["y"] + obj["height"]/2 + obj.get("offsetY", 0))


def reposition(obj, x, y, angle=None):
    if angle is None:
        angle = obj["turn"]*90 + obj.get("angle", 0)
    return placed(x, y, angle, obj.get("scale", 100), obj["asset"], obj["layer"], obj["width"], obj["height"])


def stream_center(x):
    return 7.95 + .37*math.sin((x-.9)*.78) + .17*math.sin(1.65*x+.2)


def stream_width(x):
    return .59 + .09*math.sin(1.15*x+.7) + .06*math.sin(2.4*x)


def stream_polygon(extra):
    xs = [-.5+i*15/64 for i in range(65)]
    return ([(round(x,3), round(stream_center(x)-stream_width(x)-extra,3)) for x in xs]
            + [(round(x,3), round(stream_center(x)+stream_width(x)+extra,3)) for x in reversed(xs)])


def build():
    p = json.loads((OUT / f"{STEM}-tattica.json").read_text(encoding="utf-8"))
    objects = []
    for obj in p["objects"]:
        x, y = center(obj)
        name = obj["asset"].split("#")[0].split("/")[-1]
        if "alberi-" in name and y > 7.4:
            if y < 9:
                continue
            obj = reposition(obj, x, 10.05 + .12*math.sin(x))
        elif "cespugli-" in name and y > 7:
            continue
        elif "tronchi-caduti-" in name and y > 7:
            continue
        elif "radici-affioranti-" in name and y > 7:
            continue
        elif "ceppi-" in name and y > 7:
            obj = reposition(obj, 13.05, 6.25)
        elif "tende-da-campo-" in name and x > 8:
            obj = reposition(obj, x, y, 160)
            obj["asset"] = asset("elementi", "tende-aperte", 0)
            obj["scale"] = 105
        elif "rocce-compatte-" in name and 7.2 < x < 8.8 and y > 6:
            obj = reposition(obj, x-.05, y-.7)
        elif "felci-" in name and 6.8 < x < 7.6 and 2 < y < 3:
            pass
        objects.append(obj)
    p["objects"] = objects

    earth = asset("terreni", "terra-battuta", 0)
    p["terrainStrokes"][2] = area(earth, [(-.4,6.05),(1.2,6.15),(2.5,6.45),(3.8,6.4),
        (5.0,6.0),(6.1,5.55),(7.3,5.0),(8.2,5.0),(9.3,5.35),(10.6,5.35),(11.7,4.7),
        (12.9,4.0),(14.3,3.7),(14.3,4.7),(13.1,5.0),(12.2,5.6),(10.8,6.3),(9.3,6.2),
        (7.8,5.9),(6.6,6.1),(5.3,6.7),(3.8,7.2),(2.2,7.15),(.8,6.95),(-.4,6.95)], 13, 94, 24, 88)
    p["terrainStrokes"].append(area(earth, [(9.9,5.8),(10.5,5.9),(10.65,6.65),(10.9,7.4),
        (10.3,7.6),(10.0,6.8)], 30, 78, 20, 92))
    for stroke in p["terrainStrokes"]:
        if stroke["seed"] == 23:
            for point in stroke["points"]:
                point["y"] = round(point["y"]-.7, 3)
    p["terrainStrokes"].append(area(asset("terreni", "fango-umido", 0), stream_polygon(.39), 40, 72, 58, 90))
    p["terrainStrokes"].append(area(asset("terreni", "sabbia-e-limo", 0), stream_polygon(.21), 41, 72, 62, 90))
    p["terrainStrokes"].append(area(asset("terreni", "acqua-bassa", 0), stream_polygon(0), 42, 100, 62, 85))

    def add(name, x, y, angle, scale, variant, w=1, h=1, layer="middle"):
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, w, h))

    # One large fallen tree spans the stream, with its stump on the north bank.
    add("tronchi-caduti", 4.85, stream_center(4.85), 85, 180, 0, 2, 1)
    add("ceppi", 4.65, 6.55, 75, 82, 2)
    # A second crossing uses separate stepping stones.
    for x, dy, angle, scale, variant in [(10.1,-.72,20,44,0),(10.65,-.23,85,46,2),
            (10.5,.28,155,43,3),(10.9,.75,10,42,0)]:
        add("rocce-compatte", x, stream_center(x)+dy, angle, scale, variant)
    for x, side, scale, variant in [(1.0,-1,76,0),(1.35,-1,51,2),(2.4,1,71,1),
            (2.8,1,48,3),(6.3,-1,71,2),(6.65,-1,50,0),(8.9,1,78,1),(9.25,1,54,3),
            (12.7,-1,72,0),(13.05,-1,50,2)]:
        y = stream_center(x) + side*(stream_width(x)+.27)
        add("canneti", x, y, int(x*31)%360, scale, variant)
    return p


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    dest = OUT / f"{STEM}-v2.json"
    with dest.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(build(), file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(dest)


if __name__ == "__main__":
    main()
