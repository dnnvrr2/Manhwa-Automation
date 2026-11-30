from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path

from google.auth.transport.requests import Request
from google.oauth2.credentials import Credentials
from google_auth_oauthlib.flow import InstalledAppFlow
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload


EXPORT_DIR = Path(r"C:\Users\Admin\Desktop\Manhwa Automation\output")
DRIVE_FOLDER_ID = "1AAiNI7T_fZT4DusmpyoyO9HJiinR-ThV"
SCOPES = ["https://www.googleapis.com/auth/drive"]
POLL_SECONDS = 5
STABLE_SECONDS = 15
CHUNK_SIZE = 8 * 1024 * 1024

APP_DIR = Path(__file__).resolve().parent
CLIENT_FILE = APP_DIR / "client_secret.json"
DATA_DIR = Path(os.environ.get("LOCALAPPDATA", Path.home() / "AppData/Local")) / "ManhwaVideoUploader"
TOKEN_FILE = DATA_DIR / "token.json"
STATE_FILE = DATA_DIR / "uploaded.json"
LOG_FILE = DATA_DIR / "uploader.log"


def setup_logging() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[logging.FileHandler(LOG_FILE, encoding="utf-8"), logging.StreamHandler()],
    )


def authenticate():
    credentials = None
    if TOKEN_FILE.exists():
        try:
            credentials = Credentials.from_authorized_user_file(str(TOKEN_FILE), SCOPES)
        except (ValueError, json.JSONDecodeError):
            TOKEN_FILE.unlink(missing_ok=True)

    if credentials and credentials.expired and credentials.refresh_token:
        credentials.refresh(Request())
    if not credentials or not credentials.valid:
        if not CLIENT_FILE.exists():
            raise FileNotFoundError(
                f"OAuth client file not found: {CLIENT_FILE}\n"
                "Follow README.md to create a Google OAuth Desktop app client and save its JSON there."
            )
        flow = InstalledAppFlow.from_client_secrets_file(str(CLIENT_FILE), SCOPES)
        credentials = flow.run_local_server(port=0, open_browser=True)
        TOKEN_FILE.write_text(credentials.to_json(), encoding="utf-8")
    return build("drive", "v3", credentials=credentials, cache_discovery=False)


def load_state() -> dict[str, dict[str, object]]:
    try:
        value = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_state(state: dict[str, dict[str, object]]) -> None:
    temp = STATE_FILE.with_suffix(".tmp")
    temp.write_text(json.dumps(state, indent=2), encoding="utf-8")
    temp.replace(STATE_FILE)


def signature(file: Path) -> dict[str, object]:
    info = file.stat()
    return {"size": info.st_size, "mtime_ns": info.st_mtime_ns}


def wait_until_stable(file: Path) -> dict[str, object] | None:
    try:
        previous = signature(file)
        stable_since = time.monotonic()
        while time.monotonic() - stable_since < STABLE_SECONDS:
            time.sleep(POLL_SECONDS)
            current = signature(file)
            if current != previous:
                previous = current
                stable_since = time.monotonic()
        return previous if previous["size"] else None
    except (FileNotFoundError, PermissionError):
        return None


def upload(service, file: Path) -> str:
    metadata = {"name": file.name, "parents": [DRIVE_FOLDER_ID], "mimeType": "video/mp4"}
    media = MediaFileUpload(str(file), mimetype="video/mp4", chunksize=CHUNK_SIZE, resumable=True)
    request = service.files().create(
        body=metadata,
        media_body=media,
        fields="id,name,webViewLink",
        supportsAllDrives=True,
    )
    response = None
    while response is None:
        _, response = request.next_chunk()
    return response.get("id", "")


def run() -> None:
    if not EXPORT_DIR.is_dir():
        raise FileNotFoundError(f"Export folder does not exist: {EXPORT_DIR}")
    service = authenticate()
    logging.info("Watching %s and uploading MP4s to Drive folder %s", EXPORT_DIR, DRIVE_FOLDER_ID)
    state = load_state()
    pending_since: dict[str, float] = {}

    while True:
        try:
            files = list(EXPORT_DIR.glob("*.mp4")) + list(EXPORT_DIR.glob("*.MP4"))
        except OSError:
            logging.exception("Could not read export folder")
            time.sleep(POLL_SECONDS)
            continue

        for file in files:
            key = str(file.resolve()).casefold()
            try:
                current = signature(file)
            except (FileNotFoundError, PermissionError):
                continue
            if state.get(key, {}).get("signature") == current:
                continue

            observed = pending_since.setdefault(key, time.monotonic())
            if time.monotonic() - observed < STABLE_SECONDS:
                continue
            stable = wait_until_stable(file)
            if stable is None:
                pending_since[key] = time.monotonic()
                continue
            try:
                drive_id = upload(service, file)
                state[key] = {"signature": stable, "drive_id": drive_id, "uploaded_at": time.time()}
                save_state(state)
                pending_since.pop(key, None)
                logging.info("Uploaded %s (Drive file ID %s)", file.name, drive_id)
            except Exception:
                logging.exception("Upload failed for %s; will retry", file.name)
                pending_since[key] = time.monotonic() - STABLE_SECONDS + 30
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    setup_logging()
    try:
        run()
    except KeyboardInterrupt:
        logging.info("Uploader stopped")
    except Exception as error:
        logging.error("Uploader could not start: %s", error)
        input("Press Enter to close...")
