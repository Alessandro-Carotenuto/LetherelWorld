"""Build all remaining source-aligned Caverna Gelata battlemap zones."""
import json
import math
import random
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi
from skimage.feature import peak_local_max
from skimage.segmentation import watershed

import build_caverna_gelata_zone_avanzate as previous
from build_garisid_v5 import asset
from build_garisid_v6 import area, placed

ROOT = Path(__file__).resolve().parents[1]
SOURCE = previous.common.entrance.SOURCE
OUT = previous.OUT / "caverna-gelata-completa"
ORIGIN = (1370, 3270)
TILE = 50.5
OLD = previous.PREVIOUS + [
    dict(name=f"zona-{name}", offset=c["offset"], size=c["size"]) for name, c in previous.NEXT.items()
]
OLD_SEEDS = [(1705, 3501), (1977, 3193), (2129, 3769), (2172, 3404), (1793, 2825)]


def floor_colors(rgb):
    a = rgb.astype("int16")
    white = np.max(np.abs(a - (235, 227, 211)), axis=2) < 5
    gray = np.max(np.abs(a - (188, 176, 160)), axis=2) < 5
    return white | gray, gray


def close(mask, size):
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (size, size))
    return cv2.morphologyEx(mask.astype("uint8"), cv2.MORPH_CLOSE, kernel)


def source_plan():
    original = Image.open(SOURCE).convert("RGB")
    rgb = np.asarray(original)[::2, ::2].copy()
    floor = close(floor_colors(rgb)[0], 3)
    labels, _ = ndi.label(floor)
    root = labels[OLD_SEEDS[0][1] // 2, OLD_SEEDS[0][0] // 2]
    assert root
    floor = (labels == root).astype("uint8")
    distance = cv2.distanceTransform(floor, cv2.DIST_L2, 5)
    peaks = peak_local_max(distance, min_distance=45, threshold_abs=12, labels=floor, exclude_border=False)
    markers = np.zeros(floor.shape, dtype="int32")
    for i, (y, x) in enumerate(peaks, 1):
        markers[y, x] = i
    regions = watershed(-distance, markers, mask=floor).astype("int32")
    count = len(peaks)
    edges = {}
    portals = []
    for a, b, da, db, axis in [
        (regions[:, :-1], regions[:, 1:], distance[:, :-1], distance[:, 1:], 0),
        (regions[:-1, :], regions[1:, :], distance[:-1, :], distance[1:, :], 1),
    ]:
        sel = (a != b) & (a > 0) & (b > 0)
        ys, xs = np.where(sel)
        lo, hi = np.minimum(a[sel], b[sel]), np.maximum(a[sel], b[sel])
        saddle = np.minimum(da[sel], db[sel])
        keys = lo * (count + 1) + hi
        order = np.argsort(saddle)[::-1]
        _, first = np.unique(keys[order], return_index=True)
        for j in order[first]:
            i, k = int(lo[j]), int(hi[j])
            value = float(saddle[j])
            edges[(i, k)] = max(edges.get((i, k), 0), value)
            portals.append((int(xs[j]) * 2, int(ys[j]) * 2, value * 2))
    parent = list(range(count + 1))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def merge(i, j):
        i, j = find(i), find(j)
        if i != j:
            parent[max(i, j)] = min(i, j)

    peakd = [0] + [float(distance[y, x]) for y, x in peaks]
    sizes = np.bincount(regions.ravel(), minlength=count + 1)
    for (i, j), saddle in sorted(edges.items(), key=lambda e: e[1] / min(peakd[e[0][0]], peakd[e[0][1]]), reverse=True):
        if saddle / min(peakd[i], peakd[j]) >= .72:
            merge(i, j)
    for _ in range(3):
        totals = {}
        for i in range(1, count + 1):
            totals[find(i)] = totals.get(find(i), 0) + sizes[i]
        for i, size in sorted(totals.items(), key=lambda v: v[1]):
            if size >= 7 * (TILE / 2) ** 2:
                continue
            choices = [(s, find(v) if find(u) == find(i) else find(u)) for (u, v), s in edges.items()
                       if find(u) != find(v) and find(i) in (find(u), find(v))]
            if choices:
                merge(i, max(choices)[1])
    groups = {}
    for i in range(1, count + 1):
        groups.setdefault(find(i), []).append(i)
    groupmap = np.array([find(i) for i in range(count + 1)], dtype="int32")[regions]
    boxes = ndi.find_objects(groupmap)
    covered = np.zeros(floor.shape, dtype=bool)

    def pixel_rect(rect):
        x, y, w, h = rect
        return tuple(map(math.ceil, ((ORIGIN[0]+x*TILE)/2, (ORIGIN[1]+y*TILE)/2,
                                     (ORIGIN[0]+(x+w)*TILE)/2, (ORIGIN[1]+(y+h)*TILE)/2)))

    for spec, seed in zip(OLD, OLD_SEEDS):
        xa, ya, xb, yb = pixel_rect((*spec["offset"], *spec["size"]))
        local, _ = ndi.label(floor[ya:yb, xa:xb])
        k = local[round(seed[1]/2)-ya, round(seed[0]/2)-xa]
        assert k, spec["name"]
        covered[ya:yb, xa:xb] |= local == k

    def rect_for(i):
        y, x = boxes[i-1]
        x0 = max(math.ceil(-ORIGIN[0]/TILE), math.floor((x.start*2-ORIGIN[0])/TILE)-1)
        y0 = max(math.ceil(-ORIGIN[1]/TILE), math.floor((y.start*2-ORIGIN[1])/TILE)-1)
        x1 = min(math.floor((original.width-ORIGIN[0])/TILE), math.ceil((x.stop*2-ORIGIN[0])/TILE)+1)
        y1 = min(math.floor((original.height-ORIGIN[1])/TILE), math.ceil((y.stop*2-ORIGIN[1])/TILE)+1)
        return x0, y0, x1-x0, y1-y0

    def cover(rect):
        xa, ya, xb, yb = pixel_rect(rect)
        covered[ya:yb, xa:xb] |= floor[ya:yb, xa:xb] > 0

    planned = []
    tile_area = (TILE/2) ** 2
    for _ in range(100):
        remain = np.bincount(groupmap[(~covered) & (floor > 0)], minlength=count+1)
        candidates = [i for i in groups if remain[i] > tile_area*2.5]
        if not candidates:
            break
        near = cv2.distanceTransform((~covered).astype("uint8"), cv2.DIST_L2, 3) < 50
        near_ids = set(np.unique(groupmap[near])) - {0}
        i = max(candidates, key=lambda k: (k in near_ids, remain[k]))
        rect = rect_for(i)
        planned.append([i, rect])
        cover(rect)

    for _ in range(150):
        remain = np.bincount(groupmap[(~covered) & (floor > 0)], minlength=count+1)
        if remain[1:].max(initial=0) < 2:
            break
        i = int(np.argmax(remain[1:]) + 1)
        ys, xs = np.where((groupmap == i) & ~covered)
        need = (math.floor((xs.min()*2-ORIGIN[0])/TILE), math.floor((ys.min()*2-ORIGIN[1])/TILE),
                math.ceil(((xs.max()+1)*2-ORIGIN[0])/TILE), math.ceil(((ys.max()+1)*2-ORIGIN[1])/TILE))

        def expand(rect):
            x, y, w, h = rect
            x0, y0, x1, y1 = min(x,need[0]), min(y,need[1]), max(x+w,need[2]), max(y+h,need[3])
            return x0, y0, x1-x0, y1-y0

        choices = [(r[2]*r[3]-old[2]*old[3], j, r)
                   for j, (_, old) in enumerate(planned) for r in [expand(old)] if r[2] <= 18 and r[3] <= 18]
        extra, j, rect = min(choices)
        if extra > 18:
            rect = rect_for(i)
            planned.append([i, rect])
        else:
            planned[j][1] = rect
        cover(rect)
    remaining = int(((floor > 0) & ~covered).sum())
    print(f"{len(planned)} zone da creare, residuo {remaining} pixel a metà scala", flush=True)
    return original, planned, portals, groupmap, groups


class Library:
    """Keep shared tiles and wall placements identical across overlapping maps."""
    def __init__(self):
        self.ground = {}
        self.walls = {}
        self.maps = []

    def add(self, project, offset, size, path, openings):
        dx, dy = offset
        for obj in project["objects"]:
            shifted = {**obj, "x": obj["x"] + dx, "y": obj["y"] + dy}
            if obj["layer"] == "ground":
                self.ground.setdefault((shifted["x"], shifted["y"]), shifted)
            else:
                self.walls.setdefault(json.dumps(shifted, sort_keys=True), shifted)
        self.maps.append(dict(offset=offset, size=size, path=path, openings=openings))

    def contains(self, x, y):
        return any(dx <= x <= dx+w and dy <= y <= dy+h
                   for m in self.maps for (dx, dy), (w, h) in [(m["offset"], m["size"])])


def load_previous():
    lib = Library()
    first = previous.read("caverna-gelata-prima-stanza-connessioni.json")
    old = previous.read("caverna-gelata-zone-connessioni.json")["zones"]
    advanced = previous.read("caverna-gelata-zone-avanzate-connessioni.json")["zones"]
    for spec in OLD:
        name = spec["name"]
        if name == "prima-stanza":
            openings = first["openings"]
        else:
            key = name.removeprefix("zona-")
            openings = (old.get(key) or advanced[key])["openings"]
        path = f"../caverna-gelata-{name}.json"
        project = json.loads((previous.OUT / Path(path).name).read_text(encoding="utf-8"))
        lib.add(project, spec["offset"], spec["size"], path, openings)
    return lib


def contours(mask, minimum=150):
    cs, hierarchy = cv2.findContours(mask.astype("uint8"), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    if hierarchy is None:
        return [], []
    outer, holes = [], []
    for c, h in zip(cs, hierarchy[0]):
        if cv2.contourArea(c) >= minimum:
            (outer if h[3] < 0 else holes).append(c)
    return outer, holes


def edge_spans(mask, ox, oy, ix, iy, width, height):
    def spans(values, edge, start, origin, limit):
        indexes = np.flatnonzero(values)
        if not len(indexes):
            return []
        groups = np.split(indexes, np.where(np.diff(indexes) > 1)[0] + 1)
        return [dict(edge=edge, start=round(max(0, (start+int(g[0])-origin)/TILE), 3),
                     end=round(min(limit, (start+int(g[-1])+1-origin)/TILE), 3))
                for g in groups if len(g) > 5]
    return (spans(mask[0], "north", ix, ox, width)
            + spans(mask[-1], "south", ix, ox, width)
            + spans(mask[:, 0], "west", iy, oy, height)
            + spans(mask[:, -1], "east", iy, oy, height))


def make_zone(number, rect, original, portals, lib):
    gx, gy, width, height = rect
    ox, oy = ORIGIN[0]+gx*TILE, ORIGIN[1]+gy*TILE
    ix, iy, right, bottom = map(int, (math.floor(ox), math.floor(oy),
                                      math.ceil(ox+width*TILE), math.ceil(oy+height*TILE)))
    pad = 24
    px, py = max(0, ix-pad), max(0, iy-pad)
    context = original.crop((px, py, min(original.width, right+pad), min(original.height, bottom+pad)))
    raw_floor, raw_gray = floor_colors(np.asarray(context))
    full_floor = close(raw_floor, 7)
    # The ink of the staircase separates the two floor colors in the source.
    # Restore its walkable footprint before deriving walls and terrain.
    stair_outline = [(2470,3173),(2475,3168),(2498,3160),(2525,3166),(2536,3176),
                     (2536,3193),(2528,3208),(2516,3229),(2498,3213),(2471,3219)]
    cv2.fillPoly(full_floor, [np.array([(x-px,y-py) for x,y in stair_outline], dtype=np.int32)], 1)
    full_gray = close(raw_gray, 7)
    distance = cv2.distanceTransform(full_floor, cv2.DIST_L2, 5)
    sx, sy = ix-px, iy-py
    h, w = bottom-iy, right-ix
    mask = full_floor[sy:sy+h, sx:sx+w]
    gray = full_gray[sy:sy+h, sx:sx+w] & mask
    dist = distance[sy:sy+h, sx:sx+w]

    def tile(x, y):
        return (round((ix+float(x)-ox)/TILE, 3), round((iy+float(y)-oy)/TILE, 3))

    def polygon(c, epsilon=2):
        points = []
        for (x, y), in cv2.approxPolyDP(c, epsilon, True):
            if x <= 1: x = -6
            if x >= w-2: x = w+6
            if y <= 1: y = -6
            if y >= h-2: y = h+6
            points.append(tile(x, y))
        return points

    p = dict(format="letherel-battlemap", version=1, bounds=dict(x=0, y=0, width=width, height=height),
             grid=dict(position=1, color="#454e56", opacity=22, width=1, style="solid"),
             joins=dict(terrain="rock", linear=False, continuous=True), shadows=30,
             depth=dict(enabled=True, direction=55, length=20, strength=30, ambient=24, occlusion=True),
             visibility=dict(ground=True, middle=True, upper=True, icon=True, grid=True), exportSettings=None,
             objects=[], terrainStrokes=[], details=[], lights=[])
    rng = random.Random(8000+number)
    for y in range(height):
        for x in range(width):
            prior = lib.ground.get((gx+x, gy+y))
            p["objects"].append({**prior, "x": x, "y": y} if prior else
                                dict(x=x, y=y, width=1, height=1, layer="ground", turn=0,
                                     asset=asset("terreni", "cenere-e-fuliggine", rng.randrange(4))))
    rock = asset("terreni", "roccia-viva-fratturata", 0)
    ice = asset("terreni", "ghiaccio-e-brina", 1)
    outer, holes = contours(mask)
    for c in outer:
        p["terrainStrokes"].append(area(rock, polygon(c), 181, 100, 25, 82))
    for i, c in enumerate(contours(gray, 1600)[0]):
        p["terrainStrokes"].append(area(ice, polygon(c, 3), 190+i, 48, 25, 88))
    for c in holes:
        p["terrainStrokes"].append(area(None, polygon(c), 181, 100, 85, 10))

    nearby = [(x-ix, y-iy) for x, y, _ in portals
              if ix-120 < x < right+120 and iy-120 < y < bottom+120]
    bases, ridges = [], []
    for hole, curves in [(False, outer), (True, holes)]:
        for c in curves:
            pts = cv2.approxPolyDP(c, 2, True)[:, 0, :].astype(float)
            if (cv2.contourArea(pts.astype("float32"), oriented=True) > 0) == hole:
                pts = pts[::-1]
            pts = np.vstack([pts, pts[0]])
            lengths = np.linalg.norm(np.diff(pts, axis=0), axis=1)
            cumulative = np.r_[0, np.cumsum(lengths)]
            total = cumulative[-1]
            if total < TILE:
                continue

            def at(d):
                d %= total
                j = min(len(lengths)-1, int(np.searchsorted(cumulative, d, side="right")-1))
                t = (d-cumulative[j])/max(lengths[j], 1e-6)
                return pts[j]*(1-t)+pts[j+1]*t

            d = .2*TILE
            while d < total:
                x, y = at(d)
                tangent = at(d+19)-at(d-19)
                length = np.linalg.norm(tangent)
                frame = x <= 2 or x >= w-3 or y <= 2 or y >= h-3
                clearance = min((math.hypot(x-a, y-b) for a,b in nearby), default=1000)/TILE
                scale = min(1.0, max(.38, (clearance-.15)/1.3))
                if length > 1 and not frame and dist[round(y), round(x)] <= 4.5:
                    vx, vy = tangent/length
                    x += vy*(12+(1-scale)*5); y -= vx*(12+(1-scale)*5)
                    tx, ty = tile(x, y)
                    if not lib.contains(gx+tx, gy+ty):
                        angle = math.degrees(math.atan2(vy, vx))
                        bases.append(placed(tx, ty, angle, max(25, round(rng.randrange(55,72)*scale)),
                                            asset("elementi", "rocce-compatte-gelate", 0), "upper", 2, 1))
                        ridges.append(placed(tx, ty, angle+rng.uniform(-6,6), max(25, round(rng.randrange(42,56)*scale)),
                                             asset("elementi", "pareti-glaciali", rng.randrange(4)), "upper", 4, 2))
                d += rng.uniform(.73,.93)*max(.68,scale)*TILE

    for obj in lib.walls.values():
        if "scale-glaciali" in obj["asset"]:
            continue
        shifted = {**obj, "x": obj["x"]-gx, "y": obj["y"]-gy}
        cx = shifted["x"]+shifted["width"]/2+shifted.get("offsetX",0)
        cy = shifted["y"]+shifted["height"]/2+shifted.get("offsetY",0)
        if -1.5 < cx < width+1.5 and -1.5 < cy < height+1.5:
            (bases if "rocce-compatte-gelate" in obj["asset"] else ridges).append(shifted)
    p["objects"] += bases+ridges
    stair_x, stair_y = (2502-ox)/TILE, (3194-oy)/TILE
    if -.7 < stair_x < width+.7 and -.7 < stair_y < height+.7:
        p["objects"].append(placed(stair_x, stair_y, 0, 70, asset("elementi", "scale-glaciali", 0), "middle", 2, 2))

    stem = f"zona-{number:02}"
    project = f"{stem}.json"
    (OUT/project).write_text(json.dumps(p, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    openings = edge_spans(mask, ox, oy, ix, iy, width, height)
    links = []
    for m in lib.maps:
        rel = dict(offset=(gx-m["offset"][0], gy-m["offset"][1]), size=(width,height))
        edges = previous.common.shared_edges(rel, dict(openings=m["openings"]), m["size"])
        if edges:
            links.append(dict(project=m["path"], edges=[
                dict(parentEdge=e["entranceEdge"], parentPoints=e["entrancePoints"], zonePoints=e["zonePoints"])
                for e in edges]))
    lib.add(p, (gx,gy), (width,height), project, openings)

    # Show the exact source crop used for the playable footprint.
    ref = original.crop((ix, iy, right, bottom)).convert("RGBA")
    tint = Image.new("RGBA", ref.size, (25,145,225,0))
    tint.putalpha(Image.fromarray((mask*76).astype("uint8")))
    ref = Image.alpha_composite(ref, tint).convert("RGB")
    header = Image.new("RGB", (max(ref.width, 420), ref.height+46), "#202936")
    header.paste(ref, (0,46))
    draw = ImageDraw.Draw(header)
    try:
        font = ImageFont.truetype("arial.ttf", 17)
    except OSError:
        font = ImageFont.load_default()
    draw.text((10,5), f"Zona {number:02} · fonte ({ix}, {iy})", font=font, fill="white")
    draw.text((10,25), "Azzurro = pavimento usato", font=font, fill="#a9dfff")
    reference = f"fonti/{stem}.png"
    header.save(OUT/reference)
    return dict(id=number, project=project, png=f"{stem}.png", sourceReference=reference,
                sourceOriginPixels=[ox,oy], offsetFromEntranceTiles=[gx,gy],
                bounds=p["bounds"], openings=openings, sharedEdges=links)


def main():
    (OUT/"fonti").mkdir(parents=True, exist_ok=True)
    original, planned, portals, _, _ = source_plan()
    lib = load_previous()
    zones = []
    for number, (group, rect) in enumerate(planned, 6):
        zones.append(make_zone(number, rect, original, portals, lib))
        print(f"Zona {number:02} pronta · {rect[2]}×{rect[3]} tile", flush=True)
    manifest = dict(source=str(SOURCE.relative_to(ROOT)).replace("\\","/"), sourceOriginPixels=ORIGIN,
                    pixelsPerTile=TILE, entranceProject="../caverna-gelata-prima-stanza.json", zones=zones)
    (OUT/"manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")


if __name__ == "__main__":
    main()
