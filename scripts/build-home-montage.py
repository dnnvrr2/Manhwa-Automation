"""Build a small, silent homepage loop from original exports, without changing them."""
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / 'frontend' / 'public' / 'media'
DEST.mkdir(parents=True, exist_ok=True)
CACHE = ROOT / 'build' / 'home-montage'
CACHE.mkdir(parents=True, exist_ok=True)
NAMES = [
    'God-Tier Assassin I Am the Shadow 4.mp4',
    'All My Stars Lead to You.mp4',
    'My Passive Skills Hit Like a Truck 3 - slyver.mp4',
    'I Married The Dragon I Killed - dsnvr2.mp4',
    'The Glutton Devourer of Kings 2 - sylver.mp4',
    'MAGB 5 - denvnoir.mp4',
]
clips = []
for index, name in enumerate(NAMES):
    source = ROOT / 'output' / name
    if not source.is_file():
        continue
    meta = json.loads(subprocess.check_output(['ffprobe', '-v', 'error', '-show_format', '-of', 'json', str(source)]))
    start = min(10, float(meta['format']['duration']) * .2)
    clip = CACHE / f'{index:02}.mp4'
    subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', str(start), '-i', str(source), '-t', '3', '-an',
        '-vf', 'scale=432:768:force_original_aspect_ratio=increase,crop=432:768,setsar=1,fps=24,fade=t=in:d=0.18,fade=t=out:st=2.82:d=0.18',
        '-c:v', 'libx264', '-preset', 'fast', '-crf', '25', '-pix_fmt', 'yuv420p', str(clip)], check=True)
    clips.append(clip)
    print(f'Prepared {name}', flush=True)
listing = CACHE / 'clips.txt'
listing.write_text('\n'.join("file '" + item.as_posix() + "'" for item in clips), encoding='utf-8')
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', str(listing), '-c', 'copy', '-movflags', '+faststart', str(DEST / 'home-montage.mp4')], check=True)
subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-ss', '0.6', '-i', str(DEST / 'home-montage.mp4'), '-frames:v', '1', '-update', '1', str(DEST / 'home-montage.jpg')], check=True)
(DEST / 'home-montage-sources.json').write_text(json.dumps({'sources': NAMES, 'secondsPerClip': 3, 'muted': True}, indent=2), encoding='utf-8')
print(f'Saved {DEST / "home-montage.mp4"}', flush=True)
