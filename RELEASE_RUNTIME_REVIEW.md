# Runtime and distribution review - 0.10.2

Reviewed October 12, 2026. The user selected personal local use. This review records verified versions and maintenance work. Signing, branding and public-distribution source/license packaging are outside the current adoption gates; no publication approval is recorded.

| Component | Previous candidate | Current candidate / evidence |
|---|---|---|
| Frozen Python | 3.13.1, inherited development environment | 3.13.16, official Windows x64 ZIP; published SHA-256 verified; private environment without system packages |
| Python bundled libraries | Older interpreter's libraries | OpenSSL 3.5.9 and Expat 2.8.5, observed in the private interpreter |
| Video engine | Gyan FFmpeg 9.0 full build | Gyan FFmpeg 9.0.2 essentials build; published archive SHA-256 verified; subtitles/H.264/AAC and actual export tested |
| Electron | 44.7.0 | Retained; packaged process reports Chromium 152.0.7977.130 / Node 24.21.0 |
| Image libraries | Pillow 12.3.0 / NumPy 2.2.2 | Retained tested pins; exact selected package advisory queries refreshed |
| Build tools | Environment-dependent transitive versions | Isolated requirements-release-build.txt pins; dependencies checked before freezing |

Python's [3.13.16 release](https://www.python.org/downloads/release/python-31316/) lists security fixes and updated bundled libraries. The [official Windows manifest](https://www.python.org/ftp/python/3.13.16/windows-3.13.16.json) supplies the archive hash. [FFmpeg downloads](https://ffmpeg.org/download.html) lists 9.0.2; [Gyan's build page](https://www.gyan.dev/ffmpeg/builds/) provides the tested archive/hash. The [Electron 44.7.0 release](https://releases.electronjs.org/release/v44.7.0) identifies the retained embedded runtimes and backported fixes. These release/version checks are separate from a complete vulnerability assessment of all native libraries and optional speech tools/models.

The candidate ignores MANHWA_DEV_URL. Its copied Electron executable has RunAsNode, Node options and Node CLI inspection fuses disabled and read back during packaging. Automated startup supplies invalid development/Node overrides and an inspect-brk flag, then verifies the bundled editor and pinned engine. Context isolation, sandboxing, web security, denied permissions/new windows and validated IPC/media capabilities remain in place. [Electron fuse documentation](https://www.electronjs.org/docs/latest/tutorial/fuses) explains these controls. The application remains unsigned and uses a loose app directory; ASAR integrity and publisher verification remain unimplemented; they are possible future public-distribution work.

## Notices and source review

| Material | Included evidence | Remaining release work |
|---|---|---|
| Electron / Chromium / Node | Electron LICENSE and LICENSES.chromium.html; observed versions | Retain notices; review exact source/build provenance and native-library updates for the final release |
| CPython | Updated Python-LICENSE.txt and official archive provenance | Review the Windows runtime's bundled-library notices/source materials, including OpenSSL and Expat |
| React / ReactDOM | MIT license files and lockfile versions | Retain attribution with compiled application |
| Pillow / NumPy | Installed wheel notices, including bundled library sections | Match these notices and native library/source provenance to the actual final wheels |
| PyInstaller | Pinned build tool and [license / bundling exception](https://pyinstaller.org/en/stable/license.html) | Preserve required attribution; review bundled bootloader provenance |
| FFmpeg | GPL license, exact binary hash/version/configuration | Exact corresponding FFmpeg and enabled external-library source/build materials are still incomplete |
| Application / media | No application distribution license selected; existing music retained for personal local use | If public distribution is requested later: owner chooses license/branding and records rights for distributed artwork/music/fonts/models |

The tested FFmpeg essentials build still enables GPL/version-3 components and libx264; switching build variants does not close the source/license gate. Keep FFmpeg's license and configuration. The [FFmpeg legal guidance](https://ffmpeg.org/legal.html) calls for source matching the supplied binaries and review of enabled libraries. A generic upstream source link alone does not establish a complete corresponding-source package. No source-compliance or commercial-distribution approval is recorded here.

## Repeat the build checks

Prepare a fresh workspace with `scripts/prepare-release-runtime.ps1`. It downloads only the locked archives into build, validates paths/checksums, and creates build/release-engine-venv; it does not replace the user's Python or Qt environment. Existing runtime folders are preserved instead of overwritten. Packaging verifies the original archives, extracted files, interpreter isolation and dependency pins before freezing. Changed files/pins stop packaging. The payload includes RUNTIME_PROVENANCE.json, ELECTRON_HARDENING.json and RELEASE_INVENTORY.json with no local build paths.

Run the package, release, export, audio, story, panel, state and four-scale acceptance checks after rebuilding. Your current Windows scaling, native dialogs/toasts, any screen reader you use, and real-chapter performance use WINDOWS_ACCEPTANCE_CHECKLIST.md. A separate clean-machine test is optional for the personal-use scope. Optional Fermion/Phonon/model maintenance remains separate. The Qt launcher stays the default.
