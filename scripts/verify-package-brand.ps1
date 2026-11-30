param([Parameter(Mandatory=$true)][string]$Executable)
$ErrorActionPreference = 'Stop'
$brandRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$expectedVersion = (Get-Content (Join-Path $brandRoot 'package.json') -Raw | ConvertFrom-Json).version
$info = [Diagnostics.FileVersionInfo]::GetVersionInfo([IO.Path]::GetFullPath($Executable))
if ($info.ProductName -ne 'Manhwa Studio Candidate' -or $info.ProductVersion -ne $expectedVersion) {throw 'Packaged Windows identity or version is incorrect.'}
$original = [Diagnostics.FileVersionInfo]::GetVersionInfo((Join-Path $brandRoot 'node_modules/electron/dist/electron.exe'))
if ($original.ProductName -ne 'Electron') {throw 'The original npm Electron metadata changed.'}
@{productName=$info.ProductName;version=$info.ProductVersion;originalRuntimeProductName=$original.ProductName} | ConvertTo-Json -Compress
