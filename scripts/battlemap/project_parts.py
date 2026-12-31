"""Shared primitives for editable Battlemap Editor projects."""
import math
import random

LIB = "media/tavolo/mappe/battlemaps/asset-propri"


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


def trail(route, width, wobble=.09):
    """Outline a path of roughly constant width around a polyline."""
    left, right = [], []
    for i, (x, y) in enumerate(route):
        ax, ay = route[max(0, i - 1)]
        bx, by = route[min(len(route) - 1, i + 1)]
        length = math.hypot(bx - ax, by - ay)
        nx, ny = -(by - ay) / length, (bx - ax) / length
        w = width / 2 + wobble * math.sin(2.3 * x + 1.7 * y)
        left.append((round(x + nx * w, 3), round(y + ny * w, 3)))
        right.append((round(x - nx * w, 3), round(y - ny * w, 3)))
    return left + right[::-1]


def blob(x, y, rx, ry, seed, count=14):
    rng = random.Random(seed)
    result = []
    for i in range(count):
        a, r = i / count * math.tau, rng.uniform(.82, 1.14)
        result.append((round(x + math.cos(a) * rx * r, 3), round(y + math.sin(a) * ry * r, 3)))
    return result
