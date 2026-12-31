"""Check explicit links between campaign documents."""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = Path("assets/data")
CARDS = DATA / "player-cards"
PRESETS = Path("local-admin/schede-stampabili.json")


def campaign_issues(root, *, public=False):
    errors, warnings = [], []

    def read(path):
        return json.loads((root / path).read_text(encoding="utf-8-sig"))

    def ids(records, source):
        found = set()
        for i, record in enumerate(records):
            key = record.get("id")
            if not isinstance(key, str) or not key or key in found:
                errors.append(f"{source}[{i}]: ID mancante o duplicato ({key!r})")
            else:
                found.add(key)
        return found

    def link(value, choices, source, *, optional=False, fallback=False):
        if optional and value in (None, ""):
            return
        if not isinstance(value, str) or not value or value not in choices:
            (warnings if fallback else errors).append(f"{source} → {value!r}")

    register = read(DATA / "avventure.json")["adventures"]
    adventures = ids(register, "avventure.json → adventures")
    places = read(DATA / "luoghi.json")["places"]
    place_ids = ids(places, "luoghi.json → places")
    board = read(DATA / "bacheca.json")
    missions = ids(board["missions"], "bacheca.json → missions")
    link(board.get("currentMissionId"), missions, "bacheca.json → currentMissionId", optional=True)

    files, names = set(), set()
    for filename in read(CARDS / "index.json"):
        if (not isinstance(filename, str) or not filename.endswith(".json")
                or "/" in filename or "\\" in filename or filename in files):
            errors.append(f"player-cards/index.json: nome non valido o duplicato ({filename!r})")
            continue
        try:
            card = read(CARDS / filename)
        except FileNotFoundError:
            errors.append(f"player-cards/index.json → {filename!r}: file mancante")
            continue
        files.add(filename)
        if isinstance(card.get("nome"), str):
            names.add(card["nome"].casefold())
        for adventure in card.get("missionIds") or []:
            link(adventure, adventures, f"player-cards/{filename} → missionIds")

    for rank, entries in read(CARDS / "roster.json").items():
        for name in entries:
            link(name.casefold() if isinstance(name, str) else name, names, f"roster.json → {rank}")
    for adventure in register:
        for participant in adventure.get("participants") or []:
            if isinstance(participant, dict):
                link(participant.get("characterRef"), files,
                     f"avventure.json → {adventure.get('id')} → {participant.get('name')}", optional=True)
    for i, entry in enumerate(read(DATA / "calendario.json")["timeline"]):
        for field in ("sessionGroups", "sessionDates"):
            for session in entry.get(field) or []:
                if isinstance(session, dict):
                    link(session.get("adventureId"), adventures, f"calendario.json → timeline[{i}].{field}", optional=True)

    presets = read(PRESETS) if (root / PRESETS).is_file() else []
    item_presets = {p.get("id") for p in (presets if isinstance(presets, list) else presets["presets"])
                    if p.get("type") in ("equipaggiamento", "risorsa")}
    for place in places:
        source = f"luoghi.json → {place.get('id')}"
        for adventure in place.get("adventureIds") or []:
            link(adventure, adventures, f"{source} → adventureIds")
        for filename in place.get("characters") or []:
            link(filename, files, f"{source} → characters")
        for item in place.get("items") or []:
            link(item.get("presetId"), item_presets, f"{source} → items", optional=True, fallback=bool(item.get("data")))
    if not public:
        for item in read(DATA / "cassa.json")["items"]:
            link(item.get("presetId"), item_presets, f"cassa.json → {item.get('id')}",
                 optional=True, fallback=bool(item.get("data")))

    markers = read(DATA / "mappa-interattiva.json")["markers"]
    ids(markers, "mappa-interattiva.json → markers")
    for marker in markers:
        link(marker.get("placeId"), place_ids, f"mappa-interattiva.json → {marker.get('id')}", optional=True)
    return errors, warnings


def check_campaign(root, *, public=False):
    errors, warnings = campaign_issues(root, public=public)
    for warning in warnings:
        print(f"Riferimento con copia di riserva: {warning}")
    if errors:
        raise ValueError("Riferimenti di campagna non validi:\n" + "\n".join(errors))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, nargs="?", default=ROOT)
    parser.add_argument("--public", action="store_true")
    args = parser.parse_args()
    check_campaign(args.root, public=args.public)
    print("Riferimenti di campagna verificati.")
