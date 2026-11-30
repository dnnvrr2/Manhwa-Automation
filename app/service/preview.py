"""Read-only, bounded pages for the live chapter preview."""
import json
from dataclasses import asdict

from app.renderer import panel_render_timeline
from app.image_video import settings_for
from .documents import ProjectReadError
from .exports import model_for_render


def preview_page(session, project_id, revision, offset, caption_offset):
    session.store.require(project_id, revision)
    key = (project_id, revision)
    if session.preview_cache.get('key') != key:
        model = model_for_render(session.store.data, session.store.path, session.panels, session.audio)
        session.preview_cache = {'key': key, 'model': model, 'timings': panel_render_timeline(model)}
    model = session.preview_cache['model']; timings = session.preview_cache['timings']
    for value, total in ((offset, len(timings)), (caption_offset, len(model.captions))):
        if type(value) is not int or not 0 <= value <= total:
            raise ProjectReadError('INVALID_PARAMS', 'Choose a valid chapter preview page.')
    result = {'kind': 'preview-page', 'projectId': project_id, 'revision': revision,
              'offset': offset, 'total': len(timings), 'timings': timings[offset:offset + 100],
              'captionOffset': caption_offset, 'captionTotal': len(model.captions), 'captions': [],
              'settings': asdict(model.caption_settings), 'fps': model.fps, 'resolution': list(model.resolution), 'imageVideo': settings_for(model),
              'duration': timings[-1][2] if timings else 0}
    for caption in model.captions[caption_offset:caption_offset + 100]:
        item = {'start': caption.start, 'end': caption.end, 'words': [asdict(w) for w in caption.words]}
        result['captions'].append(item)
        if len(json.dumps(result, ensure_ascii=True).encode('utf-8')) > 60000:
            result['captions'].pop()
            if not result['captions']:
                raise ProjectReadError('INVALID_CAPTIONS', 'This caption is too large for live preview. Apply caption settings again.')
            break
    return result
