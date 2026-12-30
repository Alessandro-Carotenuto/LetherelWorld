"""Compose the Garisid glacial cavern as an editable Battlemap Editor project."""
import json
import math
import random
from pathlib import Path

from build_garisid_v5 import asset, points, stroke

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/garisid-caverna-ghiacciata-sala-del-bivacco-v6.json"
RNG = random.Random(1906)


def inside(x, y, polygon):
    hit = False
    for (ax, ay), (bx, by) in zip(polygon, polygon[1:] + polygon[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            hit = not hit
    return hit


def placed(x, y, angle, scale, image, layer="middle", width=1, height=1):
    ax, ay = round(x - width / 2), round(y - height / 2)
    angle %= 360
    return dict(x=ax, y=ay, width=width, height=height, layer=layer, asset=image, scale=scale,
                turn=int(angle // 90), angle=round(angle % 90, 2),
                offsetX=round(x - ax - width / 2, 3), offsetY=round(y - ay - height / 2, 3))


def tracks(route, spacing, seed, wear):
    randomizer = random.Random(seed)
    path = points(route, .065)
    result, distance = [], 0
    for a, b in zip(path, path[1:]):
        dx, dy = b["x"] - a["x"], b["y"] - a["y"]
        distance += math.hypot(dx, dy)
        if distance < spacing:
            continue
        distance -= spacing
        step = len(result)
        heading = math.degrees(math.atan2(dy, dx)) + 90
        side = 1 if step % 2 else -1
        rad = math.radians(heading)
        age = min(1, step / 15) * wear
        result.append(dict(kind="track", x=round(b["x"] + math.cos(rad) * side * .10, 2),
            y=round(b["y"] + math.sin(rad) * side * .10, 2), size=round(randomizer.uniform(.39, .46), 2),
            angle=round(heading + randomizer.uniform(-4, 4)) % 360, step=step % 2 + (2 if age > .45 else 0),
            opacity=round(1 - age * .75, 2)))
    return result


def area(material, vertices, seed, opacity=100, hardness=55, roughness=70):
    return dict(shape="polygon", asset=material, points=[dict(x=x, y=y) for x, y in vertices],
                radius=.5, hardness=hardness, roughness=roughness, opacity=opacity, seed=seed)


def main():
    p = dict(format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=26, height=20),
             grid=dict(position=1, color="#454e56", opacity=24, width=1, style="solid"),
             joins=dict(terrain="rock", linear=False, continuous=True), shadows=30,
             depth=dict(enabled=True, direction=55, length=22, strength=34, ambient=27, occlusion=True),
             visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True),
             exportSettings=None, objects=[], terrainStrokes=[], details=[], lights=[])
    cave = [(2, 6), (4, 4), (7, 2.7), (10.6, 1.4), (13.3, 1.4), (16.1, 1.4),
            (20.4, 3), (23.2, 5.4), (24.5, 8), (24.4, 11.5), (22.6, 14.3),
            (19.6, 16.7), (16.4, 18), (12.7, 18.2), (9.1, 17.5), (7.1, 19.5),
            (3.2, 19.8), (2, 16.2), (1.4, 12.8), (1.5, 8.6)]
    for y in range(20):
        for x in range(26):
            in_cave = inside(x + .5, y + .5, cave)
            material = "roccia-viva-fratturata" if in_cave else "cenere-e-fuliggine"
            p["objects"].append(dict(x=x, y=y, width=1, height=1, layer="ground",
                                     turn=0, asset=asset("terreni", material, RNG.randrange(4))))

    snow = asset("terreni", "neve-compatta", 2)
    ice = asset("terreni", "ghiaccio-e-brina", 1)
    water = asset("terreni", "acqua-profonda", 0)
    gravel = asset("terreni", "ghiaione", 0)
    ash = asset("terreni", "cenere-e-fuliggine", 1)
    rock = asset("terreni", "roccia-viva-fratturata", 0)
    shelf = [(10.0, 8.3), (10.7, 6.8), (12.0, 6.1), (13.2, 4.8), (15.0, 4.5),
             (16.6, 5.2), (17.8, 4.8), (19.3, 5.0), (20.4, 6.0), (21.6, 6.5),
             (22.5, 8.1), (21.8, 9.2), (22.4, 10.6), (21.3, 11.2), (21.7, 12.5),
             (20.5, 13.1), (19.3, 14.4), (17.6, 14.8), (16.0, 14.0), (14.6, 14.4),
             (13.5, 13.5), (12.0, 13.3), (11.5, 12.1), (10.1, 11.8), (10.8, 10.3), (10.0, 9.6)]
    deep = [(12.6, 8.6), (13.3, 7.7), (14.8, 7.0), (16.1, 7.4), (17.1, 6.9),
            (18.0, 7.7), (19.1, 7.5), (20.4, 8.7), (20.0, 9.9), (20.7, 10.9),
            (19.5, 12.0), (18.4, 12.6), (17.1, 12.0), (16.1, 12.5), (15.0, 11.7),
            (13.8, 11.8), (13.4, 10.7), (12.3, 10.0), (13.0, 9.3)]
    p["terrainStrokes"] = [
        area(rock, cave, 89, 92, 12, 72),
        stroke(ash, [(2.8, 8.8), (3.4, 10.0), (2.9, 11.5)], .68, 20, 85, 32, 90),
        stroke(ash, [(10.0, 17.0), (13.0, 17.2), (16.2, 16.7)], .7, 20, 85, 34, 91),
        area(snow, [(2.6, 6.5), (3.2, 5.5), (4.3, 4.7), (5.8, 4.0), (7.4, 3.6),
                    (9.1, 3.3), (8.3, 4.1), (6.7, 4.8), (6.2, 5.6), (5.1, 5.8),
                    (4.2, 6.8), (3.2, 7.4)], 101, 86, 35, 90),
        area(snow, [(3.5, 16.0), (4.1, 15.7), (4.6, 16.5), (5.8, 16.8), (6.0, 17.5),
                    (6.9, 18.3), (6.6, 19.2), (5.4, 18.7), (4.8, 17.9), (3.9, 17.3)], 102, 75, 35, 90),
        area(snow, [(9.7, 16.9), (11.2, 16.3), (12.5, 16.6), (14.4, 16.0), (15.5, 16.5),
                    (17.0, 16.0), (18.4, 15.8), (19.1, 15.0), (21.8, 13.9), (21.1, 15.4),
                    (19.7, 16.3), (18.2, 16.6), (17.3, 17.3), (14.8, 17.6), (13.0, 17.1),
                    (11.1, 17.7)], 103, 87, 35, 90),
        area(snow, [(20.9, 4.7), (22.0, 5.4), (22.6, 6.5), (23.5, 7.2), (23.8, 9.1),
                    (23.0, 8.2), (22.5, 7.7), (21.6, 7.2), (20.6, 5.9)], 104, 80, 35, 85),
        area(snow, [(10.5, 2.8), (11.7, 2.4), (13.5, 2.7), (14.7, 2.4), (15.5, 2.9),
                    (14.2, 3.2), (12.7, 3.0), (11.3, 3.5)], 105, 65, 15, 90),
        area(ice, shelf, 201, 100, 18, 90),
        area(water, deep, 203, 100, 18, 95),
        area(ice, [(12.0, 8.0), (13.0, 7.8), (14.5, 8.1), (14.8, 8.5), (13.7, 8.6),
                   (12.9, 9.2), (12.0, 9.5)], 205, 96, 25, 85),
        area(ice, [(16.9, 12.9), (17.1, 12.1), (17.7, 11.4), (18.4, 11.1),
                   (18.7, 11.4), (18.1, 12.0), (18.0, 12.6), (18.7, 13.1)], 206, 96, 25, 90),
        stroke(gravel, [(5.0, 13.3), (6.0, 13.8), (7.2, 13.7), (8.0, 13.2)],
               1.05, 35, 82, 91, 301),
        stroke(gravel, [(5.4, 14.5), (6.4, 15.0), (7.4, 14.8)], .5, 38, 88, 68, 302),
        stroke(gravel, [(8.0, 12.7), (8.7, 12.3), (9.2, 11.8)], .34, 40, 88, 55, 303),
    ]

    ridge = "pareti-glaciali"
    for x, y, angle, scale, variant in [
        (3.4, 4.6, -36, 105, 1), (6.7, 2.9, -18, 120, 0), (10.1, 1.7, -9, 115, 2),
        (13.4, 1.0, 0, 110, 0), (16.5, 1.7, 15, 115, 3), (19.8, 3.0, 27, 120, 1),
        (22.6, 5.1, 48, 112, 2), (24.2, 8.1, 78, 118, 0), (24.0, 11.5, 105, 119, 1),
        (22.1, 14.3, 132, 120, 3), (19.6, 16.5, 151, 123, 2), (16.2, 17.8, 173, 124, 0),
        (12.8, 18.1, 183, 120, 1), (9.6, 17.9, 195, 105, 3), (7.5, 18.8, 214, 80, 2),
        (1.8, 13.5, 85, 119, 1), (1.6, 10.1, 92, 118, 2), (1.9, 6.9, 107, 110, 0),
        (22.5, 12.7, 105, 60, 0),
        (22.4, 3.8, 55, 72, 0), (25.0, 9.6, 93, 82, 2), (18.7, 18.3, 163, 76, 3),
        (2.6, 8.4, 72, 65, 2), (3.3, 8.8, 86, 43, 3),
        (8.1, 8.0, -25, 48, 2), (8.8, 8.2, 5, 31, 3),
        (9.1, 15.2, -16, 45, 1),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", ridge, variant), "upper", 4, 2))

    floe = "lastroni-glaciali"
    for x, y, angle, scale, variant in [
        (12.0, 8.1, 35, 65, 2), (13.7, 8.1, -22, 79, 0), (15.4, 9.0, 18, 74, 1),
        (17.1, 9.8, 38, 66, 0), (18.5, 11.2, -15, 53, 3),
        (19.9, 7.2, 64, 57, 2), (13.1, 11.2, 5, 49, 3), (20.6, 9.0, -30, 45, 1),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", floe, variant), "middle", 2, 2))

    crystal = "cristalli-glaciali"
    for x, y, angle, scale, variant in [
        (20.4, 5.5, 15, 125, 2), (19.5, 5.1, -22, 91, 0), (21.2, 6.2, 38, 66, 3),
        (19.2, 6.1, 72, 53, 1), (18.5, 13.5, -32, 90, 0), (19.4, 13.8, 20, 57, 3),
        (11.4, 6.5, 42, 69, 1), (10.7, 6.8, 10, 42, 3),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", crystal, variant), "upper"))

    for name, x, y, angle, scale, variant, width, height in [
        ("tende-da-campo", 5.5, 12.9, -18, 87, 0, 2, 2),
        ("focolari-da-campo", 7.1, 13.8, 0, 115, 2, 1, 1),
        ("casse-da-trasporto", 5.2, 14.8, 13, 69, 1, 1, 1),
        ("casse-da-trasporto", 5.8, 15.3, -8, 61, 2, 1, 1),
        ("sacchi-di-grano", 6.5, 15.3, 24, 58, 1, 1, 1),
        ("botti-e-barili", 7.8, 14.9, -9, 62, 0, 1, 1),
        ("attrezzi-da-miniera", 6.2, 12.0, 27, 48, 2, 1, 1),
        ("mucchi-di-ossa", 10.2, 10.8, -20, 63, 1, 1, 1),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant),
                                   "middle", width, height))

    p["details"] = tracks([(4.3, 18.4), (4.6, 16.6), (5.8, 15.7)], .45, 41, .40)
    p["details"] += tracks([(7.7, 13.3), (8.7, 12.5), (9.5, 11.5), (10.5, 10.5),
                            (11.2, 9.6)], .44, 42, .78)
    for kind, x, y, size, angle in [
        ("crack", 12.1, 7.0, .8, 35), ("crack", 13.1, 6.0, .7, 130),
        ("crack", 19.9, 10.9, .8, 72), ("crack", 17.4, 13.4, .8, 15),
        ("crack", 10.8, 9.1, .7, 215), ("frost", 9.5, 8.1, .8, 40),
        ("frost", 9.8, 9.4, .8, 90), ("frost", 21.3, 10.8, .8, 20),
        ("gravel", 4.7, 13.7, .6, 15), ("gravel", 8.3, 14.4, .7, 45),
    ]:
        p["details"].append(dict(kind=kind, x=x, y=y, size=size, angle=angle))
    p["lights"] = [
        dict(x=7.1, y=13.8, radius=3.1, color="#ff9b50", intensity=70),
        dict(x=20.1, y=5.6, radius=2.3, color="#70dfff", intensity=37),
        dict(x=18.8, y=13.6, radius=1.5, color="#63d5ef", intensity=25),
    ]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(OUT)


if __name__ == "__main__":
    main()
