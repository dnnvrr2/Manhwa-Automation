"""Review original transcript differences without changing caption wording."""

from PySide6.QtCore import Qt
from PySide6.QtGui import QColor, QTextCursor
from PySide6.QtWidgets import (
    QAbstractItemView, QDialog, QHBoxLayout, QHeaderView, QLabel,
    QPlainTextEdit, QPushButton, QSplitter, QTableWidget, QTableWidgetItem,
    QTextEdit, QVBoxLayout, QWidget,
)


def highlight_span(editor, start, end):
    """Python offsets are code points; Qt text cursors use UTF-16 offsets."""
    text = editor.toPlainText()
    cursor = editor.textCursor()
    cursor.setPosition(len(text[:start].encode("utf-16-le")) // 2)
    cursor.setPosition(len(text[:end].encode("utf-16-le")) // 2, QTextCursor.KeepAnchor)
    editor.setTextCursor(cursor)
    editor.ensureCursorVisible()
    selection = QTextEdit.ExtraSelection()
    selection.cursor = cursor
    selection.format.setBackground(QColor("#74313f"))
    selection.format.setForeground(QColor("#ffffff"))
    editor.setExtraSelections([selection] if end > start else [])


class ScriptReviewDialog(QDialog):
    def __init__(self, script, transcript, mismatches, speed, parent=None):
        super().__init__(parent)
        self.mismatches = mismatches
        self.selected_mismatch = None
        self.destination = None
        self.setWindowTitle("Script / transcript mismatches")
        self.resize(1040, 700)
        layout = QVBoxLayout(self)
        note = QLabel(
            f"{len(mismatches)} mismatch{'es' if len(mismatches) != 1 else ''}. "
            "Select a row to highlight both passages. Case and punctuation are ignored. "
            "Voice times include your speed setting."
        )
        note.setWordWrap(True)
        layout.addWidget(note)
        self.table = QTableWidget(len(mismatches), 5)
        self.table.setHorizontalHeaderLabels(["Script location", "Difference", "Script", "Transcript", "Voice time"])
        self.table.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.table.setSelectionBehavior(QAbstractItemView.SelectRows)
        self.table.setSelectionMode(QAbstractItemView.SingleSelection)
        self.table.verticalHeader().hide()
        self.table.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)
        self.table.setWordWrap(True)
        for row, mismatch in enumerate(mismatches):
            paragraphs = str(mismatch.paragraph_start)
            if mismatch.paragraph_end != mismatch.paragraph_start:
                paragraphs += f"–{mismatch.paragraph_end}"
            lines = str(mismatch.line_start)
            if mismatch.line_end != mismatch.line_start:
                lines += f"–{mismatch.line_end}"
            values = [
                f"Paragraph {paragraphs}\nLine {lines}", mismatch.kind,
                mismatch.script_text or "(no script words here)",
                mismatch.transcript_text or "(no transcript words here)",
                f"{mismatch.start / speed:.2f}–{mismatch.end / speed:.2f}s",
            ]
            for column, value in enumerate(values):
                item = QTableWidgetItem(value)
                item.setToolTip(value)
                self.table.setItem(row, column, item)
        self.table.resizeRowsToContents()
        layout.addWidget(self.table, 1)
        self.location = QLabel("Select a mismatch to see its context.")
        self.location.setWordWrap(True)
        layout.addWidget(self.location)
        splitter = QSplitter(Qt.Horizontal)
        self.script_view, self.transcript_view = QPlainTextEdit(), QPlainTextEdit()
        for title, editor, text in [
            ("Script context", self.script_view, script),
            ("Original transcript context", self.transcript_view, transcript),
        ]:
            container = QWidget()
            column = QVBoxLayout(container)
            column.setContentsMargins(0, 0, 0, 0)
            column.addWidget(QLabel(title))
            editor.setReadOnly(True)
            editor.setPlainText(text)
            column.addWidget(editor)
            splitter.addWidget(container)
        layout.addWidget(splitter, 1)
        actions = QHBoxLayout()
        self.script_button = QPushButton("Go to script passage")
        self.voice_button = QPushButton("Go to transcript / voice time")
        self.script_button.clicked.connect(lambda: self.navigate("script"))
        self.voice_button.clicked.connect(lambda: self.navigate("voice"))
        close = QPushButton("Close")
        close.clicked.connect(self.reject)
        for button in (self.script_button, self.voice_button, close):
            actions.addWidget(button)
        layout.addLayout(actions)
        self.table.currentCellChanged.connect(self.select_mismatch)
        self.table.cellDoubleClicked.connect(lambda *_: self.navigate("script"))
        self.script_button.setEnabled(bool(mismatches))
        self.voice_button.setEnabled(bool(mismatches))
        if mismatches:
            self.table.setCurrentCell(0, 0)

    def select_mismatch(self, row, *_):
        if not 0 <= row < len(self.mismatches):
            return
        mismatch = self.selected_mismatch = self.mismatches[row]
        highlight_span(self.script_view, mismatch.script_start, mismatch.script_end)
        highlight_span(self.transcript_view, mismatch.transcript_start, mismatch.transcript_end)
        script_part = mismatch.script_text or "(no words at the script cursor)"
        transcript_part = mismatch.transcript_text or "(no words at the transcript cursor)"
        self.location.setText(f"Script: {script_part}\nTranscript: {transcript_part}")

    def navigate(self, destination):
        if self.selected_mismatch is not None:
            self.destination = destination
            self.accept()
