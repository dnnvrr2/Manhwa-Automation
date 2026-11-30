"""Frozen project/editor/audio engine; no Qt or transcription imports."""
import sys
from app.service.__main__ import main
from app.music_worker import main as music_worker_main
from app.gpu_effects import main as gpu_worker_main

if __name__ == "__main__":
    raise SystemExit(gpu_worker_main() if sys.argv[1:] == ['--effect-gpu-worker'] else
                     music_worker_main() if sys.argv[1:] == ['--music-download-worker'] else main())
