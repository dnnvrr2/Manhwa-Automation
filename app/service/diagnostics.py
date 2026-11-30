"""Small local dependency probes for the Help panel; no downloads or repairs."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from functools import lru_cache

from app.phonon import find_fermion


@lru_cache(maxsize=1)
def dependencies():
    messages = []
    from PIL import __version__ as pillow_version
    messages.append(f'Image processing library: Pillow {pillow_version}.')
    ffmpeg = os.environ.get('MANHWA_FFMPEG') or shutil.which('ffmpeg')
    if not ffmpeg:
        messages.append('Video engine: missing FFmpeg. Restore resources/tools/ffmpeg.exe in the installed app, then restart.')
    else:
        try:
            args = dict(stdin=subprocess.DEVNULL, capture_output=True, text=True, errors='replace', timeout=5,
                        creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            version = subprocess.run([ffmpeg, '-version'], **args)
            filters = subprocess.run([ffmpeg, '-hide_banner', '-filters'], **args)
            encoders = subprocess.run([ffmpeg, '-hide_banner', '-encoders'], **args)
            if any(p.returncode for p in (version, filters, encoders)) or 'subtitles' not in filters.stdout or 'libx264' not in encoders.stdout or 'aac' not in encoders.stdout:
                messages.append('Video engine: this FFmpeg build lacks required subtitles/H.264/AAC support. Restore the supplied build.')
            else:
                messages.append('Video engine: ' + version.stdout.splitlines()[0][:200] + '. Caption and MP4 support available.')
        except (OSError, subprocess.SubprocessError):
            messages.append('Video engine: could not run FFmpeg. Keep the complete app folder together and reinstall or restore it.')
    ffprobe = os.environ.get('MANHWA_FFPROBE') or shutil.which('ffprobe')
    if not ffprobe:
        bundled_ffmpeg = os.environ.get('MANHWA_FFMPEG')
        sibling = Path(bundled_ffmpeg).with_name('ffprobe.exe' if os.name == 'nt' else 'ffprobe') if bundled_ffmpeg else None
        ffprobe = str(sibling) if sibling and sibling.is_file() else None
    messages.append('Audio inspection: FFprobe available.' if ffprobe and Path(ffprobe).is_file() else 'Audio inspection: FFprobe is missing; music import and excerpt editing need the media tools.')
    messages.append('Local recognition: runtime detected; a model and first-run network access may still be needed.' if find_fermion()
                    else 'Local recognition: optional Fermion runtime is missing. Import ElevenLabs JSON instead, or follow the setup guide and restart.')
    fonts = Path(os.environ.get('SystemRoot', 'C:/Windows')) / 'Fonts'
    user_fonts = Path(os.environ.get('LOCALAPPDATA', tempfile.gettempdir())) / 'Microsoft/Windows/Fonts'
    try:
        montserrat = any('montserrat' in p.name.lower() for folder in (fonts, user_fonts) if folder.is_dir() for p in folder.iterdir())
    except OSError:
        montserrat = False
    messages.append('Caption fonts: Montserrat files detected. Render preview confirms the selected font and weight.' if montserrat
                    else 'Caption fonts: Montserrat was not found. Install it or choose an installed font such as Arial, then confirm with Render preview.')
    try:
        with tempfile.TemporaryDirectory(prefix='manhwa-diagnostic-') as folder:
            (Path(folder) / 'probe').write_bytes(b'ok')
        messages.append('Temporary storage: writable. Export destinations and project recovery are checked when used.')
    except OSError:
        messages.append('Temporary storage: unavailable. Free space and check your Windows TEMP folder permissions, then restart.')
    messages.append('This is an unsigned release candidate. Recognition models, fonts, and user music are separate dependencies.')
    return messages
