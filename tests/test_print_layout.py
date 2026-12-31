from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest

from PIL import Image

from scripts.battlemap import build_guado_bosco, build_tela_inferiore, cave_outline


class PrintLayoutTest(unittest.TestCase):
    def test_a4_page_counts_and_dimensions(self):
        cases = (
            ("guado", (16, 11), build_guado_bosco.write_pdf, 2, (210, 297)),
            ("covo", (22, 16), cave_outline.write_pdf, 4, (297, 210)),
            ("tela", (11, 8), build_tela_inferiore.write_pdf, 1, (297, 210)),
        )
        with TemporaryDirectory() as folder:
            for name, tiles, write_pdf, pages, millimeters in cases:
                with self.subTest(name=name):
                    png, pdf = Path(folder) / f"{name}.png", Path(folder) / f"{name}.pdf"
                    Image.new("RGB", (tiles[0] * 24, tiles[1] * 24), "white").save(png)
                    write_pdf(png, pdf)
                    data = pdf.read_bytes()
                    self.assertEqual(len(re.findall(rb"/Type\s*/Page\b", data)), pages)
                    box = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)", data)
                    self.assertIsNotNone(box)
                    for actual, expected in zip(map(float, box.groups()), millimeters):
                        self.assertAlmostEqual(actual, expected * 72 / 25.4, delta=2)
