# Music M2: download jobs and local library

Completed October 22, 2026 as a technical backend prototype. The download worker and local library passed their recorded checks, but the editor bridge does not expose YouTube audio download or library download actions. The current product path uses YouTube metadata for discovery and imports a local audio file selected by the user.

**Product integration note:** the worker remains a local technical prototype and is not exposed by the editor bridge. The editor currently uses YouTube Data API only for transient public metadata and imports audio selected from local, appropriately licensed files. Do not enable the downloader UI without the prior written YouTube approval described in the integration plan.

## Delivered

- One active download with up to ten queued recordings and bounded job history.
- Structured stages: queued, resolving, downloading, validating, retrying, cancelling, ready, cancelled and error.
- Download byte counts and known totals. Unknown totals have no percentage; 100% is reserved for a verified, published asset.
- Cancellation terminates the worker process tree, including active FFmpeg children, and removes that job's staging folder.
- A bounded automatic retry for transient network errors; explicit retry creates a new job for a failed/cancelled recording.
- Isolated worker with fixed YouTube recording IDs, disabled downloader plugins, no inherited CLI configuration, no cookies and no OAuth flow.
- Audio-only retrieval, a 20-minute/200-MiB source limit, transfer-hook and on-disk size checks, and a job timeout.
- Full FFmpeg decode, content hash and existing-editor format validation before library publication. Opus/WebM is repackaged into OGG without re-encoding.
- Atomic asset-directory publication, a 2-GiB library budget, content-based storage identity and recording-to-asset references.
- Reuse of verified local files on repeated requests and after restarting the service, including without network access.
- Missing/changed cached files are rejected; a successful re-download repairs damaged assets.
- Scoped library removal and bounded paging. Original media and project files are untouched.
- Recovery of owned staging jobs when both their service and worker have exited. Live processes and unowned directories are preserved.

Downloads do not require a loaded project and do not change its revision, selection or playback. The backend does not download anything when a project is opened. Fetching public metadata through the Data API is a separate future feature and will use an API key; the previously supplied OAuth client is not needed for this milestone.

## Files

| File | Purpose |
|---|---|
| `app/music_worker.py` | Isolated yt-dlp retrieval and audio preparation |
| `app/service/music_downloads.py` | Queue, job state, cancellation, retries and worker supervision |
| `app/service/music_library.py` | Verified assets, hashes, references, paging, storage bounds and publication |
| `app/service/protocol.py`, `app/service/projects.py` | Service commands and shutdown lifecycle |
| `requirements-music.txt` | Optional retrieval dependencies, without OAuth packages |
| `scripts/music-download-check.py` | Live retrieval/library verification |
| `tests/test_service_music.py` | Job/library/protocol and subprocess failure tests |

Default library location is `%APPDATA%/manhwa-studio/music-library`. When the engine has an explicit `MANHWA_CACHE_DIR`, it uses a sibling `music-library` directory; `MANHWA_MUSIC_DIR` overrides both. The live test uses an isolated directory under `output/` instead of filling the user's default library.

The library stores `assets/<content-hash>/audio.<extension>` plus a small manifest, `sources/<video-id>.json` references, and disposable `staging/job-<id>` directories. Signed stream URLs and authentication tokens are not stored.

## Service commands

Use the existing version-1 JSON-lines envelope. Each command returns quickly while the worker runs independently.

| Command | Parameters |
|---|---|
| `music.download.start` | `{ "url": "YouTube URL or 11-character video ID" }` |
| `music.download.status` | `{ "jobId": "..." }` |
| `music.download.cancel` | `{ "jobId": "..." }` |
| `music.download.retry` | `{ "jobId": "..." }` |
| `music.library.list` | `{ "offset": 0, "limit": 40 }` |
| `music.library.inspect` | `{ "assetId": "..." }` |
| `music.library.remove` | `{ "assetId": "..." }` |

Start returns an existing pending job for the same recording, or an immediately ready result when a verified asset is cached. Worker exit success and decode evidence are both required before a job is ready. A progress or verified event followed by a failed worker exit cannot publish an asset.

Cancellation is asynchronous: the first response can be `cancelling`; poll until `cancelled` to confirm process shutdown and staging cleanup. Error messages distinguish unavailable recordings, missing dependencies, timeouts, full disk, library budget and validation failures.

## Verification

All 77 service tests passed, including 17 music job/library/protocol tests. The five M1 source-validation tests also passed. Existing audio, playback, preview, export and project tests are included in the service run.

Tests cover active and queued cancellation, cancellation during validation, shutdown, child-process termination, byte limits, timeout, failed exit after verification, unknown transfer totals, network retry, manual retry, full disk, library capacity, duplicate recordings/content, offline reopen, corrupted cached media, orphan recovery, traversal rejection and malformed parameters.

The service test expectations were updated to include the existing `project.preview` and new music capabilities. The saved-project read test now handles empty projects while retaining its timing and file-preservation assertions for populated projects.

A real Big Buck Bunny test passed through the new worker and library:

- Downloaded 10,202,210 bytes of Opus/WebM audio.
- Published 10,056,995 bytes of editor-compatible OGG, duration 634.6005 seconds, stereo 48 kHz.
- Repeated selection reused the same asset.
- Staging was empty after completion.
- No OAuth, API key or project edit was involved.

Evidence: `output/music-download-check-m2/check.json`.
Test content attribution: (c) copyright 2008 Blender Foundation / www.bigbuckbunny.org. [License information](https://peach.blender.org/about/).

Reproduce in PowerShell from the repository root:

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-music.txt
.venv\Scripts\python.exe -m unittest discover -s tests -p 'test_service*.py'
.venv\Scripts\python.exe -m unittest discover -s tests -p test_music_sources.py
.venv\Scripts\python.exe scripts/music-download-check.py --directory output/music-download-check-m2
```

Pass `--url` to the check script for another intentionally selected recording. Running the same command again tests cache reuse.

## Remaining work

M3 adds the typed Electron bridge, Music workspace UI, recording confirmation, progress/cancel/retry controls, local audition and revision-safe Apply. Chart ingestion, Data API metadata and the preserved chart date need their own provider/UI integration.

Managed project copies and Save As portability remain M5. The current backend does not attach library paths to projects, so library cleanup cannot affect projects created through this flow. The caller should use M3's eventual Apply action rather than hand-editing project JSON to point into the library.

Packaged downloader provisioning remains M6. Frozen engine builds return a dependency error for retrieval until a supported worker/runtime is bundled. Local source execution is verified; installed-app download controls are not yet present.

The YouTube policy/deployment constraint from the main plan remains applicable. These tests establish technical behavior, not permission to reuse chart music.
