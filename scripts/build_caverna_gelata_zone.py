"""Build the next two Caverna Gelata zones on the entrance map's tile lattice."""
import json
import math
import random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage

import build_caverna_gelata_ingresso as entrance
from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output/battlemaps"
SOURCE_CROP = (1250, 2680, 2600, 4280)
TILE = entrance.PIXELS_PER_TILE
FIRST_ORIGIN = (1370, 3270)
# Offsets and sizes are in tiles on the entrance map's lattice.
ZONES = {
    "nord": dict(offset=(8, -5), size=(9, 10), seed=(727, 13)),
    "est": dict(offset=(11, 6), size=(8, 7), seed=(879, 589)),
}
PASSAGES = [(622, 214), (729, 518), (800, 144), (559, -90), (835, 440)]


def source_data():
    rgb = np.asarray(Image.open(entrance.SOURCE).convert("RGB").crop(SOURCE_CROP)).astype(float)
    white = np.linalg.norm(rgb - (235, 227, 211), axis=2)
    gray = np.linalg.norm(rgb - (188, 176, 160), axis=2)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    floor = cv2.morphologyEx((np.minimum(white, gray) < 7).astype("uint8"), cv2.MORPH_CLOSE, kernel)
    gray = cv2.morphologyEx((gray < 7).astype("uint8"), cv2.MORPH_CLOSE, kernel)
    return floor, gray, ndimage.distance_transform_edt(floor)


def outlines(mask, minimum=150):
    contours, _ = cv2.findContours(mask.astype("uint8"), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    return sorted((c for c in contours if cv2.contourArea(c) >= minimum),
                  key=cv2.contourArea, reverse=True)


def shared_edges(config, entrance_connections, parent_size=(14, 14)):
    dx, dy = config["offset"]
    width, height = config["size"]
    result = []
    for opening in entrance_connections["openings"]:
        edge, start, end = opening["edge"], opening["start"], opening["end"]
        if edge in ("north", "south"):
            y = 0 if edge == "north" else parent_size[1]
            if not 0 <= y - dy <= height:
                continue
            a, b = max(start, dx), min(end, dx + width)
            parent_points = [[a, y], [b, y]]
        else:
            x = 0 if edge == "west" else parent_size[0]
            if not 0 <= x - dx <= width:
                continue
            a, b = max(start, dy), min(end, dy + height)
            parent_points = [[x, a], [x, b]]
        if b <= a:
            continue
        result.append(dict(entranceEdge=edge, entrancePoints=parent_points,
                           zonePoints=[[round(x-dx, 3), round(y-dy, 3)] for x, y in parent_points]))
    return result


def build(name, config, data, parent, entrance_connections, coverage=None):
    floor, gray, distance = data
    rng = random.Random(1837 + (1 if name == "nord" else 2))
    ox = FIRST_ORIGIN[0] + config["offset"][0] * TILE
    oy = FIRST_ORIGIN[1] + config["offset"][1] * TILE
    width, height = config["size"]
    # Coordinates in the source crop. Keep fractional origins on the tile lattice.
    x0, y0 = ox - SOURCE_CROP[0], oy - SOURCE_CROP[1]
    x1, y1 = x0 + width * TILE, y0 + height * TILE
    xa, ya, xb, yb = map(math.ceil, (x0, y0, x1, y1))
    window = np.zeros(floor.shape, dtype="uint8")
    window[ya:yb, xa:xb] = 1
    labels, _ = ndimage.label(floor & window)
    sx, sy = config["seed"]
    label = labels[sy + 500, sx]
    assert label, f"Missing {name} chamber"
    room = labels == label
    contour = outlines(room)[0]

    def tile(x, y):
        return (round((float(x) - x0) / TILE, 3), round((float(y) - y0) / TILE, 3))

    def polygon(c, epsilon=2):
        points = []
        for (x, y), in cv2.approxPolyDP(c, epsilon, True):
            if x <= xa + 1: x = x0 - 6
            if x >= xb - 2: x = x1 + 6
            if y <= ya + 1: y = y0 - 6
            if y >= yb - 2: y = y1 + 6
            points.append(tile(x, y))
        return points

    p = dict(format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=width, height=height),
             grid=dict(position=1, color="#454e56", opacity=22, width=1, style="solid"),
             joins=dict(terrain="rock", linear=False, continuous=True), shadows=30,
             depth=dict(enabled=True, direction=55, length=20, strength=30, ambient=24, occlusion=True),
             visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True), exportSettings=None,
             objects=[], terrainStrokes=[], details=[], lights=[])
    dx, dy = config["offset"]
    coverage = coverage or [(0, 0, 14, 14)]
    parent_ground = {(o["x"], o["y"]): o for o in parent["objects"] if o["layer"] == "ground"}
    for y in range(height):
        for x in range(width):
            prior = parent_ground.get((x + dx, y + dy))
            p["objects"].append({**prior, "x": x, "y": y} if prior else
                                dict(x=x, y=y, width=1, height=1, layer="ground", turn=0,
                                     asset=asset("terreni", "cenere-e-fuliggine", rng.randrange(4))))
    rock = asset("terreni", "roccia-viva-fratturata", 0)
    ice = asset("terreni", "ghiaccio-e-brina", 1)
    p["terrainStrokes"].append(area(rock, polygon(contour), 181, 100, 25, 82))
    for i, c in enumerate(outlines((gray > 0) & room, 1600)):
        p["terrainStrokes"].append(area(ice, polygon(c, 3), 190 + i, 48, 25, 88))

    points = cv2.approxPolyDP(contour, 2, True)[:, 0, :].astype(float)
    if cv2.contourArea(points.astype("float32"), oriented=True) < 0:
        points = points[::-1]
    points = np.vstack([points, points[0]])
    lengths = np.linalg.norm(np.diff(points, axis=0), axis=1)
    cumulative = np.r_[0, np.cumsum(lengths)]

    def at(d):
        d %= cumulative[-1]
        i = min(len(lengths) - 1, int(np.searchsorted(cumulative, d, side="right") - 1))
        t = (d - cumulative[i]) / max(lengths[i], 1e-6)
        return points[i] * (1-t) + points[i+1] * t

    bases, ridges = [], []
    d = .2 * TILE
    while d < cumulative[-1]:
        point = at(d)
        tangent = at(d + 19) - at(d - 19)
        length = np.linalg.norm(tangent)
        x, y = point
        at_frame = x <= xa + 2 or x >= xb - 3 or y <= ya + 2 or y >= yb - 3
        clearance = min(math.hypot(x - cx, y - 500 - cy) for cx, cy in
                        PASSAGES + config.get("passages", [])) / TILE
        scale = min(1.0, max(.38, (clearance - .15) / 1.3))
        if length > 1 and not at_frame and distance[round(y), round(x)] <= 4.5:
            vx, vy = tangent / length
            x += vy * (12 + (1-scale) * 5)
            y -= vx * (12 + (1-scale) * 5)
            tx, ty = tile(x, y)
            parent_x, parent_y = tx + dx, ty + dy
            if not any(cx <= parent_x <= cx + cw and cy <= parent_y <= cy + ch
                       for cx, cy, cw, ch in coverage):
                angle = math.degrees(math.atan2(vy, vx))
                bases.append(placed(tx, ty, angle, max(25, round(rng.randrange(55, 72) * scale)),
                                    asset("elementi", "rocce-compatte-gelate", 0), "upper", 2, 1))
                ridges.append(placed(tx, ty, angle + rng.uniform(-6, 6), max(25, round(rng.randrange(42, 56) * scale)),
                                     asset("elementi", "pareti-glaciali", rng.randrange(4)), "upper", 4, 2))
        d += rng.uniform(.73, .93) * max(.68, scale) * TILE

    # Reuse the entrance project's wall placements in the overlapping area.
    for obj in parent["objects"]:
        if obj["layer"] != "upper":
            continue
        shifted = {**obj, "x": obj["x"] - dx, "y": obj["y"] - dy}
        cx = shifted["x"] + shifted["width"]/2 + shifted.get("offsetX", 0)
        cy = shifted["y"] + shifted["height"]/2 + shifted.get("offsetY", 0)
        if -1.5 < cx < width + 1.5 and -1.5 < cy < height + 1.5:
            (bases if "rocce-compatte-gelate" in obj["asset"] else ridges).append(shifted)
    p["objects"] += bases + ridges
    for mark in parent["details"]:
        shifted = {**mark, "x": round(mark["x"] - dx, 3), "y": round(mark["y"] - dy, 3)}
        if 0 <= shifted["x"] < width and 0 <= shifted["y"] < height:
            p["details"].append(shifted)

    def spans(values, edge, offset, origin):
        indexes = np.flatnonzero(values)
        groups = np.split(indexes, np.where(np.diff(indexes) > 1)[0] + 1)
        limit = width if edge in ("north", "south") else height
        return [dict(edge=edge, start=round(max(0, (offset + int(g[0]) - origin) / TILE), 3),
                     end=round(min(limit, (offset + int(g[-1]) + 1 - origin) / TILE), 3))
                for g in groups if len(g) > 5]

    openings = (spans(room[ya, xa:xb], "north", xa, x0)
                + spans(room[yb-1, xa:xb], "south", xa, x0)
                + spans(room[ya:yb, xa], "west", ya, y0)
                + spans(room[ya:yb, xb-1], "east", ya, y0))
    filename = f"caverna-gelata-zona-{name}"
    (OUT / f"{filename}.json").write_text(json.dumps(p, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return dict(project=f"{filename}.json", sourceOriginPixels=[ox, oy], pixelsPerTile=TILE,
                bounds=p["bounds"], entranceMapOffsetTiles=[-dx, -dy], openings=openings,
                sharedEntranceEdges=shared_edges(config, entrance_connections))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    parent = json.loads((OUT / "caverna-gelata-prima-stanza.json").read_text(encoding="utf-8"))
    connections = json.loads((OUT / "caverna-gelata-prima-stanza-connessioni.json").read_text(encoding="utf-8"))
    data = source_data()
    maps = {name: build(name, config, data, parent, connections) for name, config in ZONES.items()}
    manifest = dict(source=str(entrance.SOURCE.relative_to(ROOT)).replace("\\", "/"),
                    entranceProject="caverna-gelata-prima-stanza.json", zones=maps)
    (OUT / "caverna-gelata-zone-connessioni.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Zone nord ed est generate.")


if __name__ == "__main__":
    main()
