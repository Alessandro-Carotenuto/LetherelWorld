"""Export the remaining Caverna Gelata zones through the Battlemap Editor."""
import argparse
import json
from pathlib import Path

from .renderer import BattlemapRenderer

from . import ROOT
OUT = ROOT / "output/battlemaps/caverna-gelata-completa"


def export_chunk(zones, replace=False):
    with BattlemapRenderer() as renderer:
        for zone in zones:
            renderer.render(OUT / zone["project"], OUT / zone["png"], replace)
            print(f"PNG {zone['id']:02} pronto", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--replace", action="store_true", help="Replace the generated PNGs listed in the manifest")
    args = parser.parse_args()
    zones = json.loads((OUT / "manifest.json").read_text(encoding="utf-8"))["zones"]
    remaining = [zone for zone in zones if args.replace or not (OUT / zone["png"]).exists()]
    for start in range(0, len(remaining), 6):
        chunk = remaining[start:start + 6]
        for attempt in range(3):
            try:
                export_chunk([zone for zone in chunk if args.replace or not (OUT / zone["png"]).exists()], args.replace)
                break
            except Exception as error:
                print(f"Tentativo {attempt + 1}: {error}", flush=True)
                if attempt == 2:
                    raise


if __name__ == "__main__":
    main()
