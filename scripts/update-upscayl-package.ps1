$ErrorActionPreference = 'Stop'
$upscaylRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$upscaylPackage = Join-Path $upscaylRoot 'dist/ManhwaStudioGpuRenderer-win32-x64'
$upscaylRuntime = Join-Path $upscaylRoot 'build/upscayl-runtime/ManhwaEngine'
$upscaylResources = Join-Path $upscaylPackage 'resources'
if ((Split-Path $upscaylPackage -Parent) -ne (Join-Path $upscaylRoot 'dist')) { throw 'Unexpected package path.' }
if (-not (Test-Path -LiteralPath (Join-Path $upscaylRuntime 'ManhwaEngine.exe'))) { throw 'Build the Upscayl engine runtime first.' }
$upscaylRunning = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq (Join-Path $upscaylPackage 'ManhwaStudioPrototype.exe') }
if ($upscaylRunning) { throw 'Close Manhwa Studio before updating its package.' }
$upscaylBackup = Join-Path $upscaylRoot ('build/upscayl-package-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $upscaylBackup -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $upscaylResources 'app') -Destination (Join-Path $upscaylBackup 'app') -Recurse
Copy-Item -LiteralPath (Join-Path $upscaylResources 'backend') -Destination (Join-Path $upscaylBackup 'backend') -Recurse
Copy-Item -Path (Join-Path $upscaylRoot 'build/desktop/*.js') -Destination (Join-Path $upscaylResources 'app/build/desktop') -Force
Copy-Item -LiteralPath (Join-Path $upscaylRoot 'dist/frontend') -Destination (Join-Path $upscaylResources 'app/dist') -Recurse -Force
Copy-Item -Path (Join-Path $upscaylRuntime '*') -Destination (Join-Path $upscaylResources 'backend') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $upscaylRoot 'UPSCAYL_INTEGRATION.md') -Destination $upscaylPackage -Force
$upscaylMetadataPath = Join-Path $upscaylPackage 'RUNTIME_PROVENANCE.json'
Copy-Item -LiteralPath $upscaylMetadataPath -Destination $upscaylBackup
$upscaylMetadata = Get-Content -LiteralPath $upscaylMetadataPath -Raw | ConvertFrom-Json
$upscaylMetadata.renderer.backendSHA256 = (Get-FileHash -LiteralPath (Join-Path $upscaylResources 'backend/ManhwaEngine.exe') -Algorithm SHA256).Hash.ToLowerInvariant()
$upscaylMetadata | Add-Member -Force -NotePropertyName upscayl -NotePropertyValue @{ integration = 'Local installed engine and selectable 4x models'; source = 'app/service/upscayl.py'; backendSHA256 = $upscaylMetadata.renderer.backendSHA256 }
[IO.File]::WriteAllText($upscaylMetadataPath, ($upscaylMetadata | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
Write-Host "Updated desktop-shortcut package. Previous app and engine: $upscaylBackup"
