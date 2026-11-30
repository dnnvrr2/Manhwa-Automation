import math
import shutil
import struct
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from app.core import update_transcript_from_script
from app.models import Panel, Project, Word
from app import renderer
from app.voice import render_voice_preview, voice_filter


class VoiceTests(unittest.TestCase):
    def test_speed_rescales_words_captions_and_panels_without_drift(self):
        project = Project(
            panels=[Panel("one", "one"), Panel("two", "two")],
            source_words=[Word("One", .2, .6), Word("two", 1.0, 1.4)],
            script_text="One\ntwo",
            voice_speed=2.0,
            voice_pitch=0,
        )
        update_transcript_from_script(project)
        self.assertEqual([(word.start, word.end) for word in project.words], [(.1, .3), (.5, .7)])
        self.assertEqual([(panel.start_time, panel.end_time) for panel in project.panels], [(.1, .3), (.5, .7)])
        self.assertEqual(project.captions[1].start, .5)
        project.voice_speed = .5
        update_transcript_from_script(project)
        self.assertEqual([(word.start, word.end) for word in project.words], [(.4, 1.2), (2.0, 2.8)])
        self.assertEqual(project.source_words[0].start, .2)
        restored = Project.from_dict(project.to_dict())
        self.assertEqual((restored.voice_speed, restored.voice_pitch), (.5, 0))

    def test_voice_filter_changes_pitch_then_tempo(self):
        chain = voice_filter(1.25, 12)
        self.assertIn("asetrate=96000.000000", chain)
        self.assertIn("atempo=0.500000", chain)
        self.assertTrue(chain.endswith("atempo=1.250000"))
        self.assertEqual(voice_filter(1.0, 0), "anull")

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg is required for audio processing")
    def test_processed_preview_has_new_duration_and_pitch(self):
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory) / "source.wav", Path(directory) / "preview.wav"
            with wave.open(str(source), "wb") as writer:
                writer.setnchannels(1); writer.setsampwidth(2); writer.setframerate(16000)
                writer.writeframes(b"".join(struct.pack("<h", round(10000 * math.sin(2 * math.pi * 440 * n / 16000)))
                                            for n in range(16000)))
            render_voice_preview(str(source), str(output), 2.0, 12)
            with wave.open(str(output), "rb") as reader:
                duration = reader.getnframes() / reader.getframerate()
                channels = reader.getnchannels()
                samples = reader.readframes(reader.getnframes())
                values = struct.unpack("<" + "h" * (len(samples) // 2), samples)[::channels]
                crossings = sum(values[index - 1] <= 0 < values[index]
                                for index in range(1, len(values)))
                frequency = crossings / duration
            self.assertAlmostEqual(duration, .5, delta=.04)
            self.assertAlmostEqual(frequency, 880, delta=80)

    def test_render_applies_voice_filter_with_background_music(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            image, audio, music = (root / name for name in ("panel.png", "voice.wav", "music.mp3"))
            for path in (image, audio, music): path.write_bytes(b"test")
            project = Project(panels=[Panel(str(image), image.name, start_time=0, end_time=1)],
                              audio_path=str(audio), words=[Word("Hello", 0, 1)],
                              voice_speed=1.25, voice_pitch=-3,
                              background_music_path=str(music))
            commands = []
            with patch("app.renderer.shutil_which", return_value="ffmpeg"), \
                 patch("app.renderer._run", side_effect=lambda command, cancel=None: commands.append(command)):
                renderer.render(project, str(root / "out.mp4"), preview=True)
            final = commands[-1]
            chain = final[final.index("-filter_complex") + 1]
            self.assertIn(voice_filter(1.25, -3), chain)
            self.assertIn("amix=inputs=2", chain)


if __name__ == "__main__":
    unittest.main()
