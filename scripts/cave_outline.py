"""Shared helpers for cave battlemap scripts: organic outlines, curves, dark tiles and the four-page PDF.

A cave is a list of capsules (x0, y0, x1, y1, radius) that melt into each other.
"""
import math

from build_garisid_v5 import asset
from build_guado_bosco import ROOT

WIDTH, HEIGHT = 22, 16  # tiles on four landscape A4 sheets


def smooth_curve(points, closed=False, steps=8):
    """Sample a Catmull-Rom spline through the points."""
    count, result = len(points), []
    for i in range(count if closed else count - 1):
        def at(k):
            return points[k % count] if closed else points[max(0, min(count - 1, k))]
        a, b, c, d = at(i - 1), at(i), at(i + 1), at(i + 2)
        for s in range(steps):
            t = s / steps
            result.append(tuple(round(.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t
                                            + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3), 3) for k in (0, 1)))
    if not closed:
        result.append(points[-1])
    return result


def walk(points, spacing, closed=False):
    """Yield evenly spaced x, y, tangent angle and outward (left-hand) normal."""
    route = points + points[:1] if closed else points
    carry = 0
    for (ax, ay), (bx, by) in zip(route, route[1:]):
        length = math.hypot(bx - ax, by - ay)
        if not length:
            continue
        ux, uy = (bx - ax) / length, (by - ay) / length
        while carry < length:
            yield ax + ux * carry, ay + uy * carry, math.degrees(math.atan2(uy, ux)), (uy, -ux)
            carry += spacing
        carry -= length


def make_abyss():
    """Derive a near-black tile sheet from the ash texture for pits and solid rock."""
    from PIL import Image
    source = ROOT / asset("terreni", "cenere-e-fuliggine").split("#")[0]
    target = ROOT / asset("terreni", "abisso").split("#")[0]
    if target.exists():
        return
    with Image.open(source) as image:
        red, green, blue = image.convert("RGB").split()
    Image.merge("RGB", (red.point(lambda v: v * .16), green.point(lambda v: v * .18),
                        blue.point(lambda v: v * .23 + 2))).save(target)


def field(shapes, x, y):
    """Smooth signed distance to the cave wall, negative inside."""
    total = 9.0
    for ax, ay, bx, by, radius in shapes:
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
        d = math.hypot(x - ax - dx * t, y - ay - dy * t) - radius
        h = max(0, .45 - abs(total - d)) / .45
        total = min(total, d) - h * h * .45 / 4
    return total + .10 * math.sin(2.3 * x + 1.1 * y) + .08 * math.sin(2.9 * y - 1.7 * x + 1) + .05 * math.sin(5.1 * x + 4.3 * y)


def contours(shapes, level, step=.25, margin=2):
    """Trace the closed outlines where the field equals level (marching squares)."""
    cols, rows = round((WIDTH + 2 * margin) / step), round((HEIGHT + 2 * margin) / step)
    grid = [[9.0 if i in (0, cols) or j in (0, rows) else field(shapes, i * step - margin, j * step - margin) - level
             for i in range(cols + 1)] for j in range(rows + 1)]

    def cross(a, b):
        (i, j), (k, m) = a, b
        t = grid[j][i] / (grid[j][i] - grid[m][k])
        return (i + (k - i) * t) * step - margin, (j + (m - j) * t) * step - margin
    links, spots = {}, {}
    for j in range(rows):
        for i in range(cols):
            ring = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            cuts = []
            for a, b in zip(ring, ring[1:] + ring[:1]):
                if (grid[a[1]][a[0]] < 0) != (grid[b[1]][b[0]] < 0):
                    edge = tuple(sorted((a, b)))
                    spots[edge] = cross(*edge)
                    cuts.append(edge)
            for a, b in zip(cuts[::2], cuts[1::2]):
                links.setdefault(a, []).append(b)
                links.setdefault(b, []).append(a)
    loops = []
    while links:
        start = edge = next(iter(links))
        loop = []
        while edge in links:
            loop.append(spots[edge])
            ahead = links.pop(edge)
            edge = next((e for e in ahead if e in links), start)
        if len(loop) > 6:
            loops.append(loop)
    return loops


def inside(point, loop):
    x, y = point
    return sum((a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]
               for a, b in zip(loop, loop[1:] + loop[:1])) % 2 == 1


def split_loops(shapes, level):
    """Separate cave outlines from the islands of solid rock they enclose."""
    loops = contours(shapes, level)
    islands = [loop for loop in loops if sum(inside(loop[0], other) for other in loops if other is not loop) % 2]
    return [loop for loop in loops if loop not in islands], islands


def carve(paint, shapes, shell, floor, dark, halo=.55):
    """Paint the floor out of solid rock, then put enclosed rock islands back.

    Use a small halo when the outside is left as bare paper.
    """
    for level, material, opacity, hardness in [(halo, shell, 90, 0), (0, floor, 100, 80)]:
        for loop in split_loops(shapes, level)[0]:
            paint(material, loop, opacity, hardness)
    for level, material, opacity, hardness in [(0, shell, 100, 80), (.32, dark, 100, 0)]:
        for loop in split_loops(shapes, level)[1]:
            paint(material, loop, opacity, hardness)


def rim(shapes, rng, spacing=.6):
    """Yield x, y and angle for wall rocks just outside every outline."""
    for loop in contours(shapes, 0):
        for x, y, angle, _ in walk(loop, spacing, True):
            gx = field(shapes, x + .05, y) - field(shapes, x - .05, y)
            gy = field(shapes, x, y + .05) - field(shapes, x, y - .05)
            length = math.hypot(gx, gy) or 1
            shift = .2 + rng.uniform(-.05, .08)
            px, py = x + gx / length * shift, y + gy / length * shift
            if -.7 < px < WIDTH + .7 and -.7 < py < HEIGHT + .7:
                yield px, py, angle


def write_pdf(png, pdf):
    """Split the map in four 11 x 8 inch tiles, each centred on a landscape A4 page."""
    from PIL import Image
    with Image.open(png) as source:
        image = source.convert("RGB")
    dpi = image.width // WIDTH
    if image.size != (WIDTH * dpi, HEIGHT * dpi):
        raise ValueError(f"Unexpected export size {image.size}")
    page_size = round(297 / 25.4 * dpi), round(210 / 25.4 * dpi)
    tile = 11 * dpi, 8 * dpi
    pages = []
    for row in range(2):
        for col in range(2):
            page = Image.new("RGB", page_size, "white")
            part = image.crop((col * tile[0], row * tile[1], (col + 1) * tile[0], (row + 1) * tile[1]))
            page.paste(part, ((page_size[0] - tile[0]) // 2, (page_size[1] - tile[1]) // 2))
            pages.append(page)
    pages[0].save(pdf, save_all=True, append_images=pages[1:], resolution=dpi, quality=94)
