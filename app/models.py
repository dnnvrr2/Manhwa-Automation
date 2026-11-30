from __future__ import annotations
from dataclasses import asdict, dataclass, field
from pathlib import Path
from uuid import uuid4

EFFECTS = ("zoom_in", "slide_left", "slide_right", "slide_up", "slide_down")
ANCHORS = ("center", "top", "bottom", "left", "right", "custom")
DEFAULT_VOICE_SPEED = 1.25
DEFAULT_VOICE_PITCH = 2

@dataclass
class Word:
    text: str
    start: float
    end: float

@dataclass
class TranscriptSegment:
    text: str
    start: float
    end: float

@dataclass
class Caption:
    text: str
    start: float
    end: float
    words: list[Word]

@dataclass
class Panel:
    path: str
    original_file: str
    id: str = field(default_factory=lambda: str(uuid4()))
    sequence: int = 0
    start_time: float = 0.0
    end_time: float = 0.0
    marker_time: float | None = None
    effect: str = "zoom_in"
    effect_source: str = "auto"
    zoom_anchor: str = "center"
    crop_path: str = ""
    crop_rect: tuple[float, float, float, float] | None = None

    @property
    def duration(self) -> float: return max(0.0, self.end_time - self.start_time)
    @property
    def file(self) -> str: return Path(self.path).name
    @property
    def render_path(self) -> str: return self.crop_path or self.path

@dataclass
class CaptionSettings:
    font: str = "Montserrat"
    font_size: int = 96
    vertical_position: int = 960
    normal_color: str = "FFFFFF"
    highlight_color: str = "FFFF00"  # RGB yellow; ASS conversion happens on export.
    outline: int = 5
    shadow: int = 0
    all_caps: bool = True
    grouping: str = "2"
    horizontal_alignment: str = "center"
    horizontal_margin: int = 50
    font_weight: str = "Extra Bold"
    outline_color: str = "000000"
    shadow_color: str = "000000"
    timing_offset: float = 0.0
    highlight_mode: str = "word"

@dataclass
class Project:
    name: str = "Untitled Project"
    resolution: tuple[int, int] = (1080, 1920)
    fps: int = 30
    panels: list[Panel] = field(default_factory=list)
    audio_path: str = ""
    audio_cuts: list[tuple[float, float]] = field(default_factory=list)
    voice_speed: float = DEFAULT_VOICE_SPEED
    voice_pitch: int = DEFAULT_VOICE_PITCH
    transcript_path: str = ""
    script_text: str = ""
    source_words: list[Word] = field(default_factory=list)
    source_segments: list[TranscriptSegment] = field(default_factory=list)
    words: list[Word] = field(default_factory=list)
    segments: list[TranscriptSegment] = field(default_factory=list)
    captions: list[Caption] = field(default_factory=list)
    caption_settings: CaptionSettings = field(default_factory=CaptionSettings)
    background_music_path: str = ""
    background_music_volume: float = 0.16
    background_music_enabled: bool | None = None
    background_music_source_start: float = 0.0
    background_music_source_end: float = 0.0
    background_music_start: float = 0.0
    background_music_end: float = 0.0
    background_music_loop: bool = True
    background_music_fade_in: float = 0.0
    background_music_fade_out: float = 0.0
    background_music_ducking: bool = False
    background_music_duration: float = 0.0
    render_settings: dict = field(default_factory=dict)

    def renumber(self) -> None:
        for i, panel in enumerate(self.panels, 1): panel.sequence = i

    def to_dict(self) -> dict:
        data = asdict(self)
        data["caption_color_format"] = "rgb"
        return data

    @classmethod
    def from_dict(cls, data: dict) -> "Project":
        project = cls(name=data.get("name", "Untitled Project"), resolution=tuple(data.get("resolution", [1080, 1920])), fps=data.get("fps", 30))
        project.panels = [Panel(**p) for p in data.get("panels", [])]
        project.audio_path, project.transcript_path = data.get("audio_path", ""), data.get("transcript_path", "")
        project.audio_cuts = [tuple(cut) for cut in data.get("audio_cuts", [])]
        project.voice_speed = min(2.0, max(0.5, float(data.get("voice_speed", 1.0))))
        project.voice_pitch = min(12, max(-12, int(data.get("voice_pitch", 0))))
        project.words = [Word(**w) for w in data.get("words", [])]
        project.segments = [TranscriptSegment(**segment) for segment in data.get("segments", [])]
        project.script_text = data.get("script_text", "")
        project.source_words = [Word(**w) for w in data.get("source_words", data.get("words", []))]
        project.source_segments = [TranscriptSegment(**segment) for segment in data.get("source_segments", data.get("segments", []))]
        project.captions = [Caption(words=[Word(**w) for w in c["words"]], **{k:v for k,v in c.items() if k != "words"}) for c in data.get("captions", [])]
        caption_data = dict(data.get("caption_settings", {}))
        if data.get("caption_color_format") != "rgb":
            # Older projects stored picker colors as BGR hex values.
            for key in ("normal_color", "highlight_color", "outline_color", "shadow_color"):
                if key in caption_data:
                    value = str(caption_data[key]).upper().replace("#", "").zfill(6)[-6:]
                    caption_data[key] = value[4:6] + value[2:4] + value[0:2]
        project.caption_settings = CaptionSettings(**caption_data)
        project.background_music_path = data.get("background_music_path", "")
        project.background_music_volume = float(data.get("background_music_volume", 0.16))
        project.background_music_enabled = data.get('background_music_enabled')
        for field_name in ('background_music_source_start','background_music_source_end','background_music_start','background_music_end','background_music_fade_in','background_music_fade_out'):
            setattr(project, field_name, float(data.get(field_name, 0.0)))
        project.background_music_loop = data.get('background_music_loop', True)
        project.background_music_ducking = data.get('background_music_ducking', False)
        project.background_music_duration = float(data.get('background_music_duration', 0.0))
        project.render_settings = data.get("render_settings", {})
        project.renumber(); return project
