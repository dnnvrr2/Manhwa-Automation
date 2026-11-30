"""Exercise the actual installer in isolated workspace folders, without shell/registry writes."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import uuid
import sys
import winreg

root = Path(__file__).resolve().parents[1]
fixture = root / 'build' / ('installer-fixtures-' + uuid.uuid4().hex)
base = root / 'build' / ('installer-test-' + uuid.uuid4().hex)
installer = fixture / 'installer'
payload = installer / 'Payload'
payload.mkdir(parents=True)
shutil.copyfile(root / 'scripts/manage-install.ps1', installer / 'manage-install.ps1')
installed = base / 'ManhwaStudioCandidate'
results = {}
native = '--native' in sys.argv
registry_key = 'Software\\ManhwaStudioInstallerTests\\' + base.name

def check_registration(version):
    if not native: return
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, registry_key) as key:
        assert winreg.QueryValueEx(key, 'DisplayVersion')[0] == version
        assert winreg.QueryValueEx(key, 'InstallLocation')[0] == str(installed)
        assert winreg.QueryValueEx(key, 'ManhwaProduct')[0] == 'ManhwaStudioCandidate-v1'
        assert winreg.QueryValueEx(key, 'NoModify')[0] == 1
        assert '-Mode Uninstall' in winreg.QueryValueEx(key, 'UninstallString')[0]
    shortcut = base / 'Manhwa Studio Candidate.lnk'
    script = fixture / 'probe-shortcut.ps1'
    script.write_text('param([string]$ShortcutName)\n$s=New-Object -ComObject WScript.Shell\n$s.CreateShortcut($ShortcutName).TargetPath\n', encoding='utf-8')
    probe = subprocess.run(['powershell.exe', '-NoProfile', '-File', str(script), '-ShortcutName', str(shortcut)], capture_output=True, text=True, check=True)
    assert probe.stdout.strip() == str(installed / 'ManhwaStudioCandidate.exe')

def prepare(content, version="0.10.0"):
    target = payload / 'ManhwaStudioCandidate.exe'
    target.write_text(content)
    manifest = {'product': 'ManhwaStudioCandidate-v1', 'version': version, 'files': [
        {'path': target.name, 'bytes': target.stat().st_size, 'sha256': hashlib.sha256(target.read_bytes()).hexdigest()}]}
    (payload / 'payload-manifest.json').write_text(json.dumps(manifest))

def run(mode, success=True):
    process = subprocess.run(['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', str(installer / 'manage-install.ps1'), '-Mode', mode, '-TestRoot', str(base), *(['-TestNativeRegistration'] if native else [])], cwd=root, capture_output=True, text=True, timeout=30)
    if (process.returncode == 0) != success:
        raise AssertionError(f'{mode} unexpected exit {process.returncode}: {process.stdout}\n{process.stderr}')

prepare('first', '0.9.0')
run('Verify'); run('Install'); assert (installed / 'ManhwaStudioCandidate.exe').read_text() == 'first'
check_registration('0.9.0')
if native:
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, registry_key, 0, winreg.KEY_SET_VALUE) as key:
        winreg.SetValueEx(key, 'InstallLocation', 0, winreg.REG_SZ, 'C:\\DifferentApplication')
    run('Install', False); run('Uninstall', False)
    assert (installed / 'ManhwaStudioCandidate.exe').read_text() == 'first'
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, registry_key, 0, winreg.KEY_SET_VALUE) as key:
        winreg.SetValueEx(key, 'InstallLocation', 0, winreg.REG_SZ, str(installed))
    results['foreignNativeRegistrationProtected'] = True
results['installVerified'] = True
(payload / 'ManhwaStudioCandidate.exe').write_text('tampered'); run('Install', False)
assert (installed / 'ManhwaStudioCandidate.exe').read_text() == 'first'
results['tamperedPayloadRejected'] = True
prepare('second'); run('Install')
check_registration('0.10.0')
assert (installed / 'ManhwaStudioCandidate.exe').read_text() == 'second'
assert (Path(str(installed) + '.previous') / 'ManhwaStudioCandidate.exe').read_text() == 'first'
run('Rollback'); assert (installed / 'ManhwaStudioCandidate.exe').read_text() == 'first'
check_registration('0.9.0')
results['upgradeAndRollback'] = True
personal = installed / 'my-project.json'; personal.write_text('personal project')
run('Install', False); run('Uninstall', False)
assert personal.read_text() == 'personal project'
results['personalFilesBlockDestruction'] = True
personal.unlink(); run('Uninstall'); assert not installed.exists() and not Path(str(installed) + '.previous').exists()
if native:
    assert not (base / 'Manhwa Studio Candidate.lnk').exists()
    try: winreg.OpenKey(winreg.HKEY_CURRENT_USER, registry_key)
    except FileNotFoundError: pass
    else: raise AssertionError('Native test registration was retained after uninstall')
results['ownedUninstall'] = True
installed.mkdir(); (installed / 'unowned.txt').write_text('retain')
run('Install', False); assert (installed / 'unowned.txt').exists()
results['unownedFolderProtected'] = True
malicious = {'product': 'ManhwaStudioCandidate-v1', 'version': '0.10.0', 'files': [{'path': '../escape', 'bytes': 0, 'sha256': '0' * 64}]}
(payload / 'payload-manifest.json').write_text(json.dumps(malicious)); run('Verify', False)
results['unsafeManifestRejected'] = True
results['nativeRegistrationVerified'] = native
results['actualStartMenuAndInstalledAppsGestureTested'] = False
results['testRoot'] = str(base)
(root / ('build/installer-native-check.json' if native else 'build/installer-check.json')).write_text(json.dumps(results, indent=2))
print(json.dumps(results, indent=2))
