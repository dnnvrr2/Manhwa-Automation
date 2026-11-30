"""UI-independent field changes shared by project commands and edit history."""
from __future__ import annotations

import copy
import json
from dataclasses import dataclass
from typing import Any


@dataclass
class Change:
    label: str
    path: tuple[str | int, ...]
    before: Any
    after: Any
    existed: bool = True

    def apply(self, document: dict, forward: bool):
        if not self.path:
            value = copy.deepcopy(self.after if forward else self.before)
            document.clear()
            document.update(value)
            return
        target = document
        for key in self.path[:-1]:
            target = target[key]
        if not forward and not self.existed:
            del target[self.path[-1]]
        else:
            target[self.path[-1]] = copy.deepcopy(self.after if forward else self.before)

    @property
    def size(self):
        return len(json.dumps([self.before, self.after], ensure_ascii=False).encode('utf-8'))


class EditHistory:
    MAX_ENTRIES = 100
    MAX_BYTES = 64 * 1024 * 1024

    def __init__(self):
        self.undo: list[Change] = []
        self.redo: list[Change] = []

    def push(self, change: Change):
        self.undo.append(change)
        self.redo.clear()
        size = sum(item.size for item in self.undo)
        while len(self.undo) > self.MAX_ENTRIES or size > self.MAX_BYTES:
            size -= self.undo.pop(0).size
