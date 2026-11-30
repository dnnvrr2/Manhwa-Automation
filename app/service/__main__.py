"""Run with python -u -m app.service; stdout is reserved for the protocol."""
from __future__ import annotations

import json
import logging
import sys

from .protocol import MAX_MESSAGE_BYTES, failure, handle_message
from .projects import ProjectSession


def main() -> int:
    logging.basicConfig(stream=sys.stderr, level=logging.INFO)
    session = ProjectSession()
    try:
        return serve(session)
    finally:
        session.close()


def serve(session: ProjectSession) -> int:
    source = sys.stdin.buffer
    while True:
        line = source.readline(MAX_MESSAGE_BYTES + 1)
        if not line:
            return 0
        if len(line) > MAX_MESSAGE_BYTES:
            # Drain this request without accumulating an unbounded payload.
            while not line.endswith(b"\n"):
                line = source.readline(MAX_MESSAGE_BYTES + 1)
                if not line:
                    break
            response = failure(None, "MESSAGE_TOO_LARGE", "Requests must be at most 64 KiB including the newline.")
        else:
            try:
                response = handle_message(line, session)
            except Exception:
                logging.exception("Unhandled service request failure")
                response = failure(None, "INTERNAL_ERROR", "The engine could not handle this request.")
        try:
            print(json.dumps(response, ensure_ascii=True, allow_nan=False), flush=True)
        except (BrokenPipeError, OSError):
            return 0


if __name__ == "__main__":
    raise SystemExit(main())
