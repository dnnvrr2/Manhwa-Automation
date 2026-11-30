$ErrorActionPreference = 'Stop'
$runtimeRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$runtimeBuild = Join-Path $runtimeRoot 'build'
$runtimeDestination = Join-Path $runtimeBuild 'release-runtime'
$runtimeLock = Get-Content (Join-Path $PSScriptRoot 'release-runtime-lock.json') -Raw | ConvertFrom-Json
function Assert-RuntimeLocation([string]$Target) {
    $absolute = [IO.Path]::GetFullPath($Target)
    if ((Split-Path $absolute -Parent) -ne $runtimeBuild) { throw 'Private runtime path is outside the workspace build folder.' }
    $ancestor = $absolute
    while ($ancestor) {
        if ((Test-Path -LiteralPath $ancestor) -and ((Get-Item -LiteralPath $ancestor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Private runtime paths cannot use links or junctions.' }
        $next = Split-Path $ancestor -Parent
        if ($next -eq $ancestor) { break }; $ancestor = $next
    }
}
Assert-RuntimeLocation $runtimeDestination
Assert-RuntimeLocation (Join-Path $runtimeBuild 'release-engine-venv')
if (Test-Path -LiteralPath $runtimeDestination) { throw 'Private release runtime already exists. Verify it or choose a new versioned build workspace; this script does not replace existing runtimes.' }
if (Test-Path -LiteralPath (Join-Path $runtimeBuild 'release-engine-venv')) { throw 'Existing release engine environment is preserved; use a fresh build workspace.' }
New-Item -ItemType Directory -Path $runtimeBuild -Force | Out-Null
$runtimeStage = [IO.Path]::GetFullPath((Join-Path $runtimeBuild ('runtime-stage-' + [Guid]::NewGuid().ToString('N'))))
if ((Split-Path $runtimeStage -Parent) -ne $runtimeBuild) { throw 'Invalid runtime stage.' }
Assert-RuntimeLocation $runtimeStage
New-Item -ItemType Directory -Path $runtimeStage | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
foreach ($component in @('python','ffmpeg')) {
    $pin = $runtimeLock.$component
    $archive = Join-Path $runtimeStage ($component + '.zip')
    Write-Host "Downloading pinned $component $($pin.version)..."
    Invoke-WebRequest -UseBasicParsing -Uri $pin.url -OutFile $archive -TimeoutSec 300
    if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $pin.sha256) { throw "Published archive checksum mismatch: $component. The stage is preserved for inspection." }
    $destination = Join-Path $runtimeStage $component
    New-Item -ItemType Directory -Path $destination | Out-Null
    $zip = [IO.Compression.ZipFile]::OpenRead($archive)
    try {
        $names = @{}; [long]$expandedBytes = 0
        foreach ($entry in $zip.Entries) {
            $name = $entry.FullName.Replace('\','/')
            if (-not $name -or $name -match '(^/|:|(^|/)\.\.(/|$)|[. ](/|$))' -or $name -match '(^|/)(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|/|$)') { throw 'Unsafe runtime archive entry.' }
            if ($names.ContainsKey($name)) { throw 'Duplicate runtime archive entry.' }; $names[$name] = $true
            $target = [IO.Path]::GetFullPath((Join-Path $destination $name))
            if (-not $target.StartsWith($destination + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Runtime archive escaped its stage.' }
            $mode = ($entry.ExternalAttributes -shr 16) -band 0xF000
            if ($mode -eq 0xA000 -or ($entry.ExternalAttributes -band 0x400)) { throw 'Linked archive entries are unsupported.' }
            $expandedBytes += $entry.Length
            if ($expandedBytes -gt 2GB -or $names.Count -gt 30000) { throw 'Runtime archive limit exceeded.' }
        }
    } finally { $zip.Dispose() }
    [IO.Compression.ZipFile]::ExtractToDirectory($archive, $destination)
}
$pythonExe = Join-Path $runtimeStage 'python/python.exe'
$pythonVersion = & $pythonExe -I -c 'import platform; print(platform.python_version())'
if ($LASTEXITCODE -ne 0 -or $pythonVersion -ne $runtimeLock.python.version) { throw 'Unexpected private Python version.' }
$ffmpegExe = @(Get-ChildItem -LiteralPath (Join-Path $runtimeStage 'ffmpeg') -Filter ffmpeg.exe -Recurse -File)
if ($ffmpegExe.Count -ne 1) { throw 'Expected one private video executable.' }
$ffmpegVersion = & $ffmpegExe[0].FullName -version | Select-Object -First 1
if ($LASTEXITCODE -ne 0 -or $ffmpegVersion -notmatch ('^ffmpeg version ' + [regex]::Escape($runtimeLock.ffmpeg.version) + '-')) { throw 'Unexpected private video version.' }
$runtimeFiles = @(Get-ChildItem -LiteralPath $runtimeStage -Recurse -File | ForEach-Object { @{path=$_.FullName.Substring($runtimeStage.Length+1).Replace('\','/');sha256=(Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash.ToLowerInvariant();bytes=$_.Length} })
@{python=$pythonVersion;ffmpeg=$ffmpegVersion;files=$runtimeFiles;lock=$runtimeLock} | ConvertTo-Json -Depth 6 | Set-Content (Join-Path $runtimeStage 'runtime-receipt.json') -Encoding UTF8
if ((Split-Path $runtimeDestination -Parent) -ne $runtimeBuild -or (Split-Path $runtimeDestination -Leaf) -ne 'release-runtime') { throw 'Invalid runtime destination.' }
Assert-RuntimeLocation $runtimeStage
Assert-RuntimeLocation $runtimeDestination
Move-Item -LiteralPath $runtimeStage -Destination $runtimeDestination
& (Join-Path $runtimeDestination 'python/python.exe') -I -m venv (Join-Path $runtimeBuild 'release-engine-venv')
if ($LASTEXITCODE -ne 0) { throw 'Private engine environment creation failed.' }
& (Join-Path $runtimeBuild 'release-engine-venv/Scripts/python.exe') -I -m pip install --disable-pip-version-check -r (Join-Path $runtimeRoot 'requirements-release-build.txt')
if ($LASTEXITCODE -ne 0) { throw 'Private engine dependencies failed.' }
Write-Host 'Private release runtimes are ready. System Python, Qt environment, PATH and registrations were unchanged.'
