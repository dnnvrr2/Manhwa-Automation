$ErrorActionPreference = 'Stop'
$testRootPath = [IO.Path]::GetFullPath((Split-Path $PSScriptRoot -Parent))
$fixturePath = Join-Path $testRootPath ('build/notification-cleanup-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixturePath | Out-Null
$TestRoot = $fixturePath; $TestNativeRegistration = $true
$installPath = Join-Path $fixturePath 'ManhwaStudioCandidate'
$shortcutPath = Join-Path $fixturePath 'Manhwa Studio Candidate.lnk'
[IO.File]::WriteAllText($shortcutPath, 'property-reader fixture')
$classId = '{' + [Guid]::NewGuid().ToString() + '}'
$classKey = 'HKCU:\Software\Classes\CLSID\' + $classId
if (Test-Path -LiteralPath $classKey) { throw 'Fixture class ID already exists.' }
$serverKey = $classKey + '\LocalServer32'
$script:mockIdentity = 'local.ManhwaStudio.Candidate'
$script:mockClass = $classId
# Only shortcut property reading is mocked. Target checks and guarded registry
# removal exercise the real installer function against a unique fixture key.
function New-Object {
    param([string]$ComObject)
    if ($ComObject -ne 'Shell.Application') { throw 'Unexpected fixture COM request.' }
    $item = [PSCustomObject]@{}
    $item | Add-Member ScriptMethod ExtendedProperty { param($name) if ($name -eq 'System.AppUserModel.ID') {return $script:mockIdentity}; return $script:mockClass }
    $folder = [PSCustomObject]@{item=$item}; $folder | Add-Member ScriptMethod ParseName {param($name) return $this.item}
    $shell = [PSCustomObject]@{folder=$folder}; $shell | Add-Member ScriptMethod Namespace {param($name) return $this.folder}
    return $shell
}
$parseTokens = $null; $parseErrors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'manage-install.ps1'), [ref]$parseTokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw 'Installer syntax errors.' }
$definition = $ast.Find({param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Remove-NotificationRegistration'}, $true)
if (-not $definition) {throw 'Missing cleanup function.'}
Invoke-Expression $definition.Extent.Text
try {
    New-Item -Path $serverKey -Force | Out-Null
    Set-Item -LiteralPath $serverKey -Value (Join-Path $fixturePath 'Foreign.exe')
    New-ItemProperty -Path $classKey -Name CustomActivator -Value 1 -PropertyType DWord -Force | Out-Null
    Remove-NotificationRegistration
    if (-not (Test-Path -LiteralPath $serverKey)) {throw 'Foreign server was removed.'}
    Set-Item -LiteralPath $serverKey -Value (Join-Path $installPath 'ManhwaStudioCandidate.exe')
    $script:mockIdentity = 'foreign.identity'; Remove-NotificationRegistration
    if (-not (Test-Path -LiteralPath $serverKey)) {throw 'Foreign identity was removed.'}
    $script:mockIdentity = 'local.ManhwaStudio.Candidate'; Remove-NotificationRegistration
    if (Test-Path -LiteralPath $classKey) {throw 'Owned server was retained.'}
    Write-Host 'Foreign server/identity protected; owned toast activator removed.'
} finally {
    if (Test-Path -LiteralPath $classKey) {Remove-Item -LiteralPath $classKey -Recurse}
}
