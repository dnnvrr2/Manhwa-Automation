import unittest
from unittest.mock import patch

from app.renderer import render_threads, panel_render_workers


class RenderResourceTests(unittest.TestCase):
    def test_many_core_machine_does_not_allocate_unbounded_clip_threads(self):
        with patch('app.renderer.os.cpu_count', return_value=64):
            workers = panel_render_workers(100)
            self.assertEqual(workers, 2)
            self.assertLessEqual(workers * render_threads(workers), 8)
            self.assertLessEqual(render_threads(), 4)

    def test_small_or_unknown_cpu_still_has_a_render_worker(self):
        for count in (None, 1, 2, 4):
            with patch('app.renderer.os.cpu_count', return_value=count):
                self.assertEqual(panel_render_workers(10), 1)
                self.assertGreaterEqual(render_threads(), 1)
                self.assertLessEqual(render_threads(), max(1, count or 1))
