"""Build the next northeast and northwest zones on the shared cave grid."""
import json

from . import build_caverna_gelata_zone as common

OUT = common.OUT
PREVIOUS = [
    dict(name="prima-stanza", offset=(0, 0), size=(14, 14)),
    dict(name="zona-nord", offset=(8, -5), size=(9, 10)),
    dict(name="zona-est", offset=(11, 6), size=(8, 7)),
]
NEXT = {
    "nord-est": dict(offset=(12, -1), size=(7, 9), seed=(922, 224),
                     passages=[(988, 169), (835, 440)]),
    "nord-ovest": dict(offset=(5, -11), size=(7, 9), seed=(543, -355),
                       passages=[(558, -91), (518, -211), (651, -340), (566, -422)]),
}


def read(name):
    return json.loads((OUT / name).read_text(encoding="utf-8"))


def combined_parent(specs):
    objects, details, seen = [], [], set()
    for spec in specs:
        project = read(f"caverna-gelata-{spec['name']}.json")
        dx, dy = spec["offset"]
        for obj in project["objects"]:
            shifted = {**obj, "x": obj["x"] + dx, "y": obj["y"] + dy}
            key = ("ground", shifted["x"], shifted["y"]) if obj["layer"] == "ground" else (
                "object", json.dumps(shifted, sort_keys=True))
            if key not in seen:
                seen.add(key)
                objects.append(shifted)
        for mark in project["details"]:
            shifted = {**mark, "x": round(mark["x"] + dx, 3), "y": round(mark["y"] + dy, 3)}
            key = ("detail", json.dumps(shifted, sort_keys=True))
            if key not in seen:
                seen.add(key)
                details.append(shifted)
    return dict(objects=objects, details=details)


def raccordi(config, specs):
    result = []
    for spec in specs:
        rel = dict(offset=tuple(a-b for a, b in zip(config["offset"], spec["offset"])), size=config["size"])
        if spec["name"] == "prima-stanza":
            openings = read("caverna-gelata-prima-stanza-connessioni.json")["openings"]
        else:
            openings = spec["openings"]
        edges = common.shared_edges(rel, dict(openings=openings), spec["size"])
        if edges:
            result.append(dict(project=f"caverna-gelata-{spec['name']}.json", edges=[
                dict(parentEdge=e["entranceEdge"], parentPoints=e["entrancePoints"], zonePoints=e["zonePoints"])
                for e in edges]))
    return result


def main():
    specs = list(PREVIOUS)
    old_manifest = read("caverna-gelata-zone-connessioni.json")
    for spec in specs[1:]:
        name = spec["name"].removeprefix("zona-")
        spec["openings"] = old_manifest["zones"][name]["openings"]
    entrance_connections = read("caverna-gelata-prima-stanza-connessioni.json")
    data = common.source_data()
    zones = {}
    for name, config in NEXT.items():
        coverage = [(*s["offset"], *s["size"]) for s in specs]
        metadata = common.build(name, config, data, combined_parent(specs), entrance_connections, coverage)
        metadata.pop("sharedEntranceEdges", None)
        metadata["sharedEdges"] = raccordi(config, specs)
        metadata["offsetFromEntranceTiles"] = list(config["offset"])
        zones[name] = metadata
        specs.append(dict(name=f"zona-{name}", offset=config["offset"], size=config["size"],
                          openings=metadata["openings"]))
    manifest = dict(source=old_manifest["source"], entranceProject=old_manifest["entranceProject"], zones=zones)
    (OUT / "caverna-gelata-zone-avanzate-connessioni.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Zone nord-est e nord-ovest generate.")


if __name__ == "__main__":
    main()
