# Music M1 feasibility results

Checked October 22, 2026 (Asia/Manila). This is a source/retrieval prototype, not the music editor UI.

## Verified locally

| Check | Evidence |
|---|---|
| Supplied OAuth file | Valid Desktop app client structure using Google's standard endpoints; secrets were not printed or copied into the repository |
| Runtime tools | FFmpeg, ffprobe and Node available; yt-dlp 2026.8.19 and yt-dlp-ejs 0.8.0 installed in the project's virtual environment |
| Rendered daily Shorts chart | Global Daily Top Songs on Shorts loaded with 50 rows; displayed chart date October 19, 2026 |
| Recording mapping | Chart rows expose individual YouTube watch links through rendered `endpoint` attributes |
| Chart playlist | Rendered playlist control points to `PL4fGSI1pDJn5zxUTEGNA74l6oct9Cqc4R` |
| End-to-end audio retrieval | Repeatable helper downloaded Big Buck Bunny audio, then ffprobe and a full FFmpeg decode both passed |
| Retrieved file | Opus, stereo, 48 kHz, 634.601 seconds, 10,202,210 bytes |
| Content identity | SHA-256 `fb175ebbd378fc7afbe7ede65eb26f2bcd14b09e2c03c2d034ccadc49342810b` |
| Editor compatibility | Downloaded WebM remuxed to OGG without audio re-encoding; full decode and the existing editor importer both passed |
| Focused tests | Five tests passed: canonical recording IDs, rejected URLs, redacted credential inspection, valid/corrupt audio and WebM-to-OGG compatibility with the real importer |

Source: [global daily Shorts chart](https://charts.youtube.com/charts/TopShortsSongs/global/daily).
Test content: Big Buck Bunny, (c) copyright 2008 Blender Foundation / www.bigbuckbunny.org; [CC BY 3.0 information](https://peach.blender.org/about/).

## Chart sample

These are observed rows from the displayed October 19 chart, not a claim about today's rankings.

| Rank | Song | Artist label | Recording ID |
|---|---|---|---|
| 1 | PASSO BEM SOLTO (Slowed) | ATLXS | `NT4eF9YsYnM` |
| 2 | BAILA LENTO | sma$her & MC DA$ILVA | `uzHgK4kgZSk` |
| 3 | Meri Maa Ke Barabar Koi Nahi | Jubin Nautiyal | `zkO8HfmRsD0` |

The rendered rows provide usable recording links, so initial matching can prefer these over text search. The user should still confirm the version before retrieval. No chart song was downloaded in this check.

## Implementation added

- `app/music_sources.py`: canonical YouTube ID validation, redacted desktop-client inspection, size/duration checks, probing, complete decode and content hashing.
- `scripts/music-feasibility.py`: repeatable selected-video download/validation, optional read-only OAuth metadata check, versioned JSON evidence reports. It does not edit projects or save OAuth tokens.
- `requirements-music-tools.txt`: separate pinned prototype dependencies; no changes to shipped engine dependencies.
- `tests/test_music_sources.py`: focused validation tests.

The prototype intentionally leaves downloaded files under ignored `output/music-feasibility/`. It does not create a production library, integrate the desktop bridge, or apply music to a chapter.

## Reproduce

From the repository root in PowerShell:

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-music-tools.txt
.venv\Scripts\python.exe -m unittest discover -s tests -p test_music_sources.py
.venv\Scripts\python.exe scripts/music-feasibility.py --download
```

To verify a local audio file, pass `--audio 'absolute-or-relative-path'`. Add `--prepare-import` to create and verify an editor-compatible version when needed. `--download` performs this compatibility check automatically.
To inspect an OAuth client without printing its contents, pass `--oauth-client 'path-to-client.json'`.
Add `--authorize` to open browser sign-in and request read-only YouTube metadata access. Sign-in is interactive, uses an ephemeral loopback listener with PKCE, and expires after 180 seconds. Tokens stay in process memory. This is a diagnostic check, not persistent application account setup.

Machine-readable results are stored as timestamped JSON files in `output/music-feasibility/`. Credential values and authentication exception text are excluded.

## Limits and next work

- Direct chart HTML loads successfully but has no populated song rows. Browser rendering supplies them. A supported automated chart feed/export is still unverified; the visible download control did not produce a captured download event during the check. Do not claim automatic chart refresh or CSV export works yet.
- The chart playlist link was observed but its membership was not independently compared against the rows. Do not treat it as an exact daily snapshot without checking.
- Desktop OAuth registration is not an API key or an authorized user session. The optional live Data API check requires browser consent and an enabled API; its outcome is recorded separately below.
- A legacy downloader test video (`BaW_jenozKc`) returned unavailable. The subsequent Big Buck Bunny test passed. Unavailable-source errors must be handled per recording.
- This prototype has a process timeout and downloader size/duration settings. Production cancellation, enforced streaming byte limits, atomic library publication, recovery and cleanup belong to M2.
- `pip check` reports an existing system-site-package conflict: moviepy 2.2.1 requires Pillow below 12, while this engine pins Pillow 12.3.0. The new helper/tests pass; unrelated global packages were not changed.
- The YouTube policy/deployment constraint described in the main plan remains unresolved by this technical test.

## OAuth check outcome

The Google read-only sign-in flow was launched with the supplied desktop client. No loopback authorization callback arrived within 180 seconds; the check ended with `WSGITimeoutError`. No API metadata request was made and no token was saved. Evidence: `output/music-feasibility/report-20261021T211120143764Z.json`. This does not prove that the client is rejected or that the API is disabled; those checks require completed authorization.

M1 status: audio retrieval, decode, editor format compatibility and rendered chart identifiers verified; live Data API authorization and a supported automated chart ingestion route remain incomplete.

Recommended next effort: complete the read-only sign-in check, then M2 retrieval jobs and verified local library, followed by the Music workspace UI. The M1 prototype does not yet provide in-app music discovery/download controls.
