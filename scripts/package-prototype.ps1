$ErrorActionPreference = 'Stop'
$taskRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
Push-Location $taskRoot
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    & (Join-Path $PSScriptRoot 'build-alight.ps1')
    if ($LASTEXITCODE -ne 0) { throw 'Effects bundle build failed.' }
    & (Join-Path $PSScriptRoot 'prepare-music-downloader.ps1')
    & (Join-Path $PSScriptRoot 'build-youtube-resolver.ps1')
    $runtimeVerifier = Join-Path $taskRoot 'build/release-engine-venv/Scripts/python.exe'
    if (-not (Test-Path -LiteralPath $runtimeVerifier)) { throw 'Run scripts/prepare-release-runtime.ps1 to prepare the pinned private build runtimes.' }
    & $runtimeVerifier -I (Join-Path $PSScriptRoot 'verify-release-runtime.py')
    if ($LASTEXITCODE -ne 0) { throw 'Private runtime verification failed.' }
    $verifiedRuntime = Get-Content (Join-Path $taskRoot 'build/release-runtime-verified.json') -Raw | ConvertFrom-Json
    $prototypePython = $verifiedRuntime.python
    $prototypeFfmpeg = $verifiedRuntime.ffmpeg
    $prototypeFfprobe = $verifiedRuntime.ffprobe
    $originalPath = $env:PATH
    try {
        # Restrict DLL discovery during freezing to the interpreter and Windows.
        $pythonBase = & $prototypePython -c 'import sys; print(sys.base_prefix)'
        $env:PATH = @($pythonBase, (Join-Path $pythonBase 'Scripts'), (Join-Path $env:SystemRoot 'System32'), $env:SystemRoot) -join ';'
        & $prototypePython -m PyInstaller --noconfirm --clean --console --onedir --name ManhwaEngine --paths $taskRoot --collect-all moderngl --collect-all glcontext --distpath 'build/prototype-engine' --workpath 'build/prototype-freeze' --specpath 'build/prototype-freeze' 'scripts/service-entry.py'
        if ($LASTEXITCODE -ne 0) { throw 'Engine freezing failed.' }
    } finally { $env:PATH = $originalPath }
    $prototypeTarget = [IO.Path]::GetFullPath((Join-Path $taskRoot 'dist/ManhwaStudioPrototype-win32-x64'))
    $expectedParent = [IO.Path]::GetFullPath((Join-Path $taskRoot 'dist'))
    if ((Split-Path $prototypeTarget -Parent) -ne $expectedParent -or (Split-Path $prototypeTarget -Leaf) -ne 'ManhwaStudioPrototype-win32-x64') { throw 'Unexpected prototype output path.' }
    if (Test-Path -LiteralPath $prototypeTarget) { Remove-Item -LiteralPath $prototypeTarget -Recurse -Force }
    # Electron's documented manual distribution layout. Runtime is already installed by npm.
    Copy-Item -LiteralPath (Join-Path $taskRoot 'node_modules/electron/dist') -Destination $prototypeTarget -Recurse
    Rename-Item -LiteralPath (Join-Path $prototypeTarget 'electron.exe') -NewName 'ManhwaStudioPrototype.exe'
    & $prototypePython -I (Join-Path $PSScriptRoot 'brand-electron.py') (Join-Path $prototypeTarget 'ManhwaStudioPrototype.exe')
    if ($LASTEXITCODE -ne 0) { throw 'Copied Windows executable branding failed.' }
    & node (Join-Path $PSScriptRoot 'harden-electron.cjs') (Join-Path $prototypeTarget 'ManhwaStudioPrototype.exe')
    if ($LASTEXITCODE -ne 0) { throw 'Copied Electron runtime hardening failed.' }
    $appTarget = Join-Path $prototypeTarget 'resources/app'
    New-Item -ItemType Directory -Path (Join-Path $appTarget 'build/desktop'), (Join-Path $appTarget 'dist') -Force | Out-Null
    Copy-Item -Path 'build/desktop/*.js' -Destination (Join-Path $appTarget 'build/desktop')
    Copy-Item -LiteralPath 'dist/frontend' -Destination (Join-Path $appTarget 'dist') -Recurse
    @{ name = 'manhwa-studio-prototype'; productName = 'Manhwa Studio Prototype'; version = (Get-Content 'package.json' -Raw | ConvertFrom-Json).version; main = 'build/desktop/main.js'; private = $true } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $appTarget 'package.json') -Encoding UTF8
    if (Test-Path -LiteralPath 'assets/background_music.mp3') {
        New-Item -ItemType Directory -Path (Join-Path $appTarget 'assets') -Force | Out-Null
        Copy-Item -LiteralPath 'assets/background_music.mp3' -Destination (Join-Path $appTarget 'assets/background_music.mp3')
    }
    Copy-Item -LiteralPath 'build/prototype-engine/ManhwaEngine' -Destination (Join-Path $prototypeTarget 'resources/backend') -Recurse
    Copy-Item -LiteralPath 'engine/alight' -Destination (Join-Path $prototypeTarget 'resources/effects') -Recurse
    Copy-Item -LiteralPath 'ALIGHT_EFFECT_INTEGRATION.md' -Destination $prototypeTarget
    Copy-Item -LiteralPath 'MUSIC_DOWNLOADER_INTEGRATION.md' -Destination $prototypeTarget
    $packagedMusic = Join-Path $prototypeTarget 'resources/music-downloader'
    New-Item -ItemType Directory -Force -Path $packagedMusic | Out-Null
    foreach ($musicFile in @('worker.cjs','package.json','package-lock.json','Node-LICENSE.txt','node-runtime-lock.json')) { Copy-Item -LiteralPath (Join-Path 'engine/music-downloader' $musicFile) -Destination $packagedMusic }
    Copy-Item -LiteralPath 'engine/music-downloader/node_modules' -Destination $packagedMusic -Recurse
    Copy-Item -LiteralPath 'engine/youtube-resolver/runtime' -Destination (Join-Path $prototypeTarget 'resources/youtube-resolver') -Recurse
    $toolsTarget = Join-Path $prototypeTarget 'resources/tools'
    New-Item -ItemType Directory -Path $toolsTarget -Force | Out-Null
    Copy-Item -LiteralPath 'engine/music-downloader/runtime/node.exe' -Destination (Join-Path $toolsTarget 'node.exe')
    Copy-Item -LiteralPath $prototypeFfmpeg -Destination (Join-Path $toolsTarget 'ffmpeg.exe')
    Copy-Item -LiteralPath $prototypeFfprobe -Destination (Join-Path $toolsTarget 'ffprobe.exe')
    $mpegFolder = Split-Path (Split-Path $prototypeFfmpeg -Parent) -Parent
    if (Test-Path -LiteralPath (Join-Path $mpegFolder 'LICENSE')) { Copy-Item -LiteralPath (Join-Path $mpegFolder 'LICENSE') -Destination (Join-Path $toolsTarget 'FFmpeg-LICENSE.txt') }
    foreach ($notice in @(@('-version', 'FFmpeg-build.txt'), @('-L', 'FFmpeg-license-notice.txt'))) {
        $noticeProcess = New-Object System.Diagnostics.Process
        $noticeProcess.StartInfo.FileName = $prototypeFfmpeg
        $noticeProcess.StartInfo.Arguments = $notice[0]
        $noticeProcess.StartInfo.UseShellExecute = $false
        $noticeProcess.StartInfo.CreateNoWindow = $true
        $noticeProcess.StartInfo.RedirectStandardOutput = $true
        $noticeProcess.StartInfo.RedirectStandardError = $true
        $noticeProcess.Start() | Out-Null
        $noticeText = $noticeProcess.StandardOutput.ReadToEnd() + $noticeProcess.StandardError.ReadToEnd()
        $noticeProcess.WaitForExit()
        if ($noticeProcess.ExitCode -ne 0) { throw 'FFmpeg dependency probe failed.' }
        $noticeText | Set-Content -LiteralPath (Join-Path $toolsTarget $notice[1]) -Encoding UTF8
        $noticeProcess.Dispose()
    }
    Copy-Item -LiteralPath (Join-Path $pythonBase 'LICENSE.txt') -Destination (Join-Path $prototypeTarget 'resources/backend/Python-LICENSE.txt')
    & $prototypePython 'scripts/copy-image-licenses.py' $prototypeTarget
    if ($LASTEXITCODE -ne 0) { throw 'Image library notices could not be included.' }
    Copy-Item -LiteralPath 'node_modules/react/LICENSE' -Destination (Join-Path $prototypeTarget 'React-LICENSE.txt')
    Copy-Item -LiteralPath 'node_modules/react-dom/LICENSE' -Destination (Join-Path $prototypeTarget 'ReactDOM-LICENSE.txt')
    Copy-Item -LiteralPath 'scripts/PROTOTYPE_README.txt' -Destination (Join-Path $prototypeTarget 'README.txt')
    @{components=$verifiedRuntime.components;ffmpegVersion=$verifiedRuntime.ffmpegVersion;ffmpegSHA256=$verifiedRuntime.ffmpegSHA256;ffprobeSHA256=(Get-FileHash -LiteralPath (Join-Path $toolsTarget 'ffprobe.exe') -Algorithm SHA256).Hash.ToLowerInvariant();archivePins=$verifiedRuntime.archivePins} | ConvertTo-Json -Depth 7 | Set-Content -LiteralPath (Join-Path $prototypeTarget 'RUNTIME_PROVENANCE.json') -Encoding UTF8
    $packageBytes = (Get-ChildItem -LiteralPath $prototypeTarget -Recurse -File | Measure-Object -Property Length -Sum).Sum
    $prototypeSize = @{ folder = $prototypeTarget; unpackedBytes = $packageBytes; electronVersion = (Get-Content 'node_modules/electron/package.json' -Raw | ConvertFrom-Json).version; architecture = 'win32-x64' } | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $taskRoot 'build/prototype-package-size.json'), $prototypeSize, (New-Object Text.UTF8Encoding($false)))
    Write-Host "Prototype created at $prototypeTarget ($([Math]::Round($packageBytes / 1MB, 1)) MiB)."
} finally { Pop-Location }
