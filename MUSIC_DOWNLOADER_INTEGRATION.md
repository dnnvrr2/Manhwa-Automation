# YouTube music integration — 25 October 2026

Music settings combines YouTube Data API search with the downloader. Search and playlist candidates have **Listen full** and **Choose music** actions. Listen opens an isolated YouTube streaming player for the whole recording without saving an MP3 to the library. Choose downloads (or reuses the verified cached recording) and automatically adds it to the current timeline. Pasted URLs offer the same actions and work without a Data API key; public metadata search still uses that key. Downloaded-library entries retain Use in timeline for manual selection.

Automatic import is tied to the project/revision captured when the recording is chosen, and only the latest choice can apply. Project switches, intervening edits/drafts, cancellation, newer choices, and manual library selections suppress stale automatic imports. A completed suppressed download stays in the library for later explicit selection.

Streaming uses the official YouTube embedded player in a separate sandboxed window with an in-memory session, an app-identity referrer, and no Studio preload/IPC bridge. Closing settings or choosing music closes the streaming window. Full duration, seeking and playback controls are provided by YouTube. The privileged editor's CSP remains unchanged. The streaming interface follows [YouTube's player API](https://developers.google.com/youtube/iframe_api_reference) and [desktop embedded-player identification guidance](https://developers.google.com/youtube/terms/required-minimum-functionality#embedded-player-api-client-identity).


## Engines and packaging

- Requested [youtube-mp3-downloader](https://github.com/ytb2mp3/youtube-mp3-downloader), pinned npm version 0.7.11, supplies its MP3 conversion queue, metadata and event API. Its pinned ytdl-core 4.10.0 failed the upstream example with `Could not extract functions`. Its fluent-ffmpeg 2.1.2 format parser also misses FFmpeg 9's variable whitespace. A worker-local format parser handles the actual bundled encoder's format listing; the original package is installed unchanged with a locked dependency tree.
- The user's alternative, [Tyrrrz/YoutubeDownloader](https://github.com/Tyrrrz/YoutubeDownloader), uses [YoutubeExplode](https://github.com/Tyrrrz/YoutubeExplode). A headless helper uses that same engine, pinned 6.6.2, to retrieve the highest bitrate audio stream. The helper includes its .NET 8.0.32 runtime and runs inside the existing Python-managed cancellable process tree. It writes one bounded private staged source; the npm module converts that source into MP3. The existing Python verifier fully decodes and checks it before atomic library publication.
- Packaged tools include Node v24.11.1 (SHA-256 pinned), the npm lockfile and dependency licenses, the self-contained .NET helper and its runtime/library notices, Python, FFmpeg/FFprobe and the previously integrated effects worker. The current package is about 862 MiB unpacked. It runs without development Node/.NET installations or a development classpath. The installed older app is unchanged; use `dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe`.

The exploratory yt-dlp resolver also returned unavailable for checked videos; it is not part of the final runtime path. The final fetch path uses YoutubeExplode and its stream API, followed by the requested npm conversion module. No second GUI is embedded.

## Boundaries and lifecycle

One download runs at a time, with ten pending jobs, cancellation/retry, 20-minute and 200-MiB limits, a 2-GiB library budget and existing content hashes/deduplication. Downloading is independent of the open project's revision; choosing Use in timeline requires the current project/revision and a verified asset ID. Renderer-selected paths and direct library-inspection capabilities are rejected at the desktop boundary. The main process resolves the asset internally and invokes the existing importer. Original media stays unchanged.

Frames/audio stay on disk and use existing approved media URLs. Download status and paginated library metadata remain under the 64-KiB JSON limit; Unicode titles reduce page length when needed. Raw signed stream URLs and upstream exception details are not returned to the renderer. Service shutdown/cancellation reaps the Python, resolver, Node and encoder children and cleans owned staging directories. Closing the Music settings dialog retains download progress; downloads persist in the app's music library after completion.

## Verification

- Original upstream extractor probe failed as described above; YoutubeExplode successfully resolved the same checked Blender source.
- A real live download of the official Blender Foundation Big Buck Bunny sample (`aqz-KE-bpKQ`) fetched 10,258,925 source bytes. Conversion produced a 15,231,297-byte MP3, 634.578146 seconds, 48 kHz stereo. FFprobe, full FFmpeg decoding, importer validation and SHA-256 verification passed.
- The self-contained packaged Python service repeated that live download with PATH limited to Windows directories. Cancellation first stopped an active preparation; a following download completed and published a verified asset. Evidence: `build/youtube-packaged-live-check/result.json`.
- Actual source and packaged Electron checks passed URL entry without an API key, library reuse, explicit import, a visible timeline clip, approved-media audio playback and reopening music settings from the clip. Evidence/screenshot: `build/music-download-packaged-check/`.
- `npm run typecheck`, `npm run build`, and all 44 desktop tests passed. All 17 music queue/library tests passed. The Unicode transport-limit regression passed. Both npm-worker tests passed, including real MP3 conversion and full decoding of an owned generated WAV stream. Existing music placement/loop/fade helper tests remain passing.

## Build and repeat checks

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/prepare-music-downloader.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-youtube-resolver.ps1
node --test engine/music-downloader/worker.test.cjs
python -m unittest discover -s tests -p test_service_music.py -v
python -m unittest discover -s tests -p test_music_transport.py -v
npm run test:desktop
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-prototype.ps1
node scripts/music-download-check.cjs --packaged
```

The UI check uses a generated native fixture and a fixed public API-result fixture, so it does not consume an API key/quota. Playback uses a real YouTube player; download/MP3 verification and automatic timeline import use the real service. Set `MANHWA_CHECK_MUSIC_LIBRARY` to an empty build folder to test an uncached live download. The packaged streaming test observed the full 634.601-second duration and active playback while the download-library metadata remained unchanged. General downloads run from explicit user-selected URLs/search results. Availability can vary by recording and network; failures offer retry and preserve the project and completed library assets. Playlist results are individual selections, not a bulk playlist importer.
