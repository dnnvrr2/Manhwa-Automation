import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from app.core import update_transcript_from_script
from app.models import Project
from app.phonon import PhononError, parse_phonon_words, transcribe_with_phonon


class PhononTests(unittest.TestCase):
    def test_official_cli_word_shape_preserves_text_and_times(self):
        words = parse_phonon_words({"text": "Hello, world.", "words": [
            {"text": "Hello,", "start": .32, "end": .48},
            {"text": "world.", "start": .7, "end": 1.04},
        ], "truncated": False})
        self.assertEqual([(word.text, word.start, word.end) for word in words],
                         [("Hello,", .32, .48), ("world.", .7, 1.04)])

    def test_rejects_truncated_or_missing_timestamps(self):
        with self.assertRaisesRegex(PhononError, "truncated"):
            parse_phonon_words({"truncated": True, "words": [{"text": "Hello", "start": 0, "end": .3}]})
        with self.assertRaisesRegex(PhononError, "no word timestamps"):
            parse_phonon_words({"words": None})

    def test_zero_duration_boundary_words_preserve_full_transcript_and_speed_timing(self):
        items = [
            {"text": "Before.", "start": 188.8, "end": 189.1},
            *({"text": text, "start": 189.23, "end": 189.23}
              for text in ("I'm", "not", "sure", "if", "you're")),
            {"text": "After.", "start": 189.4, "end": 190.0},
        ]
        words = parse_phonon_words({"words": items, "truncated": False})
        self.assertEqual([word.text for word in words], [item["text"] for item in items])
        self.assertEqual([(word.start, word.end) for word in words[1:6]], [(189.23, 189.23)] * 5)
        project = Project(source_words=words, voice_speed=1.25)
        update_transcript_from_script(project)
        self.assertEqual([word.text for caption in project.captions for word in caption.words],
                         [item["text"] for item in items])
        self.assertEqual(project.words[-1].end, 152.0)
        self.assertEqual(project.source_words[-1].end, 190.0)

    def test_rejects_corrupted_times_while_allowing_zero_duration(self):
        for start, end in ((-.1, .2), (.5, .4), (float("nan"), .2), (0, float("inf"))):
            with self.subTest(start=start, end=end), self.assertRaisesRegex(PhononError, "invalid word timestamp"):
                parse_phonon_words({"words": [{"text": "Word", "start": start, "end": end}]})

    def test_wav_uses_explicit_phonon_2_cli_json(self):
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            audio = Path(directory) / "voice.wav"
            audio.write_bytes(b"test")
            response = type("Response", (), {"returncode": 0, "stdout": json.dumps({
                "words": [{"text": "Hero", "start": .1, "end": .5}], "truncated": False,
            }), "stderr": ""})()
            with patch("app.phonon.find_fermion", return_value="fermion.exe"), \
                 patch("app.phonon.subprocess.run", return_value=response) as run:
                words = transcribe_with_phonon(str(audio))
            self.assertEqual(words[0].text, "Hero")
            self.assertEqual(run.call_args.args[0], ["fermion.exe", "transcribe", "phonon-2", str(audio), "--json"])

    def test_mp3_is_converted_before_transcription(self):
        with tempfile.TemporaryDirectory(dir=Path.cwd()) as directory:
            audio = Path(directory) / "voice.mp3"
            audio.write_bytes(b"test")
            converted = type("Response", (), {"returncode": 0, "stdout": "", "stderr": ""})()
            transcribed = type("Response", (), {"returncode": 0, "stdout": json.dumps({
                "words": [{"text": "Hero", "start": .1, "end": .5}], "truncated": False,
            }), "stderr": ""})()
            with patch("app.phonon.find_fermion", return_value="fermion.exe"), \
                 patch("app.phonon.shutil.which", return_value="ffmpeg.exe"), \
                 patch("app.phonon.subprocess.run", side_effect=[converted, transcribed]) as run:
                transcribe_with_phonon(str(audio))
            conversion = run.call_args_list[0].args[0]
            transcription = run.call_args_list[1].args[0]
            self.assertEqual(conversion[0], "ffmpeg.exe")
            self.assertEqual(conversion[conversion.index("-i") + 1], str(audio))
            self.assertEqual(transcription[:3], ["fermion.exe", "transcribe", "phonon-2"])
            self.assertTrue(transcription[3].endswith("narration.wav"))


if __name__ == "__main__":
    unittest.main()
