$ErrorActionPreference = 'Stop'
$verifyRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$version = (Get-Content (Join-Path $verifyRoot 'package.json') -Raw | ConvertFrom-Json).version
$installed = Join-Path $env:LOCALAPPDATA 'ManhwaStudioCandidate'
$manifest = Get-Content (Join-Path $installed 'payload-manifest.json') -Raw | ConvertFrom-Json
& (Join-Path $PSScriptRoot 'verify-package-brand.ps1') -Executable (Join-Path $installed 'ManhwaStudioCandidate.exe')
$owner = Get-Content (Join-Path $installed '.manhwa-install.json') -Raw | ConvertFrom-Json
if ($owner.product -ne 'ManhwaStudioCandidate-v1' -or $manifest.version -ne $version) { throw 'Wrong local candidate ownership or version.' }
$registration = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ManhwaStudioCandidate'
if ($registration.InstallLocation -ne $installed -or $registration.DisplayVersion -ne $version) { throw 'Wrong Windows installed-app registration.' }
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'Manhwa Studio Candidate.lnk'
$shellObject = New-Object -ComObject WScript.Shell
$shortcut = $shellObject.CreateShortcut($shortcutPath)
if ($shortcut.TargetPath -ne (Join-Path $installed 'ManhwaStudioCandidate.exe') -or $shortcut.WorkingDirectory -ne $installed) { throw 'Wrong Start menu shortcut.' }
$env:MANHWA_LAUNCH_EXECUTABLE = $shortcut.TargetPath
try {
    & node (Join-Path $verifyRoot 'scripts/launch-check.cjs')
    if ($LASTEXITCODE -ne 0) { throw 'Installed shortcut target did not pass JSON launch checks.' }
} finally { Remove-Item Env:MANHWA_LAUNCH_EXECUTABLE -ErrorAction SilentlyContinue }
$results = @{version=$version;installedPath=$installed;shortcut=$shortcutPath;shortcutTargetVerified=$true;installedAppsRegistrationVerified=$true;installedJSONLaunchVerified=$true;actualStartMenuClickTested=$false;nativeDialogAndToastGesturesTested=$false;qtDefaultChanged=$false}
[IO.File]::WriteAllText((Join-Path $verifyRoot 'build/local-install-verified.json'), ($results | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
$results | ConvertTo-Json
