$ErrorActionPreference = 'Stop'
$qtRoot = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$python = Join-Path $qtRoot '.venv/Scripts/pythonw.exe'
if (-not (Test-Path -LiteralPath $python)) { $python = (Get-Command pythonw.exe -ErrorAction Stop).Source }
Start-Process -FilePath $python -ArgumentList ('"' + (Join-Path $qtRoot 'main.py') + '"') -WorkingDirectory $qtRoot -WindowStyle Normal
