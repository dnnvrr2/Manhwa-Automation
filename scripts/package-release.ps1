param([switch]$SkipPrototype)
$ErrorActionPreference = 'Stop'
$releaseRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
if (-not $SkipPrototype) { & (Join-Path $PSScriptRoot 'package-prototype.ps1') }
$candidateVersion = (Get-Content (Join-Path $releaseRoot 'package.json') -Raw | ConvertFrom-Json).version
if ($candidateVersion -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid candidate version.' }
$prototypeFolder = Join-Path $releaseRoot 'dist/ManhwaStudioPrototype-win32-x64'
& (Join-Path $PSScriptRoot 'verify-package-brand.ps1') -Executable (Join-Path $prototypeFolder 'ManhwaStudioPrototype.exe')
$prototypeVersion = (Get-Content (Join-Path $prototypeFolder 'resources/app/package.json') -Raw | ConvertFrom-Json).version
$prototypeRuntime = Get-Content (Join-Path $prototypeFolder 'RUNTIME_PROVENANCE.json') -Raw | ConvertFrom-Json
$runtimePins = Get-Content (Join-Path $PSScriptRoot 'release-runtime-lock.json') -Raw | ConvertFrom-Json
if ($prototypeVersion -ne $candidateVersion -or $prototypeRuntime.components.python -ne $runtimePins.python.version -or $prototypeRuntime.archivePins.ffmpeg.sha256 -ne $runtimePins.ffmpeg.sha256 -or (Get-FileHash (Join-Path $prototypeFolder 'resources/tools/ffmpeg.exe') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $prototypeRuntime.ffmpegSHA256 -or (Get-FileHash (Join-Path $prototypeFolder 'resources/tools/ffprobe.exe') -Algorithm SHA256).Hash.ToLowerInvariant() -ne $prototypeRuntime.ffprobeSHA256) { throw 'Prototype runtime provenance does not match the candidate pins.' }
$candidateLeaf = 'ManhwaStudio-' + $candidateVersion + '-candidate'
$releaseFolder = [IO.Path]::GetFullPath((Join-Path $releaseRoot ('dist/' + $candidateLeaf)))
if ((Split-Path $releaseFolder -Parent) -ne (Join-Path $releaseRoot 'dist') -or (Split-Path $releaseFolder -Leaf) -ne $candidateLeaf) { throw 'Invalid release output.' }
if (Test-Path -LiteralPath $releaseFolder) { Remove-Item -LiteralPath $releaseFolder -Recurse -Force }
New-Item -ItemType Directory -Path $releaseFolder | Out-Null
$payload = Join-Path $releaseFolder 'Payload'
$sourcePackage = Join-Path $releaseRoot 'dist/ManhwaStudioPrototype-win32-x64'
$sourceBytes = (Get-ChildItem -LiteralPath $sourcePackage -Recurse -File | Measure-Object -Property Length -Sum).Sum
$sizeReport = @{folder=$sourcePackage;unpackedBytes=$sourceBytes;electronVersion=(Get-Content (Join-Path $releaseRoot 'node_modules/electron/package.json') -Raw | ConvertFrom-Json).version;architecture='win32-x64'} | ConvertTo-Json
[IO.File]::WriteAllText((Join-Path $releaseRoot 'build/prototype-package-size.json'), $sizeReport, (New-Object Text.UTF8Encoding($false)))
Copy-Item -LiteralPath (Join-Path $releaseRoot 'dist/ManhwaStudioPrototype-win32-x64') -Destination $payload -Recurse
Rename-Item -LiteralPath (Join-Path $payload 'ManhwaStudioPrototype.exe') -NewName 'ManhwaStudioCandidate.exe'
# The user selected personal local use. Preserve the existing local track copied
# by the prototype builder; this candidate is not a public distribution package.
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manage-install.ps1') -Destination $releaseFolder
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'manage-install.ps1') -Destination $payload
foreach ($mode in @('Install','Rollback','Uninstall')) {
    $launcher = "@echo off`r`npowershell.exe -NoProfile -ExecutionPolicy Bypass -File `"%~dp0manage-install.ps1`" -Mode $mode`r`nif errorlevel 1 pause`r`n"
    [IO.File]::WriteAllText((Join-Path $releaseFolder "$mode.cmd"), $launcher, [Text.Encoding]::ASCII)
    [IO.File]::WriteAllText((Join-Path $payload "$mode.cmd"), $launcher, [Text.Encoding]::ASCII)
}
Copy-Item -LiteralPath (Join-Path $releaseRoot 'FRONTEND_RELEASE_GUIDE.md') -Destination (Join-Path $releaseFolder 'README.md')
Copy-Item -LiteralPath (Join-Path $releaseRoot 'FRONTEND_RELEASE_GUIDE.md') -Destination (Join-Path $payload 'RELEASE_GUIDE.md')
Copy-Item -LiteralPath (Join-Path $releaseRoot 'WINDOWS_ACCEPTANCE_CHECKLIST.md') -Destination $releaseFolder
Copy-Item -LiteralPath (Join-Path $releaseRoot 'WINDOWS_ACCEPTANCE_CHECKLIST.md') -Destination $payload
Copy-Item -LiteralPath (Join-Path $releaseRoot 'PERSONAL_FRONTEND_REVIEW.md') -Destination $releaseFolder
Copy-Item -LiteralPath (Join-Path $releaseRoot 'PERSONAL_FRONTEND_REVIEW.md') -Destination $payload
Copy-Item -LiteralPath (Join-Path $releaseRoot 'RELEASE_RUNTIME_REVIEW.md') -Destination $releaseFolder
Copy-Item -LiteralPath (Join-Path $releaseRoot 'RELEASE_RUNTIME_REVIEW.md') -Destination $payload
$appLicenses = Join-Path $payload 'resources/app'
Copy-Item -LiteralPath (Join-Path $releaseRoot 'node_modules/@fontsource-variable/manrope/LICENSE') -Destination (Join-Path $appLicenses 'Manrope-OFL-LICENSE.txt')
Copy-Item -LiteralPath (Join-Path $releaseRoot 'node_modules/@fontsource/ibm-plex-mono/LICENSE') -Destination (Join-Path $appLicenses 'IBMPlexMono-OFL-LICENSE.txt')
& (Join-Path $releaseRoot 'build/release-engine-venv/Scripts/python.exe') -I (Join-Path $PSScriptRoot 'release-inventory.py') $payload
if ($LASTEXITCODE -ne 0) { throw 'Candidate dependency inventory failed.' }
$files = @(Get-ChildItem -LiteralPath $payload -File -Recurse | Sort-Object FullName | ForEach-Object { @{path=$_.FullName.Substring($payload.Length+1).Replace('\','/');bytes=$_.Length;sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant()} })
$manifest = @{product='ManhwaStudioCandidate-v1';version=$candidateVersion;createdAt=[DateTime]::UtcNow.ToString('o');files=$files} | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText((Join-Path $payload 'payload-manifest.json'), $manifest, (New-Object Text.UTF8Encoding($false)))
& (Join-Path $releaseFolder 'manage-install.ps1') -Mode Verify
if ($LASTEXITCODE -ne 0) { throw 'Candidate payload verification failed.' }
$archive = Join-Path $releaseRoot ('dist/' + $candidateLeaf + '.zip')
Compress-Archive -LiteralPath $releaseFolder -DestinationPath $archive -CompressionLevel Optimal -Force
Get-FileHash -LiteralPath $archive -Algorithm SHA256 | Format-List | Out-String | Set-Content -LiteralPath ($archive + '.sha256.txt')
Write-Host "Candidate installer folder and ZIP are ready: $archive"
