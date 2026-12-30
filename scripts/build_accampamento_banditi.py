"""Build an editable forest bandit camp for the Battlemap Editor."""
import argparse
import json
import random
from pathlib import Path

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/accampamento-banditi-foresta"
PROJECT = OUT / "accampamento-banditi-foresta.json"


def build():
    rng = random.Random(7341)
    p = dict(format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=14, height=10),
             grid=dict(position=1, color="#3d3729", opacity=40, width=1, style="solid"),
             joins=dict(terrain="soft", linear=False, continuous=True), shadows=32,
             depth=dict(enabled=True, direction=55, length=13, strength=26, ambient=22, occlusion=True),
             visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True),
             exportSettings=None, objects=[], terrainStrokes=[], details=[], lights=[])
    for y in range(10):
        for x in range(14):
            p["objects"].append(dict(x=x, y=y, width=1, height=1, layer="ground", turn=0,
                                     asset=asset("terreni", "prato-a-erba-bassa", rng.randrange(4))))

    earth = asset("terreni", "terra-battuta", 0)
    for seed, opacity, polygon in [
        (11, 86, [(1.4,3.2),(2.6,2.1),(4.6,1.8),(5.8,2.6),(6.6,4.0),(6.7,5.8),
                   (5.4,6.9),(3.6,7.4),(1.9,6.4),(1.3,4.8)]),
        (12, 82, [(8.4,3.3),(9.4,2.4),(10.8,2.5),(11.9,3.4),(12.2,5.2),
                   (11.3,6.4),(9.6,6.8),(8.5,5.8),(8.1,4.6)]),
        (13, 94, [(-.3,7.25),(1.3,6.9),(2.8,6.45),(4.3,6.15),(5.7,5.75),(6.9,5.0),
                   (8.0,4.95),(9.3,5.35),(10.6,5.35),(11.7,4.7),(12.9,4.0),(14.3,3.7),
                   (14.3,4.7),(13.1,5.0),(12.2,5.6),(10.8,6.3),(9.3,6.2),(7.8,5.9),
                   (6.6,6.1),(5.3,6.7),(3.8,7.2),(2.2,7.45),(.8,8.0),(-.3,8.3)]),
    ]:
        p["terrainStrokes"].append(area(earth, polygon, seed, opacity, 24, 88))

    def prop(name, x, y, angle, scale, variant, layer="middle", w=1, h=1):
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant), layer, w, h))

    # Two sleeping areas, a shared fire and separate piles of provisions.
    prop("tende-da-campo", 3.55, 3.65, 20, 92, 1, w=2, h=2)
    prop("tende-da-campo", 10.05, 3.85, 205, 91, 0, w=2, h=2)
    prop("focolari-da-campo", 5.25, 5.05, 0, 94, 2)
    for name, x, y, angle, scale, variant in [
        ("casse-da-trasporto",4.65,2.75,18,70,2), ("casse-da-trasporto",5.48,3.10,92,58,0),
        ("sacchi-di-grano",4.90,3.85,35,67,1), ("botti-e-barili",11.30,4.75,0,72,2),
        ("casse-da-trasporto",9.12,5.15,28,66,3), ("sacchi-di-grano",8.80,4.30,105,58,0),
        ("tronchi-caduti",4.10,5.45,12,76,0), ("tronchi-caduti",6.20,4.65,110,66,2),
    ]:
        prop(name, x, y, angle, scale, variant, w=2 if name == "tronchi-caduti" else 1)
    p["lights"].append(dict(x=5.25, y=5.05, color="#ffb05e", radius=2.1, intensity=35))

    # Overlapping canopies frame the clearing and leave the trail accessible.
    trees = [(-.1,.2),(1.7,.35),(3.5,.15),(5.5,.3),(7.4,.1),(9.4,.35),(11.5,.15),(13.6,.4),
             (.15,2.3),(.25,4.4),(.05,6.25),(.1,9.35),(1.8,9.75),(3.8,9.55),(5.7,9.7),
             (7.7,9.45),(9.7,9.7),(11.8,9.55),(13.8,9.5),(13.9,7.6),(13.75,6.0),
             (13.8,2.25),(1.65,1.1),(7.85,1.2),(12.45,1.6),(2.2,8.65),(6.4,8.85),(11.4,8.9)]
    for i, (x, y) in enumerate(trees):
        prop("alberi", x, y, rng.randrange(360), rng.randrange(90, 119), i % 4, "upper", 2, 2)

    shrubs = [(1.1,1.8),(2.2,2.2),(5.7,1.3),(6.8,2.1),(7.2,3.1),(8.3,2.0),
              (11.9,2.5),(12.5,3.6),(12.9,6.9),(11.9,7.6),(10.7,7.9),(9.4,8.2),
              (8.1,8.1),(5.3,8.1),(4.3,8.7),(3.0,8.0),(1.2,5.6),(2.0,6.1),
              (6.8,6.9),(7.6,3.8),(12.6,8.6)]
    for i, (x, y) in enumerate(shrubs):
        prop("cespugli", x, y, rng.randrange(360), rng.randrange(55, 95), i % 4)
    for name, x, y, scale, variant in [
        ("ceppi",2.55,2.65,60,2),("ceppi",6.65,3.7,58,1),("ceppi",11.6,6.7,63,3),
        ("radici-affioranti",1.55,3.15,75,1),("radici-affioranti",8.15,2.0,73,3),
        ("radici-affioranti",11.9,8.1,70,2),("tronchi-caduti",4.5,8.0,85,1),
        ("tronchi-caduti",12.0,7.2,72,3),
    ]:
        prop(name, x, y, rng.randrange(360), scale, variant, w=2 if name == "tronchi-caduti" else 1)

    for x, y, size in [(1.1,7.5,.65),(2.0,7.1,.7),(3.1,6.8,.65),(4.3,6.6,.7),
                       (5.7,6.0,.6),(6.7,5.7,.7),(7.7,5.3,.65),(8.6,5.7,.7),
                       (9.8,6.0,.6),(11.1,5.5,.65),(12.2,4.9,.7),(13.3,4.4,.6)]:
        p["details"].append(dict(kind="gravel", x=x, y=y, size=size, angle=rng.randrange(360), opacity=.52))
    return p


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    with PROJECT.open("w" if args.replace else "x", encoding="utf-8") as file:
        json.dump(build(), file, ensure_ascii=False, indent=2)
        file.write("\n")
    print(PROJECT)


if __name__ == "__main__":
    main()
