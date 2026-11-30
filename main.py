import json
import os
import sys
import traceback
from pathlib import Path


def main():
    report = Path(sys.argv[2]) if len(sys.argv) == 3 and sys.argv[1] == '--startup-check' else None
    if report is not None:
        os.environ['QT_QPA_PLATFORM'] = 'windows' if sys.platform == 'win32' else 'offscreen'
    try:
        from app.ui.main_window import run
        result = run(startup_check=report is not None)
    except Exception:
        if report is None:
            raise
        report.write_text(json.dumps({'ok': False, 'error': traceback.format_exc()}), encoding='utf-8')
        return 1
    if report is not None:
        report.write_text(json.dumps({'ok': True}), encoding='utf-8')
    return result

if __name__ == "__main__":
    sys.exit(main())
