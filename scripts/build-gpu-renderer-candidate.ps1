$ErrorActionPreference = 'Stop'
$rendererRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$rendererStage = Join-Path $rendererRoot 'build/gpu-renderer-runtime'
$rendererCandidate = Join-Path $rendererRoot 'dist/ManhwaStudioGpuRenderer-win32-x64'
$rendererPrototype = Join-Path $rendererRoot 'dist/ManhwaStudioPrototype-win32-x64'
if ((Test-Path -LiteralPath $rendererStage) -or (Test-Path -LiteralPath $rendererCandidate)) {
    throw 'GPU renderer candidate already exists; preserve it and choose a new build location.'
}
if (-not (Test-Path -LiteralPath (Join-Path $rendererPrototype 'ManhwaStudioPrototype.exe'))) {
    throw 'Build the normal prototype first; this candidate reuses its unchanged Electron frontend.'
}
$rendererPython = Join-Path $rendererRoot 'build/release-engine-venv/Scripts/python.exe'
Push-Location $rendererRoot
try {
    & $rendererPython -I (Join-Path $PSScriptRoot 'verify-release-runtime.py')
    if ($LASTEXITCODE -ne 0) { throw 'Private runtime verification failed.' }
    & (Join-Path $PSScriptRoot 'build-alight.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Effect library build failed.' }
    & $rendererPython -m PyInstaller --noconfirm --console --onedir --name ManhwaEngine --paths $rendererRoot --collect-all moderngl --collect-all glcontext --distpath $rendererStage --workpath 'build/gpu-renderer-freeze' --specpath 'build/gpu-renderer-freeze' 'scripts/service-entry.py'
    if ($LASTEXITCODE -ne 0) { throw 'GPU backend freezing failed.' }
    New-Item -ItemType Directory -Path $rendererCandidate | Out-Null
    Get-ChildItem -LiteralPath $rendererPrototype | Where-Object { $_.Name -ne 'resources' } |
        Copy-Item -Destination $rendererCandidate -Recurse
    $candidateResources = Join-Path $rendererCandidate 'resources'
    New-Item -ItemType Directory -Path $candidateResources | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $rendererPrototype 'resources') |
        Where-Object { $_.Name -notin @('backend', 'effects') } |
        Copy-Item -Destination $candidateResources -Recurse
    Copy-Item -LiteralPath (Join-Path $rendererStage 'ManhwaEngine') -Destination (Join-Path $candidateResources 'backend') -Recurse
    Copy-Item -LiteralPath (Join-Path $rendererRoot 'engine/alight') -Destination (Join-Path $candidateResources 'effects') -Recurse
    $rendererVerified = Get-Content (Join-Path $rendererRoot 'build/release-runtime-verified.json') -Raw | ConvertFrom-Json
    $rendererMetadataPath = Join-Path $rendererCandidate 'RUNTIME_PROVENANCE.json'
    $rendererMetadata = Get-Content $rendererMetadataPath -Raw | ConvertFrom-Json
    $rendererMetadata.components = $rendererVerified.components
    $rendererMetadata | Add-Member -Force -NotePropertyName renderer -NotePropertyValue @{
        implementation = 'GPU sampler with CPU displacement lattice and shared frame readback'
        backendSHA256 = (Get-FileHash (Join-Path $candidateResources 'backend/ManhwaEngine.exe') -Algorithm SHA256).Hash.ToLowerInvariant()
        effectsSHA256 = (Get-FileHash (Join-Path $candidateResources 'effects/manhwa-effects.jar') -Algorithm SHA256).Hash.ToLowerInvariant()
    }
    [IO.File]::WriteAllText($rendererMetadataPath, ($rendererMetadata | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
    Write-Host "GPU renderer candidate: $rendererCandidate"
} finally { Pop-Location }
