$ErrorActionPreference = 'Stop'
$musicBuildRoot = Split-Path $PSScriptRoot -Parent
$musicBundle = Join-Path $musicBuildRoot 'engine/music-downloader'
$musicNode = (Get-Command node.exe -ErrorAction Stop).Source
$musicPin = Get-Content (Join-Path $musicBundle 'node-runtime-lock.json') -Raw | ConvertFrom-Json
if ((& $musicNode --version) -ne $musicPin.version -or (Get-FileHash -LiteralPath $musicNode -Algorithm SHA256).Hash.ToLowerInvariant() -ne $musicPin.sha256) { throw 'Use the pinned Node runtime recorded in engine/music-downloader/node-runtime-lock.json.' }
& npm.cmd ci --prefix $musicBundle --omit=dev --ignore-scripts --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw 'MP3 downloader dependency build failed.' }
New-Item -ItemType Directory -Force -Path (Join-Path $musicBundle 'runtime') | Out-Null
Copy-Item -LiteralPath $musicNode -Destination (Join-Path $musicBundle 'runtime/node.exe')
if (-not (Test-Path (Join-Path $musicBundle 'Node-LICENSE.txt'))) { throw 'Node runtime license is missing.' }
