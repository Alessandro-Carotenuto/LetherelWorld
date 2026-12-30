"""Add restrained glacial details to the entrance chamber without changing its outline."""
import argparse
import json
import random
from pathlib import Path

from build_garisid_v5 import asset
from build_garisid_v6 import placed

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps"
BASE = OUT / "caverna-gelata-prima-stanza.json"
PROJECT = OUT / "caverna-gelata-prima-stanza-decorata.json"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true", help="Replace the decorated project")
    args = parser.parse_args()
    project = json.loads(BASE.read_text(encoding="utf-8"))
    rng = random.Random(4271)

    # Broad ice plates sit on the ice side, leaving the central route open.
    for x, y, angle, scale, variant in [
        (8.35, 3.05, 22, 72, 0), (10.05, 5.65, 145, 78, 1),
        (11.65, 6.85, 32, 63, 2), (8.75, 8.95, 105, 72, 3),
    ]:
        project["objects"].append(placed(x, y, angle, scale, asset("elementi", "lastroni-glaciali", variant), "middle", 2, 2))

    # Small frozen rocks follow the western walls and the marks on the source.
    for x, y, angle, scale, variant in [
        (3.03, 4.40, 18, 70, 1), (6.30, 4.40, 85, 62, 2),
        (3.92, 7.45, 235, 74, 1), (5.09, 7.56, 12, 65, 0),
        (11.64, 7.40, 140, 55, 1),
    ]:
        project["objects"].append(placed(x, y, angle, scale, asset("elementi", "rocce-compatte-gelate", variant), "middle"))

    # A small crystal outcrop near the northeastern wall, clear of the north exit.
    project["objects"].append(placed(11.85, 1.65, 18, 70, asset("elementi", "cristalli-glaciali", 2), "middle", 2, 2))
    for x, y, angle, scale, variant in [(11.23, 1.90, 235, 57, 0), (12.12, 2.12, 95, 50, 3)]:
        project["objects"].append(placed(x, y, angle, scale, asset("elementi", "cristalli-glaciali", variant), "middle"))

    # Frost follows the uneven transition between the two floor surfaces.
    for x, y in [(6.45, 1.15), (6.70, 2.15), (7.10, 3.25), (6.80, 4.20),
                 (6.65, 5.45), (6.95, 6.55), (6.65, 7.70), (6.55, 8.65), (6.10, 9.65)]:
        project["details"].append(dict(kind="frost", x=x, y=y, size=round(rng.uniform(.72, 1.10), 2),
            angle=rng.randrange(360), opacity=round(rng.uniform(.34, .52), 2)))
    for x, y in [(2.7, 4.65), (3.35, 4.65), (6.0, 4.65), (3.60, 7.20), (4.55, 7.30), (5.35, 7.25)]:
        project["details"].append(dict(kind="gravel", x=x, y=y, size=round(rng.uniform(.55, .88), 2),
            angle=rng.randrange(360), opacity=round(rng.uniform(.55, .78), 2)))

    # Exclusive creation protects the original and any existing decorated work.
    with PROJECT.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(project, file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(PROJECT)


if __name__ == "__main__":
    main()
