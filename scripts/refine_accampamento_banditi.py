"""Rearrange the forest camp and add tabletop terrain features."""
import argparse
import json
from pathlib import Path

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/accampamento-banditi-foresta"
STEM = "accampamento-banditi-foresta"


def build():
    p = json.loads((OUT / f"{STEM}.json").read_text(encoding="utf-8"))
    original = p["objects"]
    positions = {
        140: (3.25,3.55,296), 141: (9.55,3.65,70), 142: (6.15,4.90,0),
        143: (4.30,2.65,18), 144: (5.02,2.95,92), 145: (4.55,3.78,35),
        146: (11.40,3.95,0), 147: (11.20,3.15,28), 148: (10.85,4.68,105),
        149: (5.43,5.65,43), 150: (6.90,5.48,125),
        173: (2.05,1.35,125), 174: (7.65,1.4,245), 175: (12.3,1.8,25),
        176: (2.25,8.75,135), 177: (6.45,8.65,230), 178: (11.6,8.85,115),
        179: (1.0,1.9,129), 180: (1.4,2.4,133), 181: (5.7,1.3,309),
        182: (7.05,2.7,338), 183: (7.45,3.25,33), 184: (8.15,2.05,184),
        185: (12.0,2.7,19), 186: (12.5,3.0,134), 187: (12.9,6.65,310),
        188: (12.6,7.45,111), 189: (10.5,7.85,230), 190: (10.8,8.3,121),
        191: (8.35,8.2,213), 192: (5.3,8.1,199), 193: (4.3,8.7,189),
        194: (2.8,8.0,292), 195: (1.1,5.0,149), 196: (2.75,5.7,256),
        197: (7.1,7.8,188), 198: (8.2,3.05,158), 199: (12.4,8.6,104),
        200: (1.7,3.05,72), 201: (6.6,3.55,76), 202: (13.05,8.35,225),
        203: (1.2,2.95,234), 204: (8.4,2.0,248), 205: (12.4,8.4,131),
    }
    for i, (x, y, angle) in positions.items():
        obj = original[i]
        original[i] = placed(x, y, angle, obj.get("scale", 100), obj["asset"], obj["layer"], obj["width"], obj["height"])
    del original[207]  # The fallen trunk would intersect the eastern outcrop.

    p["lights"][0].update(x=6.15, y=4.9)
    # Keep the worn areas irregular and connect the tents to the main trail.
    p["terrainStrokes"][0] = area(asset("terreni", "terra-battuta", 0),
        [(1.8,3.4),(2.6,2.25),(3.8,2.2),(4.8,2.6),(5.5,3.3),(5.65,4.15),
         (6.45,4.5),(6.7,5.4),(5.8,5.85),(4.5,5.5),(3.4,6.35),(2.4,6.0),(2.7,5.2),(1.8,4.7)], 11, 77, 18, 95)
    p["terrainStrokes"][1] = area(asset("terreni", "terra-battuta", 0),
        [(8.55,3.55),(9.05,2.7),(10.25,2.7),(11.5,3.15),(11.9,4.1),(11.7,4.7),
         (12.15,5.1),(11.0,5.7),(9.6,5.7),(9.0,5.1),(8.3,4.65)], 12, 75, 18, 95)
    earth = asset("terreni", "terra-battuta", 0)
    p["terrainStrokes"].append(area(earth, [(8.8,4.3),(9.3,4.6),(8.8,5.3),(8.3,5.8),
        (7.9,5.7),(8.25,5.0)], 18, 72, 15, 95))
    # Moss and exposed earth around two small stone outcrops.
    for seed, polygon in [
        (21, [(1.15,5.3),(1.7,4.95),(2.35,5.05),(2.85,5.55),(2.7,6.15),(2.15,6.35),(1.4,6.05)]),
        (22, [(10.85,6.8),(11.35,6.25),(12.15,6.25),(12.8,6.85),(12.65,7.55),(11.9,7.85),(11.05,7.5)]),
        (23, [(7.15,7.1),(7.5,6.7),(8.05,6.65),(8.65,7.0),(8.55,7.5),(7.95,7.7),(7.35,7.55)]),
    ]:
        p["terrainStrokes"].append(area(asset("terreni", "muschio-su-pietra", 0), polygon, seed, 78, 20, 92))

    def add(name, x, y, angle, scale, variant, width=1, height=1, layer="middle"):
        original.append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, width, height))

    # Each outcrop has a main mass and smaller stones, with open ground around it.
    for x, y, angle, scale, variant, w, h in [
        (1.85,5.55,15,66,0,2,2),(2.53,5.96,110,58,2,1,1),(1.40,6.0,230,48,3,1,1),
        (11.85,6.95,30,70,0,2,2),(11.20,7.3,155,60,2,1,1),(12.50,7.32,275,50,1,1,1),
        (7.90,7.13,35,48,2,2,2),(8.45,7.35,150,55,0,1,1),(7.45,7.42,245,48,3,1,1),
    ]:
        add("rocce-compatte", x, y, angle, scale, variant, w, h)
    # Ferns cluster beside the outcrops and the forest edge.
    for x, y, angle, scale, variant in [(1.25,5.2,25,55,0),(2.75,5.75,140,60,1),
        (2.5,6.25,220,48,2),(10.95,6.8,30,65,1),(12.4,7.75,180,57,0),
        (11.15,7.75,250,49,2),(7.2,2.4,80,54,1),(7.1,2.8,195,46,2)]:
        add("felci", x, y, angle, scale, variant)
    return p


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    path = OUT / f"{STEM}-tattica.json"
    with path.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(build(), file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(path)


if __name__ == "__main__":
    main()
