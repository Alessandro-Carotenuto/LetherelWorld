"""Index the placeable images in Letherel's local battlemap library."""

import json
from pathlib import Path
import re
import struct
from urllib.parse import quote


ROOT = Path(__file__).resolve().parents[1]
LIBRARY = Path("media/tavolo/mappe/battlemaps")
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif"}
SOURCES = {
    "asset-propri": ("LetherelWorld", None),
    "dustdfg-rocks": ("dustdfg · Rocks", "README.md"),
    "gogots-forest": ("Gogots’ Maps · Forest", "../README.md"),
    "gogots-forest-add": ("Gogots’ Maps · Forest Add", "../README.md"),
    "gogots-rock": ("Gogots’ Maps · Rocks", "../README.md"),
    "kalponic-locale": ("Kalponic", "README.md"),
    "kenney-scribble-dungeons": ("Kenney · Scribble Dungeons", "README.md"),
    "ludicarts-cave": ("LudicArts · Cave", "ATTRIBUTI.md"),
    "ludicarts-desert": ("LudicArts · Desert", "ATTRIBUTI.md"),
    "radiacor-locale": ("Radiacor · Swamp", "README.md"),
}

TERRAIN = "Terreni e pavimenti"
EDGES = "Raccordi e sentieri"
BUILDINGS = "Muri e strutture"
FURNITURE = "Arredi e contenitori"
PLANTS = "Alberi e vegetazione"
ROCKS = "Rocce e minerali"
WATER = "Acqua e ghiaccio"
MAGIC = "Magia e rovine"
TOOLS = "Oggetti e attrezzi"
LIGHT = "Luci e focolari"
OTHER = "Altri asset"

# Match specific motifs before general words such as "pietra" and "rock".
MOTIFS = [
    (MAGIC, r"altari|ritual|magici|arcani|dimensionali|maledetti|rune|sigilli|sarcofagi"),
    (LIGHT, r"light|focolar|camini|candelabr|campfire|luminosi"),
    (WATER, r"water|puddle|ghiacci|acquatic|palud|pozze|ninfee|coralli|lavatoi|fontane|ruscello|pozzi"),
    (BUILDINGS, r"wall|door|trapdoor|stairs|mura|murett|paret|pilastr|acquedott|archi|pont|scale|grate|cancelli|recinzion|staccionat|torri|botole|porte|tudor|panels|brick wall"),
    (FURNITURE, r"barrel|chest|crate|chair|table|\bbed|coffin|armadi|arred|anfore|botti|casse|ceste|letti|librerie|paraventi|scrigni|scrivanie|sedie|specchi|tappeti|tavoli|vasche"),
    (PLANTS, r"alberi|aiuole|agavi|bambu|cactus|cannet|ceppi|cespug|erba|felci|fior|funghi|piante|radici|tronchi|viti|tree|trunk|stump|bush|berry|bramble|flower|grass|leaf|moss|mushroom|plant|root"),
    (ROCKS, r"rock|rocc|lapid|mineral|stalagmit|cristall|cliff|massi"),
    (TOOLS, r"attrezz|alchim|carri|cart|forni|incudini|leggii|mappamondi|ossa|nidi|orologi|piastre|ragnatele|sacchi|stoviglie|telai|tende|uova|grate"),
    (EDGES, r"\bpath|raccord|sentier|drain"),
    (TERRAIN, r"tile|wood|planks|ground|cobblestone|mosaic"),
]

# These packs label images by number. Identify them from the sheet artwork.
DESERT_OBJECTS = [
    ("Teschio", TOOLS), ("Detriti di roccia", ROCKS), ("Rocce", ROCKS), ("Rocce", ROCKS),
    ("Cespuglio basso", PLANTS), ("Cespuglio basso", PLANTS), ("Casse", FURNITURE), ("Cartello", TOOLS),
    ("Ramo secco", PLANTS), ("Agave", PLANTS), ("Agave", PLANTS), ("Agave", PLANTS),
    ("Cactus fiorito", PLANTS), ("Cactus fiorito", PLANTS), ("Cactus colonnare", PLANTS),
    ("Cactus colonnare", PLANTS), ("Albero secco", PLANTS), ("Albero secco", PLANTS),
    ("Conifera secca", PLANTS), ("Tronco secco", PLANTS),
]
CAVE_OBJECTS = [
    ("Ciuffi d’erba", PLANTS), ("Ciuffi d’erba", PLANTS), ("Agave", PLANTS),
    ("Ciuffi d’erba", PLANTS), ("Funghi", PLANTS), ("Fiore", PLANTS),
    ("Rocce", ROCKS), ("Funghi", PLANTS), ("Masso", ROCKS), ("Rocce", ROCKS),
    ("Foglie", PLANTS), ("Foglie", PLANTS), ("Felce", PLANTS), ("Funghi", PLANTS),
    ("Cassa", FURNITURE),
]
CAVE_TILES = {
    **dict.fromkeys((14, 15, 16, 43, 44), "Parete rocciosa"),
    **dict.fromkeys((24, 32, 33, 37), "Pavimento di grotta"),
    **dict.fromkeys((25, 27, 38), "Bordo inferiore su roccia"),
    **dict.fromkeys((26, 28, 54, 55), "Bordo inferiore smussato"),
}
LARGE_OWN = {
    "acquedotti": (3, 2), "alberi": (2, 2), "archi-in-pietra": (2, 1),
    "carri-abbandonati": (2, 2), "fontane-monumentali": (2, 2), "mura-integre": (2, 2),
    "muretti-diroccati": (2, 2), "ponti-sospesi-in-corda": (3, 1), "ponticelli": (2, 1),
    "tavoli-imbanditi": (2, 2), "tende-da-campo": (2, 2), "torri-di-guardia": (2, 2),
    "tronchi-caduti": (2, 1), "voragini": (2, 2), "rocce-compatte": (2, 2), "rocce-compatte-gelate": (2, 2),
    "pareti-glaciali": (4, 2), "lastroni-glaciali": (2, 2),
    "tende-aperte": (2, 2),
    "tronchi-abbattuti": (3, 1),
    "tela-gigante": (12, 12),
    "tela-fitta": (11, 8),
}
GOGOTS_VARIANT = re.compile(r"[- _]\d+$")
NATURAL_NUMBER = re.compile(r"(\d+)")
OWN_VARIANTS = {
    "rocce-compatte-varianti-2x2": ("Strato", "Angolo", "Cumulo", "Dorsale"),
    "rocce-compatte-gelate-varianti-2x2": ("Strato", "Cumulo", "Angolo", "Arco"),
    "dettagli-suolo-varianti-2x2": ("Brina", "Ghiaia", "Crepe", "Impronte"),
    "impronte-stivale-varianti-2x2": ("Sinistra", "Destra", "Sinistra usurata", "Destra usurata"),
    "pareti-glaciali-varianti-2x2": ("Dorsale", "Arco", "Parete spessa", "Coda"),
    "lastroni-glaciali-varianti-2x2": ("Lastra ampia", "Lastre spezzate", "Mensola", "Frammenti"),
    "cristalli-glaciali-varianti-2x2": ("Affioramento", "Vena", "Nucleo", "Schegge"),
    "tronchi-abbattuti-varianti-2x2": ("Ramificato", "Curvo", "Spezzato", "Dritto"),
    "ciottoli-piatti-varianti-2x2": ("Ovale", "Allungato", "Irregolare", "Piccolo"),
}


def title(stem):
    cleaned = re.sub(r"[-_]+", " ", stem).strip()
    return cleaned[:1].upper() + cleaned[1:]


def natural_key(value):
    return tuple(int(part) if part.isdigit() else part.casefold()
                 for part in NATURAL_NUMBER.split(value))


def category_for(stem, fallback=OTHER):
    words = title(stem).casefold()
    return next((category for category, pattern in MOTIFS if re.search(pattern, words)), fallback)


def size_of(path):
    if path.suffix.lower() == ".png":
        with path.open("rb") as file:
            header = file.read(24)
        if len(header) == 24 and header[:8] == b"\x89PNG\r\n\x1a\n":
            width, height = struct.unpack(">II", header[16:24])
            if width and height:
                return width, height
    return 256, 256


def describe(parts, stem, width, height):
    """Return source, category, family, crop count, suggested footprint and trim behavior."""
    if parts[0] == "asset-propri":
        base = re.sub(r"-(?:varianti-2x2|4-raccordi)$", "", stem)
        terrain = parts[1] == "terreni"
        category = EDGES if "raccordi" in parts else TERRAIN if terrain else category_for(base, TOOLS)
        if base in {"dettagli-suolo", "impronte-stivale"}:
            category = "Dettagli del suolo"
        if base == "lastroni-glaciali":
            category = WATER
        if base == "ciottoli-piatti":
            category = ROCKS
        return "asset-propri", category, title(base), 4 if base != stem else 1, LARGE_OWN.get(base, (1, 1)), not terrain

    source = parts[1]
    parent = parts[-2]
    if source == "gogots-locale":
        source = parts[2]
        if parent == "normal":
            return None
        terrain = parent in {"terrain", "materials"}
        fallback = EDGES if parent == "paths" else LIGHT if parent == "lights" else OTHER
        family = GOGOTS_VARIANT.sub("", stem) if parent in {"objects", "lights", "paths"} else stem
        category = TERRAIN if terrain else category_for(family, fallback)
        if parent == "paths":
            category = EDGES
        footprint = (2, 2) if category == PLANTS and re.search(r"tree|trunk", family, re.I) else (1, 1)
        return source, category, title(family), 1, footprint, False

    if source == "ludicarts-cave":
        if not parts[2].startswith("Large") or stem.casefold() == "tileset":
            return None
        number = int(stem) if stem.isdecimal() else 0
        if 77 <= number <= 91:
            family, category = CAVE_OBJECTS[number - 77]
        elif number in CAVE_TILES:
            family = CAVE_TILES[number]
            category = TERRAIN if number in {24, 32, 33, 37} else BUILDINGS
        else:
            category = BUILDINGS if number < 20 or 43 <= number <= 64 else EDGES
            family = f"{'Parete di grotta' if category == BUILDINGS else 'Raccordo di grotta'} {stem}"
        return source, category, family, 1, (1, 1), False

    if source == "ludicarts-desert":
        if "spritesheet" in stem.casefold():
            return None
        match = re.fullmatch(r"(Object|Tile)_(\d+)", stem, re.I)
        if match and match[1].casefold() == "object" and 1 <= int(match[2]) <= len(DESERT_OBJECTS):
            family, category = DESERT_OBJECTS[int(match[2]) - 1]
        elif match:
            number = int(match[2])
            category = TERRAIN if number == 5 else BUILDINGS if number >= 14 else EDGES
            family = "Sabbia del deserto" if number == 5 else f"Roccia del deserto {number}"
        else:
            family, category = title(stem), category_for(stem)
        return source, category, family, 1, (max(1, round(width / 256)), max(1, round(height / 256))), False

    if source == "dustdfg-rocks":
        names = {"ritagli": "Rocce", "ritagli-ombra": "Rocce con ombra"}
        return (source, ROCKS, names[parent], 1, (1, 1), False) if parent in names else None

    if source == "radiacor-locale":
        family, category, size = {
            "BUSHES": ("Cespugli di palude", PLANTS, (1, 1)),
            "LARGE TREE": ("Grandi alberi di palude", PLANTS, (2, 2)),
            "SMALL TREE": ("Piccoli alberi di palude", PLANTS, (1, 1)),
        }.get(parent, (title(stem), TOOLS, (1, 1)))
        return source, category, family, 1, size, False

    if source == "kenney-scribble-dungeons":
        category = category_for(stem, TOOLS)
        family = {"floor_door_closed": "Porta chiusa", "floor_door_open": "Porta aperta",
                  "floor_doorway": "Vano porta", "floor_barrel": "Barili",
                  "floor_barrels": "Barili", "floor_barrels_stacked": "Barili",
                  "floor_bed": "Letti", "floor_bed_luxurious": "Letti"}.get(stem)
        return source, category, family or title(stem.removeprefix("floor_")), 1, (1, 1), False

    return source, category_for(stem, TERRAIN if source == "kalponic-locale" else OTHER), title(stem), 1, (1, 1), False


def build_catalog(root=ROOT):
    library = root / LIBRARY
    resolved_library = library.resolve()
    paths = [path for folder in ("asset-propri", "fonti-esterne")
             for path in (library / folder).rglob("*")
             if path.suffix.lower() in IMAGE_EXTENSIONS and path.is_file()
             and path.resolve().is_relative_to(resolved_library)]
    families = {}
    source_dirs = {}
    for path in sorted(paths, key=lambda p: natural_key(p.relative_to(library).as_posix())):
        parts = path.relative_to(library).parts
        if len(parts) < 3 or path.name.startswith("."):
            continue
        width, height = size_of(path)
        description = describe(parts, path.stem, width, height)
        if description is None:
            continue
        source, category, name, count, footprint, trim = description
        source_dirs[source] = library.joinpath(*parts[:3 if parts[1] == "gogots-locale" else 2])
        key = source, category, name
        family = families.setdefault(key, {
            "id": "/".join(key), "source": source, "category": category, "name": name,
            "width": footprint[0], "height": footprint[1], "variants": [],
        })
        relative = path.relative_to(root).as_posix()
        for index in range(count):
            col, row = index % 2, index // 2
            crop = [col / 2, row / 2, 0.5, 0.5] if count == 4 else [0, 0, 1, 1]
            label = str(index + 1) if count > 1 else title(path.stem)
            if "raccordi" in parts and count == 4:
                label = ("Dritto", "Angolo esterno", "Angolo interno", "Sinuoso")[index]
            elif source == "asset-propri" and path.stem in OWN_VARIANTS:
                label = OWN_VARIANTS[path.stem][index]
            family["variants"].append({
                "id": f"{relative}#{index}", "url": "../" + quote(relative), "label": label,
                "crop": crop, "aspect": width / height, "trim": trim,
            })

    sources = []
    for source in sorted(source_dirs, key=lambda key: (key != "asset-propri", SOURCES.get(key, (key,))[0].casefold())):
        name, credits_file = SOURCES.get(source, (title(source), None))
        credits = (source_dirs[source] / credits_file).resolve() if credits_file else None
        if source == "asset-propri":
            credits = library / "README-ASSET.md"
        sources.append({
            "id": source, "name": name,
            "credits": "../" + quote(credits.relative_to(root).as_posix()) if credits and credits.is_file() else None,
        })
    return {"sources": sources, "families": list(families.values())}


if __name__ == "__main__":
    print(json.dumps(build_catalog()))
