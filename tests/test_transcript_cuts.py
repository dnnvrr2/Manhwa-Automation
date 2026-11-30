import struct
import tempfile
import unittest
import wave
from pathlib import Path
from types import SimpleNamespace

from PySide6.QtCore import Qt
from PySide6.QtGui import QTextCursor, QUndoStack
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication

from app.core import delete_transcript_words, update_transcript_from_script
from app.models import Project, Word
from app.ui.main_window import MainWindow
from app.ui.transcript_editor import TranscriptEditor
from app.voice import render_voice_preview


class TranscriptCutTests(unittest.TestCase):
    def project(self):
        return Project(script_text="one two\nthree four", source_words=[
            Word("one", 0, .5), Word("two", .5, 1),
            Word("three", 1, 1.5), Word("four", 1.5, 2)])

    def test_repeated_cuts_save_reload_and_speed_preserve_original_coordinates(self):
        project = self.project()
        delete_transcript_words(project, 1, 2)
        delete_transcript_words(project, 1, 2)
        self.assertEqual(project.script_text, "one\nfour")
        self.assertEqual(project.audio_cuts, [(0.5, 1.5)])
        self.assertEqual(project.source_words[-1].start, 1.5)
        project = Project.from_dict(project.to_dict())
        project.voice_speed = 2
        update_transcript_from_script(project)
        self.assertEqual([(w.start, w.end) for w in project.words], [(0, .25), (.25, .5)])

    def test_cut_all_words_does_not_restore_deleted_transcript(self):
        project = self.project()
        update_transcript_from_script(project)
        delete_transcript_words(project, 0, 4)
        update_transcript_from_script(project)
        self.assertEqual(project.words, [])
        self.assertEqual(project.captions, [])

    def test_audio_samples_are_removed_at_precise_boundaries(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / "voice.wav"
            output = Path(directory) / "cut.wav"
            with wave.open(str(source), "wb") as writer:
                writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(16000)
                writer.writeframes(b"".join(struct.pack("<h", level) * 8000 for level in (1000, 2000, 3000, 4000)))
            original = source.read_bytes()
            render_voice_preview(str(source), str(output), 1, 0, [(0.5, 1.5)])
            self.assertEqual(source.read_bytes(), original)
            with wave.open(str(output), "rb") as reader:
                self.assertEqual(reader.getnframes() / reader.getframerate(), 1)
                samples = struct.unpack("<" + "h" * (reader.getnframes() * 2), reader.readframes(reader.getnframes()))
                # Mono to stereo conversion scales the amplitude, but the
                # second kept region must contain only the fourth source tone.
                self.assertAlmostEqual(samples[24000] / samples[8000], 4, delta=.02)


class TranscriptCutUITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication([])

    def test_partial_word_selection_delete_and_undo_restore_both_text_and_audio(self):
        editor = TranscriptEditor()
        project = Project(source_words=[Word("😀", 0, .5), Word("hello", .5, 1), Word("world", 1, 1.5)])
        editor.setPlainText("😀 hello world")
        win = SimpleNamespace(project=project, voice_transcript=editor, undo=QUndoStack(),
            script_debounce=SimpleNamespace(stop=lambda:None), pause_timeline=lambda:None,
            sync_script_editor=lambda:None, show_selected=lambda:None, status=SimpleNamespace(setText=lambda _:None))
        win.refresh=lambda:editor.setPlainText(" ".join(w.text for w in win.project.source_words))
        editor.deleteRequested.connect(lambda:MainWindow.remove_transcript_selection(win))
        editor.undoRequested.connect(win.undo.undo)
        cursor=editor.textCursor(); cursor.setPosition(4); cursor.setPosition(6,QTextCursor.KeepAnchor); editor.setTextCursor(cursor)
        QTest.keyClick(editor,Qt.Key_Delete)
        self.assertEqual(editor.toPlainText(),"😀 world")
        self.assertEqual(project.audio_cuts,[(.5,1)])
        QTest.keyClick(editor,Qt.Key_Z,Qt.ControlModifier)
        self.assertEqual(editor.toPlainText(),"😀 hello world")
        self.assertEqual(project.audio_cuts,[])
        win.undo.redo()
        self.assertEqual(project.audio_cuts,[(.5,1)])
