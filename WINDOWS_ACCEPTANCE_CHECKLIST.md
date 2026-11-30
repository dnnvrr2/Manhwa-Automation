# Personal Windows acceptance - 0.11.0 candidate

The user accepted the 0.10.5 personal tests and waived the missing 240p preview notification. The rows below retain historical per-check evidence; they are not retroactively populated with unobserved details. 0.11.0 is the subsequent requested interface update.

Use your current Windows setup and a copied real chapter. Automated fixture checks do not fill in hands-on results. Record the date, Windows/display settings, candidate version and any issue with steps to reproduce it. The scope is your own local use; testing on a separate machine is optional.

Automated real-data trial: Elente 21 (62 panels, 510 timed words) passed copied-project loading, crop/history, numbered copies, transcript cut/Undo, playback, Save as/reopen and complete 1080 x 1920 / 30 fps export. All 75 original-file hashes match. The delivered review folder is recorded in build/real-chapter-delivered.json. These tests used controlled picker choices; the hands-on results below remain unfilled.

| Check | Result (pass / fail / not tested) | Evidence or issue |
|---|---|---|
| Extract the complete ZIP; Install.cmd creates the candidate's Start menu entry without administrator access | Not tested | |
| Launch from Start; Help shows bundled Python 3.13.16 / FFmpeg 9.0.2 and actionable optional dependencies | Not tested | |
| Ctrl+N opens the native save picker; cancellation preserves the current project; creating uses a new JSON filename | Not tested | |
| Import images, a two-line script, narration, and timestamped ElevenLabs JSON using native pickers; cancellation and invalid files preserve work | Not tested | |
| Edit and Undo a crop, panel order, motion, audio cut, speed/pitch/music and caption style; source files remain intact | Not tested | |
| Make numbered copies from Selection and ordering; test picker cancellation/copy cancellation, order, crops, Open copies folder and unchanged originals | Not tested | |
| Save, Save as, close, reopen, and recover unsaved work. Native Save/Discard/Cancel choices behave as labelled | Not tested | |
| Render preview and final MP4; cancel another render; previous output remains available and partial output is removed | Not tested | |
| Minimize during final export; completion toast appears if Windows settings permit it; clicking it restores the editor | Not tested | |
| Play in video app and Open output folder open the completed output through Windows | Not tested | |
| Update the candidate, roll back, then uninstall through Windows installed apps. The Qt launcher, projects, media, crops and recovery copies remain available | Not tested | |
| Missing recognition runtime/model, missing media, missing font, low space/read-only destination and externally changed JSON provide recovery guidance | Not tested | |
| Your current native Windows scaling: resize to the available work area; controls wrap and remain reachable without page-wide horizontal scrolling. Other scales are optional | Not tested | |
| Keyboard only: Ctrl+N/O/S, workflow arrows, F6 panes, panel navigation/moves, transcript selection/cuts, sliders, Apply/Reset, dialog Tab/Shift+Tab/Escape | Not tested | |
| If you use Narrator or another screen reader: meaningful button/input/tab names, selected states, error messages and focus return; no hidden-stage controls announced | Not tested | |
| Representative long/high-resolution chapter on intended hardware: agreed startup/load/export budgets, responsive editing, disk space, memory and cancellation | Not tested | |

For your acceptance session, make a first export from a copied chapter and note unclear controls, extra steps, failures and acceptable processing time. Confirm source media is unchanged and the result plays correctly. Keep Qt as the default until you accept this workflow. A separate-machine test, multi-user study and signing/public-distribution review are outside the current personal-use scope; none is recorded as passed.
