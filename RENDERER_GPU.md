# GPU-assisted renderer - 25 October 2026

The native images-only renderer now uses the Radeon GPU for full-resolution displacement interpolation, image sampling and RGB output. The existing recovered Java lattice calculation remains authoritative, avoiding a new GPU sine/noise implementation. Java also keeps the identical image fitting, transparent-image composition and WebP conversion path.

## Implementation

- `app/gpu_effects.py`: persistent, private headless OpenGL 3.3 sampler; explicit bilinear color sampling and mirror wrapping. No window, source-file writes, or video encoding.
- `app/alight.py`: auto/cpu/gpu selection, private bounded binary control messages, one shared frame buffer per GPU worker, cancellation/timeouts and CPU fallback. GPU work occurs in a killable process that owns its OpenGL context. The parent owns the separate Java process, so cancelling the GPU cannot orphan a nested JVM.
- `engine/alight/src/com/manhwa/SlideshowDisplace.java`: the same displacement field is exposed to both backends. Recovered general engine sources remain unchanged.
- `app/renderer.py`: at most one effect worker per clip-render thread (maximum two), retained across panel jobs. GPU textures/context and the JVM survive panel boundaries. Workers close after all active jobs finish, including exceptions and cancellation.

GPU RGB readback goes directly into a bounded shared-memory allocation. Only control acknowledgements cross the GPU output pipe. Returned frames remain immutable bytes, preserving preview caching and the existing FFmpeg input contract. Image dimensions, timeline, FPS and audio pipeline are unchanged. Encoder options remain libx264/medium/CRF18 for final output.

ModernGL 5.12.0 and glcontext 3.0.0 are pinned in `requirements-engine.txt`. On unsupported hardware, auto mode logs the GPU failure and uses the existing CPU renderer. `MANHWA_EFFECT_RENDERER=gpu` requires GPU success, while `cpu` forces the baseline. Tests/benchmarks force GPU to prevent an unnoticed fallback.

## Measurements

Same saved project: 28 panels, 28 seconds, 1080 by 1920, 60 FPS, 1680 video frames, turbulence and selected music enabled. Source/project hashes stayed unchanged. The existing encoder was not changed.

| Path | Full export seconds |
| --- | ---: |
| Previously recorded optimized CPU | 188.30 |
| GPU sampling, workers restarted per panel | 94.65 |
| GPU sampling, workers reused | 70.66 |
| GPU sampling, reused workers and shared frame readback | 67.14 |

Final warm sampled frame median: CPU 224.81 ms, GPU-assisted 25.41 ms, about 8.85 times faster for frame generation. First GPU frame including process/context/image initialization took 1.20 seconds. End-to-end export improved about 2.80 times against the saved CPU run; it has not reached a sub-minute result. These are observations on this Vega 11 machine, not guaranteed throughput or a matched Android benchmark.

Full output metadata confirms 1680 video frames, original dimensions/duration and an audio stream. Four full-resolution source-frame comparisons had mean RGB errors 0.000127-0.000135 out of 255 and maximum channel error 1 against the current optimized CPU renderer. Additional stripe/edge checks cover changed resolutions and a late timestamp at maximum speed/strength. The GPU PNG was inspected. This does not establish parity with the modified Android app or every source frame.

Evidence: `build/renderer-gpu-shared-verified/report.json`, `gpu.mp4`, `cpu.png`, `gpu.png`; intermediate measurements remain in `build/renderer-gpu-check` and `build/renderer-gpu-pooled-check`. Renderer, integration, image-video, resource-limit and service-preview suites passed 22 tests; the four GPU tests also passed after adding shared-memory cleanup verification.

Reproduce with a new output directory:

```powershell
& .venv/Scripts/python.exe scripts/renderer-gpu-check.py 'projects/Untitled Project 14.json' --output build/new-gpu-measurement --export
```

## Packaging

`scripts/build-gpu-renderer-candidate.ps1` freezes the backend with GPU dependencies and creates a separate `dist/ManhwaStudioGpuRenderer-win32-x64` candidate using the existing Electron frontend. It preserves the currently running prototype and refuses existing candidate output paths. The standard prototype packaging script also collects the GPU dependencies.

Check the separate candidate with `node scripts/alight-check.cjs --gpu-candidate`. This uses a generated fixture, forces the GPU backend and restricts PATH to Windows directories. Packaged verification results are recorded separately under `build/alight-gpu-packaged-check`.

That packaged check passed: panel selection/boundaries, looping, all three preview sizes, approved-media fetching and obsolete-request rejection. The short generated-card playback sample delivered 27.74 frames/second at size 180. The frozen GPU child, bundled Java field worker and shared-memory path worked with no development Python/Java on PATH. This is a preview workflow check, not an additional full-project export benchmark. The candidate uses the unchanged existing Electron frontend; the already-running prototype was not replaced.

Launch the separate build at `dist/ManhwaStudioGpuRenderer-win32-x64/ManhwaStudioPrototype.exe`. Its `RUNTIME_PROVENANCE.json` includes the updated dependency versions and renderer executable/JAR hashes.

API references used for the hardware path: [glcontext Windows standalone contexts](https://github.com/moderngl/glcontext), [ModernGL context creation](https://moderngl.readthedocs.io/en/stable/the_guide/getting_started/low_start/creating_context.html) and [framebuffer readback](https://moderngl.readthedocs.io/en/5.5.4/reference/framebuffer.html).
