import unittest
from pathlib import Path
from unittest.mock import patch

from PySide6.QtCore import Qt
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication

from app.models import EFFECTS, Panel, Project, TranscriptSegment
from app.ui.main_window import MainWindow


class PanelEffectFocusTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])

    def setUp(self):
        self.music = patch("app.ui.main_window.resolve_background_music_path", return_value=None)
        self.music.start()
        self.window = MainWindow()
        self.window.autosave.stop()
        image = str(Path("assets/icons/manhwa_studio.ico").resolve())
        self.window.project = Project(panels=[Panel(image, str(i), start_time=i, end_time=i + 1) for i in range(3)])
        self.window.refresh()
        self.window.show()
        self.window.activateWindow()
        self.app.processEvents()
        self.assertTrue(QTest.qWaitForWindowActive(self.window, 2000), 'The test window must finish native activation before opening a popup.')
        self.window.panels.setCurrentRow(0)
        self.window.panels.setFocus()
        self.app.processEvents()

    def tearDown(self):
        for worker in self.window._thumbnail_workers:
            worker.wait()
        self.window.close()
        self.music.stop()
        self.app.processEvents()

    def choose_effect(self, index):
        self.window.effect.setFocus()
        self.window.effect.showPopup()
        self.app.processEvents()
        self.assertTrue(QTest.qWaitForWindowExposed(self.window.effect.view().window(), 2000), 'The popup must be visible before the test clicks its viewport.')
        view = self.window.effect.view()
        item = view.model().index(index, 0)
        QTest.mouseClick(view.viewport(), Qt.LeftButton, pos=view.visualRect(item).center())
        self.app.processEvents()

    def test_committing_effect_keeps_panel_selected_and_arrows_navigate(self):
        selected_id = self.window.project.panels[0].id
        self.choose_effect(1)
        self.assertEqual(self.window.project.panels[0].effect, EFFECTS[1])
        self.assertEqual(self.window.panels.currentItem().data(Qt.UserRole), selected_id)
        self.assertIs(self.app.focusWidget(), self.window.panels)
        # The organizer is an icon grid; Right advances to the next panel.
        QTest.keyClick(self.app.focusWidget(), Qt.Key_Right)
        self.app.processEvents()
        self.assertEqual(self.window.selected_index(), 1)
        self.assertEqual(self.window.project.panels[0].effect, EFFECTS[1])
        self.assertEqual(self.window.project.panels[1].effect, EFFECTS[0])

    def test_reselecting_same_effect_also_returns_focus(self):
        self.choose_effect(0)
        self.assertIs(self.app.focusWidget(), self.window.panels)
        self.assertEqual(self.window.selected_index(), 0)

    def test_effect_change_undo_restores_previous_effect(self):
        self.choose_effect(2)
        self.window.undo.undo()
        self.assertEqual(self.window.project.panels[0].effect, EFFECTS[0])
        self.window.undo.redo()
        self.assertEqual(self.window.project.panels[0].effect, EFFECTS[2])

    def test_motion_edits_and_undo_keep_panels_images_and_timeline_loaded(self):
        window = self.window
        panels = window.project.panels[:]
        grid_items = [window.panels.item(i) for i in range(3)]
        sidebar_items = [window.panel_sidebar.item(i) for i in range(3)]
        generation = window._thumbnail_generation
        timeline = window.timeline_preview.timeline
        path = panels[0].render_path
        cached_image = window.timeline_preview.pixmap_for(path)
        preview_key = window.preview.source.cacheKey()
        window.set_timeline_time(.4)

        with patch.object(window, "refresh", wraps=window.refresh) as refresh, \
             patch.object(window, "set_timeline_project", wraps=window.set_timeline_project) as reset_timeline:
            window.effect.setCurrentIndex(2)
            self.assertEqual(window.effect_table.item(0, 3).text(), "Slide Right")
            self.assertEqual(window.effect_table.item(0, 4).text(), "manual")
            self.assertEqual(window.preview.effect, EFFECTS[2])
            self.assertEqual(timeline[0][2].effect, EFFECTS[2])
            window.anchor.setCurrentText("top")
            self.assertEqual(window.preview.anchor, "top")
            window.undo.undo()
            self.assertEqual(panels[0].zoom_anchor, "center")
            self.assertEqual(window.anchor.currentText(), "center")
            window.undo.undo()
            self.assertEqual(panels[0].effect, EFFECTS[0])
            self.assertEqual(panels[0].effect_source, "auto")
            self.assertEqual(window.effect_table.item(0, 4).text(), "auto")
            window.undo.redo()
            window.undo.redo()
            refresh.assert_not_called()
            reset_timeline.assert_not_called()

        for row, panel in enumerate(panels):
            self.assertIs(window.project.panels[row], panel)
            self.assertIs(window.panels.item(row), grid_items[row])
            self.assertIs(window.panel_sidebar.item(row), sidebar_items[row])
        self.assertEqual(window._thumbnail_generation, generation)
        self.assertIs(window.timeline_preview.timeline, timeline)
        self.assertIs(window.timeline_preview.pixmaps[path], cached_image)
        self.assertEqual(window.preview.source.cacheKey(), preview_key)
        self.assertEqual(window.timeline_time_value, .4)
        self.assertEqual(window.selected_index(), 0)

    def test_undo_effect_on_another_panel_keeps_current_preview(self):
        window = self.window
        window.effect.setCurrentIndex(2)
        window.panels.setCurrentRow(1)
        window.undo.undo()
        self.assertEqual(window.selected_index(), 1)
        self.assertEqual(window.preview.effect, window.project.panels[1].effect)
        self.assertEqual(window.project.panels[0].effect, EFFECTS[0])
        window.undo.redo()
        self.assertEqual(window.project.panels[0].effect, EFFECTS[2])
        self.assertEqual(window.preview.effect, window.project.panels[1].effect)

    def test_playback_selects_active_panel_and_settings_without_pausing_or_seeking(self):
        window = self.window
        window.project.panels[1].effect = "slide_right"
        window.project.panels[1].zoom_anchor = "top"
        window.project.segments = [TranscriptSegment(f"Narration {i}", i, i + 1) for i in range(3)]
        window.refresh()
        window.panels.setCurrentRow(0)
        window.set_timeline_time(.4)
        window.set_settings_tab(3)
        window.start.setFocus()
        self.app.processEvents()
        undo_count = window.undo.count()
        window.toggle_timeline()
        window.timeline_timer.stop()  # Drive the playback position deterministically.
        self.assertEqual(window.settings_stack.currentIndex(), 0)
        self.assertIs(self.app.focusWidget(), window.panels)
        self.assertTrue(window.timeline_playing)
        self.assertEqual(window.timeline_time_value, .4)

        with patch.object(window, "pause_timeline", wraps=window.pause_timeline) as pause, \
             patch.object(window, "sync_timeline_to_panel", wraps=window.sync_timeline_to_panel) as sync:
            window.set_timeline_time(1.4)
            pause.assert_not_called()
            sync.assert_not_called()
        self.assertTrue(window.timeline_playing)
        self.assertEqual(window.timeline_time_value, 1.4)
        self.assertEqual(window.selected_index(), 1)
        self.assertEqual(window.panel_sidebar.currentRow(), 1)
        self.assertEqual(window.playing_delegate.playing_id, window.project.panels[1].id)
        self.assertEqual(window.effect.currentText(), "Slide Right")
        self.assertEqual(window.anchor.currentText(), "top")
        self.assertEqual((window.start.value(), window.end.value()), (1, 2))
        self.assertIn("Panel 002", window.detail.text())
        self.assertEqual(window.following_text.text(), "Narration 1")
        self.assertIs(self.app.focusWidget(), window.panels)
        self.assertEqual(window.undo.count(), undo_count)

        # A deliberate manual selection retains the existing pause-and-jump behavior.
        window.panels.setCurrentRow(2)
        self.assertFalse(window.timeline_playing)
        self.assertEqual(window.timeline_time_value, 2)

    def test_playback_only_updates_selection_at_panel_boundaries(self):
        window = self.window
        window.toggle_timeline()
        window.timeline_timer.stop()
        with patch.object(window, "follow_playing_panel", wraps=window.follow_playing_panel) as follow:
            window.set_timeline_time(.2)
            window.set_timeline_time(.8)
            follow.assert_not_called()
            window.set_timeline_time(1)
            follow.assert_called_once()
        self.assertEqual(window.selected_index(), 1)
        self.assertTrue(window.timeline_playing)

    def test_paused_scrubbing_keeps_settings_tab_and_keyboard_focus(self):
        window = self.window
        window.set_settings_tab(3)
        window.voice_transcript.setFocus()
        self.app.processEvents()
        window.set_timeline_time(1.4)
        self.assertFalse(window.timeline_playing)
        self.assertEqual(window.selected_index(), 0)
        self.assertEqual(window.settings_stack.currentIndex(), 3)
        self.assertIs(self.app.focusWidget(), window.voice_transcript)


if __name__ == "__main__":
    unittest.main()
