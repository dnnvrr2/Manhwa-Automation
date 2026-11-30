"""Word-based transcript deletion without allowing untimed text insertion."""
from PySide6.QtCore import Qt, Signal
from PySide6.QtGui import QKeySequence
from PySide6.QtWidgets import QPlainTextEdit


class TranscriptEditor(QPlainTextEdit):
    deleteRequested = Signal()
    undoRequested = Signal()
    redoRequested = Signal()

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setReadOnly(True)

    def keyPressEvent(self, event):
        if event.matches(QKeySequence.Undo):
            self.undoRequested.emit()
        elif event.matches(QKeySequence.Redo):
            self.redoRequested.emit()
        elif event.matches(QKeySequence.Cut):
            self.copy()
            self.deleteRequested.emit()
        elif event.key() in (Qt.Key_Delete, Qt.Key_Backspace):
            self.deleteRequested.emit()
        else:
            super().keyPressEvent(event)

    def contextMenuEvent(self, event):
        menu = self.createStandardContextMenu()
        action = menu.addAction("Remove selected words and audio")
        action.setEnabled(self.textCursor().hasSelection())
        action.triggered.connect(self.deleteRequested.emit)
        menu.exec(event.globalPos())
        menu.deleteLater()
