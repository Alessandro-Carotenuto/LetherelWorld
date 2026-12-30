"""Build the editable fifth Garisid study from the local fourth revision."""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAPS = ROOT / "output/battlemaps"
BASE = "garisid-caverna-ghiacciata-sala-del-bivacco"
LIB = "media/tavolo/mappe/battlemaps/asset-propri"
RNG = random.Random(514)


def asset(folder, name, variant=0):
    return f"{LIB}/{folder}/{name}-varianti-2x2.png#{variant}"


def points(path, spacing):
    result = []
    for (x1, y1), (x2, y2) in zip(path, path[1:]):
        count = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1) / spacing))
        result.extend({"x": round(x1 + (x2 - x1) * i / count, 3),
                       "y": round(y1 + (y2 - y1) * i / count, 3)} for i in range(count))
    result.append({"x": path[-1][0], "y": path[-1][1]})
    return result


def stroke(material, path, radius, hardness, roughness, opacity, seed):
    return dict(asset=material, points=points(path, radius * .22), radius=radius,
                hardness=hardness, roughness=roughness, opacity=opacity, seed=seed)


def pose(x, y, angle, scale, image, layer="upper"):
    ax, ay = round(x - .5), round(y - .5)
    angle %= 360
    return dict(x=ax, y=ay, width=1, height=1, layer=layer, asset=image, scale=scale,
                turn=int(angle // 90), angle=round(angle % 90, 2),
                offsetX=round(x - ax - .5, 3), offsetY=round(y - ay - .5, 3))


def wall_cells(path):
    cells = set()
    for (x, y), (end_x, end_y) in zip(path, path[1:]):
        dx, dy = abs(end_x - x), abs(end_y - y)
        sx, sy = (1 if end_x > x else -1), (1 if end_y > y else -1)
        ix = iy = 0
        cells.add((x, y))
        while ix < dx or iy < dy:
            if ix < dx and (iy >= dy or (ix + .5) / max(1, dx) < (iy + .5) / max(1, dy)):
                x += sx
                ix += 1
            else:
                y += sy
                iy += 1
            cells.add((x, y))
    return cells


def main():
    project = json.loads((MAPS / f"{BASE}-v4.json").read_text(encoding="utf-8"))
    project["depth"] = dict(enabled=True, direction=55, length=28, strength=43, ambient=38, occlusion=True)
    project["grid"].update(color="#494d51", opacity=26, width=1)
    objects = project["objects"]
    rock = "roccia-viva-fratturata"
    for obj in objects:
        if obj["layer"] == "ground" and "ghiaione-" in obj["asset"]:
            obj["asset"] = asset("terreni", rock, RNG.randrange(4))
    gravel = asset("terreni", "ghiaione", 0)
    frost = asset("terreni", "ghiaccio-e-brina", 1)
    project["terrainStrokes"] = [
        stroke(gravel, [(4.6, 13.2), (5.5, 13.7), (6.6, 13.6), (7.5, 13.4)], 1.12, 43, 78, 100, 21),
        stroke(gravel, [(5.0, 12.8), (6.1, 12.5), (7.0, 12.9)], .8, 38, 85, 95, 31),
        stroke(gravel, [(7.6, 13.2), (8.3, 12.8), (8.7, 12.2)], .42, 48, 90, 70, 47),
        stroke(gravel, [(4.4, 14.2), (5.1, 14.7), (6.0, 14.8)], .48, 46, 88, 65, 53),
        stroke(frost, [(10.1, 7.8), (9.5, 8.6), (9.7, 9.7), (9.6, 10.5)], .34, 48, 80, 42, 72),
        stroke(frost, [(21.5, 8.5), (22.0, 9.3), (21.5, 10.3)], .38, 48, 80, 36, 82),
    ]
    paths = [
        [(3, 4), (5, 3), (8, 3), (10, 0)],
        [(15, 0), (16, 2), (19, 3), (21, 4), (23, 6), (24, 7), (23, 11),
         (21, 12), (20, 14), (17, 16), (14, 16), (10, 17), (8, 16), (7, 18)],
        [(2, 17), (1, 14), (1, 10), (1, 6), (3, 4)],
    ]
    walls = set().union(*(wall_cells(path) for path in paths))
    occupied = {(o["x"], o["y"]): o for o in objects if o["layer"] == "middle"}
    for x, y in sorted(walls):
        current = occupied.get((x, y))
        if current and "rocce-compatte" not in current["asset"]:
            continue
        if not current:
            name = "rocce-compatte-gelate" if x >= 15 or y <= 3 else "rocce-compatte"
            current = dict(x=x, y=y, width=1, height=1, layer="middle", turn=0, scale=100,
                           asset=asset("elementi", name, RNG.randrange(4)))
            objects.append(current)
        current.update(wall=True, scale=100)
    project["joins"]["linear"] = True
    crystal = lambda n: asset("elementi", "cristalli-di-ghiaccio", n)
    objects[:] = [o for o in objects if "cristalli-di-ghiaccio" not in o["asset"]]
    clusters = [(19.5, 5.6, 7), (17.2, 13.5, 6), (12.5, 4.5, 3),
                (10.5, 6.5, 3), (11.5, 11.5, 2), (8.5, 9.5, 2)]
    for cx, cy, count in clusters:
        objects.append(pose(cx, cy, RNG.randrange(360), 112 if count >= 6 else 82, crystal(RNG.randrange(4))))
        for i in range(count - 1):
            angle = i * 2.39996 + RNG.uniform(-.25, .25)
            distance = .38 + .13 * i
            objects.append(pose(cx + math.cos(angle) * distance, cy + math.sin(angle) * distance,
                                RNG.randrange(360), RNG.randrange(38, 75), crystal(RNG.randrange(4))))
    for i, obj in enumerate(objects):
        if obj["layer"] == "middle" and not obj.get("wall") and 2 < obj["x"] < 23 and 2 < obj["y"] < 17:
            new = pose(obj["x"] + .5 + RNG.uniform(-.13, .13),
                       obj["y"] + .5 + RNG.uniform(-.13, .13),
                       obj["turn"] * 90 + RNG.uniform(-12, 12), obj.get("scale", 100), obj["asset"], obj["layer"])
            objects[i] = new
    project["details"] = [d for d in project["details"] if d["kind"] != "track"]
    route = [(7.05, 13.1), (8.2, 12.65), (9.1, 11.9), (9.8, 10.9), (10.6, 9.75)]
    path = points(route, .10)
    distance, step = 0, 0
    for a, b in zip(path, path[1:]):
        dx, dy = b["x"] - a["x"], b["y"] - a["y"]
        distance += math.hypot(dx, dy)
        if distance < .43:
            continue
        distance -= .43
        angle = math.degrees(math.atan2(dy, dx)) + 90
        side = 1 if step % 2 else -1
        rad = math.radians(angle)
        wear = min(1, step / 11)
        project["details"].append(dict(kind="track", x=round(b["x"] + math.cos(rad) * side * .10, 2),
            y=round(b["y"] + math.sin(rad) * side * .10, 2), size=round(RNG.uniform(.40, .46), 2),
            angle=round(angle + RNG.uniform(-4, 4)) % 360, step=step % 2 + (2 if wear > .55 else 0),
            opacity=round(1 - .55 * wear, 2)))
        step += 1
    out = MAPS / f"{BASE}-v5.json"
    out.write_text(json.dumps(project, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{out}: {len(objects)} asset, {step} passi")


if __name__ == "__main__":
    main()
