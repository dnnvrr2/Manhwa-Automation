from __future__ import annotations
import json, re, uuid
from dataclasses import dataclass
from difflib import SequenceMatcher
from pathlib import Path
from .models import Caption, Panel, Project, TranscriptSegment, Word, EFFECTS
from .voice import cut_time, merge_cuts

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

def parse_elevenlabs(path: str) -> tuple[str, list[Word]]:
    language, words, _ = parse_elevenlabs_with_segments(path)
    return language, words

def parse_elevenlabs_with_segments(path: str) -> tuple[str, list[Word], list[TranscriptSegment]]:
    try: data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e: raise ValueError(f"Cannot read JSON: {e}") from e
    words, segments = [], []
    for segment in data.get("segments", []):
        if all(key in segment for key in ("text", "start_time", "end_time")) and str(segment["text"]).strip():
            segments.append(TranscriptSegment(str(segment["text"]).strip(), float(segment["start_time"]), float(segment["end_time"])))
        for item in segment.get("words", []):
            text = str(item.get("text", ""))
            if text.strip() and "start_time" in item and "end_time" in item:
                words.append(Word(text.strip(), float(item["start_time"]), float(item["end_time"])))
    if not words: raise ValueError("No timestamped spoken words found. Export ElevenLabs JSON with timestamps enabled.")
    return str(data.get("language_code", "")), words, segments

def group_captions(words: list[Word], grouping: str = "auto", uppercase: bool = True) -> list[Caption]:
    size = {"2": 2, "3": 3, "4": 4}.get(str(grouping), 0)
    result, i = [], 0
    while i < len(words):
        take = size or (3 if i + 3 <= len(words) and not words[i + 1].text.endswith((".", "!", "?", ",")) else 2)
        batch = words[i:i + take]
        if len(batch) == 1 and result:
            previous = result.pop(); batch = previous.words + batch
        text = " ".join(w.text for w in batch)
        result.append(Caption(text.upper() if uppercase else text, batch[0].start, batch[-1].end, batch))
        i += take
    return result

def script_paragraphs(script: str) -> list[list[str]]:
    """Each nonblank physical line is one narration paragraph."""
    return [line.split() for line in script.splitlines() if line.strip()]

def normalized_word(token: str) -> str:
    return re.sub(r"\W+", "", token, flags=re.UNICODE).casefold()

@dataclass(frozen=True)
class ScriptMismatch:
    kind: str
    script_text: str
    transcript_text: str
    script_start: int
    script_end: int
    transcript_start: int
    transcript_end: int
    paragraph_start: int
    paragraph_end: int
    line_start: int
    line_end: int
    start: float
    end: float

def script_mismatches(script: str, transcript_words: list[Word]) -> list[ScriptMismatch]:
    """Compare original recognition with script; offsets refer to the displayed text.

    Case and punctuation follow the same normalization as timestamp alignment.
    Empty spans mark an insertion point, anchored to the next word (or the end).
    Times always refer to the original voice, before speed adjustments.
    """
    matches = list(re.finditer(r"\S+", script))
    if not matches or not transcript_words:
        return []
    locations = []
    paragraph = 0
    for line_number, line in enumerate(script.splitlines(keepends=True), 1):
        if line.strip():
            paragraph += 1
            locations.extend((paragraph, line_number) for _ in line.split())
    transcript = " ".join(word.text for word in transcript_words)
    source_spans, position = [], 0
    for word in transcript_words:
        source_spans.append((position, position + len(word.text)))
        position += len(word.text) + 1
    source = [normalized_word(word.text) for word in transcript_words]
    target = [normalized_word(match.group()) for match in matches]
    result = []
    for operation, source_start, source_end, target_start, target_end in SequenceMatcher(
        None, source, target, autojunk=False
    ).get_opcodes():
        if operation == "equal":
            continue
        script_start = matches[target_start].start() if target_start < len(matches) else matches[-1].end()
        script_end = matches[target_end - 1].end() if target_end > target_start else script_start
        transcript_start = source_spans[source_start][0] if source_start < len(source_spans) else len(transcript)
        transcript_end = source_spans[source_end - 1][1] if source_end > source_start else transcript_start
        first_location = locations[min(target_start, len(locations) - 1)]
        last_location = locations[target_end - 1] if target_end > target_start else first_location
        if source_start < source_end:
            start, end = transcript_words[source_start].start, transcript_words[source_end - 1].end
        else:
            start = transcript_words[source_start - 1].end if source_start else 0.0
            end = max(start, transcript_words[source_start].start) if source_start < len(transcript_words) else start
        result.append(ScriptMismatch(
            {"replace": "Different words", "insert": "Missing from transcript", "delete": "Extra in transcript"}[operation],
            script[script_start:script_end], transcript[transcript_start:transcript_end],
            script_start, script_end, transcript_start, transcript_end,
            first_location[0], last_location[0], first_location[1], last_location[1], start, end,
        ))
    return result

def align_script_words(script: str, transcript_words: list[Word]) -> tuple[list[Word], list[TranscriptSegment]]:
    """Use script wording and paragraph breaks with word times from speech recognition."""
    paragraphs = script_paragraphs(script)
    tokens = [token for paragraph in paragraphs for token in paragraph]
    if not tokens or not transcript_words:
        return [], []

    source = [normalized_word(word.text) for word in transcript_words]
    target = [normalized_word(token) for token in tokens]
    timings: list[tuple[float, float]] = [(0.0, 0.0)] * len(tokens)
    for operation, source_start, source_end, target_start, target_end in SequenceMatcher(
        None, source, target, autojunk=False
    ).get_opcodes():
        if operation == "equal":
            for offset in range(target_end - target_start):
                word = transcript_words[source_start + offset]
                timings[target_start + offset] = (word.start, word.end)
        elif operation != "delete":
            count = target_end - target_start
            if source_end - source_start == count:
                for offset in range(count):
                    word = transcript_words[source_start + offset]
                    timings[target_start + offset] = (word.start, word.end)
                continue
            if source_start < source_end:
                # Changed wording occupies the same spoken interval.
                start = transcript_words[source_start].start
                end = transcript_words[source_end - 1].end
            else:
                # Extra script words use the silence between adjacent anchors.
                before = transcript_words[source_start - 1] if source_start else None
                after = transcript_words[source_start] if source_start < len(transcript_words) else None
                start = before.end if before else 0.0
                end = after.start if after else transcript_words[-1].end
                if end <= start:
                    # No spoken interval supports these script words. Mark
                    # them untimed instead of overlapping a recognized word
                    # (or squeezing an entire missing ending into that word).
                    end = start
            step = max(0.0, end - start) / count
            for offset in range(count):
                timings[target_start + offset] = (start + step * offset, start + step * (offset + 1))

    words = [Word(token, *timing) for token, timing in zip(tokens, timings)]
    segments = []
    offset = 0
    for paragraph in paragraphs:
        batch = words[offset:offset + len(paragraph)]
        segments.append(TranscriptSegment(" ".join(paragraph), batch[0].start, batch[-1].end))
        offset += len(paragraph)
    return words, segments

def captions_for_project(project: Project) -> list[Caption]:
    settings = project.caption_settings
    paragraphs = script_paragraphs(project.script_text)
    if not paragraphs or not project.words:
        return group_captions(project.words, settings.grouping, settings.all_caps)
    captions = []
    offset = 0
    for paragraph in paragraphs:
        batch = project.words[offset:offset + len(paragraph)]
        if batch:
            captions.extend(group_captions(batch, settings.grouping, settings.all_caps))
        offset += len(paragraph)
    return captions

def update_transcript_from_script(project: Project) -> None:
    """Rebuild derived transcript, captions, and panel times from raw import plus script."""
    if not project.source_words and project.words:
        project.source_words = list(project.words)
        project.source_segments = list(project.segments)
    if not project.source_words:
        return
    project.audio_cuts = merge_cuts(project.audio_cuts)
    if script_paragraphs(project.script_text):
        project.words, project.segments = align_script_words(project.script_text, project.source_words)
    else:
        project.words = list(project.source_words)
        project.segments = list(project.source_segments)
    speed = project.voice_speed
    project.words = [Word(w.text, cut_time(w.start, project.audio_cuts), cut_time(w.end, project.audio_cuts)) for w in project.words]
    project.segments = [TranscriptSegment(s.text, cut_time(s.start, project.audio_cuts), cut_time(s.end, project.audio_cuts)) for s in project.segments]
    project.words = [Word(word.text, word.start / speed, word.end / speed) for word in project.words]
    project.segments = [TranscriptSegment(segment.text, segment.start / speed, segment.end / speed)
                        for segment in project.segments]
    project.captions = captions_for_project(project)
    assign_timings(project.panels, project.words, project.segments)


def delete_transcript_words(project: Project, first: int, last: int) -> None:
    """Delete a word range, keeping cut coordinates in the original audio clock."""
    if not 0 <= first < last <= len(project.source_words):
        raise ValueError("Select transcript words to remove.")
    removed = project.source_words[first:last]
    # Remove corresponding script tokens, including corrected spellings when
    # a replacement has a one-to-one word alignment. Preserve paragraph breaks.
    matches = list(re.finditer(r"\S+", project.script_text))
    spans = []
    for op, a, b, c, d in SequenceMatcher(None,
            [normalized_word(w.text) for w in project.source_words],
            [normalized_word(m.group()) for m in matches], autojunk=False).get_opcodes():
        if op == "equal" or (op == "replace" and b - a == d - c):
            spans.extend((matches[c + i - a].start(), matches[c + i - a].end())
                         for i in range(max(a, first), min(b, last)))
        elif op == "replace" and first <= a and b <= last:
            spans.extend((m.start(), m.end()) for m in matches[c:d])
    for start, end in reversed(spans):
        project.script_text = project.script_text[:start] + project.script_text[end:]
    project.script_text = "\n".join(re.sub(r"[^\S\n]+", " ", line).strip() for line in project.script_text.split("\n"))
    project.audio_cuts = merge_cuts([*project.audio_cuts, (removed[0].start, removed[-1].end)])
    del project.source_words[first:last]
    project.source_segments = []
    project.words = []; project.segments = []; project.captions = []
    if project.source_words:
        update_transcript_from_script(project)
    else:
        for panel in project.panels:
            panel.start_time = panel.end_time = 0.0

def assign_timings(panels: list[Panel], words: list[Word], segments: list[TranscriptSegment] | None = None) -> None:
    if not panels: return
    if segments:
        for index, panel in enumerate(panels):
            if index < len(segments):
                panel.start_time, panel.end_time = segments[index].start, segments[index].end
            else:
                panel.start_time = panel.end_time = 0.0
        return
    duration = words[-1].end if words else len(panels) * 3.0
    targets = [duration * i / len(panels) for i in range(1, len(panels))]
    cuts = []
    for target in targets:
        candidates = [w.end for w in words if w.end >= 0.4 and w.end <= duration - 0.4]
        cuts.append(min(candidates, key=lambda x: abs(x - target)) if candidates else target)
    bounds = [0.0] + cuts + [duration]
    for panel, start, end in zip(panels, bounds, bounds[1:]): panel.start_time, panel.end_time = start, end

def safe_pan_bounds(source_width: int, source_height: int, output_width: int, output_height: int, zoom: float = 1.15) -> tuple[float, float]:
    """Return normalized (0..1) horizontal/vertical movement headroom after cover scaling."""
    if min(source_width, source_height, output_width, output_height) <= 0 or zoom < 1:
        raise ValueError("Dimensions must be positive and zoom must be at least 1.")
    cover = max(output_width / source_width, output_height / source_height)
    scaled_w, scaled_h = source_width * cover * zoom, source_height * cover * zoom
    return (max(0.0, (scaled_w - output_width) / scaled_w), max(0.0, (scaled_h - output_height) / scaled_h))

def assign_effects(panels: list[Panel]) -> None:
    for i, panel in enumerate(panels):
        if panel.effect_source == "auto": panel.effect = EFFECTS[i % len(EFFECTS)]

def set_effect(panels: list[Panel], index: int, effect: str) -> None:
    if effect not in EFFECTS: raise ValueError("Unknown effect")
    panels[index].effect, panels[index].effect_source = effect, "manual"

def save_project(project: Project, path: str) -> None:
    destination = Path(path)
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(project.to_dict(), indent=2), encoding="utf-8")

def load_project(path: str) -> Project:
    return Project.from_dict(json.loads(Path(path).read_text(encoding="utf-8")))

def missing_sources(project: Project) -> list[str]:
    paths = [p.path for p in project.panels] + ([project.audio_path] if project.audio_path else [])
    return [path for path in paths if path and not Path(path).exists()]

def validate_render(project: Project) -> list[str]:
    from .image_video import images_only
    if images_only(project):
        return ([] if project.panels else ["Add at least one panel."]) + [f"Panel source is missing: {Path(p.render_path).name}" for p in project.panels if not Path(p.render_path).is_file()]
    problems = []
    if not project.panels: problems.append("Add at least one panel.")
    if not project.audio_path: problems.append("Import narration audio.")
    elif not Path(project.audio_path).exists(): problems.append("Narration audio file is missing.")
    if not project.words: problems.append("Import a timestamped transcript or transcribe the narration with Phonon 2.")
    if project.script_text and project.source_words and any(
        mismatch.kind == "Missing from transcript" and mismatch.end <= mismatch.start
        for mismatch in script_mismatches(project.script_text, project.source_words)
    ):
        problems.append("Some script words have no transcript timing. Review the missing passages and retranscribe the narration before rendering.")
    if project.segments and len(project.panels) != len(project.segments):
        unit = "script paragraph" if script_paragraphs(project.script_text) else "narration segment"
        problems.append(f"Panel count ({len(project.panels)}) must match {unit} count ({len(project.segments)}).")
    problems.extend(f"Panel source is missing: {Path(path).name}" for path in missing_sources(project) if path != project.audio_path)
    if any(panel.duration <= 0 for panel in project.panels): problems.append("One or more panel durations are invalid. Recalculate timing.")
    return problems

def safe_rename(panels: list[Panel]) -> None:
    sources = {str(Path(p.path).resolve()) for p in panels}
    for panel in panels:
        source = Path(panel.path)
        destination = source.with_name(f"{panel.sequence:03d}{source.suffix.lower()}")
        if destination.exists() and str(destination.resolve()) not in sources:
            raise FileExistsError(f"Destination already exists: {destination}")
    staged = []
    for panel in panels:
        src = Path(panel.path)
        if not src.exists(): raise FileNotFoundError(src)
        temp = src.with_name(f".__manhwa_{uuid.uuid4().hex}{src.suffix}")
        src.rename(temp); staged.append((panel, src, temp))
    moved = []
    try:
        for panel, src, temp in staged:
            dest = temp.with_name(f"{panel.sequence:03d}{temp.suffix.lower()}")
            temp.rename(dest); moved.append((panel, src, dest)); panel.path = str(dest)
    except Exception:
        for panel, src, dest in reversed(moved):
            if dest.exists(): dest.rename(src); panel.path = str(src)
        for panel, src, temp in staged:
            if temp.exists(): temp.rename(src); panel.path = str(src)
        raise

def edit_plan(project: Project) -> dict:
    duration = project.words[-1].end if project.words else max((p.end_time for p in project.panels), default=0)
    return {"duration": duration, "panels": [{"id":p.id,"sequence":p.sequence,"file":p.path,"start":p.start_time,"end":p.end_time,"effect":p.effect,"zoom_anchor":p.zoom_anchor} for p in project.panels], "captions": [{"text":c.text,"start":c.start,"end":c.end,"words":[w.__dict__ for w in c.words]} for c in project.captions]}

def write_ass(project: Project, path: str) -> None:
    s = project.caption_settings
    def color(value: str, fallback: str) -> str:
        value = str(value or fallback).upper().replace("#", "")
        rgb = value.zfill(6)[-6:]
        return rgb[4:6] + rgb[2:4] + rgb[0:2]  # ASS expects BGR, while settings use RGB.
    normal = color(s.normal_color, "FFFFFF")
    highlight = color(s.highlight_color, "FFFF00")
    outline_color = color(s.outline_color, "000000")
    shadow_color = color(s.shadow_color, "000000")
    alignment = {"left": 1, "center": 2, "right": 3}.get(s.horizontal_alignment, 2)
    margin = max(0, int(s.horizontal_margin))
    vertical_margin = max(0, min(1920, 1920 - int(s.vertical_position)))
    weight = {"Regular": 400, "Medium": 500, "Bold": 700, "Extra Bold": 800}.get(s.font_weight, 700)
    # libass otherwise substitutes Montserrat Bold for the ExtraBold weight.
    font_name = "Montserrat ExtraBold" if s.font.casefold() == "montserrat" and s.font_weight == "Extra Bold" else s.font
    lines = ["[Script Info]", "ScriptType: v4.00+", "PlayResX: 1080", "PlayResY: 1920", "[V4+ Styles]", "Format: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding", f"Style: Default,{font_name},{s.font_size},&H00{normal},&H00{highlight},&H00{outline_color},&H00{shadow_color},0,0,0,0,100,100,0,0,1,{s.outline},{s.shadow},{alignment},{margin},{margin},{vertical_margin},1", "[Events]", "Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text"]
    def ts(v):
        h=int(v//3600); m=int(v%3600//60); sec=v%60; return f"{h}:{m:02}:{sec:05.2f}"
    for caption in project.captions:
        # Keep the caption visible across true pauses, changing only its active-word colour.
        boundaries = sorted({max(0.0, t + s.timing_offset) for t in (caption.start, caption.end, *(t for word in caption.words for t in (word.start, word.end)))})
        for start, end in zip(boundaries, boundaries[1:]):
            if end <= start: continue
            midpoint = (start + end) / 2
            active = next((word for word in caption.words if word.start + s.timing_offset <= midpoint <= word.end + s.timing_offset), None)
            # Render reserved ASS control glyphs visibly, rather than interpreting
            # imported narration as override tags or forced line breaks.
            words = [(word.text.upper() if s.all_caps else word.text).replace('\\', '＼').replace('{', '｛').replace('}', '｝').replace('\n', ' ').replace('\r', ' ') for word in caption.words]
            if s.highlight_mode == "line":
                text = f"{{\\b{weight}\\c&H{highlight}&}}{' '.join(words)}"
            else:
                text = " ".join(f"{{\\c&H{highlight}&}}{word}{{\\c&H{normal}&}}" if source is active else word for word, source in zip(words, caption.words))
                text = f"{{\\b{weight}}}{text}"
            lines.append(f"Dialogue: 0,{ts(start)},{ts(end)},Default,,0,0,0,,{text}")
    Path(path).write_text("\n".join(lines), encoding="utf-8-sig")
