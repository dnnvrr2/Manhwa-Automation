$ErrorActionPreference = 'Stop'
$fillRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$fillPackage = Join-Path $fillRoot 'dist/ManhwaStudioGpuRenderer-win32-x64'
$fillResources = Join-Path $fillPackage 'resources'
$fillRuntime = Join-Path $fillRoot 'build/fill-behind-runtime/ManhwaEngine'
if (-not (Test-Path -LiteralPath (Join-Path $fillRuntime 'ManhwaEngine.exe'))) { throw 'Build the fill-behind backend first.' }
if (Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($fillPackage + '\', [StringComparison]::OrdinalIgnoreCase) }) { throw 'Save and close Manhwa Studio before updating.' }
$fillBackup = Join-Path $fillRoot ('build/fill-behind-package-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $fillBackup | Out-Null
Copy-Item -LiteralPath (Join-Path $fillResources 'app') -Destination (Join-Path $fillBackup 'app') -Recurse
Copy-Item -LiteralPath (Join-Path $fillResources 'backend') -Destination (Join-Path $fillBackup 'backend') -Recurse
Copy-Item -LiteralPath (Join-Path $fillPackage 'RUNTIME_PROVENANCE.json') -Destination $fillBackup
Copy-Item -Path (Join-Path $fillRoot 'build/desktop/*.js') -Destination (Join-Path $fillResources 'app/build/desktop') -Force
Copy-Item -LiteralPath (Join-Path $fillRoot 'dist/frontend') -Destination (Join-Path $fillResources 'app/dist') -Recurse -Force
Copy-Item -Path (Join-Path $fillRuntime '*') -Destination (Join-Path $fillResources 'backend') -Recurse -Force
$fillMetadataFile = Join-Path $fillPackage 'RUNTIME_PROVENANCE.json'
$fillMetadata = Get-Content -LiteralPath $fillMetadataFile -Raw | ConvertFrom-Json
$fillHash = (Get-FileHash -LiteralPath (Join-Path $fillResources 'backend/ManhwaEngine.exe') -Algorithm SHA256).Hash.ToLowerInvariant()
$fillMetadata.renderer.backendSHA256 = $fillHash
if ($fillMetadata.upscayl) { $fillMetadata.upscayl.backendSHA256 = $fillHash }
$fillMetadata | Add-Member -Force -NotePropertyName fillBehind -NotePropertyValue @{ integration = 'Separate 9:16 copy from completed 4:5 MP4 with blurred fill behind'; backendSHA256 = $fillHash }
[IO.File]::WriteAllText($fillMetadataFile, ($fillMetadata | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
Write-Host "Updated Manhwa Studio. Backup: $fillBackup"
