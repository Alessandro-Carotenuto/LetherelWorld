import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.export_public import is_visible, shows_hidden_player, music_scope
from scripts.publishing.check_site import check_site


class PublicationRulesTest(unittest.TestCase):
    def test_campaign_rules(self):
        cases = json.loads((Path(__file__).parent / "fixtures/campaign-rules.json").read_text(encoding="utf-8"))
        for case in cases:
            card = case["card"]
            with self.subTest(card=card["nome"]):
                self.assertEqual(is_visible(card), case["visible"])
                self.assertEqual(not is_visible(card) and shows_hidden_player(card), case["hiddenProfile"])

    def test_local_music_scope(self):
        _, _, shared = music_scope("./media/libreria-locale/musica/Useful tracks/example.mp3")
        self.assertFalse(shared)
        _, _, shared = music_scope("./media/libreria-locale/musica/ost/example.mp3")
        self.assertTrue(shared)
        with self.assertRaises(ValueError):
            music_scope("./media/libreria-locale/musica/../example.mp3")

    def test_artifact_references_resolve_under_prefix(self):
        with TemporaryDirectory() as work:
            site = Path(work)
            (site / "tool").mkdir()
            (site / "tool/index.html").write_text('<a href="../index.html#arrivo">Sito</a>', encoding="utf-8")
            index = site / "index.html"
            index.write_text('<a href="./tool/?x=1">Tool</a>', encoding="utf-8")
            self.assertEqual(check_site(site), 2)
            index.write_text('<a href="/tool/">Tool</a>', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "/tool/"):
                check_site(site)
