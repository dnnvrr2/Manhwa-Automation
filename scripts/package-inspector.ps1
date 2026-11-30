$ErrorActionPreference = 'Stop'
$inspectorRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$inspectorSource = Join-Path $inspectorRoot 'dist/ManhwaStudioGpuRenderer-win32-x64'
$inspectorTarget = Join-Path $inspectorRoot 'dist/ManhwaStudioInspector-win32-x64'
if (Test-Path -LiteralPath $inspectorTarget) { throw 'Preserve the existing Inspector build; choose a fresh output directory.' }
if (-not (Test-Path -LiteralPath (Join-Path $inspectorRoot 'build/inspector-engine/ManhwaEngine/ManhwaEngine.exe'))) { throw 'Build the Inspector engine first.' }
Copy-Item -LiteralPath $inspectorSource -Destination $inspectorTarget -Recurse
$inspectorApp = Join-Path $inspectorTarget 'resources/app'
Copy-Item -Path (Join-Path $inspectorRoot 'build/desktop/*.js') -Destination (Join-Path $inspectorApp 'build/desktop')
Copy-Item -LiteralPath (Join-Path $inspectorRoot 'dist/frontend/index.html') -Destination (Join-Path $inspectorApp 'dist/frontend/index.html')
Copy-Item -Path (Join-Path $inspectorRoot 'dist/frontend/assets/*') -Destination (Join-Path $inspectorApp 'dist/frontend/assets')
Copy-Item -Path (Join-Path $inspectorRoot 'build/inspector-engine/ManhwaEngine/*') -Destination (Join-Path $inspectorTarget 'resources/backend') -Recurse -Force
$inspectorMetadata = @{
    source = $inspectorSource
    createdAt = [DateTime]::UtcNow.ToString('o')
    backendSHA256 = (Get-FileHash -LiteralPath (Join-Path $inspectorTarget 'resources/backend/ManhwaEngine.exe')).Hash
    frontendSHA256 = (Get-FileHash -LiteralPath (Join-Path $inspectorApp 'dist/frontend/index.html')).Hash
}
$inspectorMetadata | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $inspectorTarget 'INSPECTOR_BUILD.json')
Write-Host "Inspector desktop build ready: $inspectorTarget"
