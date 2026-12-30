"""Verify local media paths in the site's JSON documents."""
import json
from pathlib import Path
from urllib.parse import unquote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
PRESETS = Path("local-admin/schede-stampabili.json")
MEDIA_PREFIXES = ("media/", "assets/", "extra assets/", "local-admin/music-dashboard/music/")


def media_references(value):
    if isinstance(value, str):
        reference = value.replace("\\", "/")
        if reference.removeprefix("./").startswith(MEDIA_PREFIXES):
            yield reference
    elif isinstance(value, list):
        for item in value:
            yield from media_references(item)
    elif isinstance(value, dict):
        for item in value.values():
            yield from media_references(item)


def iter_media_references(root):
    documents = sorted((root / "assets/data").rglob("*.json"))
    if (root / PRESETS).is_file():
        documents.append(root / PRESETS)
    for document in documents:
        contents = json.loads(document.read_text(encoding="utf-8-sig"))
        for reference in media_references(contents):
            yield document, reference


def check_media(root):
    missing = []
    checked = 0
    for document, reference in iter_media_references(root):
        target = (root / unquote(urlsplit(reference).path)).resolve()
        checked += 1
        if not target.is_relative_to(root) or not target.is_file():
            missing.append(f"{document.relative_to(root)} → {reference}")
    if missing:
        raise ValueError("Percorsi media non validi:\n" + "\n".join(missing))
    return checked


if __name__ == "__main__":
    print(f"{check_media(ROOT)} riferimenti media verificati.")
