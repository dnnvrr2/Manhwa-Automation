"""Panel edits without Qt. Generated crops are immutable, separately stored PNGs."""
from __future__ import annotations

import copy
import math
import warnings
from pathlib import Path
from uuid import uuid4

from PIL import Image, ImageOps

from app.models import ANCHORS, EFFECTS
from .documents import ProjectReadError
from .history import Change, EditHistory

EDIT_COMMANDS = ('panel.import', 'panel.organize', 'panel.settings', 'panel.timing', 'panel.duration', 'panel.crop', 'panel.order', 'panel.marker')
MAX_SELECTION = 1000


def invalid(message):
    raise ProjectReadError('INVALID_PARAMS', message)


def indices(value, count):
    if (not isinstance(value, list) or not 1 <= len(value) <= MAX_SELECTION
            or any(type(index) is not int or not 0 <= index < count for index in value)
            or len(set(value)) != len(value)):
        invalid('Select 1 to 1,000 different panels in the current project.')
    return sorted(value)


def seconds(value, positive=False):
    if type(value) not in (int, float) or not math.isfinite(value) or value < (0.05 if positive else 0) or value > 86400:
        invalid('Use a finite time from 0 to 86,400 seconds; duration must be at least 0.05 seconds.')
    return value


def source_image(filename):
    """Decode before importing/cropping; close on errors and bound memory use."""
    path = Path(filename)
    if path.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.webp') or not path.is_file() or path.stat().st_size > 64 * 1024 ** 2:
        invalid(f'Choose a readable PNG, JPEG, or WebP image under 64 MiB: {path.name}')
    image = None
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('error', Image.DecompressionBombWarning)
            image = Image.open(path)
            formats = {'PNG': ('.png',), 'JPEG': ('.jpg', '.jpeg'), 'WEBP': ('.webp',)}
            if path.suffix.lower() not in formats.get(image.format, ()):
                invalid(f'The image extension must match its PNG, JPEG, or WebP content: {path.name}')
            if image.width * image.height > 32_000_000:
                invalid(f'Use an image with at most 32 million pixels: {path.name}')
            image.load()
        return image
    except (OSError, ValueError, Image.DecompressionBombWarning, Image.DecompressionBombError) as error:
        if image is not None:
            image.close()
        raise ProjectReadError('INVALID_IMAGE', f'Cannot decode {path.name}. Choose a valid PNG, JPEG, or WebP image. {str(error)[:200]}') from error


def aligned_panels_change(store, label, panels):
    """Keep positional script alignment current when the image count changes."""
    data = store.data
    if not data.get('script_text', '').strip() or not (data.get('source_words') or data.get('words')):
        return Change(label, ('panels',), data['panels'], panels)
    from .story import rebuild
    after = copy.deepcopy(data)
    after['panels'] = panels
    rebuild(after)
    return Change(label, (), data, after)


def panel_change(store, command, params):
    before = store.data['panels']
    if command == 'panel.marker':
        index, marker = params.get('index'), params.get('time')
        if set(params) != {'index', 'time'} or type(index) is not int or not 0 <= index < len(before):
            invalid('Choose a panel in the current project.')
        if marker is not None:
            marker = seconds(marker)
            if marker > 3600: invalid('Music markers must be within one hour.')
            previous = max((p.get('marker_time') for p in before[:index] if p.get('marker_time') is not None), default=-.05)
            following = min((p.get('marker_time') for p in before[index + 1:] if p.get('marker_time') is not None), default=3600)
            if marker <= previous or marker >= following:
                invalid('A marker cannot pass the marker on a neighboring panel.')
        after = copy.deepcopy(before)
        if marker is None:
            after[index].pop('marker_time', None)
        else:
            after[index]['marker_time'] = marker
            after[index]['start_time'] = marker
        marked = [(i, p.get('marker_time')) for i, p in enumerate(after) if p.get('marker_time') is not None]
        if marked:
            anchors = [(-1, 0.0), *marked]
            for position, (left_index, start) in enumerate(anchors):
                next_index, end = marked[position] if position < len(marked) else (len(after), None)
                first_panel = left_index + 1 if left_index < 0 else left_index
                if next_index <= first_panel: continue
                interval_end = end if end is not None else max(start + .05, store.data.get('background_music_duration', 0), after[-1].get('end_time', 0))
                count = next_index - first_panel
                span = max(.05 * count, interval_end - start)
                step = span / count
                for offset, panel_index in enumerate(range(first_panel, next_index)):
                    panel_start = start + offset * step
                    panel_end = start + (offset + 1) * step
                    after[panel_index].update(start_time=panel_start, end_time=max(panel_start + .05, panel_end))
        return Change('Align panel to music marker' if marker is not None else 'Remove music marker', ('panels',), before, after)
    if command == 'panel.order':
        if set(params) != {'action'} or params['action'] not in ('reverse', 'original'):
            invalid('Choose reverse order or original filename order.')
        after = copy.deepcopy(before)
        if params['action'] == 'reverse': after.reverse()
        else: after.sort(key=lambda p: str(p.get('original_file', Path(p.get('path', '')).name)).lower())
        for i, (old, new) in enumerate(zip(before, after)):
            for field in ('start_time', 'end_time'):
                if field in old: new[field] = old[field]
                else: new.pop(field, None)
            new['sequence'] = i + 1
            if new.get('effect_source', 'auto') == 'auto': new['effect'] = EFFECTS[i % len(EFFECTS)]
        return Change('Reverse panel order' if params['action'] == 'reverse' else 'Restore filename order', ('panels',), before, after)
    if command == 'panel.import':
        paths = params.get('paths')
        if (set(params) != {'paths'} or not isinstance(paths, list) or not 1 <= len(paths) <= 100
                or any(not isinstance(path, str) or not path or len(path) > 8192 or '\x00' in path for path in paths)):
            invalid('Choose 1 to 100 panel images per import.')
        if len(before) + len(paths) > 50000:
            invalid('A project can contain at most 50,000 panels.')
        after = copy.deepcopy(before)
        cursor = max((p.get('end_time', 0) for p in before), default=0)
        for filename in paths:
            path = Path(filename).expanduser()
            if not path.is_absolute():
                invalid('Choose images with the desktop file picker.')
            path = path.resolve()
            with source_image(path):
                pass
            after.append({'id': str(uuid4()), 'path': str(path), 'original_file': path.name,
                          'sequence': len(after) + 1, 'start_time': cursor, 'end_time': cursor + 3,
                          'effect': EFFECTS[len(after) % len(EFFECTS)], 'effect_source': 'auto',
                          'zoom_anchor': 'center', 'crop_path': '', 'crop_rect': None})
            cursor += 3
        return aligned_panels_change(store, 'Import panels', after)

    if command == 'panel.organize':
        selected = indices(params.get('indices'), len(before))
        action = params.get('action')
        if action not in ('move', 'duplicate', 'remove') or set(params) != {'indices', 'action'} | ({'to'} if action == 'move' else set()):
            invalid('Choose move, duplicate, or remove.')
        after = copy.deepcopy(before)
        if action == 'move':
            target = params.get('to')
            if type(target) is not int or not 0 <= target <= len(before) - len(selected):
                invalid('Choose a valid destination for the selected block.')
            chosen = set(selected)
            block = [after[i] for i in selected]
            remaining = [p for i, p in enumerate(after) if i not in chosen]
            after = remaining[:target] + block + remaining[target:]
            # Narration paragraphs and timing slots remain positional.
            for old, new in zip(before, after):
                for field in ('start_time', 'end_time'):
                    if field in old:
                        new[field] = old[field]
                    else:
                        new.pop(field, None)
        else:
            if action == 'duplicate' and len(before) + len(selected) > 50000:
                invalid('A project can contain at most 50,000 panels.')
            chosen = set(selected)
            result, shift = [], 0
            for i, panel in enumerate(after):
                duration = max(0, panel.get('end_time', 0) - panel.get('start_time', 0))
                if action == 'remove' and i in chosen:
                    shift -= duration
                    continue
                if shift:
                    panel['start_time'] = max(0, panel.get('start_time', 0) + shift)
                    panel['end_time'] = max(0, panel.get('end_time', 0) + shift)
                result.append(panel)
                if action == 'duplicate' and i in chosen:
                    duplicate = copy.deepcopy(panel)
                    duplicate['id'] = str(uuid4())
                    duplicate['start_time'] = max(panel.get('end_time', 0), panel.get('start_time', 0))
                    duplicate['end_time'] = duplicate['start_time'] + (duration or 3)
                    result.append(duplicate)
                    shift += duration or 3
            after = result
        for i, panel in enumerate(after, 1):
            panel['sequence'] = i
        label = {'move': 'Reorder panels', 'duplicate': 'Duplicate panels', 'remove': 'Remove panels'}[action]
        return (Change(label, ('panels',), before, after) if action == 'move'
                else aligned_panels_change(store, label, after))

    if command in ('panel.settings', 'panel.duration'):
        selected = indices(params.get('indices'), len(before))
        after = copy.deepcopy(before)
        if command == 'panel.settings':
            field, value = params.get('field'), params.get('value')
            if set(params) != {'indices', 'field', 'value'} or field not in ('effect', 'zoom_anchor') or not isinstance(value, str) or value not in (EFFECTS if field == 'effect' else ANCHORS):
                invalid('Choose a supported motion or anchor setting.')
            for i in selected:
                after[i][field] = value
                if field == 'effect':
                    after[i]['effect_source'] = 'manual'
            label = 'Change panel motion' if field == 'effect' else 'Change zoom anchor'
        else:
            if set(params) != {'indices', 'seconds'}:
                invalid('Choose the panels and their duration in seconds.')
            duration = seconds(params.get('seconds'), True)
            chosen, shift = set(selected), 0
            for i, panel in enumerate(after):
                start, end = panel.get('start_time', 0), panel.get('end_time', 0)
                if shift:
                    panel['start_time'], panel['end_time'] = max(0, start + shift), max(0, end + shift)
                if i in chosen:
                    panel['end_time'] = panel.get('start_time', 0) + duration
                    shift += duration - max(0, end - start)
            label = 'Change panel duration'
        return Change(label, ('panels',), before, after)

    index = params.get('index')
    indices([index], len(before))
    panel = before[index]
    updated = copy.deepcopy(panel)
    if command == 'panel.timing':
        if set(params) != {'index', 'start', 'end'}:
            invalid('Choose a panel start and end time.')
        start, end = seconds(params.get('start')), seconds(params.get('end'))
        if end <= start:
            invalid('End time must follow start time.')
        if index and start < before[index - 1].get('end_time', 0):
            invalid('Start must follow the previous panel. Use Duration to shift later panels together.')
        if index + 1 < len(before) and end > before[index + 1].get('start_time', 0):
            invalid('End must precede the next panel. Use Duration to shift later panels together.')
        updated.update(start_time=start, end_time=end)
        return Change('Change panel timing', ('panels', index), panel, updated)
    if command != 'panel.crop' or set(params) != {'index', 'rect'}:
        invalid('Choose a normalized crop rectangle or reset the crop.')
    rect = params.get('rect')
    if rect is None:
        updated.update(crop_rect=None, crop_path='')
    else:
        if (not isinstance(rect, list) or len(rect) != 4
                or any(type(v) not in (int, float) or not math.isfinite(v) or not 0 <= v <= 1 for v in rect)
                or rect[2] <= 0 or rect[3] <= 0 or rect[0] + rect[2] > 1.0000001 or rect[1] + rect[3] > 1.0000001):
            invalid('Keep the crop rectangle inside the original image with positive width and height.')
        original = (store.path.parent / Path(panel.get('path', '')).expanduser()).resolve()
        crop_folder = store.path.parent / '.manhwa-crops'
        if crop_folder.resolve().parent != store.path.parent.resolve() or crop_folder.is_symlink():
            invalid('The crop folder must be directly inside the project folder.')
        destination = crop_folder / f'{uuid4()}.png'
        store.require_separate_destination(destination)
        updated.update(crop_rect=rect, crop_path=str(destination))
        change = Change('Crop panel', ('panels', index), panel, updated)
        if change.size > EditHistory.MAX_BYTES:
            invalid('This crop edit is too large to keep undoable.')
        # Chromium displays EXIF-oriented JPEGs. Crop the same oriented pixels.
        with source_image(original) as source, ImageOps.exif_transpose(source) as image:
            width, height = image.size
            x, y, w, h = rect
            left, top = min(width - 1, round(x * width)), min(height - 1, round(y * height))
            right, bottom = max(left + 1, min(width, round((x + w) * width))), max(top + 1, min(height, round((y + h) * height)))
            crop_folder.mkdir(exist_ok=True)
            # Exclusive creation never replaces an earlier crop used by undo or a source.
            with destination.open('xb') as output, image.crop((left, top, right, bottom)) as cropped:
                if cropped.mode not in ('RGB', 'RGBA', 'L', 'LA', 'P', 'I', 'I;16'):
                    with cropped.convert('RGB') as converted:
                        converted.save(output, 'PNG')
                else:
                    cropped.save(output, 'PNG')
    return Change('Reset crop' if rect is None else 'Crop panel', ('panels', index), panel, updated)
