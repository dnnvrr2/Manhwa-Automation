# Manhwa Studio 0.12.0 personal-use candidate

This Windows x64 candidate is for your own local use, as requested. Automated editing workflows are implemented. You accepted the 0.10.5 chapter workflow. The original Python/PySide6 entry point remains available as a fallback; this update refines the frontend interface.

## Install, update, remove, or roll back

Extract the entire candidate ZIP to a folder, then double-click **Install.cmd**. Review the installer output. Installation is for the current user at `%LOCALAPPDATA%\Programs\ManhwaStudioCandidate`; administrator access is unnecessary. A separate **Manhwa Studio Candidate** Start menu shortcut and uninstall entry are created. The Qt launcher and file associations are unchanged.

All payload files are checked against SHA-256 hashes before installation. An update verifies the existing managed installation, stages the new one, and retains one previous candidate beside it. Close the candidate before updating. **Rollback.cmd** swaps the candidate with the retained previous version. It does not convert project files. Back up projects before trying a different application version.

**Uninstall.cmd**, or the candidate's Windows installed-app entry, removes only the verified candidate folders and its shortcut/registration. It preserves projects, recovery copies, original media, crops, application preferences, and processing caches stored outside those folders. Unexpected files or changed payloads stop automatic removal; inspect them and move personal files out first. An interrupted `.staging` or `.swap` folder also requires review rather than automatic deletion.

Save projects in Documents or another media workspace, **outside the installation folder**. The installer needs temporary space for the candidate, the staged update, and the retained previous version. The archive is unsigned; signing and the normal Windows security prompts still require release verification. The checksum detects changed files, but is not a publisher signature.

## First export

1. Choose **New project**, select a new JSON filename, and import panel images. The project file is established immediately; applied edits autosave into that file. Existing project/recovery filenames are protected. Ctrl+N creates; Ctrl+O opens.
2. In **Script & voice**, write/import a plain text script with one nonblank line per panel, then import narration. Import timestamped **ElevenLabs JSON** or run local recognition. ElevenLabs JSON must contain `segments[].words[]` with `text`, `start_time`, and `end_time`. UTF-8 BOM is accepted; the limit is 8 MiB and 12,000 words. Replacing a transcript clears saved audio cuts and realigns the script/panels; Undo restores the prior state.
3. Review differences, play passages, and adjust panels/crops/motion. In Transcript & audio, select words and choose **Cut selected words**. Apply audio settings. New projects use 1.25× voice speed and +2 semitones; music starts disabled until selected. Legacy saved voice settings are retained.
4. In **Edit**, apply caption settings and play/seek the full chapter with narration, motion, and saved captions. Pause holds the current frame; selecting a panel seeks to its start. In **Export**, apply video settings. Use an installed font such as Arial if Montserrat is unavailable. **Render preview** confirms final fonts, caption layout, motion, and audio; **Export MP4** chooses the final output location. Save the project, then use Play in video app or Open output folder.

Source images/audio are referenced, not copied into the project. Keep them at their saved locations. Crop PNGs in `.manhwa-crops` remain referenced by the project and Undo history. When moving/backing up a project, include media and crops, or use Save as and retain the resulting references. Applied edits, Undo, and Redo autosave into the current project JSON. Save as sets a new autosave destination. No separate autosave file is created; legacy recovery files remain readable.

## Dependencies and recovery

The candidate includes Electron, frozen Python, image libraries, and FFmpeg; editing/rendering require no separate Node, Python, or FFmpeg installation. Keep the complete Payload/app folder together. **Help → App diagnostics** reports video engine capabilities, optional recognition availability, Montserrat discovery, and temporary-storage access. Restart after changing dependencies. Export also checks each project's media and destination.

Fermion/Phonon 2 and its model remain separate optional dependencies. Use the recognition setup instructions in the repository README, or import ElevenLabs JSON. `MANHWA_FERMION` can select an existing absolute Fermion executable. Runtime detection does not prove the model is cached; a first recognition run may download it. There is no automatic installer download or model bundle.

If Transcribe narration is disabled and Help reports the runtime missing, the installed app needs a connection to the existing runtime. For this local installation, the user-level `MANHWA_FERMION` setting points to the checkout's `.venv/Scripts/fermion.exe`; save and restart the app after configuring it. `Start Frontend.cmd` and `Open Frontend Trial.cmd` also reuse that runtime automatically. Keep the checkout runtime in place, or update the setting if it moves. Recognition results become part of the project when you choose Apply transcription.

Caption fonts are Windows dependencies. Install the desired font or choose an installed family, then confirm the rendered preview. This personal-use candidate retains your existing local default music track; your original asset is unchanged. Choose your own track or disable music in Script & voice. No media redistribution rights are asserted. Missing files, unsupported timing, unavailable speech models, low disk space, and interrupted jobs keep the project available with recovery instructions.

## Migration and rollback

Copy an existing project and its media before trial editing; use **Save as** to create the candidate copy. Unknown saved project metadata is retained. The JSON schema remains compatible with the original editor's known fields, including explicit music disabling. Original-version editors may discard unknown fields when they save; keep the original backup and candidate copy separate. Never edit the same JSON concurrently in both apps. Reopen in Qt from the backed-up project when rolling back. Cancelled/failed renders remove their partial video and preserve a previous destination video.

## Feature-parity review

| Existing workflow | Candidate status / verification |
|---|---|
| New/open/save/Save as/recovery/history | Implemented, including new filename protection and draft guards |
| Import/reorder/duplicate/remove panels | Implemented; virtual selection survives paging; sources preserved |
| Reverse order / restore original filename order | Implemented under Selection and ordering; Undo; positional timing retained and automatic effects reassigned |
| Crop/motion/anchors/exact timing | Implemented; original image and immutable crop references retained |
| Script + narration + timestamped ElevenLabs JSON | Implemented; alignment, mismatch review, Undo, save/reopen |
| Local recognition / cuts / speed / pitch / music | Implemented; optional runtime/model separate; processed clocks shared |
| Captions / rendered preview / final export / cancellation | Implemented; real rendered fixtures verify captions, motion, audio, frames |
| Completion notice / output actions | Implemented; native toast delivery/click still needs hands-on validation |
| Numbered panel copies | Implemented in Edit > Selection and ordering, replacing physical source renaming as requested. Originals and project references remain intact; copied crops/order are preserved |

The custom anchor currently has the same center behavior as the existing model, which has no saved custom coordinates. Large projects may be browsed up to 50,000 panels, while a render is bounded to 500 panels, one hour, and 2 GiB. Split longer/larger work into projects; these limits remain visible release constraints.

## Personal acceptance and interface update

You reported that the personal review tests passed, and accepted the absence of a 240p preview notification because you do not use it. Personal adoption acceptance of 0.10.5 is complete. Preview renders intentionally do not send completion notifications; full exports retain their completion notification.

0.11.0 changes the editing layout: the audio bar appears only on Edit; the preview stays 9:16 with automatic motion; caption settings sit alongside it; and the inspector is wider. Common actions use labelled icon buttons with tooltips. The header stays visible when the page scrolls, and panel/input corners are less rounded while buttons retain rounding. Smaller windows stack the caption pane and keep the inspector accessible through its button. Automatic motion respects Windows reduced-motion preferences.

0.12.0 replaces looping panel animations with the full chapter preview. Play and seek use one clock for narration, panel transitions, frame-rounded motion, captions and word highlighting. Pause holds the current frame; panel selection seeks to the panel's render start. The last panel continues after narration ends when the video timeline is longer, then stops. Applied caption styles appear in the preview; use Render preview to verify final font substitution and layout. Reduced-motion preferences hold panel motion while narration and captions continue.

Caption and video settings share draft protection. Apply or Reset settings before saving or rendering. Changing pages keeps the pending settings. Export now contains video settings, rendered preview and final output controls. Review the new interface using the copied chapter; Qt and original project/media files remain available.

A separate clean-machine installation, every possible Windows display scale, 3-5-user study, publisher signing, branding and public-distribution licensing/source packaging are not blockers for this personal-use scope. Their results remain unverified; they have not been marked as passed. Reopen distribution work if the intended audience changes.

The FFmpeg/license/build notices remain included. See RELEASE_RUNTIME_REVIEW.md and RELEASE_INVENTORY.json for actual versions, hashes, materials and the unfinished public-distribution review. No default-launcher switch or external publication occurred.

## Acceptance work completed in 0.10.1

Actual Windows COM shortcut creation/target resolution and per-user registry registration/version updates/removal pass in an isolated test namespace. A conflicting registration is preserved before an installer modifies application files. Start menu and Windows installed-app gestures still require hands-on acceptance.

Accessibility-tree checks find names for controls and all four workflow tabs in Import, Script & voice, Edit and Export, plus a named Help dialog. Keyboard/layout/contrast checks pass with forced device scales 1/1.25/1.5/2 and browser zoom. These controlled Chromium checks do not change the machine's Windows display settings and do not establish screen-reader usability. Use the included WINDOWS_ACCEPTANCE_CHECKLIST.md on your current Windows setup.

FFmpeg clip/filter/encoder thread pools are bounded to four threads per job (at most two clip jobs); final encoding also has bounded pools. A generated 12-panel, 12-second 1080x1920/30-fps fixture rendered in 16.7 seconds, with 666 MiB observed process-tree working memory, compared with 17.05 seconds/811.8 MiB before the change. Cancellation took 0.07 seconds and preserved prior output/sources. These are single local synthetic observations, exclude Electron, may count shared pages twice, and do not predict long-chapter performance.

Pillow was upgraded from 11.3.0 to the tested 12.3.0 release following package advisories; the engine dependencies are pinned in requirements-engine.txt. Current npm and exact Pillow/NumPy/PyInstaller OSV queries report no matching advisories for the tested versions. This was a scoped database check for the 0.10.1 candidate; the newer runtime review below replaces its interpreter/video-version record. Optional speech runtime/model and native-library maintenance remain separate. The application does not use the inherited MoviePy package, whose older Pillow constraint was reported during installation; the system Python's Pillow was unchanged.

Sources: [Pillow 12.3.0 release](https://github.com/python-pillow/Pillow/releases/tag/12.3.0), [OSV version-query API](https://google.github.io/osv.dev/api/), and [Electron accessibility support](https://www.electronjs.org/docs/latest/api/app#appsetaccessibilitysupportenabledenabled-macos-windows).

## Numbered panel copies

In Edit, expand **Selection and ordering** and choose **Create numbered copies**. Pick the parent destination. The app creates a separate `Numbered panels-?` folder with 001, 002, etc., using the current panel order and applied crops. `copies.json` lists copied files and checksums without absolute source paths. Limits are 500 panels and 2 GiB; supported images retain their original bytes/extensions. Progress, Cancel copy and Open copies folder are available. The original project, original media, Undo state and project references are unchanged.

Editing, saving, switching projects or closing cancels an unfinished copy; complete folders remain available. Source changes, invalid images, missing crops, destination problems and limits stop publication and clean the job's temporary stage. Abrupt process/OS interruption may leave a hidden `.manhwa-copy-?` stage in the chosen destination; review it before manual removal. Renderer requests cannot supply filesystem paths, and Open copies folder accepts only the current completed job. This implements the requested source-preserving replacement for the Qt physical-rename utility.

## Runtime update in 0.10.2

The frozen engine now uses Python 3.13.16 from a verified private Windows runtime and FFmpeg 9.0.2 essentials. The private build environment has no system packages and checks tested dependency/build-tool pins. Packaging no longer takes the candidate interpreter or FFmpeg from your installed development environment. RUNTIME_PROVENANCE.json records archive sources/hashes and actual library versions without local paths.

The packaged interface ignores the development-server setting. Its copied Electron runtime disables unused Node execution, Node options and CLI debugging modes; startup tests supply invalid overrides to confirm the editor still loads. ELECTRON_HARDENING.json records these controls. Electron 44.7.0 is retained, with observed Chromium 152.0.7977.130 and Node 24.21.0. The smaller video build retains the required captions/H.264/AAC features. Your original Qt environment is unchanged. The existing default music is retained in 0.10.2 for the personal-use scope.

## Real saved chapter verified

A separate Elente 21 JSON/media copy passed the full editing/history/copy/playback/save/preview/export trial: 62 panels, 510 timed words, 172.466667 seconds, 1080 x 1920 / 30 fps. All original saved fields were retained; only schema_version was added. All 75 original project/autosave/media file hashes match. The complete video decodes correctly, and representative caption/panel frames were inspected. The review export and copied project/media are in the folder recorded by build/real-chapter-delivered.json.

The test used an instrumented disposable app copy with the existing packaged frontend/Electron/frozen backend; the distributed candidate ZIP is unchanged. Controlled pickers do not establish native dialog/toast acceptance. Review the exported video and complete the remaining personal Windows checks before changing the default launcher. No functional frontend fix was needed.

## Local launchers (0.10.3)

Install the candidate, then use its **Manhwa Studio Candidate** Start menu entry. In the source workspace, **Start Frontend.cmd** starts the new editor; **Open Frontend Trial.cmd** opens the copied Elente 21 test project; **Start Qt Editor.cmd** opens the original editor. A JSON file can be dropped onto Start Frontend.cmd, or the installed executable can receive `--project "full path to project.json"`. Direct opening uses the same validation/recovery flow as Open project. Invalid files produce recovery guidance in the editor.

The frontend is installed alongside Qt. main.py remains the Qt entry point; native dialog/toast gestures and personal video approval remain unverified. The unattended installer option AcceptInstall applies only to an installation already authorized by the user; normal double-click installation still presents its confirmation.

0.10.3 fixes an initial project notification being ignored when starting with a JSON filename. Packaged checks confirm the copied Elente 21 chapter opens with its image, missing files and URL arguments show recovery guidance, and the saved chapter remains unchanged. All 31 desktop regression tests, packaged runtime/startup/playback checks and the editing/save/copy/export workflow pass. The complete 172-second real-chapter export remains the recorded 0.10.2 trial; it was not repeated for this launch-only update.

## Windows notifications (0.10.5)

The owned installed candidate sets a stable Windows app identity, retaining its existing user-data folder. The packaged executable's Windows product name matches the installed shortcut; setting only the JavaScript app name is insufficient for Electron's native registration. Electron supplies the shortcut properties and toast activator when notifications initialize. Registration is allowed only when the ownership record and shortcut target match this installed executable. Portable and ordinary hidden test builds do not register Windows notifications; the completed video and taskbar flash remain available. Windows settings can suppress notifications even when the native API accepts them. See [Electron's Windows notification requirements](https://www.electronjs.org/docs/latest/tutorial/notifications#windows).

An explicit installed notification check records the native show event and shortcut identity. It does not certify that a person saw or clicked the toast. Personal dialog, toast-click and video acceptance remains open.
