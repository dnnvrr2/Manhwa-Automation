param([string]$Jdk = (Split-Path (Split-Path (Get-Command javac.exe -ErrorAction Stop).Source -Parent) -Parent))
$ErrorActionPreference = 'Stop'
$effectRoot = Split-Path $PSScriptRoot -Parent
$effectBuild = Join-Path $effectRoot 'build/alight-classes'
$effectBundle = Join-Path $effectRoot 'engine/alight'
New-Item -ItemType Directory -Force -Path $effectBuild | Out-Null
$effectSources = @(Get-ChildItem (Join-Path $effectBundle 'src') -Recurse -Filter '*.java' | ForEach-Object { '"' + $_.FullName.Replace('\','/') + '"' })
$effectArgs = Join-Path $effectRoot 'build/alight-sources.txt'
[IO.File]::WriteAllLines($effectArgs, $effectSources, (New-Object Text.UTF8Encoding($false)))
& (Join-Path $Jdk 'bin/javac.exe') --release 11 -encoding UTF-8 -d $effectBuild "@$effectArgs"
if ($LASTEXITCODE -ne 0) { throw 'Recovered engine compilation failed.' }
& (Join-Path $Jdk 'bin/jar.exe') --create --file (Join-Path $effectBundle 'manhwa-effects.jar') -C $effectBuild .
if ($LASTEXITCODE -ne 0) { throw 'Recovered engine JAR creation failed.' }
$effectRuntime = Join-Path $effectBundle 'runtime'
if (-not (Test-Path $effectRuntime)) {
    & (Join-Path $Jdk 'bin/jlink.exe') --add-modules java.base,java.desktop,java.xml --strip-debug --no-header-files --no-man-pages --output $effectRuntime
    if ($LASTEXITCODE -ne 0) { throw 'Private Java runtime creation failed.' }
}
& (Join-Path $effectRuntime 'bin/java.exe') '-Djava.awt.headless=true' -version
if ($LASTEXITCODE -ne 0) { throw 'Private Java runtime failed.' }
