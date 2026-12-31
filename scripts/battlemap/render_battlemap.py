"""Export an editable project through the Battlemap Editor in headless Edge."""
import argparse
from pathlib import Path

from .renderer import BattlemapRenderer


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", type=Path)
    parser.add_argument("png", type=Path)
    parser.add_argument("--replace", action="store_true", help="Replace the destination if it exists")
    args = parser.parse_args()
    try:
        BattlemapRenderer.validate(args.project, args.png, args.replace)
    except (ValueError, FileExistsError) as error:
        parser.error(str(error))
    with BattlemapRenderer() as renderer:
        renderer.render(args.project, args.png, args.replace)
    print(args.png.resolve())


if __name__ == "__main__":
    main()
