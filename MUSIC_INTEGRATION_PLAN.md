# Music integration plan

Updated: October 22, 2026. M1 source findings are recorded in [MUSIC_FEASIBILITY_RESULTS.md](MUSIC_FEASIBILITY_RESULTS.md); M2 prototype details are in [MUSIC_DOWNLOADS_M2.md](MUSIC_DOWNLOADS_M2.md). This document now records the shipped supported workflow and separates it from any future work requiring external approval.

## Implementation status, October 22, 2026

The editor now has YouTube Data API video search, public playlist browsing for the supplied channel, secure local API-key storage, a link to the daily Shorts chart, local track audition, excerpt/placement/loop/fade/ducking controls, and project-managed local music. Images Only also has a Music workspace; selected music is mixed into its rendered preview/export without narration or captions. Imports are copied under `<project>.media/music/`; Save As copies active and undo-history assets. Playback and render use the same mix graph. FFprobe is included in the private app package and its version/hash is checked.

The daily Shorts chart has no documented Data API resource. The UI opens the chart and lets the user search its song/artist label for candidate recordings; it does not scrape the rendered chart or claim a candidate is the chart's exact recording. Data API search results are transient metadata and require an API key; OAuth sign-in is not used. YouTube audio downloading is not exposed in the editor. The M2 isolated worker remains a local technical prototype, but the editor uses user-selected local audio because YouTube's developer policies prohibit downloading or isolating YouTube audio without prior written approval. This limitation and the supported local-audio path are shown in the UI.

## Intended result

Select a song from the daily global Shorts chart, use YouTube Data API metadata to find and confirm a recording, then add an audio file the user has permission to use and trim/mix it into the current chapter. Keep discovery, editing and local audition in the existing Audio workspace; open YouTube only for confirmation.

Primary discovery source: https://charts.youtube.com/charts/TopShortsSongs/global/daily

Secondary discovery source: the public playlists of channel `UCrKZcyOJVWnJ60zM1XWllNw`, identified by the indexed YouTube page as YouTube Music Global Charts. Its present playlists and any correspondence with the daily Shorts chart remain unverified. Do not substitute a general channel playlist for the requested chart without labeling it.

Initial scope: one music track per project, with manual track selection, excerpt selection, volume, placement, looping, fades and optional narration ducking.

## Roles of the three sources

| Component | Responsibility | Limitation |
|---|---|---|
| YouTube Charts | Discover daily Shorts songs and preserve the displayed chart date, region and rank | Retrieval format and stable machine access have not been verified |
| YouTube Data API v3 | Resolve candidate video metadata and browse public playlists | No documented TopShortsSongs endpoint and no audio download endpoint |
| yt-dlp worker with FFmpeg/ffprobe | Retrieve selected audio, probe it and prepare local media | Separate third-party mechanism; compatibility and availability can change |

YouTube documents that Daily Top Songs on Shorts ranks songs by the number of Shorts created using them. Treat a song chart entry and a particular video recording as separate identities. A chart song does not necessarily identify a specific recording, a Shorts sound ID, or the excerpt used in Shorts. [Charts explanation](https://support.google.com/youtube/answer/9014376?hl=en).

This describes technical feasibility, not an officially supported YouTube integration. YouTube's API policies restrict downloading audiovisual content without prior written approval and isolating audio. Separating code modules does not remove those restrictions. Chart inclusion, API metadata, and a successful download do not establish reuse rights. This is a material deployment constraint, especially for distribution of the combined API/downloader feature. Keep local import and adding music in YouTube's publishing tools available as alternative workflows. [Developer policies](https://developers.google.com/youtube/terms/developer-policies).

## Existing project foundation

The earlier source inspection found:

- `frontend/src/audio-editor.tsx`: local music picker, enable/disable, volume, music timeline lane, source display and draft protection.
- `app/models.py`: `background_music_path`, `background_music_volume` (default 0.16), and `background_music_enabled`.
- `app/service/audio_edits.py`: music import/settings/remove commands integrated with undo/redo.
- `app/service/playback.py`: asynchronous mixed-audio preparation and file/settings-based cache invalidation.
- `app/voice.py`: processed narration, looped music, mix graph and limiter.
- `app/service/exports.py` and `app/renderer.py`: export validation and music mixing.
- `desktop/contracts.ts`, `desktop/preload.ts`, `desktop/projects.ts`, `desktop/main.ts`: validated desktop requests, native file selection and project orchestration.

Extend these paths. Keep Python authoritative for project state and rendering; React presents controls; Electron handles native dialogs, protected settings and external links. No runtime or installed-app behavior was verified during drafting.

## End-to-end user experience

1. Open **Audio > Music** while retaining chapter, selected panel, playhead, timeline zoom and scroll.
2. Open the Shorts chart, copy a song/artist label, then search YouTube metadata or browse public playlists from the supplied channel.
3. Confirm the actual video on YouTube. Search results are candidates; chart song and recording identity remain separate.
4. Use **Choose music** to import an audio file the user is allowed to use. The app copies it into a project sidecar, previews it locally, and keeps the prior track until the import edit succeeds.
5. Set source in/out, chapter start/end, volume, looping, fade durations and optional narration ducking. Numeric timing controls are used; the current interface does not claim an excerpt waveform.
6. Apply settings as one undoable project edit. Playback and export share the same mix graph and chapter clock.
7. Save As copies managed music with the project, including assets retained by undo history. Reopen and render offline using the project-owned file.

A chart/network failure affects discovery only. Existing downloaded tracks, local imports and valid project media continue to work offline. Preserve draft music settings while browsing; applying must use the existing draft-resolution behavior.

## Chart retrieval and recording resolution

### Feasibility work first

The chart page returned no song rows through the text-fetch tool. Automatic ingestion is therefore an unverified dependency, not a promised API feature.

Inspect the actual rendered public page and any official export/download feature it offers. Determine what identifiers are supplied: song IDs, watch URLs, artist labels, date, rank and region. Check the permitted access route before relying on automated collection. Prefer a supported export/feed when available; do not build around an assumed private endpoint.

Implement a replaceable `ShortsChartProvider` with `fetch_chart(region, period, date)` returning normalized entries and source/freshness information. If supported automated retrieval cannot be established, deliver **Open chart + paste YouTube URL** and, if an actual export exists, guarded import of that export. Report this limitation explicitly; do not label that fallback automatic chart syncing.

Keep chart entry keys tied to provider, date, region and source song identifier. Do not use title as the unique key. Retain source ranks; never calculate a synthetic YouTube ranking.

### Data API use

Use `videos.list` when a video ID is known. If it is not, offer user-triggered, debounced `search.list` candidate lookup, then fetch candidate details. Keep searches bounded and cache them; verify method quotas during implementation rather than assuming search has the cost of a metadata read.

Use `channels.list`, `playlists.list` and `playlistItems.list` only for the secondary channel/playlist browser. An uploads playlist is not a substitute for Shorts chart data. Store a user-provided API key in protected local settings and redact it from logs, project JSON and frontend bundles. No account OAuth is needed for public metadata reads.

Record the selected video ID and user choice. Live performances, remixes, covers, slowed versions and music videos with spoken intros must be visible distinctions. Automated suggestions assist the choice; they do not certify equivalence.

Reference: [Data API resources](https://developers.google.com/youtube/data/reference/rest).

## Audio retrieval worker

The M2 yt-dlp worker is retained as a technical prototype only. It is not exposed by the editor. Do not enable it in a YouTube Data API-integrated product without YouTube's prior written approval for downloading/isolation. The supported product workflow imports local audio. If approval is later obtained, keep the existing isolated-child-process and validation design, then re-review current terms and the installed runtime before exposing retrieval.

Current yt-dlp documentation supports Python embedding and progress hooks. It recommends FFmpeg/ffprobe and a supported JavaScript runtime, with yt-dlp-ejs for full YouTube support. These must be explicitly provisioned and tested in the Windows package; Electron's embedded JavaScript runtime must not be assumed usable as a standalone dependency. [yt-dlp documentation](https://github.com/yt-dlp/yt-dlp#embedding-yt-dlp).

Retrieval procedure:

1. Validate a supported YouTube URL/video ID and canonicalize it. Accept one video; do not expand a playlist accidentally.
2. Resolve availability, duration and audio formats. Reject unavailable videos, live broadcasts, missing audio and inputs outside configured limits with a specific explanation.
3. Use proposed initial limits of one active job, ten queued requests, 20 minutes per track and 200 MiB per transfer. Enforce duration before transfer where available and bytes during transfer even when size is unknown. These are configurable product limits, not YouTube requirements.
4. Retrieve the best suitable audio-only stream into a job-specific staging folder. Preserve its original supported container/codec to avoid an unnecessary lossy MP3 conversion.
5. Probe the completed file with ffprobe, decode-check it with FFmpeg, and record actual duration, codec, channels, sample rate, byte size and SHA-256. Generate a bounded waveform and a temporary playback derivative only where needed.
6. Publish to the reusable library atomically after successful worker exit and validation. Download progress reaching 100% is insufficient evidence of completion.
7. Cancel terminates the worker process tree and its FFmpeg children, then removes only that job's partial files. Repeated requests for the same pending recording attach to the existing job.
8. Retry transient network failures a bounded number of times with backoff. Authentication, access restriction and extractor errors get a clear error; do not silently replace the recording. Initial scope does not import browser cookies or bypass access restrictions.

Use argument arrays rather than shell-built commands. Disable inherited downloader configuration/plugins and unrequested actions. Use app-controlled filenames based on IDs/hashes, fixed destinations, redacted logs and bundled dependency paths. A project file must never trigger a download simply by opening it.

## Library, storage and cache lifecycle

Use a dedicated application library under the existing app-data location, with staging, verified source assets, a small indexed manifest and disposable playback derivatives. Resolve the exact path from the app's current settings rather than introducing a second app identity.

Separate three lifecycles:

- Online catalog metadata: timestamped and refreshable; use a proposed 6-hour freshness interval. Respect applicable API refresh/delete requirements, including the 30-day limit for non-authorized API metadata.
- User-requested audio library: explicit retained assets with a proposed 2 GiB library budget. Show storage usage; do not silently delete pinned or project-used assets.
- Derived mixes/waveforms: disposable and bounded, regenerated from source files and settings.

Reference: [YouTube data retention policies](https://developers.google.com/youtube/terms/developer-policies).

Each library manifest entry has asset ID, provider/video ID, content hash, relative source path, media properties, retrieval time and extractor version. User labels and notes are separate from fetched API metadata. Do not retain signed media URLs, account tokens or cookies.

On Apply, copy to `<project-stem>.media/music/<asset-id>.<ext>` next to the project JSON and store a project-relative path. This gives each project durable media independent of library cleanup. Verify the copy before committing state. Save As copies managed music beside the new project and rebases paths; a failed copy leaves the prior project usable. Existing external music paths remain valid until explicitly changed.

Library cleanup previews affected items and skips active jobs. Removing music from a project changes project state; it does not delete a source file or a shared library asset. Opening a project with missing media offers relink, retrieve the same recording explicitly, replace, or remove. A re-download with changed content requires review rather than silently changing the mix.

## Data model and service contracts

Keep the existing three background-music fields as the authoritative active track for compatibility. Add optional versioned music metadata/settings:

| Field group | Proposed fields/defaults |
|---|---|
| Source identity | asset ID, content hash, provider, selected video ID, optional chart song/playlist reference |
| Source excerpt | trim start 0, optional trim end meaning source end |
| Chapter placement | start 0, optional end meaning chapter/render end |
| Treatment | loop true, fade in/out 0, ducking disabled with bounded attack/release/threshold/ratio settings |
| User notes | optional label and source/rights note; a note is not license verification |

Keep the existing 16% gain default. Neutral defaults preserve old projects. Extend validation, migration, path rebasing, save/recovery, history and export snapshots together. Unknown future fields should follow the existing preservation rules. Validate finite numbers and excerpt/placement/fade bounds.

Proposed commands, subject to the existing naming conventions:

- Catalog: `music.chart.read`, `music.chart.refresh`, `music.video.resolve`.
- Jobs: `music.download.start`, `music.download.status`, `music.download.cancel`.
- Library: `music.library.list`, `music.library.inspect`, `music.library.remove`.
- Project edits: `music.apply`, `music.settings`, existing `music.remove`.

Jobs expose ID, source ID, stage, byte counts, optional total/percentage, error category and verified asset ID on success. Chart/library/status responses are paginated to fit the existing service message limit. Send media through the validated media registry, never as base64 service messages or arbitrary file URLs.

Browsing, downloads and library indexing do not increment project revision. Applying music requires the expected project ID/revision. Project switches or edits during downloading cannot attach the result to the wrong state. Download completion may populate the library after a project switch; it cannot apply itself to another project.

## Shared mixing and synchronization

Introduce a single validated mix specification and shared FFmpeg graph builder for playback preparation, render preview and final export.

Processing order:

1. Apply narration cuts, voice speed and pitch to narration only.
2. Trim the source music excerpt and reset timestamps.
3. Loop that excerpt if enabled; otherwise allow it to end naturally.
4. Bound it to its chapter placement interval, apply gain and fades, and position it on the chapter clock.
5. Optionally duck music from the processed narration signal, then mix and limit the result.
6. Pad/trim to the intended chapter/render duration so looped music cannot extend the video or make a job endless.

Do not change music speed/pitch when narration speed changes. Fades operate on the placed music interval. Start/end times outside the revised chapter duration get a visible validation/clamping policy; never silently move the selected excerpt. Music remains excluded from image-video mode until separately requested, matching current behavior.

Prepare one mixed playback asset and use the existing single chapter clock. Do not run narration and music in independent browser audio elements for chapter playback. Seek/pause must retain panel/caption synchronization and the held frame. On an edit, cancel or supersede old preparation, key caches by every effective setting and file identity, and reject stale completion results.

## Proposed implementation files

| Area | New or extended files |
|---|---|
| Chart/metadata providers | New `app/service/music_catalog.py` and provider interface |
| Download management | New `app/service/music_downloads.py`, isolated worker module |
| Library | New `app/service/music_library.py` |
| Mix specification | New `app/music.py`; extend `app/voice.py`, `app/renderer.py`, playback/export services |
| Project persistence | Extend `app/models.py`, service documents/state/audio edits and migration |
| Desktop integration | Extend contracts, preload, project orchestration and media registry |
| UI | New `frontend/src/music-browser.tsx`; extend Audio workspace and styles |
| Distribution | Dependency pins, engine bundling, runtime diagnostics and Windows packaging |

Names are proposals. Check existing patterns before creating modules. Add narrow bridge methods with runtime request/response validation; preserve Electron isolation and sandbox settings.

## Delivery milestones and acceptance gates

| Stage | Deliverable | Required evidence |
|---|---|---|
| M1: Feasibility | Inspect chart access, identify official API capability and policy constraints | Complete: no documented Shorts-chart endpoint; metadata discovery is supported; audio extraction requires prior written approval |
| M2: Retrieval prototype | Isolated worker and local library prototype | Complete as a technical prototype only; it is not exposed in the editor or packaged product |
| M3: Music discovery and local import | Chart link, candidate search, local audition, licensed-file import and Apply | Complete: chart link and YouTube metadata search; user confirms candidate and imports audio they are allowed to use |
| M4: Editing and mix | Excerpt, placement, looping, fades, shared preview/export graph | Implemented in shared playback/render graph; automated audio-fixture measurements remain future validation |
| M5: Ducking and portability | Optional ducking, managed project media, Save As and offline use | Implemented: ducking, project sidecar copies and Save As history assets; automated reopen/export tests remain future validation |
| M6: Packaged release | Pinned runtime dependencies, diagnostics, installed-app checks | Windows installation resolves yt-dlp/JS runtime/FFmpeg; actual chapter playback and rendered export agree by listening and timing |

The core supported path is implemented through local import, project mixing, persistence and packaging. To use metadata search, provide a valid enabled YouTube Data API key; OAuth sign-in is not required. Automated chart ingestion remains unsupported; use the chart page and manual candidate search. Any future audio download/isolation feature requires prior written YouTube approval before it can be exposed.

## Validation plan

Add provider tests for valid/empty/malformed charts, dates/regions, duplicated entries, ambiguous recording matches and paginated API results. Mock network paths for reproducibility, then perform a separate live verification.

Add download tests for cancellation during transfer/postprocessing, unknown size, limits, no audio, failed exit, corrupt output, duplicate jobs, worker crash, disk full and application shutdown. Assert that progress completion cannot publish an unvalidated file and that stale jobs cannot mutate a project.

Extend service audio/playback/export tests and desktop checks for neutral old-project migration, undo/redo, save/reopen, Save As copies, source preservation, missing media and draft settings. Use short known-tone and speech fixtures to measure excerpt placement, loop seams, fades, ducking, clipping and duration. Compare decoded preview/export audio within encoding tolerance.

Run build/typechecks and focused tests, then exercise the installed app with an actual chapter: select song, confirm recording, retrieve, audition, apply, seek, pause, change narration speed, cut transcript words, save/reopen and render. Listen to the output; a successful FFmpeg exit alone is not enough.

## Remaining decisions and deferred scope

The main unresolved feasibility questions are the chart's supported ingestion route, the exact mapping from its song entries to recordings, and extraction reliability from the user's Windows network. M1 must resolve or explicitly bound these.

Defer multiple music cues, automatic mood/beat selection, automatic viral-excerpt detection, batch downloads of charts, in-app YouTube playback, browser-cookie integration and automatic publishing. The first release should make one intentionally selected track dependable from retrieval through export.
