$ErrorActionPreference = 'Stop'
$qualityRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$qualitySource = Join-Path $qualityRoot 'dist/ManhwaStudioInspector-win32-x64'
$qualityTarget = Join-Path $qualityRoot 'dist/ManhwaStudioQuality-win32-x64'
$qualityRuntime = Join-Path $qualityRoot 'build/quality-runtime/ManhwaEngine'
if (Test-Path -LiteralPath $qualityTarget) { throw 'Preserve the existing quality build; choose a fresh output directory.' }
if (-not (Test-Path -LiteralPath (Join-Path $qualityRuntime 'ManhwaEngine.exe'))) { throw 'Build the quality engine first.' }
New-Item -ItemType Directory -Path $qualityTarget | Out-Null
Get-ChildItem -LiteralPath $qualitySource | Where-Object { $_.Name -ne 'resources' } | Copy-Item -Destination $qualityTarget -Recurse
$qualityResources = Join-Path $qualityTarget 'resources'
New-Item -ItemType Directory -Path $qualityResources | Out-Null
Get-ChildItem -LiteralPath (Join-Path $qualitySource 'resources') | Where-Object { $_.Name -ne 'backend' } | Copy-Item -Destination $qualityResources -Recurse
Copy-Item -LiteralPath $qualityRuntime -Destination (Join-Path $qualityResources 'backend') -Recurse
Copy-Item -Path (Join-Path $qualityRoot 'build/desktop/*.js') -Destination (Join-Path $qualityResources 'app/build/desktop') -Force
Copy-Item -LiteralPath (Join-Path $qualityRoot 'dist/frontend') -Destination (Join-Path $qualityResources 'app/dist') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $qualityRoot 'UPSCAYL_INTEGRATION.md') -Destination $qualityTarget -Force
$qualityProvenancePath = Join-Path $qualityTarget 'RUNTIME_PROVENANCE.json'
$qualityProvenance = Get-Content -LiteralPath $qualityProvenancePath -Raw | ConvertFrom-Json
$qualityBackendHash = (Get-FileHash -LiteralPath (Join-Path $qualityResources 'backend/ManhwaEngine.exe') -Algorithm SHA256).Hash.ToLowerInvariant()
$qualityProvenance.renderer.backendSHA256 = $qualityBackendHash
if ($qualityProvenance.upscayl) { $qualityProvenance.upscayl.backendSHA256 = $qualityBackendHash }
$qualityProvenance | Add-Member -Force -NotePropertyName qualityScan -NotePropertyValue @{ integration='Resolution and strong-blur suggestions with automatic panel selection'; backendSHA256=$qualityBackendHash }
[IO.File]::WriteAllText($qualityProvenancePath, ($qualityProvenance | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
@{source=$qualitySource;createdAt=[DateTime]::UtcNow.ToString('o');backendSHA256=(Get-FileHash -LiteralPath (Join-Path $qualityResources 'backend/ManhwaEngine.exe') -Algorithm SHA256).Hash;feature='Find and select low-quality panels'} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $qualityTarget 'QUALITY_BUILD.json')
Write-Host "Quality-selection package prepared: $qualityTarget"
