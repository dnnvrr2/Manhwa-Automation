"""Project command facade, viewer snapshots, and revision-bound narration jobs."""
from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any
from .playback import PlaybackJobs
from .documents import ProjectReadError, MAX_PROJECT_BYTES
from .state import ProjectStore
from app.voice import merge_cuts, default_music_path
from .story import TranscriptionJobs, story_page
from app.phonon import find_fermion
from .audio_edits import audio_page, probe_audio_duration
from .exports import VideoConversions, RenderJobs, model_for_render, preflight, caption_settings
from app.image_video import settings_for, image_video_settings
from dataclasses import asdict
from .panel_copies import PanelCopyJobs
from .preview import preview_page
from .effect_preview import EffectPreview
from .upscayl import UpscaylJobs
from .panel_quality import PanelQualityJobs

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
MAX_PANELS = 50000
PAGE_SIZE = 40


def text(value: Any, label: str, limit: int = 8192) -> str:
    if not isinstance(value, str) or len(value) > limit or "\x00" in value:
        raise ProjectReadError("INVALID_PROJECT", f"{label} must be text of at most {limit} characters.")
    return value


def number(value: Any, label: str, positive: bool = False) -> float:
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0 or (positive and value == 0):
        raise ProjectReadError("INVALID_PROJECT", f"{label} must be a finite {'positive' if positive else 'nonnegative'} number.")
    return value


def resolve_media(value: str, directory: Path) -> tuple[str, bool]:
    if not value:
        return "", False
    candidate = Path(value).expanduser()
    if not candidate.is_absolute():
        candidate = directory / candidate
    try:
        resolved = candidate.resolve()
        return str(resolved), resolved.is_file()
    except (OSError, ValueError):
        return str(candidate), False


class ProjectSession:
    def __init__(self):
        self.summary: dict[str, Any] | None = None
        self.panels: list[dict[str, Any]] = []
        self.audio: dict[str, Any] = {}
        self.playback = PlaybackJobs()
        self.transcription = TranscriptionJobs()
        self.story_cache = {}
        self.audio_cache = {}
        self.preview_cache = {}
        self.effect_preview = EffectPreview()
        self.renders = RenderJobs()
        self.video_conversions = VideoConversions()
        self.copies = PanelCopyJobs()
        self.upscayl = UpscaylJobs()
        self.panel_quality = PanelQualityJobs()
        self.store = ProjectStore(self.build_snapshot)
        self.music_downloads = None

    def close(self):
        self.panel_quality.close()
        self.video_conversions.renders.close()
        self.upscayl.close()
        self.effect_preview.close()
        if self.music_downloads is not None:
            self.music_downloads.close()
        self.copies.close()
        self.renders.close()
        self.transcription.close()
        self.playback.close()

    def music_command(self, command, params):
        if self.music_downloads is None:
            from .music_downloads import MusicDownloads
            self.music_downloads = MusicDownloads()
        return self.music_downloads.command(command, params)

    def open(self, filename: str, recovery_token: str | None = None) -> dict[str, Any]:
        self.store.open(filename, recovery_token)
        return self.sync()

    def create(self, filename: str):
        self.store.create(filename)
        return self.sync()

    def sync(self):
        self.panel_quality.close()
        self.upscayl.close()
        self.effect_preview.close()
        self.copies.close()
        summary, panels, audio = self.build_snapshot(self.store.data, self.store.path)
        summary.update(projectId=self.store.project_id, **self.store.status())
        self.renders.close()
        self.playback.close()
        self.transcription.close()
        self.story_cache.clear()
        self.audio_cache.clear()
        self.preview_cache.clear()
        self.summary, self.panels, self.audio = summary, panels, audio
        return summary

    def upscale_action(self, project_id, revision, action, params):
        self.store.require(project_id, revision)
        if action == 'scan-quality' and not params:
            return self.panel_quality.start(project_id, revision, self.panels, self.summary['resolution'])
        if action in ('quality-status', 'cancel-quality') and set(params) == {'jobId'}:
            job = self.panel_quality.snapshot()
            if (job['projectId'], job['revision'], job['jobId']) != (project_id, revision, params['jobId']):
                raise ProjectReadError('STALE_JOB', 'This quality scan belongs to an earlier project version.')
            if action == 'cancel-quality': self.panel_quality.close(); return self.panel_quality.snapshot()
            return job
        if action == 'read' and not params: return self.upscayl.config()
        if action == 'configure': return self.upscayl.configure(params)
        if action == 'start' and set(params) == {'selection', 'model', 'scale'}:
            return self.upscayl.start(self.store, params['selection'], params['model'], params['scale'])
        if action not in ('status', 'cancel', 'apply') or set(params) != {'jobId'}:
            raise ProjectReadError('INVALID_PARAMS', 'Choose a valid Upscayl action.')
        job = self.upscayl.snapshot()
        if (job['projectId'], job['revision'], job['jobId']) != (project_id, revision, params['jobId']):
            raise ProjectReadError('STALE_JOB', 'Upscayl belongs to an earlier project version.')
        if action == 'cancel': self.upscayl.close(); return self.upscayl.snapshot()
        if action == 'apply':
            self.store.apply_change(self.upscayl.change(self.store))
            self.upscayl.applied = True
            return self.sync()
        return job

    def panel_copies(self, project_id, revision, action, params):
        self.store.require(project_id, revision)
        if action == 'start':
            if set(params) != {'directory'}: raise ProjectReadError('INVALID_PARAMS', 'Choose a numbered copy destination.')
            return self.copies.start(project_id, revision, self.panels, params['directory'])
        if action not in ('status', 'cancel') or set(params) != {'jobId'}:
            raise ProjectReadError('INVALID_PARAMS', 'Choose the current copy job.')
        job = self.copies.snapshot()
        if job['projectId'] != project_id or job['revision'] != revision or job['jobId'] != params['jobId']:
            raise ProjectReadError('STALE_JOB', 'The numbered copy belongs to an earlier project version.')
        return self.copies.cancel_job() if action == 'cancel' else job

    def command(self, project_id: str, revision: int, command: str, params: dict):
        self.store.execute(project_id, revision, command, params)
        if self.store.revision == revision:
            return self.summary
        return self.sync()

    def history(self, project_id: str, revision: int, direction: str):
        self.store.step_history(project_id, revision, direction)
        if self.store.revision == revision:
            return self.summary
        return self.sync()

    def save(self, project_id: str, revision: int, filename: str | None = None):
        self.store.save(project_id, revision, filename)
        return self.sync()

    def build_snapshot(self, data: dict, source: Path):
        if not isinstance(data, dict) or not isinstance(data.get("panels"), list):
            raise ProjectReadError("INVALID_PROJECT", "The file must contain a project with a panels list.")
        if len(data["panels"]) > MAX_PANELS:
            raise ProjectReadError("PROJECT_TOO_LARGE", "This viewer supports up to 50,000 panels per project.")
        name = text(data.get("name", source.stem), "Project name", 512)
        resolution = data.get("resolution", [1080, 1920])
        if not isinstance(resolution, list) or len(resolution) != 2 or any(type(v) is not int or v <= 0 for v in resolution):
            raise ProjectReadError("INVALID_PROJECT", "Project resolution must contain two positive integers.")
        fps = number(data.get("fps", 30), "Frame rate", positive=True)
        script = text(data.get("script_text", ""), "Script", MAX_PROJECT_BYTES)
        paragraphs = [line.strip() for line in script.splitlines() if line.strip()]
        panels = []
        # Duplicate/cropped panels frequently share media. Resolve and stat each
        # unique reference once per snapshot, while reloads always probe afresh.
        media_cache = {}
        def media(value):
            if value not in media_cache:
                media_cache[value] = resolve_media(value, source.parent)
            return media_cache[value]
        for index, panel in enumerate(data["panels"]):
            if not isinstance(panel, dict):
                raise ProjectReadError("INVALID_PROJECT", f"Panel {index + 1} must be an object.")
            original = text(panel.get("path", ""), f"Panel {index + 1} path")
            crop = text(panel.get("crop_path", ""), f"Panel {index + 1} crop path")
            original_path, original_exists = media(original)
            crop_path, crop_exists = media(crop)
            original_supported = Path(original_path).suffix.lower() in IMAGE_EXTENSIONS
            crop_supported = Path(crop_path).suffix.lower() in IMAGE_EXTENSIONS
            issue = None
            issue_path = ""
            media_path = ""
            cropped = False
            if crop and crop_exists and crop_supported:
                media_path, cropped = crop_path, True
                if not original_exists:
                    issue, issue_path = "source-missing", original_path
            elif original_exists and original_supported:
                media_path = original_path
                if crop:
                    issue = "crop-unavailable"
                    issue_path = crop_path
            else:
                issue = "image-missing" if not original_exists else "image-unsupported"
                issue_path = original_path or original
            start = number(panel.get("start_time", 0), f"Panel {index + 1} start time")
            end = number(panel.get("end_time", 0), f"Panel {index + 1} end time")
            marker = panel.get("marker_time")
            if marker is not None:
                marker = number(marker, f"Panel {index + 1} marker time")
                if marker > 3600:
                    raise ProjectReadError("INVALID_PROJECT", "Music markers must be within one hour.")
            panels.append({
                "index": index, "id": text(panel.get("id", f"panel-{index}"), "Panel ID", 128),
                "label": Path(text(panel.get('original_file') or original, 'Panel filename')).name[:256] or f"Panel {index + 1}",
                "sourcePath": original_path, "mediaPath": media_path,
                "issue": issue, "issuePath": issue_path, "cropped": cropped,
                "startTime": start, "endTime": end,
                "markerTime": marker,
                "effect": text(panel.get("effect", "zoom_in"), "Panel effect", 128),
                "zoomAnchor": text(panel.get("zoom_anchor", "center"), "Zoom anchor", 128),
                "cropRect": panel.get('crop_rect') if (isinstance(panel.get('crop_rect'), (list, tuple))
                    and len(panel['crop_rect']) == 4 and all(type(v) in (int, float) and math.isfinite(v) and 0 <= v <= 1 for v in panel['crop_rect'])
                    and panel['crop_rect'][2] > 0 and panel['crop_rect'][3] > 0
                    and panel['crop_rect'][0] + panel['crop_rect'][2] <= 1.0000001 and panel['crop_rect'][1] + panel['crop_rect'][3] <= 1.0000001) else None,
                "narration": paragraphs[index][:180] if index < len(paragraphs) else "",
            })
            if len(json.dumps(panels[-1], ensure_ascii=True).encode("utf-8")) > 59000:
                raise ProjectReadError("INVALID_PROJECT", f"Panel {index + 1} contains too much metadata for the viewer.")
        audio = text(data.get("audio_path", ""), "Narration path")
        audio_path, audio_exists = media(audio)
        # Legacy projects without voice settings play unchanged, like Project.from_dict.
        speed = data.get("voice_speed", 1.0)
        pitch = data.get("voice_pitch", 0)
        if type(speed) not in (int, float) or not math.isfinite(speed) or not .5 <= speed <= 2:
            raise ProjectReadError("INVALID_PROJECT", "Voice speed must be between 0.5 and 2.")
        if type(pitch) is not int or not -12 <= pitch <= 12:
            raise ProjectReadError("INVALID_PROJECT", "Voice pitch must be an integer from -12 to 12.")
        cuts = data.get("audio_cuts", [])
        if not isinstance(cuts, list) or len(cuts) > 10000:
            raise ProjectReadError("INVALID_PROJECT", "Audio cuts must be a list of at most 10,000 time ranges.")
        validated_cuts = []
        for cut in cuts:
            if not isinstance(cut, (list, tuple)) or len(cut) != 2:
                raise ProjectReadError("INVALID_PROJECT", "Each audio cut needs a start and end time.")
            start, end = number(cut[0], "Audio cut start"), number(cut[1], "Audio cut end")
            if end <= start:
                raise ProjectReadError("INVALID_PROJECT", "Audio cut end must follow its start.")
            validated_cuts.append((start, end))
        try: image_video = image_video_settings(data.get('render_settings', {}).get('image_video'))
        except (ValueError, AttributeError) as error: raise ProjectReadError('INVALID_PROJECT', 'Image video settings are invalid.') from error
        summary = {
            "kind": "project", "projectId": "", "name": name,
            "filePath": str(source), "resolution": resolution, "fps": fps, "imageVideo": image_video,
            "panelCount": len(panels), "warningCount": sum(p["issue"] is not None for p in panels),
            "missingPanelCount": sum(not p["mediaPath"] for p in panels),
            "duration": (max((p["endTime"] for p in panels), default=0) if any(p['markerTime'] is not None for p in panels)
                         else (len(panels) * image_video['duration'] if image_video['mode'] == 'images' else max((p["endTime"] for p in panels), default=0))),
            "audioMissing": bool(audio) and not audio_exists,
            "readiness": {"hasNarration": bool(audio), "paragraphCount": len(paragraphs),
                          "wordCount": len(data['words']) if isinstance(data.get('words'), list) else 0,
                          "captionCount": len(data['captions']) if isinstance(data.get('captions'), list) else 0,
                          "firstPanelIssue": next((p['index'] for p in panels if p['issue']), None)},
        }
        music = text(data.get('background_music_path', ''), 'Music path')
        managed_music = data.get('background_music_managed', False)
        music_digest = data.get('background_music_sha256', '')
        if type(managed_music) is not bool or (managed_music and (not isinstance(music_digest, str) or not re.fullmatch(r'[a-f0-9]{64}', music_digest))):
            raise ProjectReadError('INVALID_PROJECT', 'Managed music metadata is invalid.')
        enabled = data.get('background_music_enabled')
        if enabled is not None and type(enabled) is not bool:
            raise ProjectReadError('INVALID_PROJECT', 'Music enabled must be true or false.')
        music_enabled = bool(music) if enabled is None else enabled
        music_path, _ = resolve_media(music, source.parent)
        if music_enabled and not music:
            music_path = str(default_music_path() or '')
        volume = data.get('background_music_volume', .16)
        if type(volume) not in (float, int) or not math.isfinite(volume) or not 0 <= volume <= 1:
            raise ProjectReadError('INVALID_PROJECT', 'Music volume must be between 0 and 1.')
        music_duration = data.get('background_music_duration', 0)
        if type(music_duration) not in (int,float) or not math.isfinite(music_duration) or not 0 <= music_duration <= 3600:
            raise ProjectReadError('INVALID_PROJECT', 'Music duration is invalid.')
        if music_path and Path(music_path).is_file() and not music_duration:
            try: music_duration = probe_audio_duration(Path(music_path))
            except ProjectReadError: music_duration = 0
        music_times = {}
        for key in ('background_music_source_start','background_music_source_end','background_music_start','background_music_end','background_music_fade_in','background_music_fade_out'):
            value = data.get(key, 0)
            if type(value) not in (int,float) or not math.isfinite(value) or not 0 <= value <= 3600:
                raise ProjectReadError('INVALID_PROJECT', 'Music timing values must be finite and between 0 and 3,600 seconds.')
            music_times[key] = float(value)
        if music_times['background_music_source_end'] and music_times['background_music_source_end'] <= music_times['background_music_source_start']:
            raise ProjectReadError('INVALID_PROJECT', 'Music source end must follow source start.')
        if music_times['background_music_end'] and music_times['background_music_end'] <= music_times['background_music_start']:
            raise ProjectReadError('INVALID_PROJECT', 'Music end must follow its chapter start.')
        if music_times['background_music_fade_in'] > 30 or music_times['background_music_fade_out'] > 30:
            raise ProjectReadError('INVALID_PROJECT', 'Music fades may not exceed 30 seconds.')
        music_loop = data.get('background_music_loop', True); ducking = data.get('background_music_ducking', False)
        if type(music_loop) is not bool or type(ducking) is not bool:
            raise ProjectReadError('INVALID_PROJECT', 'Music looping and ducking settings must be true or false.')
        music_options = {'sourceStart': music_times['background_music_source_start'], 'sourceEnd': music_times['background_music_source_end'],
                         'sourceDuration': music_duration,
                         'placementStart': music_times['background_music_start'], 'placementEnd': music_times['background_music_end'],
                         'loop': music_loop, 'fadeIn': music_times['background_music_fade_in'],
                         'fadeOut': music_times['background_music_fade_out'], 'ducking': ducking,
                         'duration': summary['duration']}
        audio_settings = {"path": audio_path, "speed": speed, "pitch": pitch, "cuts": merge_cuts(validated_cuts),
                          'musicEnabled': music_enabled, 'musicPath': music_path, 'musicVolume': volume, 'musicOptions': music_options}
        return summary, panels, audio_settings

    def require_project(self, project_id: str):
        if self.summary is None or self.summary["projectId"] != project_id:
            raise ProjectReadError("STALE_PROJECT", "The project changed. Reload to prepare narration again.")

    def export_action(self, project_id, revision, action, params):
        self.store.require(project_id, revision)
        if action in ('status', 'cancel'):
            if set(params) != {'jobId'} or not isinstance(params['jobId'], str):
                raise ProjectReadError('INVALID_PARAMS', 'Choose the current render job.')
            job = self.renders.snapshot()
            if job['projectId'] != project_id or job['revision'] != revision or job['jobId'] != params['jobId']:
                raise ProjectReadError('STALE_JOB', 'The render belongs to an older project version.')
            return self.renders.cancel_job() if action == 'cancel' else job
        model = model_for_render(self.store.data, self.store.path, self.panels, self.audio)
        if action == 'read':
            if params: raise ProjectReadError('INVALID_PARAMS', 'Read export settings for the current project.')
            return {'kind': 'export-page', 'projectId': project_id, 'revision': revision, 'settings': asdict(caption_settings(self.store.data)),
                    'resolution': list(model.resolution), 'fps': model.fps, 'imageVideo': settings_for(model), **preflight(model)}
        if action not in ('preview', 'export', 'fill-behind') or set(params) != (set() if action == 'preview' else {'path', 'jobId'} if action == 'fill-behind' else {'path'}):
            raise ProjectReadError('INVALID_PARAMS', 'Choose rendered preview or an MP4 export.')
        protected = [str(self.store.path), self.audio['path'], self.audio['musicPath']]
        for panel in model.panels: protected.extend((panel.path, panel.crop_path, panel.original_file))
        transcript = self.store.data.get('transcript_path', '')
        if transcript: protected.append(str(Path(transcript) if Path(transcript).is_absolute() else self.store.path.parent / transcript))
        fill_source = None
        if action == 'fill-behind':
            job = self.renders.snapshot()
            if job['projectId'] != project_id or job['revision'] != revision or job['jobId'] != params['jobId']:
                raise ProjectReadError('STALE_JOB', 'Choose the current completed export.')
            width, height = job.get('resolution', model.resolution)
            if job['mode'] != 'export' or job['state'] != 'ready' or width * 5 != height * 4:
                raise ProjectReadError('INVALID_EXPORT', 'Export a 4:5 video before making a 9:16 copy.')
            fill_source = job['videoPath']
            if not Path(fill_source).is_file(): raise ProjectReadError('INVALID_EXPORT', 'The exported 4:5 video is missing.')
            protected.append(fill_source)
        return self.renders.start(project_id, revision, model, 'export' if fill_source else action, params.get('path'), protected, fill_source)

    def story(self, project_id, revision, action, params):
        self.store.require(project_id, revision)
        if action == 'read':
            if set(params) != {'offset', 'mismatchOffset'}:
                raise ProjectReadError('INVALID_PARAMS', 'Choose a script and mismatch page.')
            return story_page(self.store, params['offset'], params['mismatchOffset'], self.story_cache)
        if action == 'start':
            if params:
                raise ProjectReadError('INVALID_PARAMS', 'Transcription uses the saved narration.')
            if not self.audio['path'] or not Path(self.audio['path']).is_file():
                raise ProjectReadError('NO_NARRATION', 'Import narration audio before transcribing.')
            if not find_fermion():
                raise ProjectReadError('RUNTIME_UNAVAILABLE', 'Fermion CLI is unavailable. Install the project runtime, restart the app, and retry. Script editing and existing playback remain available.')
            return self.transcription.start(project_id, revision, self.audio['path'])
        if action not in ('status', 'cancel', 'apply') or set(params) != {'jobId'} or not isinstance(params['jobId'], str):
            raise ProjectReadError('INVALID_PARAMS', 'Choose a transcription job from this project.')
        job = self.transcription.job
        if not job or job['projectId'] != project_id or job['revision'] != revision or job['jobId'] != params['jobId']:
            raise ProjectReadError('STALE_JOB', 'The project changed. Start transcription again for this version.')
        if action == 'cancel':
            self.transcription.close()
        elif action == 'apply':
            if self.transcription.snapshot()['state'] != 'ready' or not self.transcription.words:
                raise ProjectReadError('JOB_NOT_READY', 'Wait for transcription to finish or retry a failed job.')
            return self.command(project_id, revision, 'transcription.apply', {'words': self.transcription.words})
        return self.transcription.snapshot()

    def prepare_playback(self, project_id: str):
        self.require_project(project_id)
        if not self.audio["path"]:
            raise ProjectReadError("NO_NARRATION", "This project has no saved narration. Import audio in Script & voice to begin playback.")
        return self.playback.start(project_id, dict(self.audio), self.store.revision)

    def audio_action(self, project_id, revision, action, params):
        self.store.require(project_id, revision)
        if action in ('read', 'locate'):
            field = 'offset' if action == 'read' else 'seconds'
            if set(params) != {field}:
                raise ProjectReadError('INVALID_PARAMS', 'Choose a transcript page or playback time.')
            return audio_page(self.store, self.audio, self.panels, params.get('offset'), params.get('seconds'), self.audio_cache)
        if action == 'waveform':
            if set(params) != {'jobId'} or not isinstance(params['jobId'], str):
                raise ProjectReadError('INVALID_PARAMS', 'Choose the current prepared audio job.')
            self.playback_status(project_id, params['jobId'])
            return self.playback.waveform()
        if action == 'cancel-preview' and not params:
            job = self.playback.job
            if not job or job['projectId'] != project_id or job['revision'] != revision:
                raise ProjectReadError('STALE_JOB', 'Audio preparation changed. Retry the current project audio.')
            self.playback.cancel_job()
            return self.playback.snapshot()
        raise ProjectReadError('INVALID_PARAMS', 'Choose a supported transcript/audio action.')

    def playback_status(self, project_id: str, job_id: str):
        self.require_project(project_id)
        if self.playback.job is None or self.playback.job["jobId"] != job_id:
            raise ProjectReadError("STALE_JOB", "Narration preparation was replaced. Retry playback.")
        if self.playback.job['revision'] != self.store.revision:
            raise ProjectReadError('STALE_JOB', 'This narration belongs to an older project revision. Prepare it again.')
        return self.playback.snapshot()

    def preview(self, project_id, revision, offset, caption_offset):
        return preview_page(self, project_id, revision, offset, caption_offset)

    def timeline(self, project_id: str, offset: int):
        self.require_project(project_id)
        if type(offset) is not int or not 0 <= offset <= len(self.panels):
            raise ProjectReadError("INVALID_PARAMS", "Invalid timeline offset.")
        return {"kind": "timeline-page", "projectId": project_id, "revision": self.store.revision, "offset": offset, "total": len(self.panels),
                "timings": [[p["index"], p["startTime"], p["endTime"]] for p in self.panels[offset:offset + 500]]}

    def page(self, project_id: str, offset: int, limit: int) -> dict[str, Any]:
        if self.summary is None or project_id != self.summary["projectId"]:
            raise ProjectReadError("STALE_PROJECT", "The project changed. Open it again to refresh the panel library.")
        if type(offset) is not int or offset < 0 or offset > len(self.panels) or type(limit) is not int or not 1 <= limit <= PAGE_SIZE:
            raise ProjectReadError("INVALID_PARAMS", "Use a valid panel offset and a page limit from 1 to 40.")
        result = {"kind": "panel-page", "projectId": project_id, "revision": self.store.revision, "offset": offset,
                  "total": len(self.panels), "panels": []}
        for panel in self.panels[offset:offset + limit]:
            result["panels"].append(panel)
            # Leave space for the response envelope and keep every message bounded.
            if len(json.dumps(result, ensure_ascii=True).encode("utf-8")) > 60000:
                result["panels"].pop()
                break
        if offset < len(self.panels) and not result["panels"]:
            raise ProjectReadError("INVALID_PROJECT", "One panel contains more metadata than the viewer can display.")
        return result
