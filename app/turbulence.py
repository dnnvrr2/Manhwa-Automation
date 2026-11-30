"""Recovered Turbulent Pro rendering lives in app.alight and engine/alight.

The former simplex displacement-map implementation represented a different
effect. Preview and export now both consume EffectWorker RGB frames.
"""
from .alight import EffectWorker
