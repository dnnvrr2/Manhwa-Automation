$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    if (-not (Test-Path 'assets/icons')) { throw 'assets/icons is required for the application control icons.' }
    $buildPython = & python -c 'import sys; print(sys.executable)'
    if ($LASTEXITCODE -ne 0) { throw 'Could not locate the build Python interpreter.' }
    $pythonDirectory = Split-Path -Parent $buildPython
    $originalPath = $env:PATH
    try {
        # Qt uses Windows ICU. Other tools on PATH can supply an incompatible
        # icuuc.dll (and UCRT DLLs) that PyInstaller would otherwise bundle.
        $env:PATH = @(
            $pythonDirectory
            (Join-Path $pythonDirectory 'Scripts')
            (Join-Path $env:SystemRoot 'System32')
            $env:SystemRoot
        ) -join ';'
        & $buildPython -m PyInstaller --noconfirm --clean --windowed --name ManhwaAutomation --add-data 'assets;assets' --add-data 'app/ui/styles.qss;app/ui' main.py
        if ($LASTEXITCODE -ne 0) { throw 'PyInstaller failed to build the application.' }
    } finally {
        $env:PATH = $originalPath
    }

    $startupReport = Join-Path $PSScriptRoot 'build/startup-check.json'
    if (Test-Path -LiteralPath $startupReport) { Remove-Item -LiteralPath $startupReport }
    $executable = Join-Path $PSScriptRoot 'dist/ManhwaAutomation/ManhwaAutomation.exe'
    $check = Start-Process -FilePath $executable -ArgumentList @('--startup-check', ('"{0}"' -f $startupReport)) -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
    if (-not $check.WaitForExit(30000)) {
        $check.Kill()
        throw 'The packaged application did not finish its startup check within 30 seconds.'
    }
    if (-not (Test-Path -LiteralPath $startupReport)) { throw 'The packaged application failed before writing its startup report.' }
    $report = Get-Content -LiteralPath $startupReport -Raw | ConvertFrom-Json
    if ($check.ExitCode -ne 0 -or -not $report.ok) { throw "Packaged application startup failed: $($report.error)" }
    Write-Host 'Built dist\ManhwaAutomation\ManhwaAutomation.exe and verified packaged application startup.'
} finally {
    Pop-Location
}
