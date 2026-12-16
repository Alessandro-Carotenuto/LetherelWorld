"""Build a static copy with the public archives and mission board."""
import argparse
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from urllib.parse import unquote


ROOT = Path(__file__).resolve().parents[1]
DATA = Path("assets/data")
CARDS = DATA / "player-cards"
PRESETS = Path("local-admin/schede-stampabili.json")
PUBLIC_DIRECTORIES = ("assets", "mapmaker", "battlemap-printer", "token-maker")
AUDIO_EXTENSIONS = {".mp3", ".wav", ".ogg", ".oga", ".m4a", ".aac", ".flac", ".opus", ".webm"}


def read_json(relative):
    return json.loads((ROOT / relative).read_text(encoding="utf-8-sig"))


def write_json(destination, relative, value):
    path = destination / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def export_soundtrack_files(destination, adventure):
    for track in adventure.get("soundtrack") or []:
        reference = track["file"]
        relative = Path(unquote(reference))
        source = (ROOT / relative).resolve()
        if (not reference.startswith("./") or relative.anchor or ".." in relative.parts
                or not source.is_relative_to(ROOT) or relative.suffix.lower() not in AUDIO_EXTENSIONS):
            raise ValueError(f"Percorso audio OST non valido: {reference!r}")
        if not source.is_file():
            raise FileNotFoundError(f"File audio OST assente nel progetto: {reference}")
        target = destination / relative
        if not target.is_file():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)


def export_data(destination):
    board = read_json(DATA / "bacheca.json")
    board["missions"] = [mission for mission in board["missions"] if mission.get("visible") is not False]
    if not any(mission.get("id") == board.get("currentMissionId") for mission in board["missions"]):
        board.pop("currentMissionId", None)
    write_json(destination, DATA / "bacheca.json", board)

    hidden_files, hidden_names, public_names, public_files = set(), set(), set(), []
    for filename in read_json(CARDS / "index.json"):
        if not isinstance(filename, str) or filename != Path(filename).name or "/" in filename or "\\" in filename:
            raise ValueError(f"Nome scheda non valido: {filename!r}")
        sheet = read_json(CARDS / filename)
        if sheet.get("visible") is False:
            hidden_files.add(filename)
            hidden_names.add(sheet["nome"].casefold())
        else:
            public_files.append(filename)
            public_names.add(sheet["nome"].casefold())
            write_json(destination, CARDS / filename, sheet)
    hidden_names -= public_names
    write_json(destination, CARDS / "index.json", public_files)
    roster = read_json(CARDS / "roster.json")
    write_json(destination, CARDS / "roster.json", {
        rank: [name for name in names if name.casefold() not in hidden_names]
        for rank, names in roster.items()
    })

    register = read_json(DATA / "avventure.json")
    hidden_adventures = {adventure["id"] for adventure in register["adventures"] if adventure.get("visible") is False}
    adventures = []
    for adventure in register["adventures"]:
        if adventure["id"] in hidden_adventures:
            continue
        if isinstance(adventure.get("participants"), list):
            adventure["participants"] = [
                person for person in adventure["participants"]
                if not isinstance(person, dict) or person.get("characterRef") not in hidden_files
            ]
        if isinstance(adventure.get("npcOrder"), list):
            adventure["npcOrder"] = [name for name in adventure["npcOrder"] if name.casefold() not in hidden_names]
        export_soundtrack_files(destination, adventure)
        adventures.append(adventure)
    write_json(destination, DATA / "avventure.json", {**register, "adventures": adventures})

    calendar = read_json(DATA / "calendario.json")
    for entry in calendar["timeline"]:
        for key in ("sessionGroups", "sessionDates"):
            if isinstance(entry.get(key), list):
                entry[key] = [item for item in entry[key]
                              if not isinstance(item, dict) or item.get("adventureId") not in hidden_adventures]
    write_json(destination, DATA / "calendario.json", calendar)

    places = read_json(DATA / "luoghi.json")
    public_adventure_ids = {adventure["id"] for adventure in adventures}
    preset_ids = set()
    for place in places["places"]:
        if isinstance(place.get("characters"), list):
            place["characters"] = [name for name in place["characters"] if name not in hidden_files]
        if isinstance(place.get("adventureIds"), list):
            place["adventureIds"] = [
                adventure_id for adventure_id in place["adventureIds"]
                if isinstance(adventure_id, str) and adventure_id in public_adventure_ids
            ]
        for item in place.get("items") or []:
            if isinstance(item, dict) and item.get("presetId"):
                preset_ids.add(item["presetId"])
    write_json(destination, DATA / "luoghi.json", places)

    if preset_ids and (ROOT / PRESETS).is_file():
        stored = read_json(PRESETS)
        presets = stored if isinstance(stored, list) else stored["presets"]
        write_json(destination, PRESETS, {"version": 1, "presets": [
            preset for preset in presets if preset.get("id") in preset_ids
            and preset.get("type") in {"equipaggiamento", "risorsa"}
        ]})


def build(destination):
    if any(destination.is_relative_to(ROOT / directory) for directory in PUBLIC_DIRECTORIES):
        raise ValueError("Scegli una destinazione fuori dalle cartelle da pubblicare.")
    if destination.exists():
        raise FileExistsError(f"Scegli una cartella nuova: {destination}")

    def ignore(directory, names):
        relative = Path(directory).relative_to(ROOT)
        if relative == DATA:
            return {"player-cards", "avventure.json", "bacheca.json", "calendario.json", "luoghi.json"}
        if relative == Path("mapmaker"):
            return {"verification"}
        return set()

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temporary:
        stage = Path(temporary) / "site"
        stage.mkdir()
        for directory in PUBLIC_DIRECTORIES:
            shutil.copytree(ROOT / directory, stage / directory, ignore=ignore)
        shutil.copy2(ROOT / "index.html", stage / "index.html")
        (stage / ".nojekyll").touch()
        export_data(stage)
        if destination.exists():
            raise FileExistsError(destination)
        stage.rename(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    build(args.destination.resolve())
