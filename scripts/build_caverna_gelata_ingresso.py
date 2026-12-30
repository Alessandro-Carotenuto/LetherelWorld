"""Trace the entrance chamber of the local Caverna Gelata overview."""
import json
import math
import random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "media/luoghi/caverna-gelata/caverna_gelata.png"
OUT = ROOT / "output/battlemaps/caverna-gelata-prima-stanza.json"
CROP = (1250, 3180, 2200, 4050)
ORIGIN = (120, 90)
PIXELS_PER_TILE = 50.5
RNG = random.Random(1837)
PASSAGE_CENTERS = [(622, 214), (729, 518), (800, 144)]


def tile(point):
    return tuple(round((float(v) - o) / PIXELS_PER_TILE, 3) for v, o in zip(point, ORIGIN))


def source_masks():
    src = np.asarray(Image.open(SOURCE).convert("RGB").crop(CROP)).astype(float)
    white = np.linalg.norm(src - (235, 227, 211), axis=2)
    gray = np.linalg.norm(src - (188, 176, 160), axis=2)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    floor = cv2.morphologyEx((np.minimum(white, gray) < 7).astype("uint8"), cv2.MORPH_CLOSE, kernel)
    distance = ndimage.distance_transform_edt(floor)
    window = np.zeros(floor.shape, dtype="uint8")
    window[90:797, 120:827] = 1
    labels, _ = ndimage.label(floor & window)
    room_id = labels[321, 455]
    assert room_id, "Entrance chamber was not found"
    room = (labels == room_id).astype("uint8")
    gray_floor = cv2.morphologyEx((gray < 7).astype("uint8"), cv2.MORPH_CLOSE, kernel) & room
    return room, gray_floor, distance


def outlines(mask, minimum=150):
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    return sorted((c for c in contours if cv2.contourArea(c) >= minimum),
                  key=cv2.contourArea, reverse=True)


def polygon(contour, epsilon=2):
    points = []
    for (x, y), in cv2.approxPolyDP(contour, epsilon, True):
        # Carry floor past the canvas edge so the export has no dark seam.
        if x >= 825:
            x = 833
        if y <= 92:
            y = 84
        points.append(tile((x, y)))
    return points


def wall_objects(contour, distance):
    points = cv2.approxPolyDP(contour, 2, True)[:, 0, :].astype(float)
    if cv2.contourArea(points.astype("float32"), oriented=True) < 0:
        points = points[::-1]
    points = np.vstack([points, points[0]])
    lengths = np.linalg.norm(np.diff(points, axis=0), axis=1)
    cumulative = np.r_[0, np.cumsum(lengths)]
    total = cumulative[-1]

    def at(d):
        d %= total
        i = min(len(lengths) - 1, int(np.searchsorted(cumulative, d, side="right") - 1))
        t = (d - cumulative[i]) / max(lengths[i], 1e-6)
        return points[i] * (1 - t) + points[i + 1] * t

    bases, ridges = [], []
    d = .2 * PIXELS_PER_TILE
    while d < total:
        p = at(d)
        tangent = at(d + 19) - at(d - 19)
        length = np.linalg.norm(tangent)
        x, y = p
        # The map edges are open connections to the adjoining source areas.
        is_entrance = x < 220 and 295 < y < 360
        at_frame = x <= 122 or x >= 824 or y <= 92 or y >= 794
        clearance = min(math.hypot(x - cx, y - cy) for cx, cy in PASSAGE_CENTERS) / PIXELS_PER_TILE
        wall_scale = min(1.0, max(.38, (clearance - .15) / 1.3))
        if length > 1 and not is_entrance and not at_frame and distance[round(y), round(x)] <= 4.5:
            dx, dy = tangent / length
            x += dy * (12 + (1 - wall_scale) * 5)
            y -= dx * (12 + (1 - wall_scale) * 5)
            tx, ty = tile((x, y))
            angle = math.degrees(math.atan2(dy, dx))
            bases.append(placed(tx, ty, angle, max(25, round(RNG.randrange(55, 72) * wall_scale)),
                                asset("elementi", "rocce-compatte-gelate", 0), "upper", 2, 1))
            ridges.append(placed(tx, ty, angle + RNG.uniform(-6, 6), max(25, round(RNG.randrange(42, 56) * wall_scale)),
                                 asset("elementi", "pareti-glaciali", RNG.randrange(4)), "upper", 4, 2))
        d += RNG.uniform(.73, .93) * max(.68, wall_scale) * PIXELS_PER_TILE
    return bases, ridges


def entrance_walls():
    bases, ridges = [], []
    for a, b, side in [((120, 305), (208, 309), -1), ((207, 345), (120, 352), 1)]:
        angle = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        for t in (.15, .55, .9):
            x = a[0] * (1-t) + b[0] * t
            y = a[1] * (1-t) + b[1] * t
            y += side * 8
            tx, ty = tile((x, y))
            bases.append(placed(tx, ty, angle, 62, asset("elementi", "rocce-compatte-gelate", 0), "upper", 2, 1))
            ridges.append(placed(tx, ty, angle, 45, asset("elementi", "pareti-glaciali", RNG.randrange(4)), "upper", 4, 2))
    return bases, ridges


def main():
    room, gray_floor, distance = source_masks()
    contour = outlines(room)[0]
    p = dict(format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=14, height=14),
             grid=dict(position=1, color="#454e56", opacity=22, width=1, style="solid"),
             joins=dict(terrain="rock", linear=False, continuous=True), shadows=30,
             depth=dict(enabled=True, direction=55, length=20, strength=30, ambient=24, occlusion=True),
             visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True), exportSettings=None,
             objects=[], terrainStrokes=[], details=[], lights=[])
    for y in range(14):
        for x in range(14):
            p["objects"].append(dict(x=x, y=y, width=1, height=1, layer="ground", turn=0,
                                     asset=asset("terreni", "cenere-e-fuliggine", RNG.randrange(4))))
    rock = asset("terreni", "roccia-viva-fratturata", 0)
    ice = asset("terreni", "ghiaccio-e-brina", 1)
    p["terrainStrokes"].append(area(rock, polygon(contour), 181, 100, 25, 82))
    p["terrainStrokes"].append(area(rock, [tile(v) for v in
        [(114, 306), (177, 306), (218, 312), (218, 347), (179, 351), (114, 352)]], 182, 100, 25, 82))
    # The wavy line is an internal surface transition.
    for i, c in enumerate(outlines(gray_floor, 1600)):
        p["terrainStrokes"].append(area(ice, polygon(c, 3), 190 + i, 48, 25, 88))
    bases, ridges = wall_objects(contour, distance)
    entry_bases, entry_ridges = entrance_walls()
    p["objects"] += bases + entry_bases + ridges + entry_ridges
    for x, y in [(273, 312), (438, 312), (318, 466), (377, 472), (478, 161), (316, 615), (708, 464)]:
        tx, ty = tile((x, y))
        p["details"].append(dict(kind="gravel", x=tx, y=ty, size=.32, angle=RNG.randrange(360)))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # Preserve the source coordinates for joining future maps at the same scale.
    def spans(values, start, axis):
        indexes = np.flatnonzero(values)
        groups = np.split(indexes, np.where(np.diff(indexes) > 1)[0] + 1)
        origin = ORIGIN[1 if axis == "east" else 0]
        return [dict(edge=axis, start=round((start + int(g[0]) - origin) / PIXELS_PER_TILE, 3),
                     end=round((start + int(g[-1]) + 1 - origin) / PIXELS_PER_TILE, 3))
                for g in groups if len(g) > 5]
    connections = dict(source=str(SOURCE.relative_to(ROOT)).replace("\\", "/"),
                       sourceOriginPixels=[CROP[0] + ORIGIN[0], CROP[1] + ORIGIN[1]],
                       pixelsPerTile=PIXELS_PER_TILE, bounds=p["bounds"],
                       openings=spans(room[90, 120:827], 120, "north")
                       + spans(room[90:797, 826], 90, "east"),
                       entrance=dict(edge="west", start=round((306-90)/PIXELS_PER_TILE, 3),
                                     end=round((352-90)/PIXELS_PER_TILE, 3), extended=True))
    OUT.with_name(OUT.stem + "-connessioni.json").write_text(
        json.dumps(connections, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(OUT)


if __name__ == "__main__":
    main()
