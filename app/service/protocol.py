"""Versioned JSON command boundary for the frontend foundation."""
from __future__ import annotations

import json
import platform
from .diagnostics import dependencies
from typing import Any
from .projects import ProjectSession, ProjectReadError
from .panel_edits import EDIT_COMMANDS
from .story import STORY_EDITS
from .audio_edits import AUDIO_EDITS
from .music_downloads import MUSIC_COMMANDS

PROTOCOL_VERSION = 1
MAX_MESSAGE_BYTES = 65536
ENGINE_VERSION = "0.12.0"


def failure(request_id: str | None, code: str, message: str) -> dict[str, Any]:
    return {"version": PROTOCOL_VERSION, "id": request_id, "ok": False,
            "error": {"code": code, "message": message}}


def handle_message(message: bytes | str, session: ProjectSession | None = None) -> dict[str, Any]:
    try:
        request = json.loads(message)
    except (ValueError, UnicodeDecodeError):
        return failure(None, "INVALID_JSON", "Send one valid UTF-8 JSON request per line.")
    if not isinstance(request, dict):
        return failure(None, "INVALID_REQUEST", "The request must be an object.")

    request_id = request.get("id")
    if not isinstance(request_id, str) or not request_id.strip() or len(request_id) > 128:
        return failure(None, "INVALID_REQUEST", "A nonempty request ID of at most 128 characters is required.")
    if set(request) != {"version", "id", "command", "params"}:
        return failure(request_id, "INVALID_REQUEST", "Expected version, id, command, and params only.")
    if type(request["version"]) is not int or request["version"] != PROTOCOL_VERSION:
        return failure(request_id, "VERSION_MISMATCH", "This engine accepts protocol version 1.")
    if not isinstance(request["command"], str) or not isinstance(request["params"], dict):
        return failure(request_id, "INVALID_REQUEST", "Command must be a string and params an object.")
    command, params = request["command"], request["params"]
    if command == 'video.fill-behind':
        if session is None: return failure(request_id, 'SESSION_UNAVAILABLE', 'Connect the local engine.')
        try:
            result = session.video_conversions.command(params)
            return {'version': PROTOCOL_VERSION, 'id': request_id, 'ok': True, 'result': result}
        except ProjectReadError as error: return failure(request_id, error.code, str(error))
    if command == 'project.effect-frame':
        if session is None: return failure(request_id, 'SESSION_UNAVAILABLE', 'Connect the local engine.')
        try:
            result = session.effect_preview.command(session, params)
            return {'version': PROTOCOL_VERSION, 'id': request_id, 'ok': True, 'result': result}
        except ProjectReadError as error:
            return failure(request_id, error.code, str(error))
    if command in MUSIC_COMMANDS:
        if session is None:
            return failure(request_id, 'SESSION_UNAVAILABLE', 'Music commands require a running desktop service.')
        try:
            result = session.music_command(command, params)
            return {'version': PROTOCOL_VERSION, 'id': request_id, 'ok': True, 'result': result}
        except ProjectReadError as error:
            return failure(request_id, error.code, str(error))
        except (OSError, ValueError):
            return failure(request_id, 'MUSIC_LIBRARY_FAILED', 'Cannot access the music library. Check storage and retry.')
    commands = ('project.recovery', 'project.rename', 'panel.motion', 'panel.move', 'project.undo', 'project.redo', 'project.save', *EDIT_COMMANDS, *STORY_EDITS[:-1], 'project.story', *AUDIO_EDITS, 'project.audio', 'caption.settings', 'project.export', 'project.panel-copies', 'project.upscayl')
    if command in ("project.create", "project.open", "project.panels", "project.timeline", "project.preview", "playback.prepare", "playback.status") + commands:
        if session is None:
            return failure(request_id, "SESSION_UNAVAILABLE", "Project commands require a running desktop service.")
        try:
            if command == 'project.preview':
                if set(params) != {'projectId', 'revision', 'offset', 'captionOffset'} or not isinstance(params['projectId'], str) or type(params['revision']) is not int:
                    return failure(request_id, 'INVALID_PARAMS', 'Choose the current project and chapter preview page.')
                result = session.preview(params['projectId'], params['revision'], params['offset'], params['captionOffset'])
            elif command == 'project.create':
                if set(params) != {'path'} or not isinstance(params['path'], str):
                    return failure(request_id, 'INVALID_PARAMS', 'Choose a location for your new project.')
                result = session.create(params['path'])
            elif command == "project.open":
                if set(params) not in ({'path'}, {'path', 'recoveryToken'}) or not isinstance(params["path"], str) or not params["path"]:
                    return failure(request_id, "INVALID_PARAMS", "Select a project path through the desktop file chooser.")
                if 'recoveryToken' in params and not isinstance(params['recoveryToken'], str):
                    return failure(request_id, 'INVALID_PARAMS', 'Invalid recovery selection.')
                result = session.open(params["path"], params.get('recoveryToken'))
            elif command == 'project.recovery':
                if set(params) != {'path'} or not isinstance(params['path'], str):
                    return failure(request_id, 'INVALID_PARAMS', 'Choose a project to inspect recovery.')
                result = session.store.inspect_recovery(params['path'])
            elif command in ('project.story', 'project.audio', 'project.export', 'project.panel-copies', 'project.upscayl'):
                if set(params) != {'projectId', 'revision', 'action', 'changes'} or not isinstance(params['projectId'], str) or type(params['revision']) is not int or not isinstance(params['action'], str) or not isinstance(params['changes'], dict):
                    return failure(request_id, 'INVALID_PARAMS', 'Expected a current project, revision, and script action.')
                handler = session.upscale_action if command == 'project.upscayl' else session.story if command == 'project.story' else session.audio_action if command == 'project.audio' else session.panel_copies if command == 'project.panel-copies' else session.export_action
                result = handler(params['projectId'], params['revision'], params['action'], params['changes'])
            elif command in commands:
                required = {'projectId', 'revision'} | ({'path'} if command == 'project.save' and 'path' in params else {'changes'} if command in ('project.rename', 'panel.motion', 'panel.move', *EDIT_COMMANDS, *STORY_EDITS[:-1], *AUDIO_EDITS, 'caption.settings') else set())
                if set(params) != required or not isinstance(params['projectId'], str) or type(params['revision']) is not int:
                    return failure(request_id, 'INVALID_PARAMS', 'Expected the current project and revision for this action.')
                if command == 'project.save':
                    if 'path' in params and not isinstance(params['path'], str):
                        return failure(request_id, 'INVALID_PARAMS', 'Choose a project filename for Save as.')
                    result = session.save(params['projectId'], params['revision'], params.get('path'))
                elif command in ('project.undo', 'project.redo'):
                    result = session.history(params['projectId'], params['revision'], command.split('.')[1])
                else:
                    if not isinstance(params['changes'], dict):
                        return failure(request_id, 'INVALID_PARAMS', 'Project edits need a changes object.')
                    result = session.command(params['projectId'], params['revision'], command, params['changes'])
            elif command == "project.panels":
                if set(params) != {"projectId", "offset", "limit"} or not isinstance(params["projectId"], str):
                    return failure(request_id, "INVALID_PARAMS", "Expected projectId, offset, and limit.")
                result = session.page(params["projectId"], params["offset"], params["limit"])
            else:
                required = {"projectId"} | ({"offset"} if command == "project.timeline" else {"jobId"} if command == "playback.status" else set())
                if set(params) != required or not isinstance(params["projectId"], str):
                    return failure(request_id, "INVALID_PARAMS", "Invalid playback or timeline parameters.")
                if command == "playback.prepare":
                    result = session.prepare_playback(params["projectId"])
                elif command == "playback.status":
                    if not isinstance(params["jobId"], str):
                        return failure(request_id, "INVALID_PARAMS", "A job ID is required.")
                    result = session.playback_status(params["projectId"], params["jobId"])
                else:
                    result = session.timeline(params["projectId"], params["offset"])
            return {"version": PROTOCOL_VERSION, "id": request_id, "ok": True, "result": result}
        except ProjectReadError as error:
            return failure(request_id, error.code, str(error))
        except (OSError, ValueError) as error:
            return failure(request_id, "PROJECT_READ_FAILED", f"Cannot read the project: {error}")
    if command not in ("service.handshake", "service.status"):
        return failure(request_id, "UNKNOWN_COMMAND", "Unknown desktop service command.")
    if params:
        return failure(request_id, "INVALID_PARAMS", "This command takes an empty params object.")

    return {"version": PROTOCOL_VERSION, "id": request_id, "ok": True, "result": {
        "status": "ready", "protocolVersion": PROTOCOL_VERSION,
        "engineVersion": ENGINE_VERSION, "pythonVersion": platform.python_version(),
        "diagnostics": dependencies(),
        "capabilities": ["service.handshake", "service.status", "project.create", "project.open", "project.panels", "project.timeline", "project.preview", "project.effect-frame", "playback.prepare", "playback.status", *commands, *MUSIC_COMMANDS],
    }}
