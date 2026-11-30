"""Shared image slideshow settings and background displacement filter."""
from __future__ import annotations
import math

DEFAULT_IMAGE_VIDEO = {'mode': 'narrated', 'duration': 3.0, 'turbulence': True, 'strength': 48.0, 'speed': .2}


def image_video_settings(value=None):
    if value is not None and not isinstance(value, dict):
        raise ValueError('Image video settings must be an object.')
    settings = {**DEFAULT_IMAGE_VIDEO, **(value or {})}
    if set(settings) != set(DEFAULT_IMAGE_VIDEO) or settings['mode'] not in ('narrated', 'images') or type(settings['turbulence']) is not bool:
        raise ValueError('Choose narrated or images-only video and a valid background effect.')
    for key, low, high in (('duration', .5, 30), ('strength', 0, 100), ('speed', .1, 3)):
        number = settings[key]
        if type(number) not in (float, int) or not math.isfinite(number) or not low <= number <= high:
            raise ValueError(f'Image video {key} must be between {low} and {high}.')
    return settings


def settings_for(project):
    return image_video_settings(project.render_settings.get('image_video'))


def images_only(project):
    return settings_for(project)['mode'] == 'images'


def preview_resolution(resolution):
    width, height = resolution
    return 240, max(2, int(240 * height / width / 2) * 2)

