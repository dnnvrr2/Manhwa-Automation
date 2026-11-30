Manhwa Studio Personal Prototype - 0.12.0

Keep this entire folder together. Start ManhwaStudioPrototype.exe, create a new project or open an existing
Manhwa Studio JSON project, and use Play or the narration position slider.
Selecting a timed panel seeks to its saved start time. Images and narration must
still exist at their saved paths. Relative paths resolve beside the project JSON.

Includes Electron, the frozen Python project/editor/audio engine, and FFmpeg.
Python, Node.js, and FFmpeg do not need to be installed for project editing and playback.
Voice previews are cached in the user's application data folder.
Follow Import, Script & voice, Edit, and Export tabs to review your saved project.
The checklist links to sources and script counts that need attention. Import images
from the Import or Edit stage. Choose PNG, JPEG, or WebP, up to 100 per import.
Ctrl-click toggles selection, Shift selects a range, and Ctrl+A selects all up to
1,000 panels. Drag to reorder or use Earlier, Later, and Move. Duplicate and Remove
are undoable and keep source files intact. Reorder keeps timing slots; duplicate,
removal, and duration changes shift later panels. Review script/voice alignment.
Inspector edits motion, zoom anchor, duration, exact start/end timing, and crops.
Crop from the original, draw/drag/resize the rectangle or use percentage fields,
and optionally lock to 9:16. Apply commits; Cancel leaves the image unchanged.
Crop PNGs are separate immutable files beside the project in .manhwa-crops.
Keep referenced crop files when moving projects. Reset crop can be undone.
The Edit preview plays the full chapter with narration and saved captions. Motion,
panel changes and word highlights follow the playback/seek clock without looping.
Pause holds the frame; selecting a panel seeks to its start. Use Render preview
in Export to confirm final font rendering and caption layout.
On wide windows, drag pane dividers or focus one and press Left/Right to resize;
double-click a divider to reset. Sizes are remembered on this machine.
On smaller windows, open Inspector; narrow windows switch between Panels and Preview.
Help lists all shortcuts. Space toggles narration outside text fields and controls.
F6 moves between editor areas; Ctrl+1 through Ctrl+4 switches workflow tabs.
Dialogs trap focus, Escape closes them, and focus returns to their triggering control.
Rename project, Undo/Redo, Save, and Save as are available. Ctrl+S saves;
Ctrl+Shift+S opens Save as; Ctrl+Z undoes; Ctrl+Y or Ctrl+Shift+Z redoes.
Edits write an atomic recovery copy beside the project JSON. The original changes
only when saved. Reopening offers recovery if unsaved work is available.
Save as preserves media references. Failed saves retain current work; externally
changed project files require Save as or reload. Discard leaves recovery available.

In Script & voice, import .txt scripts (UTF-8, UTF-16 with BOM, or Windows ANSI,
under 1 MiB) and WAV/MP3/M4A/FLAC/OGG narration under 2 GiB. One nonblank line
is one panel paragraph. Script editing uses pages of 4,000 characters; Apply script
keeps the other pages intact, rebuilds alignment/captions, and creates one Undo step.
Apply or discard drafts before saving, closing, or switching projects. Applied work
gets a recovery copy; unapplied drafts stay in memory. Split scripts/narration over
12,000 words into smaller chapter projects. Mismatch review preserves original
recognized words, compares changed passages side by side, and supports passage
playback and panel navigation. Long mismatch spans show excerpts.

Local transcription is optional and requires a separate Fermion/Phonon runtime.
It is not bundled into this portable prototype. Install Python and create a .venv
beside ManhwaStudioPrototype.exe, then install fermion-research==0.2.7, torch,
safetensors, soundfile, scipy, and zstandard into it. The development checkout can
instead use its existing .venv and requirements.txt. Restart after installation.
An absolute MANHWA_FERMION environment variable can select an installed CLI.
The first recognition run may download the Phonon 2 model; allow internet access
and space in the model cache. The app shows preparing/recognizing steps and Cancel.
Apply transcription explicitly to replace the transcript as one undoable action.
Failures, cancellation, and obsolete jobs preserve your previous transcript.
Importing different narration clears old cuts/transcript/captions/timing; Undo restores them.

Transcript & audio selects recognized words with click/Shift-click or Shift+arrows.
Delete cuts the range; Ctrl+A selects the visible word page. Up to 1,000 words per
cut. Matching script words are removed, captions and panels are realigned, and Undo
restores everything. Empty paragraphs collapse, shifting positional panel mapping.
Original cut coordinates stay in the original recording; the source file is intact.
Older processed-only transcripts require fresh transcription before cutting.

Voice speed (0.5-2), pitch (-12 to +12 semitones), music level, and Include music
are applied together as one Undo step. Apply audio settings or Reset changes before
saving/closing/changing projects. Reset is available when the engine disconnects.
Choose WAV/MP3/M4A/FLAC/OGG music, or Use no music. Music loops to the narration
length and shares its playback clock. Preview and render share the mixing filter
and limiter with compensated latency. Legacy default-track choices use the included
assets/background_music.mp3 when available. Choose/remove music explicitly to keep
older project playback and export consistent.

Waveforms are derived from the prepared mix, with peak heights scaled for visibility.
Seek them, zoom from 1x to 16x, and scroll to inspect time. Panel blocks and word
highlighting follow playback. Show current words locates the playhead in the paged
transcript. Word pages contain up to 100 tokens; dense timelines show up to 200
visible panel blocks. Zoom or use the panel library for larger projects.
Edits pause and rebuild audio. Cancel preparation stops a pending preview; Retry
restarts it. Corrupt cached WAVs are regenerated. Prepared audio is limited to 2 GiB.
Reload after changing source files outside the app. Save as preserves music paths
and history. The original narration, music, and images stay unchanged.

Export offers caption presets and an approximate style sample. Adjust the font,
size, position, colors, grouping, and capitalization. Advanced holds outline,
shadow, margins, weight, and timing offset. Apply caption & video settings commits
one Undo step; Reset restores applied settings, including while disconnected.
Apply/reset drafts before saving, closing, or rendering. Video settings offer
1080x1920, 720x1280, and 480x854 at 24/30/60 fps, retaining saved supported values.
Caption sizes/positions use a 1080x1920 reference; offsets may clip text at video edges.

Review readiness issues, then Render preview for a real 240x426 MP4 with motion,
captions, and mixed audio. Check the embedded video before Export MP4. Fonts use
installed system families; a missing font may be substituted. Final export needs
timed narration and valid alignment; a silent preview is possible without narration.
Rendering supports 500 panels, one hour, and output below 2 GiB. Dimensions must
be even, at least 160, and at most 2160x3840/8.3 million pixels, with 1-60 fps.
Split larger chapters into smaller projects.

Rendering shows panel completion, joining/encoding stage, elapsed time, and Cancel.
Cancel stops FFmpeg and removes the partial video, preserving previous output and
source files. Editing waits for completion/cancellation. Closing during rendering
offers Keep rendering or Cancel render and close. Outputs cannot replace sources
or the project. Source/output changes during rendering require a fresh attempt.
Completed videos offer Play in video app and Open output folder. Successful final
exports notify once, including while minimized; click to restore the window.
Windows notification settings/Do Not Disturb may suppress the toast. Previews,
failures, and cancellations do not notify. Preview videos cache in render-cache
in application data; remove that cache with the app closed when no longer needed.

M10 provides a separate candidate installer with verification, update/rollback,
and uninstall. See FRONTEND_RELEASE_GUIDE.md in the source or RELEASE_GUIDE.md
in the candidate payload for remaining native/clean-machine/release gates.
The existing PySide6 application remains available separately.

Local prototype: unsigned executable with the default Electron icon. Packaged
startup/playback is tested on the development Windows machine. A separate clean
Windows machine check is still outstanding.

Electron and Chromium license files are included at the folder root. React and
ReactDOM MIT licenses are included separately. Python's license is in the backend
runtime. Pillow and NumPy notices are included at the folder root.
PyInstaller: https://pyinstaller.org/en/stable/license.html
FFmpeg license, configuration, and notice are in resources/tools.
Bundled Windows FFmpeg binary is the unmodified installed Gyan build:
https://www.gyan.dev/ffmpeg/builds/ (build sources and dependency information).
FFmpeg source: https://ffmpeg.org/download.html
This is a local prototype; release distribution/source packaging is part of M10.

M10: New project (Ctrl+N) chooses a new JSON filename and establishes recovery.
Ctrl+O opens. Import ElevenLabs JSON in Script & voice to replace recognition
and clear old cuts; Undo restores it. Reverse all and Original filename order
are under Selection and ordering. Help includes local dependency diagnostics.

0.10.1 acceptance update: Pillow 12.3.0, pinned engine dependencies, and bounded
FFmpeg codec/filter thread pools. Candidate installation guards conflicting
Windows registrations; native shortcut/registry APIs are tested in isolation.
The separate candidate excludes the local default music track. Choose your own
music in Script & voice. See WINDOWS_ACCEPTANCE_CHECKLIST.md in the candidate
for the remaining clean-machine/native-user tests. Qt remains the default.

0.10.2: verified private Python 3.13.16 / FFmpeg 9.0.2 essentials; pinned isolated
build tools. Packaged development and Node/debug overrides are disabled. This
candidate is for the user's local use; the existing default music is retained.
Qt remains the default until a copied real chapter is accepted on this Windows
setup. Separate-machine/multi-user studies and public signing/distribution work
are outside the current personal-use gates. See the candidate runtime review.

0.10.3: open a JSON at launch using --project followed by its quoted filename.
Validation/recovery matches Open project. The workspace includes Frontend, Trial
and Qt launchers; main.py remains the original editor entry point.
