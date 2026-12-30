"""Stage an abandoned expedition's traces in the entrance chamber."""
import argparse
import json
from pathlib import Path

from build_garisid_v5 import asset
from build_garisid_v6 import placed, tracks

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps"
BASE = OUT / "caverna-gelata-prima-stanza-decorata.json"
PROJECT = OUT / "caverna-gelata-prima-stanza-esplorazione.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    project = json.loads(BASE.read_text(encoding="utf-8"))

    # A small abandoned fire and supplies in the dry northern recess.
    for x, y, angle, scale, name, variant in [
        (4.85, 3.20, 15, 88, "focolari-da-campo", 1),
        (5.55, 2.50, 25, 68, "casse-da-trasporto", 2),
        (6.15, 2.75, 110, 53, "casse-da-trasporto", 0),
        (4.10, 3.32, 70, 65, "sacchi-di-grano", 1),
        (4.25, 2.70, 225, 47, "sacchi-di-grano", 0),
    ]:
        project["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant), "middle"))

    # Stalagmites and an ice block provide cover close to the chamber edges.
    for x, y, angle, scale, name, variant, w, h in [
        (2.15, 6.55, 20, 78, "stalagmiti", 1, 1, 1),
        (8.30, 1.55, 120, 71, "stalagmiti", 2, 1, 1),
        (11.75, 5.55, 45, 70, "stalagmiti", 0, 1, 1),
        (11.10, 8.15, 155, 88, "blocchi-di-ghiaccio", 3, 1, 1),
    ]:
        project["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant), "middle", w, h))

    # The expedition enters from the west and splits toward the two exits.
    routes = [
        ([(.2,4.7),(2.3,4.8),(4.5,5.3),(6.6,5.5),(7.7,4.6),(8.9,3.3),(9.8,2.0),(10.5,1.0),(10.7,.15)], .48, 21),
        ([(7.2,5.4),(8.4,6.6),(9.5,7.7),(10.4,7.7),(11.5,7.2),(12.5,7.3),(13.85,7.8)], .52, 33),
    ]
    for route, spacing, seed in routes:
        for mark in tracks(route, spacing, seed, .65):
            mark["opacity"] = round(mark["opacity"] * .53, 2)
            project["details"].append(mark)
    for x, y, angle in [(8.05, 4.15, 15), (9.65, 6.35, 155), (8.10, 8.05, 260), (11.15, 6.60, 75)]:
        project["details"].append(dict(kind="crack", x=x, y=y, size=.9, angle=angle, opacity=.55))
    project["lights"].append(dict(x=4.85, y=3.20, color="#f6a15b", radius=1.5, intensity=22))

    with PROJECT.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(project, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(PROJECT)


if __name__ == "__main__":
    main()
