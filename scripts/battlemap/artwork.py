"""Shared artwork preparation for battlemap recipes."""
from . import ROOT
from .project_parts import asset


def make_paper():
    """Write a plain white ground tile sheet for areas that should not be printed."""
    from PIL import Image
    target = ROOT / asset("terreni", "carta-bianca").split("#")[0]
    if not target.exists():
        with Image.open(ROOT / asset("terreni", "abisso").split("#")[0]) as image:
            Image.new("RGB", image.size, "white").save(target, optimize=True)
