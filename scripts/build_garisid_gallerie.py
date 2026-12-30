"""Build a connected, editable network of glacial passages for Garisid."""
import json
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage.measure import find_contours

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed, tracks

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps/garisid-caverna-ghiacciata-gallerie-tortuose.json"
W, H, RES = 30, 22, 24
RNG = random.Random(2706)

# Each passage connects named chambers. Widths are half-widths in tiles.
PASSAGES = [
    [(0, 19.5, 1.05), (2.5, 18.4, 1.1), (5.0, 17.2, 1.2)],
    [(5.0, 17.2, 1.15), (3.9, 14.7, 1.0), (4.8, 12.8, 1.0), (6.6, 11.4, 1.1), (9.1, 10.7, 1.2)],
    [(9.1, 10.7, 1.1), (7.4, 8.5, .95), (7.8, 6.7, .9), (9.8, 4.7, 1.15)],
    [(9.8, 4.7, 1.2), (12.4, 3.4, .95), (14.5, 4.1, 1.0), (16.6, 4.6, 1.05),
     (18.1, 6.3, .95), (16.7, 10.5, 1.25)],
    [(9.1, 10.7, 1.25), (11.4, 9.8, 1.05), (12.5, 8.8, .95), (14.5, 9.7, 1.1), (16.4, 10.6, 1.4)],
    [(9.1, 10.7, 1.2), (10.2, 13.2, 1.0), (12.2, 15.4, 1.05), (14.2, 16.1, 1.1),
     (15.8, 14.6, 1.0), (16.4, 10.6, 1.35)],
    [(16.4, 10.6, 1.4), (19.9, 9.1, 1.0), (21.6, 9.6, 1.0), (23.5, 11.1, 1.1),
     (25.4, 9.8, 1.0), (26.1, 7.3, 1.05), (26.2, 5.7, 1.2)],
    [(26.2, 5.7, 1.2), (24.7, 3.7, 1.0), (22.9, 2.7, .95), (22.2, 0, .95)],
    [(23.5, 11.1, 1.1), (24.2, 13.3, .95), (22.8, 15.7, 1.0), (20.4, 17.2, 1.2),
     (18.7, 16.9, 1.0), (17.1, 14.6, .95), (16.4, 10.6, 1.25)],
    [(12.2, 15.4, 1.0), (12.6, 17.8, .9), (14.1, 19.2, .9), (15.8, 19.2, 1.0)],
    [(7.6, 7.5, .95), (5.6, 6.3, .85), (3.9, 7.2, .95)],
]
ROOMS = [
    [(3.2, 17.0), (4.4, 15.9), (6.1, 15.8), (7.0, 16.7), (6.4, 18.1), (4.8, 18.6), (3.6, 18.1)],
    [(7.0, 10.3), (8.2, 8.9), (9.8, 8.8), (11.2, 9.6), (11.3, 11.2), (10.2, 12.4), (8.1, 12.2), (7.0, 11.3)],
    [(8.0, 4.4), (8.9, 3.2), (10.4, 3.0), (11.7, 3.7), (11.8, 5.0), (10.7, 6.0), (9.0, 5.9), (8.1, 5.3)],
    [(13.4, 9.6), (14.5, 8.2), (16.2, 7.8), (18.1, 8.2), (19.3, 9.6), (19.1, 11.5),
     (17.8, 13.0), (15.9, 13.1), (14.1, 12.0), (13.1, 10.8)],
    [(24.4, 5.2), (25.3, 3.9), (26.9, 4.0), (28.2, 5.0), (28.0, 6.4), (27.0, 7.4), (25.3, 7.3), (24.4, 6.4)],
    [(18.5, 17.0), (19.4, 15.9), (21.1, 16.0), (22.0, 17.0), (21.7, 18.2), (20.5, 18.8), (19.0, 18.3)],
    [(14.4, 18.6), (15.5, 18.0), (16.8, 18.5), (17.1, 19.5), (16.1, 20.4), (14.8, 20.2), (14.1, 19.4)],
    [(2.6, 6.8), (3.3, 5.9), (4.5, 5.8), (5.3, 6.5), (5.1, 7.8), (4.0, 8.5), (2.9, 8.0)],
]


def passage_polygon(path):
    left, right = [], []
    for i, (x, y, radius) in enumerate(path):
        before, after = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        if i == 0:
            dx, dy = after[0] - x, after[1] - y
        elif i == len(path) - 1:
            dx, dy = x - before[0], y - before[1]
        else:
            a = np.array([x - before[0], y - before[1]], dtype=float)
            b = np.array([after[0] - x, after[1] - y], dtype=float)
            a /= np.linalg.norm(a); b /= np.linalg.norm(b)
            dx, dy = a + b
        length = math.hypot(dx, dy)
        nx, ny = -dy / length, dx / length
        left.append((round(x + nx * radius, 3), round(y + ny * radius, 3)))
        right.append((round(x - nx * radius, 3), round(y - ny * radius, 3)))
    return left + right[::-1]


def walkable(polygons):
    im = Image.new("L", (W * RES, H * RES))
    draw = ImageDraw.Draw(im)
    for poly in polygons:
        draw.polygon([(round(x * RES), round(y * RES)) for x, y in poly], fill=255)
    return np.asarray(im) > 0


def wall_placements(mask):
    contours = find_contours(np.pad(mask.astype(float), 1), .5)
    result, ridge_centers = [], []
    for contour in contours:
        if len(contour) < RES * 4:
            continue
        xy = np.column_stack(((contour[:, 1] - 1) / RES, (contour[:, 0] - 1) / RES))
        lengths = np.linalg.norm(np.diff(xy, axis=0), axis=1)
        cumulative = np.r_[0, np.cumsum(lengths)]
        total = cumulative[-1]
        def point(d):
            d %= total
            i = min(len(lengths) - 1, int(np.searchsorted(cumulative, d, side="right") - 1))
            t = (d - cumulative[i]) / max(lengths[i], 1e-8)
            return xy[i] * (1 - t) + xy[i + 1] * t
        def in_floor(x, y):
            return 0 <= x < W and 0 <= y < H and mask[int(y * RES), int(x * RES)]
        d = RNG.uniform(0, 2.7)
        while d < total:
            p = point(d)
            before, after = point(d - .85), point(d + .85)
            tangent = after - before
            norm = np.linalg.norm(tangent)
            if norm < .05:
                d += 2.4
                continue
            tangent /= norm
            normal = np.array([-tangent[1], tangent[0]])
            if in_floor(*(p + normal * .42)) and not in_floor(*(p - normal * .42)):
                normal *= -1
            elif in_floor(*(p - normal * .42)) == in_floor(*(p + normal * .42)):
                d += 2.4
                continue
            center = p + normal * RNG.uniform(.44, .68)
            scale = RNG.randrange(78, 111)
            # Narrow rock ribs have two edges. Center one ridge between them.
            span = next((s for s in np.arange(.3, 2.05, .1)
                         if in_floor(*(p + normal * s))), None)
            if span is not None:
                center = p + normal * (span / 2)
                scale = min(scale, max(42, round(span * 55)))
                if any(math.hypot(center[0] - x, center[1] - y) < 1.35
                       for x, y in ridge_centers):
                    d += RNG.uniform(2.35, 3.15)
                    continue
                ridge_centers.append(tuple(center))
            x, y = center
            if .28 < p[0] < W - .28 and .28 < p[1] < H - .28 and -1 < x < W + 1 and -1 < y < H + 1:
                angle = math.degrees(math.atan2(tangent[1], tangent[0])) + RNG.uniform(-9, 9)
                result.append(placed(float(x), float(y), angle, scale,
                                     asset("elementi", "pareti-glaciali", RNG.randrange(4)), "upper", 4, 2))
            d += RNG.uniform(2.35, 3.15)
    return result


def main():
    corridors = [passage_polygon(path) for path in PASSAGES]
    floor = ROOMS + corridors
    mask = walkable(floor)
    clearance = ndimage.distance_transform_edt(mask) / RES
    labels, _ = ndimage.label(clearance >= .48)
    def label_at(x, y):
        return labels[min(H * RES - 1, max(0, int(y * RES))), min(W * RES - 1, max(0, int(x * RES)))]
    main_label = label_at(5, 17.2)
    assert main_label and all(label_at(path[-1][0], path[-1][1]) == main_label
                              for i, path in enumerate(PASSAGES) if i != 7)
    assert label_at(22.2, .6) == main_label
    p = dict(format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=W, height=H),
             grid=dict(position=1, color="#454e56", opacity=22, width=1, style="solid"),
             joins=dict(terrain="rock", linear=False, continuous=True), shadows=30,
             depth=dict(enabled=True, direction=55, length=20, strength=30, ambient=24, occlusion=True),
             visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True), exportSettings=None,
             objects=[], terrainStrokes=[], details=[], lights=[])
    ash = "cenere-e-fuliggine"
    for y in range(H):
        for x in range(W):
            p["objects"].append(dict(x=x, y=y, width=1, height=1, layer="ground", turn=0,
                                     asset=asset("terreni", ash, RNG.randrange(4))))
    rock = asset("terreni", "roccia-viva-fratturata", 0)
    for i, poly in enumerate(floor):
        p["terrainStrokes"].append(area(rock, poly, 400, 100, 30, 82))
    snow, ice, water = [asset("terreni", name, variant) for name, variant in
                         [("neve-compatta", 2), ("ghiaccio-e-brina", 1), ("acqua-profonda", 0)]]
    p["terrainStrokes"] += [
        area(snow, [(8.1, 4.5), (9.0, 3.3), (10.4, 3.2), (11.4, 3.9), (10.8, 4.4),
                    (9.6, 4.7), (8.8, 5.6), (8.1, 5.2)], 501, 85, 20, 90),
        area(ice, [(7.2, 8.0), (7.5, 6.8), (8.2, 6.3), (8.6, 6.9), (8.2, 8.0), (8.6, 9.0),
                   (8.0, 9.3)], 502, 91, 24, 90),
        area(ice, [(16.5, 8.1), (18.0, 8.4), (19.0, 9.6), (18.8, 11.2), (18.1, 12.2),
                   (16.9, 12.6), (16.0, 11.8), (15.8, 10.4), (16.0, 9.1)], 503, 100, 25, 88),
        area(water, [(16.7, 9.1), (17.8, 9.0), (18.5, 9.7), (18.3, 10.9), (17.6, 11.7),
                     (16.7, 11.9), (16.2, 11.1), (16.3, 10.1)], 504, 100, 25, 90),
        area(snow, [(24.6, 5.3), (25.3, 4.1), (26.8, 4.1), (27.8, 4.9), (27.6, 5.4),
                    (26.5, 5.0), (25.8, 5.6), (25.1, 6.2)], 505, 82, 20, 90),
        area(ice, [(23.4, 12.6), (24.0, 12.1), (24.6, 12.9), (24.0, 14.3), (23.0, 15.3),
                   (22.6, 15.0), (23.1, 14.1)], 506, 89, 24, 90),
        area(snow, [(19.0, 16.9), (19.8, 16.2), (21.1, 16.3), (21.7, 17.0), (20.9, 17.4),
                    (19.8, 17.2), (19.2, 17.8)], 507, 78, 20, 90),
    ]
    p["objects"] += wall_placements(mask)
    for x, y, angle, scale, variant in [
        (17.2, 10.0, 12, 72, 0), (18.0, 10.5, 75, 43, 3),
        (26.2, 5.7, -25, 106, 2), (27.0, 6.2, 24, 55, 1),
        (10.3, 4.3, 38, 63, 1), (20.5, 17.3, -20, 61, 3), (15.5, 19.2, 17, 52, 0),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", "cristalli-glaciali", variant), "upper"))
    for x, y, angle, scale, variant in [
        (16.7, 10.8, 25, 42, 3), (17.8, 11.4, -10, 48, 0), (8.0, 7.1, 55, 53, 2),
        (23.6, 13.3, 80, 46, 1), (20.4, 16.8, -15, 43, 3),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", "lastroni-glaciali", variant), "middle", 2, 2))
    for name, x, y, angle, scale, variant in [
        ("casse-da-trasporto", 5.3, 17.5, 12, 65, 1), ("attrezzi-da-miniera", 5.9, 17.9, 30, 51, 2),
        ("mucchi-di-ossa", 20.0, 17.8, -22, 58, 1), ("scrigni-ferrati", 3.8, 7.2, 18, 68, 0),
    ]:
        p["objects"].append(placed(x, y, angle, scale, asset("elementi", name, variant), "middle"))
    p["details"] = tracks([(0.6, 19.3), (2.5, 18.5), (5.0, 17.1), (4.1, 14.7), (4.9, 12.8),
                            (6.6, 11.4), (9.1, 10.7), (11.4, 9.8), (12.5, 8.8), (14.5, 9.7),
                            (15.5, 10.4)], .48, 81, .75)
    p["details"] += tracks([(8.5, 10.0), (7.4, 8.5), (7.8, 6.7), (9.8, 4.7), (12.4, 3.4),
                             (14.5, 4.1), (16.6, 4.6)], .52, 82, .95)
    for kind, x, y, size, angle in [
        ("crack", 16.2, 9.6, .8, 30), ("crack", 18.4, 11.2, .7, 80), ("crack", 7.8, 7.2, .8, 20),
        ("crack", 23.8, 13.3, .7, 140), ("frost", 15.2, 12.2, .8, 40), ("frost", 26.8, 6.8, .7, 80),
        ("gravel", 5.2, 17.9, .8, 40), ("gravel", 10.7, 11.4, .7, 95),
    ]:
        p["details"].append(dict(kind=kind, x=x, y=y, size=size, angle=angle))
    p["lights"] = [dict(x=x, y=y, radius=r, color=c, intensity=i) for x, y, r, c, i in [
        (17.2, 10.0, 3.1, "#67d8f3", 42), (26.2, 5.7, 2.4, "#77dfff", 37),
        (10.3, 4.3, 1.7, "#63c9ed", 26), (20.5, 17.3, 1.4, "#67cbe8", 22),
    ]]
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{OUT} · {len(p['objects'])} asset · {len(p['terrainStrokes'])} aree")


if __name__ == "__main__":
    main()
