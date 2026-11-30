$ErrorActionPreference = 'Stop'
$resolverRoot = Split-Path $PSScriptRoot -Parent
$resolverProject = Join-Path $resolverRoot 'engine/youtube-resolver/ManhwaYoutube.csproj'
$resolverOutput = Join-Path $resolverRoot 'engine/youtube-resolver/runtime'
& dotnet publish $resolverProject -c Release -r win-x64 --self-contained true -p:RestoreLockedMode=true -p:PublishSingleFile=true -o $resolverOutput
if ($LASTEXITCODE -ne 0) { throw 'Headless YoutubeExplode runtime build failed.' }
$resolverNotices = Join-Path $env:USERPROFILE '.nuget/packages/microsoft.netcore.app.runtime.win-x64/8.0.32'
foreach ($notice in @('LICENSE.TXT','THIRD-PARTY-NOTICES.TXT')) { Copy-Item -LiteralPath (Join-Path $resolverNotices $notice) -Destination (Join-Path $resolverOutput ('DotNet-' + $notice)) }
Copy-Item -LiteralPath (Join-Path $resolverRoot 'engine/youtube-resolver/YoutubeExplode-LICENSE.txt') -Destination $resolverOutput
