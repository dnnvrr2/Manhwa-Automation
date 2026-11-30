# Manhwa TikTok Automation

Windows desktop editor for arranging manhwa panels, transcribing narration locally with Phonon 2, creating word-highlighted captions, and rendering vertical recap videos with FFmpeg. ElevenLabs JSON remains available as a legacy import in the **Project** menu.

## Home workspace

Choose **dsnvr2**, **2dsnvr**, **sylver193**, or **denvnoir**, then use **+** to create a named project in `projects/<username>/`. Search and reopen saved projects in each folder. Projects saved directly in `projects/` remain available under **Other saved projects**, and **Open project** can load a project from anywhere. The top-left logo returns home while keeping the editor open; **Return to editor** resumes it. **Video tools** contains the existing 4:5 to 9:16 converter.

The project-name field suggests titles from `Desktop/CBZ/images/<username>/`, ordered by Panel Cropper's saved `updatedAt` time, with file/folder modification times as a fallback. Type to filter, click a title, or use Up/Down and Enter to fill the name. Suggestions refresh when the form opens or the app regains focus. Custom names remain available, and selecting a suggestion does not create a project or modify the library.

Exports default to `output/<username>/<project name>.mp4`, matching the project's username folder. All four output folders are created automatically. Projects outside the username folders default to `output/`. You can choose another location in the export dialog.

The home page plays a silent 18-second montage of six original output videos. Pause it with the preview control; reduced-motion preferences stop automatic playback. Rebuild the montage with `.venv/Scripts/python.exe scripts/build-home-montage.py`. The UI uses bundled Manrope and IBM Plex Mono fonts and follows the device theme. Run `Start Frontend.cmd` to open the current compiled checkout.

## Images-only videos

Choose a username folder on Home and create a named project. The next screen asks for a project mode: **Narrated story** or **Images only**. For Images only, choose **9:16**, **4:5**, or **1:1**, then click **Continue**. The mode and ratio are saved with the project.

Images only has its own workspace for importing, arranging, and cropping images, without script, narration, or caption controls. In the editor, open **Inspector > Video** to adjust seconds per image, turbulent overlay strength and speed, output size, and frame rate. Settings sync automatically. Open **Export** for **Render preview** or **Export MP4**. Images fill the frame and play in order. A Copy Background-style overlay applies turbulent displacement to the complete image; no transcript is required. New image projects use the XML reference amount 0.048 and evolution speed 0.2 with four noise octaves (scale 0.4, lacunarity 2.02, gain 0.5). Existing projects can apply these values with **Use Alight reference preset**. This recreates the layer behavior using coherent value noise rather than Alight Motion's shader. The edit canvas shows an approximate composition; the rendered preview shows the animated effect. Opening an existing project restores its saved mode.

Images-only exports can include music without narration or captions. Open **Music** from the project toolbar, choose and apply a permitted audio file, then render or export; the rendered preview includes the music track too. Adjust its excerpt, placement, fades, and volume there.


## Script-guided transcript

Import your voice file with **Import Voice + Transcribe**. Phonon 2 generates word timestamps on this machine. In the **Script** tab, use **Import Script (.txt)** to load a text file, or paste/type your script. UTF-8, UTF-16 with a BOM, and Windows ANSI text files are supported. Each nonblank line is one paragraph and maps to one panel in order. The script supplies caption wording; the Phonon 2 words supply timing. The panel/paragraph counter shows whether the counts match. Imports apply immediately; edits apply automatically after a short pause, or immediately with **Apply Script**. The script and original transcript are saved in the project, so you can revise the wording without retranscribing.

The **Review script / transcript mismatches** button in the panel organizer, Script tab, and Voice tab updates after import, transcription, or script edits. It shows changed words, words missing from the transcript, and extra transcript words. Each row includes the script paragraph and line, both passages, and voice timestamps adjusted for playback speed. Select a row to highlight both passages in context, then jump to the script passage or the transcript and voice time. Case and punctuation differences are ignored. The comparison always uses the original recognized transcript, even when captions have already adopted the script wording.

## Phonon 2 and voice controls

New projects default to **1.25× speed** and **+2 semitones**. **Reset voice speed and pitch** restores these defaults. Existing projects retain their saved voice settings.

In the **Voice** tab, select transcript text and press **Delete**, **Backspace**, or **Remove Selected Words + Audio** to cut the selected words and their corresponding audio. Partial selections remove whole words. Preview and export use the same cuts, and captions, matching script words, and panel times update together. **Ctrl+Z** restores a cut; **Ctrl+Y** reapplies it. Cuts are saved with the project and leave the imported audio file intact. Retranscribing or importing a new transcript resets the cuts.

The **Run** setup below installs [Fermion's CLI and Windows speech runtime](https://www.fermionresearch.com/docs/speech/) into the project's `.venv`. The editor finds `.venv/Scripts/fermion.exe` directly, so a separate `PATH` change is unnecessary. On a fresh machine, the English Phonon 2 model downloads to the local model cache on first use.

The editor converts MP3/M4A to a temporary 16 kHz mono WAV with FFmpeg, requests Phonon 2 word timestamps, and stores the resulting words in the project file. Put one script paragraph per panel for paragraph-aligned panel timing. With no script, panel timing is divided across the transcript.

Use the **Voice** tab to adjust speed from 0.5× to 2× and pitch from −12 to +12 semitones. Speed changes regenerate word, caption, and panel times from the original transcript. The timeline plays an FFmpeg-processed voice preview, and video export applies the same settings. Phonon 2 transcribes the original voice file, so speed and pitch changes do not require another transcription. The packaged Windows executable uses the project `.venv` runtime; the speech model is not bundled into the executable.

## Run

### New TypeScript desktop frontend (M1–M10 candidate)

The React/Electron frontend is being implemented alongside the current PySide6
editor. It now opens existing project JSON through a native file picker, displays
a virtualized panel library, and shows the selected panel in a 9:16 image preview
with saved timing, motion, and script details. Saved narration plays with its cuts,
speed, and pitch applied. Play/pause, seeking, and timed panel selection share the
processed audio's clock. Rename, undo/redo, Save, Save as, and autosave recovery
are available. Panel import, selection, organization, crop, motion, anchors, and
timing editing are available. Script importing/editing, local transcription, and
mismatch review with passage playback are available. Transcript cuts, speed/pitch,
music mixing, waveform/timeline zoom, and synchronized word/panel selection are available.
Rendered preview, caption styling and final MP4 export are available.
Workflow tabs and a saved-source checklist now guide review. Wide windows have
resizable panes; smaller windows use an inspector drawer and a single-workspace view.

Requires Node.js 22.12+ (Node 24 recommended) and Python 3.10+ available through
the project `.venv`, `PATH`, or a `MANHWA_PYTHON` environment variable containing
the path to a Python executable. The service also requires Pillow for image import
and cropping (`pip install -r requirements.txt` in the chosen interpreter).
Speech and FFmpeg dependencies are not required for project viewing.

```powershell
npm.cmd install
npm.cmd run dev
```

To run the compiled frontend and verify startup:

```powershell
npm.cmd run build
npm.cmd run test:desktop
npm.cmd run test:service
npm.cmd run check:startup
npm.cmd run check:startup -- --expect-service-error
npm.cmd run dev -- --startup-check
npm.cmd run check:project
npm.cmd run test:playback
npm.cmd run check:playback
npm.cmd run test:state
npm.cmd run check:state
npm.cmd run check:layout
npm.cmd run test:panels
npm.cmd run check:panels
npm.cmd start
```

The startup checks launch a hidden Electron window, verify the actual renderer,
restricted preload API, and Python handshake (or the missing-Python recovery
screen), then exit. Reports are saved to `build/frontend-startup-check.json` and
`build/frontend-error-check.json`. These checks are development-build validation;
they do not prove installer or clean-machine support yet.

Screenshots are saved beside the JSON reports. The development server binds only
to `127.0.0.1` and selects the next available port if 5173 is occupied.

The project workflow check exercises a 3,000-panel fixture, keyboard and click
selection, missing-file recovery, crop fallback, corrupt image rejection,
project reload, invalid/empty projects, and cancellation. Its report and screenshot
are saved to `build/frontend-project-check.json` and
`build/frontend-project-check.png`. To also test an existing project without
modifying it, or test the Vite development path:

```powershell
npm.cmd run check:project -- --project "projects/Current - corrected.json"
npm.cmd run check:project -- --development --project "projects/Current - corrected.json"
```

Missing images show their saved paths and recovery instructions. If a crop is
missing, the viewer falls back to the original image with a warning. Restore the
missing files, then choose **Reload project**. Relative media paths resolve beside
the project JSON. An unsuccessful or cancelled file selection retains the current
project. PNG, JPEG, and WebP previews are supported, with a 64 MiB image limit;
projects are limited to 32 MiB and 50,000 panels in this viewer.

The frontend API exposes service status/retry, project open/reload/paging,
rename/history/save actions, project change events, bounded script/job actions, and processed narration preparation. Python
commands use versioned newline-delimited JSON over child-process pipes with
request IDs, runtime validation, timeouts, and a 64 KiB per-message limit.
Closing the desktop stops the Python service. Logs use stderr so they do not
interfere with protocol responses. Project summaries and panel pages avoid sending
large transcript payloads. Images use opaque, revocable `manhwa-media` URLs for
individual approved files; the renderer cannot request arbitrary filesystem paths.
Opening and viewing a project does not rewrite its JSON, generate autosaves, or
modify original images. **Preview motion** animates an approximation separately
from narration playback; exact rendered effects and captions arrive later.

See [FRONTEND_IMPLEMENTATION_PLAN.md](FRONTEND_IMPLEMENTATION_PLAN.md) for the
milestone sequence. Each "go" implements one milestone and stops for review.

### Panel editing (M6)

Choose **Import images** in Import or Edit. The native picker accepts PNG, JPEG,
and WebP, up to 100 files per operation, 64 MiB and 32 million pixels per image.
Images are validated together; a bad file leaves the project unchanged. New panels
receive unique IDs and append with three-second timing slots. Import order follows
the file picker's returned order; use the ordering controls to arrange the story.

Ctrl-click toggles selection; Shift-click or Shift+Up/Down selects a range.
Ctrl+A in the library selects all when there are at most 1,000 panels. A selection
can contain at most 1,000 panels per edit. Drag selected panels before another
panel, or use **Earlier**, **Later**, or **Move selection to position**.
Reordering keeps timing slots in place; script paragraphs remain positional.
**Duplicate** inserts copies after their originals with unique IDs and shifts later
timings. **Remove** closes those duration gaps and leaves source images intact.
Every accepted edit supports Undo/Redo and autosave recovery.

In **Inspector**, choose motion and zoom anchor for the selection. **Duration**
sets each selected panel's duration and shifts later panels; narration, transcript,
and captions retain their times. **Exact start and end** edits one panel between
its neighbors without shifting them. Review script alignment and narration after
changing panel organization or timing. **Preview motion** is an approximation;
anchors affect the zoom approximation, while the legacy custom value is retained.
Exact render parity is checked in the export milestone.

**Crop image** opens the original through an approved media URL. Draw, drag, resize,
use arrow keys, or edit percentage fields; optionally lock to 9:16. **Full image**
resets the draft, **Cancel** discards it, and **Apply crop** commits one undoable
edit. JPEG crop coordinates match the displayed EXIF orientation. **Reset crop**
restores the original and can also be undone. Each crop is a
new PNG in `.manhwa-crops` beside the project. Earlier crops remain available for
history/recovery. Keep referenced crop assets when moving projects; Save as rebases
their references and retained history. Source images are never overwritten.

`test:panels` verifies atomic imports, timing semantics, immutable crop history,
source preservation, validation, and Save as/reopen. `check:panels` verifies the
real React/Electron editor with disposable fixtures and scripted native picker
choices, native keyboard/pointer selection/cropping, HTML drag/drop events,
and a 640 × 480 inspector/crop drawer. Reports/screenshots are saved under `build`;
add `-- --packaged` to check the frozen prototype in `build/packaged-panel-check/`.
Normal use opens native Windows file dialogs. Native Windows DPI, clean-machine,
screen-reader, and hands-on usability checks remain outstanding.

### Project saving and recovery (M4)

Use **Rename project** to edit the name, **Undo/Redo** to review changes, and
**Save** or **Save as** to persist them. Shortcuts: Ctrl+S to save, Ctrl+Shift+S
for Save as, Ctrl+Z to undo, and Ctrl+Y or Ctrl+Shift+Z to redo. Text fields retain
their own undo behavior. The top bar shows Autosaved after an applied edit is
written to the current project. Unapplied editor drafts still require Apply or
Save before closing; failed saves retain your work.

Python owns project data and edit history. Accepted edits, undo, and redo write
atomically to the current project JSON. No separate autosave file is created.
Save as changes the destination for subsequent autosaves. Changes made outside
the editor are protected: autosave reports a conflict instead of overwriting
them. Keep the editor open and retry Save or use Save as if writing fails.
Older recovery files remain readable and are left intact; a recovery older than
the saved project is ignored.

Save as keeps relative media references pointing at the same files, including
references retained by undo/redo. Unknown project fields, panel IDs, caption
settings, transcripts, cuts, and timing survive saves. Legacy JSON receives
`schema_version: 1` in memory and on explicit save, while remaining readable by
the current PySide6 editor. Unsupported schema versions are rejected. Undo
history is session-only, bounded to 100 edits or 64 MiB, and survives saves;
opening or recovering a project starts a fresh history. Revision checks reject
stale commands and invalidate narration prepared for an older revision.

`test:state` covers command history, atomic-write failures, compatibility,
external file conflicts, and abrupt-process recovery. `check:state` exercises
the actual frontend with disposable fixtures and scripted native dialog choices;
reports and screenshots are in `build/frontend-state-check.*`. Run
`npm.cmd run check:state -- --packaged` to check the frozen prototype, with output
in `build/packaged-state-check/`. Normal use opens native Windows dialogs.

### Editor layout and workflow (M5)

**Import → Script & voice → Edit → Export** tabs show source information,
paragraph/transcript counts, the editing workspace, and export preparation.
The checklist links to items needing attention, including the first affected
panel. Script counts are a count check, not proof that wording or timing was
reviewed. Tools that are still planned are explained on their workflow pages;
script/voice importing, transcription, transcript cuts, and music are available here.
Caption styling and rendering remain in the current PySide6 editor.

Drag the library/inspector dividers on wide windows, or focus a divider and use
Left/Right (Shift changes the step), Home/End, or double-click to reset. Pane sizes
are remembered in local UI preferences and do not modify project files. Smaller
windows offer an **Inspector** drawer; narrow windows switch between **Panels**
and **Preview**. The inspector shows the selected panel or saved project settings.
The normal window starts within the current display's work area and supports
smaller sizes down to 640 × 400, or the available display size if smaller.

**Help** lists shortcuts. Space plays/pauses outside text fields and other
controls; F6/Shift+F6 moves between editor areas; Ctrl+1 through Ctrl+4 selects
workflow stages. Workflow tabs support Left/Right/Home/End. Shared dialogs trap
focus, support Escape, and restore trigger focus. Controls have visible focus
indicators, readable contrast, reduced-motion support, and a skip link.

`check:layout` verifies real keyboard and pointer resizing, remembered sizes,
workflow navigation, dialog focus/trapping, save/playback shortcuts, checklist
states, and empty/missing sources. It checks 1280 × 720 and an actual 640 × 480
window, plus 100%, 125%, 150%, and 200% Chromium browser zoom. Higher zoom uses
vertical scrolling without horizontal overflow. Reports and screenshots are
saved to `build/frontend-layout-*`; the portable check uses
`build/packaged-layout-check/`. The zoom checks are a reflow proxy; native Windows
DPI and hands-on user testing remain outstanding.

### Script and transcription (M7)

Open **Script & voice** to import `.txt` scripts and narration audio. Each nonblank
line is one paragraph, mapped to panels in order. Script imports accept UTF-8,
UTF-16 with BOM, and Windows ANSI under 1 MiB. Editing uses 4,000-character pages;
**Apply script** preserves the remaining pages, rebuilds captions/timing, and creates
one Undo step. Apply or discard drafts before saving, closing, or changing projects.
Applied work receives autosave recovery; unapplied drafts remain in memory.
Alignment and review support up to 12,000 script/recognized words per project.

**Import narration** accepts WAV, MP3, M4A, FLAC, and OGG under 2 GiB. Replacing
narration clears old transcript/cuts/captions/panel timing; Undo restores them.
**Transcribe narration** prepares 16 kHz mono audio with FFmpeg and runs the local
Fermion/Phonon 2 CLI. Progress reports the current step, without inventing a percentage.
Cancel terminates the recognition process and retains the previous transcript.
**Apply transcription** explicitly commits completed recognition as one Undo step.
Any actual project revision cancels an outstanding job; obsolete results cannot apply.

Review compares the applied script against original recognition, ignoring case and
punctuation. Differences appear side by side with processed playback times. Play
a passage with automatic stopping, jump to its panel, or open its script page.
Long mismatch spans show bounded excerpts. Untimed passages explain how to recover.
Older projects without saved source words use their retained transcript as the
comparison baseline; retranscription restores original recognition for review.

Run `npm.cmd run test:story` and `npm.cmd run check:story`; add `-- --packaged`
for the frozen frontend check. Workflow checks use a deterministic CLI fixture
for cancellation and repeatable words. Optional live checks use a speech WAV saying
"The hero opened the door. He walked into the garden." and the separately installed Phonon runtime:

```powershell
.venv/Scripts/python.exe scripts/story-live-check.py build/live-narration.wav
node scripts/story-live-package-check.cjs
```

The portable prototype does not bundle Fermion/Phonon or its model. Install a
separate runtime in `.venv` beside the portable executable or set an absolute
`MANHWA_FERMION` environment variable to an installed CLI. Its first run may
download a model. Development uses the existing `.venv` and `requirements.txt`.
See the prototype README for runtime dependencies. Complete installer/dependency
delivery remains M10.

### Transcript cuts and audio timeline (M8)

Choose **Transcript & audio** from Edit or open it under Script & voice. Click a
recognized word, then Shift-click or Shift+arrow to extend the range. Delete or
**Cut selected words** removes up to 1,000 words and their timed audio. Ctrl+A
selects the visible word page. Cuts stay in original recording coordinates;
script wording, captions, and panel timing are rebuilt together. Undo/Redo restores
the whole edit. Empty paragraphs collapse and shift positional panel mapping, so
review alignment after deleting a passage. Ambiguous script replacements or overlapping
unselected words require a wider selection or corrected script before cutting.
Processed-only legacy timestamps need fresh transcription for cuts; their saved
timeline can still be rescaled when changing speed.

**Apply audio settings** commits speed (0.5–2), pitch (−12–+12 semitones), music
level, and Include music together as one Undo step. Unapplied settings are protected
from Save, closing, and other edits; **Reset changes** remains available offline.
Speed rebuilds timing from original recognition when available; pitch keeps timing.
Choose WAV/MP3/M4A/FLAC/OGG music under 2 GiB, or **Use no music**. Music loops to
the narration duration and shares the playback clock. Preview and rendering use
the same mix/limiter filter with compensated latency. Explicit music disabling is
retained by the existing Python editor; older default-track behavior is preserved
until an explicit music choice is saved.

The waveform comes from prepared 16-bit PCM audio, with peak heights scaled for
visibility. Seek it, zoom 1–16×, and scroll through time. Panel blocks, panel cue,
and active words follow playback. Follow playhead automatically locates distant
word pages; **Show current words** locates a paused playhead. Pages contain up to
100 tokens within the transport budget; the timeline renders up to 200 visible panel
blocks. Cancel preparation stops a pending preview; Retry starts another. Revision
and job guards discard obsolete audio/waveforms and revoke old audio URLs. Corrupt
cached WAVs regenerate; music file metadata is part of the cache key. Reload after
changing audio files outside the app. Prepared audio is limited to 2 GiB; use shorter
chapters for larger inputs. Original audio, music, and images remain unchanged.

Run `npm.cmd run test:audio` and `npm.cmd run check:audio`; append `-- --packaged`
for the frozen app. Workflow checks use native pointer/keyboard input for selection,
cuts, and seeking, along with controlled Windows file-dialog choices.

### Captions and video exports (M9)

Use **Export** in the header or workflow tabs. Story highlight, Clean subtitle,
and Vivid line provide visual starting styles. Adjust font, size, position,
alignment, colors, word grouping, and capitalization; Advanced holds weight,
margins, outline/shadow, and timing offset. The style sample is approximate.
**Apply caption & video settings** saves the style and video size/frame rate as
one Undo step. **Reset changes** restores applied settings and works offline.
Unapplied settings protect saving, project switching, other edits, and closing.
Grouping rebuilds captions without changing panel or narration timing; saved
legacy colors convert to RGB, and unknown project/style metadata is retained.

The readiness check lists source, crop, music, narration/alignment, timing, and
FFmpeg problems. **Render preview** makes a 240 × 426 MP4 using the real motion,
captions, and audio engine. Preview can run without narration; final export needs
timed narration and valid panel alignment. Check the embedded video before choosing
**Export MP4…** and an output filename. Final output uses the applied size and
frame rate. Fonts use installed system families and may be substituted. Caption
positions/sizes use a 1080 × 1920 reference; offsets can clip text at video boundaries.
Reserved ASS control glyphs in imported text render visibly instead of becoming tags.

Panel rendering shows completed/total panels; joining and final encoding show
an indeterminate stage and elapsed time. **Cancel rendering** stops FFmpeg and
removes the partial file. Editing and switching projects wait for completion or
cancellation. Closing during a render offers Keep rendering or Cancel render and
close. Each job uses a project snapshot; obsolete results and changed source media
cannot publish a video. Output is written beside the selected destination as a
unique partial file and committed atomically. Failures/cancellation preserve any
previous output. A file changed externally during rendering requires another filename.
The output cannot replace a project/source file.

Completed previews/final videos stream through approved video URLs with seeking.
**Play in video app** and **Open output folder** operate only on the current completed
job. Successful final exports show a completion notification, including while
minimized; clicking it restores the window. Windows notification settings control
whether the toast appears. Previews, failures, and cancellations do not notify.

Rendering supports up to 500 panels, one hour, even dimensions from 160 up to
2160 × 3840 (8.3 million pixels maximum), 1–60 fps, and output below 2 GiB. Split
larger chapters into projects. These are processing bounds, not performance promises.
Prepared previews cache separately in `render-cache` for the portable app; caches
can be removed when the app is closed. Keep the final output and source assets.

Run `npm.cmd run test:exports` and `npm.cmd run check:exports`; append
`-- --packaged` for the frozen app. Checks include actual frame colors, crop/motion,
caption timing, decoded cut audio, native pointer/keyboard styling, picker cancellation,
Save as/reopening, notification/output actions, cancellation, and compact/high-zoom layouts.

### Portable Windows prototype (M10 candidate)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/prepare-release-runtime.ps1
npm.cmd run package:prototype
npm.cmd run check:package
npm.cmd run check:state -- --packaged
npm.cmd run check:layout -- --packaged
npm.cmd run check:panels -- --packaged
npm.cmd run check:story -- --packaged
npm.cmd run check:audio -- --packaged
npm.cmd run check:exports -- --packaged
```

Building requires the development Python environment with PyInstaller, Node.js,
the installed Electron runtime, and FFmpeg on PATH. The output is
`dist/ManhwaStudioPrototype-win32-x64/ManhwaStudioPrototype.exe`. Keep the complete
folder together. It bundles Electron, a small frozen Python service, and FFmpeg;
project editing and playback need no separate Python, Node.js, or FFmpeg installation.
Local speech recognition requires the optional runtime described above.
This portable folder is unsigned and uses the Electron icon. A separate candidate installer is available; signing, branding and external
release review remain open. See FRONTEND_RELEASE_GUIDE.md.

Open an existing project, wait for **Project audio**, then choose **Play**. Use
the position slider to seek, or select a timed panel to jump to its saved start.
The displayed voice settings come from the project. Untimed panels remain available
for image viewing. In timing gaps, the previous selection stays visible. Missing
audio explains how to restore it; a project without narration explains how to add
it in Script & voice. Reload after repairing source paths or changing settings.
The prototype plays processed narration and supports panel importing/editing,
approximate motion preview, script importing/editing, local transcription, mismatch
review, transcript/audio editing, mixed music, and project rename/save/history/recovery.
Rendered preview, caption styling, and MP4 export are available in Export. The M10 candidate adds installation and rollback. Native Windows acceptance
and release readiness gates remain open; the Qt editor remains the default launcher.

Narration preparation runs off the service command loop, is cancelled on project
changes or shutdown, and caches WAV files by source path/size/modification time
and voice settings. Packaged caches are in the application's user-data `voice-cache`
folder. They can be removed when the app is closed. WAV playback uses revocable
audio tokens and byte-range streaming; the renderer cannot supply an audio path.

`check:playback` tests real Chromium WAV playback with deterministic cut/speed/pitch
fixtures, seeking, panel following, pause/replay, missing/no audio, and token
revocation. `check:package` runs the packaged executable from a separate working
directory with development tools excluded from PATH and deliberately invalid
development Python/FFmpeg overrides. It records three startup samples, process
working-set memory, package size, and playback results in
`build/packaged-check/measurements.json`, with screenshots beside it. These checks
verify the available Windows machine; a separate clean-machine check remains
outstanding. Automated project selection uses a test chooser; normal use opens
the native Windows dialog.

### Current PySide6 editor

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python main.py
```

FFmpeg must be on `PATH` for rendering. Run tests with `python -m unittest discover -s tests`.

Successful final and preview renders show a desktop notification with the saved video's filename, even while the editor is minimized. Click the notification to return to the editor. Windows notification settings and Do Not Disturb control whether the notification appears; the editor also highlights its taskbar button. Failed or cancelled renders do not send a completion notification.

## Default background music

Place your track at `assets/background_music.mp3` to use it as the default. You can also choose another track and adjust its volume in Settings & Details. The selected track is saved with the project and plays in the live timeline as well as rendered videos.

The project autosaves beside its project JSON. Package a Windows executable with `./build_windows.ps1`. The build isolates its DLL search path, includes the UI stylesheet and assets, and starts the packaged application with a hidden window to verify startup before reporting success. Diagnostics are saved in `build/startup-check.json`.

## Frontend release candidate

First prepare the private runtime with `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/prepare-release-runtime.ps1` in a fresh build workspace, then run `npm run package:release` to build the personal Windows candidate installer folder and ZIP. Extract the complete ZIP and use Install.cmd for a per-user installation, Rollback.cmd for the retained prior candidate, or Uninstall.cmd. The candidate has its own shortcut and preserves the Qt launcher. New project (Ctrl+N), ElevenLabs JSON import, reverse/original filename ordering, and Help diagnostics are now implemented. See [the release guide](FRONTEND_RELEASE_GUIDE.md) for migration, recovery, limits and outstanding release gates.

Validation commands: `npm run check:release` (add `-- --packaged` for the frozen app), `python scripts/installer-check.py`, and the existing Python/desktop/packaged regression checks. The installer tests operate only in isolated build folders; native shell registration and separate-machine verification remain outstanding.

### M10 acceptance update (0.10.1)

The candidate now uses Pillow 12.3.0 and pinned engine dependencies, bounded FFmpeg codec/filter threads, and guarded Windows registration. Run `npm run check:acceptance -- --packaged --scale=1.25` (also 1/1.5/2) for layout/keyboard and named accessibility-tree checks. `python scripts/installer-check.py --native` validates real Windows shortcut/registry APIs in an isolated test namespace. `python scripts/audit-engine.py` queries selected engine-package advisories; `npm audit` covers locked npm packages. These checks do not certify CPython/Chromium/FFmpeg/model security or hands-on Windows accessibility. The candidate excludes the user's default music track; original assets are retained. Use WINDOWS_ACCEPTANCE_CHECKLIST.md for separate-machine and intended-user tests. Qt remains the default.

Numbered panel copies are under Edit > Selection and ordering. Choose a parent folder to copy current panel images/crops as 001, 002, etc., with progress, Cancel and Open copies folder. Originals, project paths and Undo state stay intact. Limits: 500 panels / 2 GiB. Changing/saving/switching/closing the project cancels an unfinished copy; completed folders remain. The strict bridge exposes 19 methods.

### Personal-use runtime update (0.10.2)

The user selected local personal use. The candidate bundles verified Python 3.13.16 / FFmpeg 9.0.2 essentials from an isolated build environment, retains the existing default music, and ignores packaged development-server overrides. Unused Electron Node execution/options/debug modes are disabled. Runtime/build pins and tamper checks precede freezing; provenance, native-file inventory, notices and runtime review accompany the payload. The system Python and Qt environment remain intact. See [runtime review](RELEASE_RUNTIME_REVIEW.md).

Publication, signing/branding, every display scale, a separate clean machine and multi-user studies are outside the current personal adoption gates. Try a copied real chapter and your native Windows dialogs/display/output workflow using [personal acceptance](WINDOWS_ACCEPTANCE_CHECKLIST.md). Qt stays the default until that workflow is accepted. No external publication occurred.

### Real saved-chapter trial

`node scripts/real-chapter-check.cjs` prepares a separate Elente 21 JSON/media copy and tests its real edit/history/copy/playback/save/preview/export workflow. It uses a disposable instrumented copy of candidate 0.10.2; the release ZIP and original projects/media are preserved. Run `npm run build:desktop` first. Evidence is recorded under build. The verified review export/project/media are in the folder recorded by build/real-chapter-delivered.json. Native pickers are controlled in automation; actual Windows gestures and personal video review remain separate.
