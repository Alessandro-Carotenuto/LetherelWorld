"""Optimize web images in a staged site export."""
import io
from pathlib import Path
import re
from urllib.parse import quote


RASTER_EXTENSIONS = {".png", ".jpg", ".jpeg"}
TEXT_EXTENSIONS = {".css", ".html", ".js", ".json"}
IMAGE_SIZES = {
    "personaggi": (1280, 84),
    "avventure": (1600, 86),
    "missioni": (1600, 86),
    "taverna": (1600, 86),
}
CARTOGRAPHY = Path("regno/cartografia")
CRESTS = Path("regno/stemmi")
CREST_SCRIPT = Path("assets/content/site-images.js")


def optimize_images(stage, site_media, places_media):
    try:
        from PIL import Image, ImageOps, features
    except ImportError as error:
        raise RuntimeError("Per l'export WebP serve Pillow: python -m pip install Pillow") from error
    if not features.check("webp"):
        raise RuntimeError("La versione installata di Pillow non supporta WebP.")

    paths = {}
    crests = {}
    site_root = stage / site_media
    sources = (source for root in (site_root, stage / places_media) for source in root.rglob("*"))
    for source in sorted(sources):
        if (not source.is_file() or source.suffix.lower() not in RASTER_EXTENSIONS
                or source.is_relative_to(site_root / CARTOGRAPHY)):
            continue
        target = source.with_suffix(".webp")
        if target.exists():
            continue

        group = source.relative_to(site_root).parts[0] if source.is_relative_to(site_root) else None
        edge, quality = IMAGE_SIZES.get(group, (None, 92))
        with Image.open(source) as original:
            if getattr(original, "is_animated", False):
                continue
            image = ImageOps.exif_transpose(original)
            alpha = "A" in image.getbands() or "transparency" in image.info
            profile = image.info.get("icc_profile") if image.mode in ("RGB", "RGBA") else None
            image = image.convert("RGBA" if alpha else "RGB")
            if edge:
                image.thumbnail((edge, edge), Image.Resampling.LANCZOS)
            encoded = io.BytesIO()
            image.save(encoded, format="WEBP", quality=quality, method=5, icc_profile=profile)

        if encoded.tell() >= source.stat().st_size:
            continue
        target.write_bytes(encoded.getvalue())
        source.unlink()
        old_path = source.relative_to(stage).as_posix()
        new_path = target.relative_to(stage).as_posix()
        paths[old_path] = new_path
        if source.parent == site_root / CRESTS:
            crests[f'"{source.name}"'] = f'"{target.name}"'

    rewrite_references(stage, paths, crests)
    return len(paths)


def rewrite_references(stage, paths, crests):
    if not paths:
        return
    aliases = dict(paths)
    for source, target in paths.items():
        aliases[quote(source)] = quote(target)
        aliases[re.sub(r"[%#?]", lambda match: quote(match[0]), source)] = re.sub(
            r"[%#?]", lambda match: quote(match[0]), target
        )
    pattern = re.compile(r"(?:" + "|".join(map(re.escape, sorted(aliases, key=len, reverse=True))) + r")(?![\w./-])")
    for document in stage.rglob("*"):
        if document.suffix.lower() not in TEXT_EXTENSIONS:
            continue
        original = document.read_bytes()
        text = pattern.sub(lambda match: aliases[match[0]], original.decode("utf-8"))
        if document.relative_to(stage) == CREST_SCRIPT:
            for name, new_name in crests.items():
                text = text.replace(name, new_name)
        updated = text.encode("utf-8")
        if updated != original:
            document.write_bytes(updated)
