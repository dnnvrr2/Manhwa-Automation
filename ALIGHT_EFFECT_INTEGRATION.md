# Native images-only effects integration

Latest renderer update: GPU-assisted image sampling, shared frame readback and worker reuse are implemented. The saved 28-second 1080x1920/60 FPS benchmark exported in 67.14 seconds versus the earlier 188.30-second CPU result, with encoder settings unchanged. See [renderer implementation and measurements](RENDERER_GPU.md). Earlier performance tables below describe the earlier CPU implementation.

Implemented 25 October 2026 in the existing Electron/React and Python/FFmpeg workflow. Native JSON projects retain their existing timeline, crops, durations/markers, effect controls, audio settings, undo/save format and compact interface. General Alight XML import remains a separate task. The test fixture selects generated replacement **assets** from the supplied example; it does not interpret or flatten that XML's layers/transforms.

## Authoritative renderer and parameter mapping

`engine/alight/src/com/alightcreative` vendors the recovered engine sources unchanged, excluding Swing Studio. `upstream-sha256.json` records each source's original SHA-256. `com/manhwa/EffectWorker.java` is the native-project adapter. Both live preview and exported images-only video consume this adapter's RGB frames. The old SVG turbulence and Python simplex/map approximation are removed.

The evidence reviewed was `C:/Users/Admin/Documents/ChatGPT/RE/alight-engine/README.md` and `C:/Users/Admin/Documents/ChatGPT/RE/apk-analysis/AMZP_ORI_14SEP.runtime/lift-turbulent-20261025/IMPLEMENTATION.md`. The latter identifies the modified APK as SHA-256 `08b4d459e2d2ae7883bc4bf49a30ab86613d8f7aa226e585a64f37275eb5bcc1` and the decrypted Turbulent Pro definition as `93fa403ef1966cd2b2719cf12960314072d88774c0bae4877544396a4eba8fb4`.

| Native control | Recovered parameter |
| --- | --- |
| Turbulent overlay off, or strength 0 | Bypass the effect chain; retain the identical full-frame image-fitting path |
| Strength 0–100 | `amount = strength / 1000`; preset 48 → 0.048 |
| Speed 0.1–3 | `evolutionSpeed = speed`; preset 0.2 → 0.2 |
| Fixed native full-frame preset | Lift fill 0; scale 0.4; octaves 4; lacunarity 2.02; gain 0.5; warpAmount 0.25; x/yStrength 1; mode 0 (FBM); wrapMode 2 (mirror); alpha 1; seed/evolution 0 |

Lift copies the composition through the opaque full-frame overlay before Turbulent Pro runs. The recovered library also implements curl, but native projects retain their existing two controls and expose the FBM preset only. Time is absolute project seconds, quantized to the start of the export frame. It never resets at a panel boundary. `panel_render_timeline` determines both selection and export clip offsets, including marker-driven and frame-rounded boundaries. Paused narrated scrubbing now continues to use the narration clock; Space in narrated mode no longer also starts the images timeline.

No schema migration is needed: saved settings retain their keys, bounds and numeric values. Their visual interpretation is deliberately corrected to the recovered algorithm. The former approximate appearance is not preserved as a second renderer. Unrelated/unknown project fields retain the existing save behavior. No source XML, source images, or existing user projects were modified.

## Worker, media and lifecycle

`app/alight.py` owns a persistent headless Java worker with binary RGB output. It launches from the private `engine/alight/runtime` and `manhwa-effects.jar`; it never searches development classpaths or Java on PATH. Each preview session retains one worker and one fitted source image. Export owns one worker per clip job, reused across all that clip's frames, with the existing maximum of two clip jobs. Cancellation kills a blocked Java render; a replacement can restart the worker. There is no JVM launch per ordinary playback/export frame.

Preview quality selects longest-edge sizes 180, 360 or 720. One render and one replaceable pending request bound work. Project/revision/request identity and seek generation suppress obsolete delivery. A prepared model is reused for the current revision. Java startup, rendering and PNG generation run outside the JSON command loop. Four private PNGs and four media grants bound the frame cache. Project/revision changes and service shutdown cancel/reap workers and remove the private directory. WebP sources use a bounded private Pillow-decoded PNG; original media remains untouched.

`project.effect-frame` crosses the validated contracts, preload, sender-checked main handler and service-client boundary. JSON carries small metadata and an approved `manhwa-media://` URL only. Frame pixels never pass through the 64 KiB JSON channel. The main process checks the active project/revision before granting media. Request time and size are validated in both desktop and Python.

Export streams full-resolution RGB into the existing H.264 panel clips, then uses Manhwa Studio's existing concat/music placement, loop, gain, fades and mixing pipeline. The recovered reference/silent exporter is not called. Narrated rendering and caption/audio encoding remain in the existing FFmpeg pipeline.

## Verification and measurements

- `npm run typecheck` and `npm run build`: passed.
- `npm run test:desktop`: 38 passed, including request validation, unsafe URL rejection and bounded/revoked frame capabilities.
- `python -m unittest discover -s tests -p test_alight_integration.py -v`: native frame/source parity; effect off/zero/on; strength and speed mapping; WebP switching; cancellation/reaping; scrubbing, panel boundaries and looping; obsolete requests, project switches, media preservation; real music-bearing export. All 8 passed, including settings-revision invalidation.
- `test_project_state.py`: 15 passed.
- `test_image_video.py`: 5 passed, including export ratios, existing settings save/reload/undo, and music-marker timelines. `test_render_resources.py`: 2 passed.
- Service suite: 77 tests run. After updating the advertised-command expectation for the new endpoint and existing panel.marker command, 74 pass and 3 existing audio tests fail. The same 3 fail with `EffectPreview` replaced by a no-op. Details are in `build/alight-check/audio-baseline.log` and `service-tests.log`. Two expect the old direct-source music path/missing-file behavior rather than current managed copies; the third expects muted mixing peaks to equal unmixed peaks (observed 0.0892 vs 0.0863). Audio implementation was not changed to satisfy these expectations.
- `node scripts/playback-check.cjs`: passed, including paused seek/motion, narration range requests, captions/highlights, final tail, project switching and token revocation.
- Actual visible Electron workflow: passed panel selection at 0.5 seconds, playback/loop, all three preview sizes, replacement of pending work, approved-media fetching, sandbox isolation, screenshot inspection. Development run delivered 22.44 fps at size 180; under concurrent build load another run delivered 12.22 fps. Self-contained packaged run delivered **29.28 fps** after other checks finished, with PATH restricted to Windows directories; an earlier concurrent-load packaged run delivered 18.88 fps. These are short three-panel generated-card measurements, not guaranteed sustained frame rates.
- Packaging: `scripts/package-prototype.ps1` built the frozen Python backend, private Java runtime/JAR and Electron app. Packaged workflow check passed. Package is about 707 MiB unpacked, including existing runtimes. No installed user application was replaced.

At matching resolution/time, preview PNGs are **byte-identical** to the worker RGB frames fed to FFmpeg. A real two-frame 1080×1080 H.264 export had mean absolute RGB errors 1.844 and 1.867 out of 255 against its authoritative source frames. Export preserved full resolution and took 1.954 seconds for 0.5 seconds at 4 fps (a verification sample, not a 30 fps throughput estimate). High-frequency stripe tests allow mean error below 10/255 for H.264 CRF18/4:2:0; raw parity is exact.

An independent reduced-resolution render is not pixel-identical to downscaling a full-resolution render: image fitting, filtering and sampling happen on different grids. Measured mean RGB errors against a Lanczos-downscaled 1080 frame were 5.904/255 at 180, 2.600 at 360 and 1.064 at 720. These are documented scaling differences, not alternate effect algorithms.

| Longest edge | Warm raw-frame samples (ms) | Median (ms) |
| --- | --- | --- |
| 180 | 46.4, 48.4, 28.0 | 46.4 |
| 360 | 92.0, 90.0, 85.7 | 90.0 |
| 720 | 210.0, 232.4, 244.9 | 232.4 |
| 1080 | 595.8, 565.9, 521.4 | 565.9 |

First 180 frame including JVM startup was 559 ms. Frame delivery adds JSON polling, PNG decoding, media serving and UI scheduling. Playback follows the existing elapsed-time clock and skips frames when rendering falls behind. CPU full-resolution export is slower than realtime. Reduced preview quality does not lower final export resolution.

## Reproduction

From the Manhwa Automation folder:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-alight.ps1
python scripts/verify-alight.py 'C:\Users\Admin\Documents\ChatGPT\RE\alight-engine\examples\project405-replacement-preview\project.xml'
node scripts/alight-check.cjs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/package-prototype.ps1
node scripts/alight-check.cjs --packaged
```

Building the Java bundle requires a JDK with javac/jar/jlink (this build used Zulu 25.0.1 and Java 11-compatible classes). Running the resulting app needs no installed Java or development source folder. The package includes the jlink runtime's legal notices. Generated verification artifacts live under `build/alight-check`, packaged UI evidence under `build/alight-packaged-check`, and the launchable app under `dist/ManhwaStudioPrototype-win32-x64`.

## Remaining limits

Turbulent Displace parity with the modified Android app remains **unverified**. The recovered CPU renderer documents possible CPU/GPU sine/float differences and limits around transformed/cropped effect textures and alpha below 1. This integration uses opaque full-frame native content with alpha 1. It does not implement arbitrary XML effects, XML layer order/import, animation tracks, alternative wrap/curl controls, or reconstruct missing original media. Other projects only use their own explicitly selected native media. Visual checks used the supplied generated replacement cards.


## 25 October export performance update

The native adapter now uses `com/manhwa/SlideshowDisplace.java` for its fixed,
opaque full-frame FBM preset. It evaluates the same noise formula on a grid with
spacing at most eight output pixels and bilinearly interpolates displacement.
Image colors are still sampled from the full-resolution fitted composition at
every output pixel. Output dimensions, frame rate, timeline and music remain as
saved. The opaque Lift copy and premultiplied-alpha calculations are redundant
for this preset and are skipped. This is a spatial approximation of the field,
not a change to the source-image resolution or frame rate.

The general recovered sources and their upstream hashes remain unchanged.
`-Dmanhwa.effects.reference=true` selects the original per-pixel displacement for
comparison in a worker process. `scripts/effect-performance-check.py <project.json>
--export` records timings, pixel differences, a separate MP4, ffprobe dimensions,
frame count, duration and audio presence, and verifies unchanged input hashes in
`build/effect-performance/report.json`. Saved projects are never rewritten.

Full-resolution regression coverage compares interpolated cells and partial edge
cells against the reference at maximum strength/speed, including a late timestamp.
Preview and export both use the optimized adapter; their RGB source-frame parity
continues to hold. Reference comparisons are approximate, not byte-identical.

Measured with the saved 28-panel project at 1080x1920, 60 FPS, one second per
image, turbulence enabled and selected music: optimized export 188.30 seconds.
ffprobe confirmed 1,680 video frames, 28 seconds and an audio stream. All source
and project hashes stayed unchanged. Warm reference frames took .71-.83 seconds;
optimized frames took .18-.21 seconds in this run. Sampled mean RGB errors were
.0014-.0019 out of 255. These are local observations, not a universal speed claim.

Validation: five image-video tests and nine effect integration tests passed,
including full-resolution comparison, cancellation, WebP switching, music and
preview/export parity. The updated JAR was copied into the running prototype's
resources/effects folder. Its frozen ManhwaEngine exported a separate six-frame
1080x1920 smoke-test MP4 in 2.46 seconds using bundled tools. Previous packaged
and development JARs were retained in build as performance-fix backups.
