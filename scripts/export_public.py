"""Build a static copy with the public archives and mission board."""
import argparse
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from urllib.parse import quote, unquote, urlsplit
if __package__:
    from .check_media import check_media, iter_media_references
    from .check_campaign import check_campaign
    from .publishing.check_site import check_site
else:
    from check_media import check_media, iter_media_references
    from check_campaign import check_campaign
    from publishing.check_site import check_site


ROOT = Path(__file__).resolve().parents[1]
DATA = Path("assets/data")
CARDS = DATA / "player-cards"
PRESETS = Path("local-admin/schede-stampabili.json")
SITE_MEDIA = Path("media/sito")
PLACES_MEDIA = Path("media/luoghi")
MUSIC = Path("media/libreria-locale/musica")
PUBLIC_MUSIC = Path("media/musica")
SHARED_MUSIC = ("ost", "Personal Mood Themes")
PUBLIC_DIRECTORIES = ("assets", "mapmaker", "battlemap-printer", "token-maker", SITE_MEDIA)
AUDIO_EXTENSIONS = {".mp3", ".wav", ".ogg", ".oga", ".m4a", ".aac", ".flac", ".opus", ".webm"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".avif", ".bmp", ".ico"}


def read_json(relative):
    return json.loads((ROOT / relative).read_text(encoding="utf-8-sig"))


def write_json(destination, relative, value):
    path = destination / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def is_visible(record):
    return record.get("visible") is not False


def music_scope(reference):
    if not isinstance(reference, str) or not reference.startswith("./"):
        raise ValueError(f"Percorso musica non valido: {reference!r}")
    relative = Path(unquote(reference))
    source = (ROOT / relative).resolve()
    if (relative.anchor or ".." in relative.parts
            or not source.is_relative_to(ROOT) or relative.suffix.lower() not in AUDIO_EXTENSIONS
            or not relative.is_relative_to(MUSIC) or not source.is_relative_to((ROOT / MUSIC).resolve())):
        raise ValueError(f"Percorso musica non valido: {reference!r}")
    shared = any(relative.is_relative_to(MUSIC / folder)
                 and source.is_relative_to((ROOT / MUSIC / folder).resolve()) for folder in SHARED_MUSIC)
    return relative, source, shared


def export_music_file(destination, reference):
    relative, source, shared = music_scope(reference)
    if not shared:
        raise ValueError(f"Musica locale non pubblicabile: {reference!r}")
    if not source.is_file():
        raise FileNotFoundError(f"Brano assente nel progetto: {reference}")

    relative = PUBLIC_MUSIC / relative.relative_to(MUSIC)
    target = destination / relative
    if not target.is_file():
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    return "./" + quote(relative.as_posix())


def shows_hidden_player(card):
    player_name = card.get("playerName")
    return (card.get("characterType") == "PG" and bool(card.get("nome"))
            and card.get("showInPlayersWhenHidden") is True
            and isinstance(player_name, str) and bool(player_name.strip()))


def publication_music_report():
    """Report local-only references in visible records before building the site."""
    references = []
    for filename in read_json(CARDS / "index.json"):
        if not isinstance(filename, str) or Path(filename).name != filename or "/" in filename or "\\" in filename:
            raise ValueError(f"Nome scheda non valido: {filename!r}")
        try:
            sheet = read_json(CARDS / filename)
        except FileNotFoundError:
            continue
        if is_visible(sheet) and (sheet.get("song") or {}).get("file"):
            references.append((f"Scheda {filename}", sheet["song"]["file"]))
    for adventure in read_json(DATA / "avventure.json")["adventures"]:
        if is_visible(adventure):
            references.extend((f"Avventura {adventure['id']}", track["file"])
                              for track in adventure.get("soundtrack") or [])
    local = []
    errors = []
    for record, reference in references:
        if isinstance(reference, str) and not reference.startswith("./" + MUSIC.as_posix() + "/"):
            continue
        try:
            _, source, shared = music_scope(reference)
            if not shared:
                local.append((record, reference))
            elif not source.is_file():
                errors.append(f"{record} → {reference}")
        except ValueError as error:
            errors.append(f"{record} → {error}")
    if errors:
        raise ValueError("Musica pubblicabile non valida:\n" + "\n".join(errors))
    return local


def export_place_images(destination):
    for document, reference in iter_media_references(destination):
        relative = Path(unquote(urlsplit(reference).path))
        if not relative.is_relative_to(PLACES_MEDIA):
            continue
        source = (ROOT / relative).resolve()
        if (".." in relative.parts or relative.suffix.lower() not in IMAGE_EXTENSIONS
                or not source.is_relative_to(ROOT / PLACES_MEDIA) or not source.is_file()):
            raise ValueError(f"Immagine del luogo non valida in {document.relative_to(destination)}: {reference!r}")

        target = destination / relative
        if not target.is_file():
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(source, target)


def export_data(destination):
    board = read_json(DATA / "bacheca.json")
    board["missions"] = [mission for mission in board["missions"] if is_visible(mission)]
    if not any(mission.get("id") == board.get("currentMissionId") for mission in board["missions"]):
        board.pop("currentMissionId", None)
    write_json(destination, DATA / "bacheca.json", board)

    register = read_json(DATA / "avventure.json")
    hidden_adventures = {adventure["id"] for adventure in register["adventures"] if not is_visible(adventure)}
    public_adventure_ids = {adventure["id"] for adventure in register["adventures"]} - hidden_adventures

    unavailable_files, hidden_names, public_names, exported_files = set(), set(), set(), []
    for filename in read_json(CARDS / "index.json"):
        if not isinstance(filename, str) or filename != Path(filename).name or "/" in filename or "\\" in filename:
            raise ValueError(f"Nome scheda non valido: {filename!r}")
        try:
            sheet = read_json(CARDS / filename)
        except FileNotFoundError:
            unavailable_files.add(filename)
            continue
        if not is_visible(sheet):
            unavailable_files.add(filename)
            hidden_names.add(sheet["nome"].casefold())
            if not shows_hidden_player(sheet):
                continue
            mission_ids = sheet.get("missionIds")
            fields = ("nome", "playerName", "characterType", "visible", "showInPlayersWhenHidden", "ALive",
                      "headshot", "immagine", "razza", "classe")
            sheet = {field: sheet[field] for field in fields if field in sheet}
            if isinstance(mission_ids, list):
                sheet["missionIds"] = [mission_id for mission_id in mission_ids
                                       if isinstance(mission_id, str) and mission_id in public_adventure_ids]
        else:
            public_names.add(sheet["nome"].casefold())
            if isinstance(sheet.get("missionIds"), list):
                sheet["missionIds"] = [mission_id for mission_id in sheet["missionIds"]
                                       if isinstance(mission_id, str) and mission_id in public_adventure_ids]
            song = sheet.get("song") or {}
            if (song.get("file") or "").startswith(f"./{MUSIC.as_posix()}/"):
                if music_scope(song["file"])[2]:
                    song["file"] = export_music_file(destination, song["file"])
                else:
                    sheet.pop("song", None)
        write_json(destination, CARDS / filename, sheet)
        exported_files.append(filename)
    hidden_names -= public_names
    write_json(destination, CARDS / "index.json", exported_files)
    roster = read_json(CARDS / "roster.json")
    write_json(destination, CARDS / "roster.json", {
        rank: [name for name in names if name.casefold() not in hidden_names]
        for rank, names in roster.items()
    })

    exported_refs = set(exported_files)
    adventures = []
    for adventure in register["adventures"]:
        if adventure["id"] in hidden_adventures:
            continue
        if isinstance(adventure.get("participants"), list):
            for person in adventure["participants"]:
                if isinstance(person, dict) and person.get("characterRef") not in exported_refs:
                    person.pop("characterRef", None)
        if isinstance(adventure.get("npcOrder"), list):
            adventure["npcOrder"] = [name for name in adventure["npcOrder"] if name.casefold() not in hidden_names]
        if isinstance(adventure.get("soundtrack"), list):
            tracks = []
            for track in adventure["soundtrack"]:
                reference = track["file"]
                if reference.startswith(f"./{MUSIC.as_posix()}/") and not music_scope(reference)[2]:
                    continue
                tracks.append({**track, "file": export_music_file(destination, reference)})
            adventure["soundtrack"] = tracks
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
    preset_ids = set()
    for place in places["places"]:
        if isinstance(place.get("characters"), list):
            place["characters"] = [name for name in place["characters"] if name not in unavailable_files]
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


def build(destination, webp=False):
    if any(destination.is_relative_to(ROOT / directory) for directory in PUBLIC_DIRECTORIES):
        raise ValueError("Scegli una destinazione fuori dalle cartelle da pubblicare.")
    if destination.exists():
        raise FileExistsError(f"Scegli una cartella nuova: {destination}")
    check_campaign(ROOT)
    for record, reference in publication_music_report():
        print(f"Audio solo locale escluso da {record} -> {reference}")

    def ignore(directory, names):
        relative = Path(directory).relative_to(ROOT)
        if relative == DATA:
            return {"player-cards", "avventure.json", "bacheca.json", "calendario.json", "luoghi.json", "info.json"}
        if relative == Path("mapmaker"):
            return {"verification"}
        return set()

    destination.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=destination.parent) as temporary:
        stage = Path(temporary) / "site"
        stage.mkdir()
        (stage / SITE_MEDIA.parent).mkdir()
        for directory in PUBLIC_DIRECTORIES:
            shutil.copytree(ROOT / directory, stage / directory, ignore=ignore)
        shutil.copy2(ROOT / "index.html", stage / "index.html")
        for tool in ("battlemap-printer", "token-maker"):
            entry = stage / tool / "index.html"
            html = entry.read_text(encoding="utf-8")
            html = html.replace('../local-admin/index.html', '../index.html').replace('Local Admin ↗', 'Letherel ↗')
            entry.write_text(html, encoding="utf-8")
        (stage / ".nojekyll").touch()
        export_data(stage)
        export_place_images(stage)
        if webp:
            if __package__:
                from .publishing.export_webp import optimize_images
            else:
                from publishing.export_webp import optimize_images

            print(f"{optimize_images(stage, SITE_MEDIA, PLACES_MEDIA)} immagini ottimizzate in WebP.")
        check_media(stage)
        check_campaign(stage, public=True)
        print(f"{check_site(stage)} URL verificati sotto un sottopercorso.")
        if destination.exists():
            raise FileExistsError(destination)
        stage.rename(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--webp", action="store_true", help="Ottimizza le immagini della copia pubblica con Pillow.")
    args = parser.parse_args()
    build(args.destination.resolve(), webp=args.webp)
