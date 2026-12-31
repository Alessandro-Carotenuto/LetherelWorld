import unittest

from scripts.battlemap.project_parts import area, placed, points, stroke, tracks


class ProjectPartsTest(unittest.TestCase):
    def test_negative_rotation_and_offsets(self):
        pose = placed(4.2, 5.7, -15, 75, "rock", width=2, height=3)
        self.assertEqual((pose["turn"], pose["angle"], pose["scale"]), (3, 75, 75))
        self.assertAlmostEqual(pose["x"] + 1 + pose["offsetX"], 4.2)
        self.assertAlmostEqual(pose["y"] + 1.5 + pose["offsetY"], 5.7)

    def test_seeded_tracks_and_strokes(self):
        route = [(0, 0), (3, 0), (3, 2)]
        first = tracks(route, .35, 42, .8)
        self.assertEqual(first, tracks(route, .35, 42, .8))
        self.assertNotEqual(first, tracks(route, .35, 43, .8))
        self.assertEqual([item["step"] % 2 for item in first[:4]], [0, 1, 0, 1])
        self.assertGreater(first[0]["opacity"], first[-1]["opacity"])
        self.assertEqual(stroke("soil", route, 1, 50, 20, 90, 42)["points"], points(route, .22))
        self.assertEqual(area("soil", route, 42)["points"], [dict(x=x, y=y) for x, y in route])
