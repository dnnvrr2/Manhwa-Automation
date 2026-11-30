param([string]$Project = '', [switch]$Trial)
$ErrorActionPreference = 'Stop'
$launchRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
# A source checkout launches its current build, so redesigns are immediately available.
$localDesktop = Join-Path $launchRoot 'node_modules/electron/dist/electron.exe'
$useLocalBuild = (Test-Path -LiteralPath $localDesktop -PathType Leaf) -and (Test-Path -LiteralPath (Join-Path $launchRoot 'build/desktop/main.js')) -and (Test-Path -LiteralPath (Join-Path $launchRoot 'dist/frontend/index.html'))
# Reuse the existing local speech runtime when launching the installed frontend.
if (-not $env:MANHWA_FERMION) {
    $configuredFermion = [Environment]::GetEnvironmentVariable('MANHWA_FERMION', 'User')
    $localFermion = Join-Path $launchRoot '.venv/Scripts/fermion.exe'
    if ($configuredFermion) { $env:MANHWA_FERMION = $configuredFermion }
    elseif (Test-Path -LiteralPath $localFermion -PathType Leaf) { $env:MANHWA_FERMION = $localFermion }
}
$version = (Get-Content (Join-Path $launchRoot 'package.json') -Raw | ConvertFrom-Json).version
$installed = Join-Path $env:LOCALAPPDATA 'ManhwaStudioCandidate'
$portable = Join-Path $launchRoot ("dist/ManhwaStudio-$version-candidate/Payload/ManhwaStudioCandidate.exe")
$executable = $portable
if (Test-Path -LiteralPath (Join-Path $installed '.manhwa-install.json')) {
    $owner = Get-Content (Join-Path $installed '.manhwa-install.json') -Raw | ConvertFrom-Json
    $manifest = Get-Content (Join-Path $installed 'payload-manifest.json') -Raw | ConvertFrom-Json
    if ($owner.product -eq 'ManhwaStudioCandidate-v1' -and $manifest.version -eq $version) { $executable = Join-Path $installed 'ManhwaStudioCandidate.exe' }
}
if (-not $useLocalBuild -and -not (Test-Path -LiteralPath $executable -PathType Leaf)) { throw 'Build the local frontend or install the current Manhwa Studio candidate before starting.' }
$inspectorBuild = Join-Path $launchRoot 'dist/ManhwaStudioInspector-win32-x64/ManhwaStudioPrototype.exe'
if (Test-Path -LiteralPath $inspectorBuild -PathType Leaf) { $executable = $inspectorBuild }
if ($Trial) {
    $trialInfo = Get-Content (Join-Path $launchRoot 'build/real-chapter-delivered.json') -Raw | ConvertFrom-Json
    $Project = [IO.Path]::GetFullPath($trialInfo.project)
    if (-not $Project.StartsWith((Join-Path $launchRoot 'output') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'The trial project must be in this workspace output folder.' }
}
if ($Project) {
    $filename = if ([IO.Path]::IsPathRooted($Project)) { [IO.Path]::GetFullPath($Project) } else { [IO.Path]::GetFullPath((Join-Path (Get-Location).Path $Project)) }
    if ([IO.Path]::GetExtension($filename) -ne '.json' -or -not (Test-Path -LiteralPath $filename -PathType Leaf)) { throw 'Choose an existing saved project JSON file.' }
    if ($useLocalBuild) {
        Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
        Start-Process -FilePath $localDesktop -WorkingDirectory $launchRoot -ArgumentList ('. --project "' + $filename + '"') -WindowStyle Normal
    } else { Start-Process -FilePath $executable -WorkingDirectory (Split-Path $executable -Parent) -ArgumentList ('--project "' + $filename + '"') -WindowStyle Normal }
} else {
    if ($useLocalBuild) {
        Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
        Start-Process -FilePath $localDesktop -WorkingDirectory $launchRoot -ArgumentList '.' -WindowStyle Normal
    } else { Start-Process -FilePath $executable -WorkingDirectory (Split-Path $executable -Parent) -WindowStyle Normal }
}
