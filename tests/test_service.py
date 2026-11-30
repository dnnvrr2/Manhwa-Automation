from __future__ import annotations

import json
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

from app.service.protocol import MAX_MESSAGE_BYTES, handle_message
from app.service.music_downloads import MUSIC_COMMANDS
from app.service.projects import ProjectSession, ProjectReadError

ROOT = Path(__file__).resolve().parents[1]


def request(**changes):
    payload = {"version": 1, "id": "request-1", "command": "service.handshake", "params": {}}
    payload.update(changes)
    return json.dumps(payload)


class ServiceProtocolTests(unittest.TestCase):
    def test_handshake_echoes_id_and_advertises_only_available_commands(self):
        response = handle_message(request())
        self.assertTrue(response["ok"])
        self.assertEqual(response["id"], "request-1")
        self.assertEqual(response["result"]["protocolVersion"], 1)
        self.assertEqual(response["result"]["capabilities"], ["service.handshake", "service.status", "project.create", "project.open", "project.panels", "project.timeline", "project.preview", "project.effect-frame", "playback.prepare", "playback.status", "project.recovery", "project.rename", "panel.motion", "panel.move", "project.undo", "project.redo", "project.save", "panel.import", "panel.organize", "panel.settings", "panel.timing", "panel.duration", "panel.crop", "panel.order", "panel.marker", "script.replace", "script.import", "narration.import", "transcript.import", "project.story", "transcript.cut", "audio.settings", "music.import", "music.settings", "music.remove", "project.audio", "caption.settings", "project.export", "project.panel-copies", *MUSIC_COMMANDS])

    def test_rejects_malformed_or_unsupported_envelopes(self):
        cases = [
            ("not-json", "INVALID_JSON"),
            (b"\xff", "INVALID_JSON"),
            ("[]", "INVALID_REQUEST"),
            (request(id=""), "INVALID_REQUEST"),
            (request(id=12), "INVALID_REQUEST"),
            (request(id="x" * 129), "INVALID_REQUEST"),
            (request(version=True), "VERSION_MISMATCH"),
            (request(version=2), "VERSION_MISMATCH"),
            (request(params=[]), "INVALID_REQUEST"),
            (request(command=123), "INVALID_REQUEST"),
            (request(extra="field"), "INVALID_REQUEST"),
            (request(command="shell.run"), "UNKNOWN_COMMAND"),
            (request(params={"path": "C:/private"}), "INVALID_PARAMS"),
        ]
        for message, code in cases:
            with self.subTest(message=message):
                response = handle_message(message)
                self.assertFalse(response["ok"])
                self.assertEqual(response["error"]["code"], code)

    def test_process_recovers_after_bad_requests_and_exits_on_eof(self):
        incoming = b"bad-json\n" + b"x" * (MAX_MESSAGE_BYTES + 100) + b"\n"
        incoming += (request(id="after-error", command="service.status") + "\n").encode()
        result = subprocess.run([sys.executable, "-u", "-m", "app.service"], cwd=ROOT,
                                input=incoming, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr.decode(errors="replace"))
        responses = [json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual(len(responses), 3)
        self.assertEqual(responses[0]["error"]["code"], "INVALID_JSON")
        self.assertEqual(responses[1]["error"]["code"], "MESSAGE_TOO_LARGE")
        self.assertTrue(responses[2]["ok"])
        self.assertEqual(responses[2]["id"], "after-error")


class ProjectSnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="manhwa-project-test-")
        self.directory = Path(self.temp.name)
        self.session = ProjectSession()

    def tearDown(self):
        self.temp.cleanup()

    def write_project(self, data, filename="project.json"):
        source = self.directory / filename
        source.write_text(json.dumps(data), encoding="utf-8")
        return source

    def test_relative_media_crop_fallback_and_missing_paths(self):
        (self.directory / "original.png").write_bytes(b"image")
        (self.directory / "crop.png").write_bytes(b"crop")
        source = self.write_project({"name": "Panels", "script_text": "First line\n\nSecond line", "panels": [
            {"path": "original.png", "crop_path": "crop.png", "start_time": 1, "end_time": 2},
            {"path": "original.png", "crop_path": "gone.png"},
            {"path": "missing.png"},
            {"path": "missing-source.png", "crop_path": "crop.png"},
            {"path": "project.json"},
        ], "audio_path": "missing.wav"})
        before = source.read_bytes()
        summary = self.session.open(str(source))
        panels = self.session.page(summary["projectId"], 0, 40)["panels"]
        self.assertTrue(panels[0]["cropped"])
        self.assertEqual(panels[0]["mediaPath"], str(self.directory / "crop.png"))
        self.assertEqual(panels[1]["issue"], "crop-unavailable")
        self.assertEqual(panels[1]["mediaPath"], str(self.directory / "original.png"))
        self.assertEqual(panels[2]["issue"], "image-missing")
        self.assertEqual(panels[3]["issue"], "source-missing")
        self.assertEqual(panels[4]["issue"], "image-unsupported")
        self.assertEqual(panels[1]["narration"], "Second line")
        self.assertTrue(summary["audioMissing"])
        self.assertEqual(summary["missingPanelCount"], 2)
        self.assertEqual(summary['readiness'], {'hasNarration': True, 'paragraphCount': 2, 'wordCount': 0,
                                                 'captionCount': 0, 'firstPanelIssue': 1})
        self.assertEqual(source.read_bytes(), before)

    def test_large_project_pages_keep_original_order_and_stay_bounded(self):
        source = self.write_project({"panels": [{"path": f"{i}.png", "id": str(i), "sequence": 2000 - i} for i in range(2000)],
                                     "future_metadata": {"keep": "x" * 70000}})
        before = hashlib.sha256(source.read_bytes()).hexdigest()
        summary = self.session.open(str(source))
        page = self.session.page(summary["projectId"], 1970, 40)
        self.assertEqual([p["id"] for p in page["panels"]], [str(i) for i in range(1970, 2000)])
        self.assertLess(len(json.dumps(page).encode()), MAX_MESSAGE_BYTES)
        self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(), before)

    def test_long_panel_metadata_reduces_page_length_without_skipping_panels(self):
        source = self.write_project({"panels": [{"path": f"{i}-" + "x" * 4000 + ".png"} for i in range(40)]})
        summary = self.session.open(str(source))
        offset = 0
        while offset < 40:
            page = self.session.page(summary["projectId"], offset, 40)
            self.assertGreater(len(page["panels"]), 0)
            self.assertLess(len(json.dumps(page).encode()), MAX_MESSAGE_BYTES)
            self.assertEqual(page["panels"][0]["index"], offset)
            offset += len(page["panels"])
        self.assertEqual(offset, 40)

    def test_invalid_open_retains_current_snapshot_and_invalid_pages_are_rejected(self):
        source = self.write_project({"panels": []})
        summary = self.session.open(str(source))
        for data in [{}, {"panels": "no"}, {"panels": [None]}, {"panels": [], "fps": float("nan")},
                     {"panels": [], "resolution": [0, 1920]}, {"panels": [{"path": 12}]},
                     {"panels": [{"path": "字" * 8000 + ".png"}]}]:
            with self.subTest(data=data):
                with self.assertRaises(ProjectReadError): self.session.open(str(self.write_project(data, "bad.json")))
                self.assertEqual(self.session.summary, summary)
        for project_id, offset, limit in [("old", 0, 40), (summary["projectId"], -1, 40),
                                          (summary["projectId"], True, 40), (summary["projectId"], 0, 41)]:
            with self.assertRaises(ProjectReadError): self.session.page(project_id, offset, limit)

    def test_project_protocol_survives_invalid_open_and_checks_params(self):
        source = self.write_project({"panels": [{"path": "missing.png"}]})
        opened = handle_message(request(command="project.open", params={"path": str(source)}), self.session)
        self.assertTrue(opened["ok"])
        project_id = opened["result"]["projectId"]
        for params in [{}, {"projectId": project_id, "offset": False, "limit": 40},
                       {"projectId": project_id, "offset": 0, "limit": 0}]:
            self.assertFalse(handle_message(request(command="project.panels", params=params), self.session)["ok"])
        response = handle_message(request(command="project.panels", params={"projectId": project_id, "offset": 0, "limit": 40}), self.session)
        self.assertTrue(response["ok"])

    def test_repository_projects_open_without_file_changes(self):
        for source in (ROOT / "projects").glob("*.json"):
            with self.subTest(project=source.name):
                before = source.read_bytes()
                raw = json.loads(before.decode("utf-8-sig"))
                summary = self.session.open(str(source))
                self.assertEqual(summary["panelCount"], len(raw["panels"]))
                page = self.session.page(summary["projectId"], 0, 40)
                self.assertEqual(len(page["panels"]), min(40, len(raw["panels"])))
                if raw["panels"]:
                    self.assertEqual(page["panels"][0]["startTime"], raw["panels"][0].get("start_time", 0))
                self.assertEqual(source.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
