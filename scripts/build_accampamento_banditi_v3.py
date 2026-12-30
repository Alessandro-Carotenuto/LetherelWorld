"""Refine the V2 camp with a closed tent and more natural stream crossings."""
import argparse
import json
import math
from pathlib import Path

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed
from build_accampamento_banditi_v2 import center, reposition, stream_center, stream_width

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/accampamento-banditi-foresta"
STEM = "accampamento-banditi-foresta"


def bank_polygon(extra):
    xs = [-.5+i*15/80 for i in range(81)]
    north = [(round(x,3), round(stream_center(x)-stream_width(x)-extra*(.95+.27*math.sin(1.7*x)),3)) for x in xs]
    south = [(round(x,3), round(stream_center(x)+stream_width(x)+extra*(.95+.30*math.cos(1.2*x)),3)) for x in reversed(xs)]
    return north + south


def build():
    p = json.loads((OUT/f"{STEM}-v2.json").read_text(encoding="utf-8"))
    objects = []
    for obj in p["objects"]:
        x, y = center(obj)
        name = obj["asset"].split("#")[0].split("/")[-1]
        if "tronchi-caduti-" in name:
            continue
        if "ceppi-" in name and abs(x-4.65)<.1 and abs(y-6.55)<.1:
            continue
        if "rocce-compatte-" in name and 9.9 < x < 11.05 and y > 7.5:
            continue
        if "tende-aperte-" in name:
            obj = reposition(obj, x, y, 70)
            obj["asset"] = asset("elementi", "tende-da-campo", 0)
            obj["scale"] = 91
        elif "casse-da-trasporto-" in name:
            if x > 8:
                obj = reposition(obj, 11.1, 3.12, 28)
            elif x > 4.8:
                obj = reposition(obj, 4.85, 2.95, 92)
        elif "botti-e-barili-" in name:
            obj = reposition(obj, 11.65, 3.85, 0)
        elif "sacchi-di-grano-" in name and x > 8:
            obj = reposition(obj, 11.05, 4.25, 105)
        objects.append(obj)
    p["objects"] = objects

    p["terrainStrokes"] = [s for s in p["terrainStrokes"] if s["seed"] not in (40,41,42)]
    p["terrainStrokes"].append(area(asset("terreni", "fango-umido", 0), bank_polygon(.30), 51, 82, 72, 96))
    p["terrainStrokes"].append(area(asset("terreni", "acqua-bassa", 0), bank_polygon(0), 52, 100, 78, 88))
    # Small irregular patches of damp soil break up the shore.
    earth = asset("terreni", "terra-battuta", 0)
    for i, (x, side) in enumerate([(1.9,-1),(3.3,1),(6.1,-1),(7.5,1),(9.2,-1),(11.8,1),(13.1,-1)]):
        y = stream_center(x)+side*(stream_width(x)+.24)
        p["terrainStrokes"].append(area(earth, [(x-.31,y),(x-.13,y-.16),(x+.23,y-.12),
            (x+.36,y+.07),(x+.10,y+.17),(x-.24,y+.11)], 60+i, 58, 45, 93))

    def add(name, x, y, angle, scale, variant, w=1, h=1):
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant), "middle", w, h))

    # The slender, branched tree crosses diagonally, with both ends on land.
    add("tronchi-abbattuti", 4.85, stream_center(4.85), 52, 105, 0, 3, 1)
    add("tronchi-caduti", 5.00, 5.25, 65, 65, 0, 2, 1)
    add("tronchi-caduti", 7.20, 5.25, 115, 63, 3, 2, 1)

    for x, dy, angle, scale, variant in [(10.15,-.70,12,65,0),(10.58,-.23,160,63,1),
            (10.42,.27,20,61,2),(10.82,.73,170,68,3)]:
        add("ciottoli-piatti", x, stream_center(x)+dy, angle, scale, variant)
    for x, side, scale, variant in [(2.1,-1,46,2),(2.4,-1,35,3),(6.7,1,45,0),
            (7.0,1,35,2),(12.3,1,49,1),(12.65,1,37,3)]:
        y = stream_center(x)+side*(stream_width(x)+.15)
        add("ciottoli-piatti", x, y, int(x*47)%360, scale, variant)
    return p


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    dest = OUT/f"{STEM}-v3.json"
    with dest.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(build(), file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(dest)

if __name__ == "__main__":
    main()
