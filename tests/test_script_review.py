import unittest
from types import SimpleNamespace
from unittest.mock import patch

from PySide6.QtWidgets import QApplication, QDialog, QPlainTextEdit, QPushButton

from app.core import script_mismatches, update_transcript_from_script
from app.models import Project, Word
from app.ui.main_window import MainWindow
from app.ui.script_review import ScriptReviewDialog, highlight_span


def timed_words(text):
    return [Word(token, index, index + .5) for index, token in enumerate(text.split())]


class ScriptMismatchTests(unittest.TestCase):
    def test_matching_case_punctuation_and_paragraphs(self):
        self.assertEqual(script_mismatches("A HERO!\n\nRuns away.", timed_words("a hero runs away")), [])

    def test_replacement_has_exact_passages_location_and_original_times(self):
        script = "A hero runs.\n\nThe villain appears!"
        mismatches = script_mismatches(script, timed_words("A hero runs The villian appears"))
        self.assertEqual(len(mismatches), 1)
        mismatch = mismatches[0]
        self.assertEqual((mismatch.kind, mismatch.script_text, mismatch.transcript_text),
                         ("Different words", "villain", "villian"))
        self.assertEqual((mismatch.paragraph_start, mismatch.line_start), (2, 3))
        self.assertEqual(script[mismatch.script_start:mismatch.script_end], "villain")
        self.assertEqual((mismatch.start, mismatch.end), (4, 4.5))

    def test_missing_words_at_start_middle_and_end(self):
        for script, text, missing, start, end in [
            ("A hero runs", "hero runs", "A", 0, 0),
            ("The brave hero runs", "The hero runs", "brave", .5, 1),
            ("The hero runs away", "The hero runs", "away", 2.5, 2.5),
        ]:
            with self.subTest(script=script):
                mismatch, = script_mismatches(script, timed_words(text))
                self.assertEqual(mismatch.kind, "Missing from transcript")
                self.assertEqual(mismatch.script_text, missing)
                self.assertEqual(mismatch.transcript_text, "")
                self.assertEqual(mismatch.transcript_start, mismatch.transcript_end)
                self.assertEqual((mismatch.start, mismatch.end), (start, end))

    def test_extra_words_at_paragraph_boundary_and_end(self):
        script = "A hero\n\nRuns away"
        mismatches = script_mismatches(script, timed_words("A hero suddenly Runs away again"))
        self.assertEqual([m.kind for m in mismatches], ["Extra in transcript"] * 2)
        self.assertEqual([m.transcript_text for m in mismatches], ["suddenly", "again"])
        self.assertEqual([(m.paragraph_start, m.line_start) for m in mismatches], [(2, 3), (2, 3)])
        self.assertEqual(mismatches[0].script_start, script.index("Runs"))
        self.assertEqual(mismatches[1].script_start, len(script))
        self.assertTrue(all(m.script_start == m.script_end for m in mismatches))

    def test_changed_span_across_paragraphs(self):
        mismatch, = script_mismatches("First\n\nSecond", timed_words("Other words"))
        self.assertEqual((mismatch.paragraph_start, mismatch.paragraph_end), (1, 2))
        self.assertEqual((mismatch.line_start, mismatch.line_end), (1, 3))
        self.assertEqual(mismatch.script_text, "First\n\nSecond")

    def test_repeated_words_and_separate_changes(self):
        mismatches = script_mismatches("the hero sees the dragon and the knight",
                                       timed_words("the hero saw the dragon and the king"))
        self.assertEqual([(m.script_text, m.transcript_text) for m in mismatches],
                         [("sees", "saw"), ("knight", "king")])

    def test_empty_inputs_are_not_reported_as_matching_or_whole_script_errors(self):
        self.assertEqual(script_mismatches("hello", []), [])
        self.assertEqual(script_mismatches("\n", timed_words("hello")), [])

    def test_compare_original_words_after_alignment_and_speed_change(self):
        project = Project(script_text="The villain appears", source_words=timed_words("The villian appears"), voice_speed=2)
        update_transcript_from_script(project)
        self.assertEqual(script_mismatches(project.script_text, project.words), [])
        mismatch, = script_mismatches(project.script_text, project.source_words)
        self.assertEqual(mismatch.transcript_text, "villian")
        self.assertEqual(mismatch.start, 1)


class ScriptReviewUITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])

    def test_dialog_row_selection_highlights_both_sides_and_adjusts_time(self):
        script, transcript = "The villain returns", "The villian appears"
        mismatches = script_mismatches(script, timed_words(transcript))
        dialog = ScriptReviewDialog(script, transcript, mismatches, 2)
        self.assertEqual(dialog.table.rowCount(), 1)
        self.assertEqual(dialog.table.item(0, 4).text(), "0.50–1.25s")
        self.assertEqual(dialog.script_view.textCursor().selectedText(), "villain returns")
        self.assertEqual(dialog.transcript_view.textCursor().selectedText(), "villian appears")
        dialog.navigate("voice")
        self.assertEqual(dialog.destination, "voice")
        dialog.close()

    def test_highlight_handles_non_bmp_characters_and_missing_spans(self):
        editor = QPlainTextEdit()
        editor.setPlainText("😀 The villain")
        highlight_span(editor, 6, 13)
        self.assertEqual(editor.textCursor().selectedText(), "villain")
        highlight_span(editor, 6, 6)
        self.assertEqual(editor.textCursor().position(), 7)
        self.assertFalse(editor.extraSelections())

    def test_review_state_updates_after_correction_and_clears_on_new_project(self):
        state = SimpleNamespace(
            project=Project(script_text="The villain", source_words=timed_words("The villian")),
            _script_review_key=None, _script_mismatches=[],
            script_editor=QPlainTextEdit(), voice_transcript=QPlainTextEdit(),
            mismatch_review_buttons=[QPushButton()],
        )
        button = state.mismatch_review_buttons[0]
        MainWindow.update_mismatch_review(state)
        self.assertEqual(button.property("reviewState"), "invalid")
        self.assertIn("1 script / transcript mismatch", button.text())
        MainWindow.update_mismatch_review(state, pending=True)
        self.assertFalse(button.isEnabled())
        state.project.script_text = "The villian"
        MainWindow.update_mismatch_review(state)
        self.assertEqual(button.property("reviewState"), "valid")
        state.project = Project()
        MainWindow.update_mismatch_review(state)
        self.assertEqual(state._script_mismatches, [])
        self.assertFalse(button.isEnabled())

    def test_window_review_navigation_and_voice_speed(self):
        window = MainWindow()
        window.autosave.stop()
        try:
            window.project = Project(script_text="The villain appears", source_words=timed_words("The villian appears"), voice_speed=2)
            update_transcript_from_script(window.project)
            window.sync_script_editor()
            window.refresh()
            self.assertTrue(all(button.property("reviewState") == "invalid" for button in window.mismatch_review_buttons))

            def go_to_script(dialog):
                dialog.destination = "script"
                return QDialog.Accepted

            with patch.object(ScriptReviewDialog, "exec", go_to_script):
                window.review_script_mismatches()
            self.assertEqual(window.settings_stack.currentIndex(), 2)
            self.assertEqual(window.script_editor.textCursor().selectedText(), "villain")

            def go_to_voice(dialog):
                dialog.destination = "voice"
                return QDialog.Accepted

            with patch.object(ScriptReviewDialog, "exec", go_to_voice):
                window.review_script_mismatches()
            self.assertEqual(window.settings_stack.currentIndex(), 3)
            self.assertEqual(window.voice_transcript.textCursor().selectedText(), "villian")
            self.assertEqual(window.timeline_time_value, .5)
        finally:
            for worker in window._thumbnail_workers:
                worker.wait()
            window.close()


if __name__ == "__main__":
    unittest.main()
