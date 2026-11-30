# M3 Windows prototype measurements

Recorded October 12, 2026, on the available development machine: Windows 10 x64
(build 19045), AMD Ryzen 5 2400G with Radeon Vega Graphics, approximately 13.9 GiB
of OS-reported physical memory. Runtime: Electron 44.7.0, Python 3.13.1 frozen with
PyInstaller 6.16.0, and the installed Gyan FFmpeg 9.0 full build.

## Results

| Measurement | Latest packaged check |
|---|---|
| Unpacked portable folder | 624,534,820 bytes / 595.6 MiB |
| Startup samples | 2.467 s, 0.523 s, 0.840 s |
| Electron working set at ready UI | 312.3 MiB, 310.6 MiB, 311.5 MiB |
| Frozen engine working set at ready UI | 19.9 MiB, 20.1 MiB, 20.3 MiB |
| Combined startup working set | 332.2 MiB, 330.7 MiB, 331.8 MiB |
| Combined working set after narration workflow | Approximately 487.3 MiB |
| Processed fixture duration | 3.989375 s; expected 4 s within FFmpeg tolerance |
| Packaged startup and audio workflow | Passed |
| Separate clean Windows machine | Outstanding |

An earlier package check observed startup samples of 3.666 s, 0.434 s, and
0.433 s. The first launch after building was slower in both checks. These are
observations from this machine, with its existing OS caches and background load;
they are not controlled disk-cold benchmarks or promises for other machines.

Startup measures main-module entry through engine handshake, renderer readiness,
and the UI screenshot. It excludes Windows process creation before the main module
starts and the later PowerShell memory probe. Launcher-to-check-exit timings are
also recorded in the raw report and include diagnostics and test work; they should
not be read as startup timings.

Electron memory sums per-process working sets reported by `app.getAppMetrics()`.
The frozen engine working set comes from Windows `Get-Process` for its actual
child PID. Shared pages can appear in multiple process working sets, so this sum
is not unique physical-memory consumption. The narration workflow includes the
audio utility process and is measured after playback/seek/recovery, with FFmpeg
processing finished. It does not measure peak FFmpeg processing memory. Package
size includes Electron, the frozen standard-library service, and the full FFmpeg
binary; it excludes user media, speech models, voice caches, and the old Qt app.

## Verification and reproduction

Run from the repository:

```powershell
npm.cmd run package:prototype
npm.cmd run check:package
```

The package check launches `dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe`
three times for startup, then once for the narration workflow. It starts outside
the source checkout's working directory, restricts PATH to Windows System32,
removes Python path overrides, and supplies deliberately nonexistent development
Python/FFmpeg paths. Packaged resource paths supply both executables. Source WAV
fixtures are rewritten for each run, invalidating any previous voice cache key.
Project JSON hashes remain unchanged. Automated selection uses a fixture chooser;
normal use opens Electron's native Windows dialog.

Raw results and screenshots are in `build/packaged-check/measurements.json`,
`frontend-startup-check.png`, and `frontend-playback-check.png` in that folder.
The gate covered play/pause, seeking via slider and panel selection, automatic
panel following, replay after completion, byte ranges, invalid ranges, media-token
type restrictions/revocation, missing narration, no narration, and recovery.
Python tests independently checked cut contents, tempo, pitch frequency, legacy
defaults, cancellation, and cache invalidation.

The portable folder must remain intact. Clean-machine/runtime verification,
installer work, signing/branding, release source/license packaging, optimization,
and user-tested performance budgets remain later work. M3 does not establish
feature parity with the original editor or switch the default launcher.

## M7 update — October 12, 2026

The final 0.7.0 prototype is **669,644,932 bytes / 638.6 MiB** unpacked. It includes
script editing/alignment and local transcription orchestration; the Fermion/Phonon
runtime and speech model are separately installed and excluded from that size.
The latest packaged startup samples are **604/605/572 ms**. Electron working sets
were 311.5/317.6/312.3 MiB and the frozen engine 24.7/24.6/24.8 MiB. The same
measurement definition and shared-page limitations above apply.

The final packaged startup/playback, script workflow, layout/accessibility,
panel edits, and save/recovery checks pass. A short speech sample was also recognized
with the installed cached Phonon 2 model: 10 words and 3.92 seconds of speech.
Development recognition took 36.47 seconds; the packaged engine with bundled
FFmpeg and the separate recognizer took 33.29 seconds. These are small local
smoke checks with an existing cache, not model-download or general speech benchmarks.
Reports are in `build/frontend-transcription-live-check.json`,
`build/frontend-transcription-live-package-check.json`, and
`build/packaged-story-check/frontend-story-check.json`.

Clean-machine, native Windows DPI, screen-reader, and hands-on usability checks
remain outstanding. Three existing Qt popup/focus tests fail independently;
see the M7 completion record in `FRONTEND_IMPLEMENTATION_PLAN.md`.

## M8 update — October 12, 2026

The final **0.8.0** prototype is **672,114,476 bytes / 641.0 MiB** unpacked. It adds
transcript cuts, a waveform timeline, grouped voice/music settings, and the available
legacy default music asset. Speech recognition still uses the separately installed
runtime/model, excluded from this size.

Packaged startup samples are **809/819/619 ms**. Electron working sets were
313.3/310.0/310.5 MiB; the frozen engine used 24.8/24.5/24.7 MiB. These are cached
local observations using the measurement definition above, with development
Python/FFmpeg removed from PATH and an unrelated working directory. The playback
fixture duration remains 3.989375 seconds against an expected four seconds.

The final packaged audio, script, panel, layout/accessibility, save/recovery, and
startup/playback checks pass. The new audio check confirms actual removed PCM
samples, agreement between captions/words/panels, repeated history and reopening,
music controls, draft protection, distant transcript paging/following, source-file
preservation, and compact/200% layouts. Packaged wide/compact audio screenshots
were visually inspected. Reports are in
`build/packaged-audio-check/frontend-audio-check.json` and
`build/packaged-check/measurements.json`, with the other workflow reports in their
respective `build/packaged-*-check` folders.

Prepared audio is capped at 2 GiB and waveforms at 2,048 peaks. These correctness
checks are not large-recording responsiveness benchmarks. Clean-machine, native
Windows DPI, screen-reader, and hands-on usability checks remain outstanding;
three legacy Qt popup/focus failures remain recorded in the implementation plan.

## M9 update — October 12, 2026

The final **0.9.0** prototype is **672,193,687 bytes / 641.1 MiB** unpacked. It adds
caption presets/styling, render preflight, real MP4 preview/export jobs, output
actions, and completion notifications using the bundled renderer and FFmpeg.

Packaged startup samples are **562/591/579 ms**. Electron working sets were
316.3/317.4/313.8 MiB; the frozen engine used 24.7/24.9/25.0 MiB. The existing
measurement definition, cache/shared-page caveats, unrelated working directory,
and exclusion of development Python/FFmpeg from PATH still apply. The narration
fixture duration remains 3.989375 seconds against an expected four seconds.

The packaged rendered preview is 240 × 426 and four seconds, with real highlighted
captions and seekable video. The 480 × 854/24 fps final export, native styling
input, Save as/reopening, picker cancellation, notification/output callbacks,
player separation, cancellation, source preservation, and compact/200% layouts
pass. Physical render tests also verify cut audio, panel order, crops, motion,
caption offsets, and cumulative frame rounding. Packaged transcript/audio, script,
panel, layout, state/recovery, startup/playback checks pass sequentially.

Reports are in `build/packaged-export-check/frontend-export-check.json` and
`build/packaged-check/measurements.json`; packaged caption/compact/video screenshots
were visually inspected. File-dialog choices and notification/output callbacks use
controlled fixtures. Actual OS toast delivery/clicks, native dialogs/DPI,
screen-reader/hands-on usability, and a separate clean Windows machine remain
M10 work. These small correctness fixtures do not establish large-chapter,
high-resolution, or peak render-memory performance. The three legacy Qt focus
failures remain recorded; the default launcher remains the Qt editor.

## M10 candidate - October 12, 2026

The final local 0.10.0 portable folder is 672,213,068 bytes (641.1 MiB). The candidate installer ZIP is 274,198,609 bytes (261.5 MiB). Cached rendered-ready startup samples are 719/739/891 ms; Electron working sets are 313.4/317.4/322.2 MiB and Python working sets 25.5/25.7/25.1 MiB. Definitions and shared-page/cold-machine limitations above still apply. New first-session video capability probes add startup work; no general regression threshold has been established from these three samples.

All 155 Python tests, including the formerly failing eight-test Qt focus group, and 28 desktop tests pass. Native activation/exposure waits fixed the test timing. Packaged new-project/import/transcript/cut/render/export/save/reopen, export, audio, story, panel, layout, state and startup/playback checks pass. Actual full-payload install/update/rollback/installed launch/export/uninstall pass in an isolated workspace folder; native shell registration is deliberately suppressed in that fixture. The compiler/type checks and missing-engine recovery also pass.

Shared-media-path caching per snapshot reduced synthetic 1,000/10,000/50,000-panel open times from 811/7,756/44,488 ms to 75/698/3,333 ms. Thirty page samples at each size had p95 2.391/3.568/3.778 ms, with roughly 17 KiB responses. A distinct-path 10,000-panel fixture took 10,907 ms with page p95 3.324 ms and a roughly 18 KiB response. Larger opens/recovery now allow 120 seconds. These are synthetic missing-image references on this machine: no decoding, painting, real-image library size, export capacity, or memory claim follows. Use scripts/library-benchmark.py to repeat shared/unique-path observations.

Reports: build/library-performance.json, build/library-benchmark-unique.json, build/installer-check.json, build/installer-actual-check.json and build/packaged-release-check/frontend-release-check.json. Final export and compact screenshots were visually inspected. The 200% zoom check includes the scrollbar-adjusted 312-pixel viewport and detects root/header overflow. Video layout reserves space before metadata arrives. Native DPI, actual OS dialogs/toast/shortcut behaviour, screen-reader/user acceptance, clean-machine verification, and realistic long/high-resolution processing remain open, along with distribution/branding/signing and the Qt-only source-file rename utility. The Qt editor remains the default launcher.

## M10 acceptance update - 0.10.1

165 Python + 30 desktop tests pass. Numbered copies preserve originals/project references and include cropped panel images, revision/job guards, progress/cancel, native folder choices and completed-folder access. Frozen release/export/audio/story/panel/state/startup checks and accessibility/layout at forced device scales 1/1.25/1.5/2 pass; native Windows/screen-reader/user acceptance remains unverified. Windows shortcut/registry create/update/rollback/remove APIs pass in an isolated fixture, including conflict preservation.

The generated 12-panel/12-second 1080x1920@30 render with prior settings took 17.05 seconds, observed 811.8 MiB process-tree working memory and 0.09-second cancellation. Bounding codec/filter pools produced a 16.7-second observation with 666 MiB and 0.07-second cancellation. Sampling is every 0.15 seconds, excludes Electron, may double-count shared pages and uses simple generated media. A concurrent-tests observation was 18.25 seconds / 670.7 MiB; it is not used as the quiet-run comparison. No long-chapter or hardware-wide guarantee follows.

Pillow 12.3.0 is used by the tested/frozen engine and checked in startup diagnostics. Exact selected package advisory queries are recorded separately from general runtime/FFmpeg/model security maintenance. Candidate music exclusion and publication/licensing gates are in the release guide.

The final 0.10.1 portable folder is **672,455,972 bytes (641.3 MiB)**; the candidate ZIP is **271,958,517 bytes (259.4 MiB)**, with SHA-256 `0B289E13027820A6B756675DE95945E02D0F9B9C207D2527DB8FF9D466749366`. Cached rendered-ready startup samples are **1007/1023/840 ms**. Electron working sets are 308.2/313.8/320.2 MiB; engine working sets are 25.5/25.4/25.5 MiB. The same measurement definition, available-machine/cache limits and possible shared-page double-counting apply; these samples do not establish a startup regression threshold or clean-machine performance.

The final full 0.10.1 payload passed install/update/rollback, its installed copy/render/export/save/reopen workflow, and uninstall in an isolated workspace folder. The verified app installation was removed and original media remained unchanged. Native registration was suppressed in this full-payload fixture; COM/registry API acceptance was tested separately. Evidence: build/installer-actual-0.10.1-check.json. Clean-machine and hands-on Windows acceptance remain open.

## M10 personal-use update - 0.10.2

The final portable folder is **556,027,087 bytes (530.3 MiB)**, compared with 641.3 MiB in 0.10.1. The candidate's manifested payload is 556,072,619 bytes; its ZIP is **226,487,054 bytes (216.0 MiB)** with SHA-256 `02367871A1AFB8A8700759B3181A5959AD440BAD2EFAA9B2CEE911525A93A27C`. The smaller FFmpeg essentials build retains tested captions/H.264/AAC. The user's existing music is retained for personal use and its packaged SHA-256 matches the unchanged original.

Sequential cached rendered-ready startup samples are **817/707/735 ms**; Electron working sets are 317.2/314.4/313.9 MiB and engine working sets 25.6/25.7/25.7 MiB. The startup definition still excludes OS launch/memory probing, uses this development machine and may count shared pages twice. An earlier concurrent-check run produced 1867/924/710 ms with cache-contention messages; it is not used for the sequential observation. These samples establish no performance guarantee.

The frozen engine reports Python 3.13.16 / FFmpeg 9.0.2; the packaged process reports Electron 44.7.0 / Chromium 152.0.7977.130 / Node 24.21.0. Invalid development/Node launch overrides and inspect-brk are ignored, and normal startup/playback pass. Full older/newer payload testing passes install 0.10.1, update 0.10.2, rollback in both directions, installed import/copy/cut/preview/export/save/reopen, and uninstall. The verified installation is removed. Native registration is suppressed in this fixture; no hands-on gesture acceptance follows.

Evidence: build/installer-actual-0.10.2-check.json, build/packaged-check/measurements.json, build/release-dependency-inventory.json, build/private-engine-tests.json, build/npm-audit-0.10.2.json and the refreshed packaged check reports. The existing full 165-test Python suite, four new runtime guard tests and 30 desktop tests pass; the private upgraded engine passes 110 non-Qt tests plus those four guards. Actual Windows/real-chapter acceptance remains open. The user selected personal local use, so separate-machine studies, publication/signing and distribution/source packaging are outside the adoption gates rather than assumed successful.

## Actual saved chapter - Elente 21

A copied 62-panel / 510-word project opens in 1,065 ms with six virtualized rows. Real crop/history, numbered copies, transcript cut/Undo, playback, Save as/reopen and full preview/export pass using an instrumented disposable copy of 0.10.2 with its existing packaged frontend/Electron/frozen backend. The original ZIP is unchanged. The video is 172.466667 seconds, 1080 x 1920 / 30 fps, 5,174 decoded frames, H.264/AAC, and 47,687,033 bytes. Complete audio/video decoding reports no errors. All 75 original-file hashes match and all saved chapter fields are retained (schema_version added). Sample frames were inspected.

Entire trial: 655.992 seconds including editing/preview/export; observed process-tree peak 1,665.7 MiB including Electron, sampled every two seconds. Shared pages may double-count and desktop tests briefly ran during export. This is not a final-export-only time, a clean-machine test or an accepted general performance budget. Reports: build/real-chapter-latest.json, build/real-chapter-delivered.json and `C:\Users\Admin\Desktop\Manhwa Automation\output\frontend-trial-Elente21-20261012-224652/evidence`. Native dialogs/toasts and the user's final subjective review remain unverified.
