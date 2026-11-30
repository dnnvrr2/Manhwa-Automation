param(
    [ValidateSet('Install','Verify','Rollback','Uninstall')] [string]$Mode = 'Install',
    [string]$TestRoot = '',
    [switch]$TestNativeRegistration,
    [switch]$AcceptInstall
)
$ErrorActionPreference = 'Stop'
$installId = 'ManhwaStudioCandidate-v1'
$installLeaf = 'ManhwaStudioCandidate'
if ($TestRoot) {
    $testBase = [IO.Path]::GetFullPath($TestRoot)
    $repositoryBuild = [IO.Path]::GetFullPath((Join-Path (Get-Location).Path 'build'))
    if ((Split-Path $testBase -Parent) -ne $repositoryBuild -or (Split-Path $testBase -Leaf) -notlike 'installer-test-*') { throw 'Test installations must use a named installer-test folder directly under this checkout build directory.' }
    $installBase = $testBase
} else { $installBase = [IO.Path]::GetFullPath((Join-Path $env:LOCALAPPDATA 'Programs')) }
$installPath = [IO.Path]::GetFullPath((Join-Path $installBase $installLeaf))
$previousPath = $installPath + '.previous'
$stagePath = $installPath + '.staging'
$swapPath = $installPath + '.swap'
$registryPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\ManhwaStudioCandidate'
$shortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'Manhwa Studio Candidate.lnk'
if ($TestNativeRegistration) {
    if (-not $TestRoot) { throw 'Native registration fixtures require an isolated TestRoot.' }
    $registryPath = 'HKCU:\Software\ManhwaStudioInstallerTests\' + (Split-Path $testBase -Leaf)
    $shortcutPath = Join-Path $testBase 'Manhwa Studio Candidate.lnk'
}

function Assert-Boundary([string]$Target) {
    $absolute = [IO.Path]::GetFullPath($Target)
    if ((Split-Path $absolute -Parent) -ne $installBase -or (Split-Path $absolute -Leaf) -notin @($installLeaf, "$installLeaf.previous", "$installLeaf.staging", "$installLeaf.swap")) { throw 'Installation path is outside its managed location.' }
    $ancestor = $absolute
    while ($ancestor) {
        if ((Test-Path -LiteralPath $ancestor) -and ((Get-Item -LiteralPath $ancestor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Installation through a link or junction is not supported.' }
        $next = Split-Path $ancestor -Parent
        if ($next -eq $ancestor) { break }; $ancestor = $next
    }
}
function Read-Manifest([string]$Folder) {
    $manifest = Get-Content -LiteralPath (Join-Path $Folder 'payload-manifest.json') -Raw | ConvertFrom-Json
    if ($manifest.product -ne $installId -or $manifest.version -notmatch '^\d+\.\d+\.\d+$' -or -not $manifest.files -or $manifest.files.Count -gt 10000) { throw 'Invalid installation manifest.' }
    return $manifest
}
function Assert-Payload([string]$Folder, [bool]$Owned = $false) {
    if ($Owned) {
        Assert-Boundary $Folder
        $owner = Get-Content -LiteralPath (Join-Path $Folder '.manhwa-install.json') -Raw | ConvertFrom-Json
        if ($owner.product -ne $installId) { throw 'This folder is not owned by the candidate installer.' }
    }
    $manifest = Read-Manifest $Folder
    $allowed = @{'payload-manifest.json'=$true}
    if ($Owned) { $allowed['.manhwa-install.json']=$true }
    foreach ($entry in $manifest.files) {
        if (-not $entry.path -or [IO.Path]::IsPathRooted($entry.path) -or $entry.path -match '(^|[\/])\.\.([\/]|$)|:') { throw 'Unsafe payload filename.' }
        $file = [IO.Path]::GetFullPath((Join-Path $Folder $entry.path))
        if (-not $file.StartsWith([IO.Path]::GetFullPath($Folder).TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Payload file is outside the installation.' }
        $item = Get-Item -LiteralPath $file -Force
        if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Payload contains a link or invalid file.' }
        $actualHash = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash
        if ($item.Length -ne $entry.bytes -or $actualHash -ne $entry.sha256) { throw "Payload verification failed: $file (expected $($entry.bytes) bytes/$($entry.sha256), got $($item.Length) bytes/$actualHash)" }
        if ($allowed.ContainsKey($entry.path)) { throw 'Duplicate payload filename.' }; $allowed[$entry.path]=$true
    }
    foreach ($item in Get-ChildItem -LiteralPath $Folder -Recurse -Force) {
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Installation contains a link or junction.' }
        if (-not $item.PSIsContainer) {
            $relative = $item.FullName.Substring([IO.Path]::GetFullPath($Folder).Length + 1)
            if (-not $allowed.ContainsKey($relative.Replace('\','/'))) { throw "Unmanaged file found: $relative. Move personal files outside the app folder before upgrading or uninstalling." }
        }
    }
    return $manifest
}
function Remove-Owned([string]$Folder) {
    Assert-Payload $Folder $true | Out-Null
    Assert-Boundary $Folder
    Remove-Item -LiteralPath $Folder -Recurse -Force
}
function Register-Install {
    if ($TestRoot -and -not $TestNativeRegistration) { return }
    $manifest = Read-Manifest $installPath
    $shellObject = New-Object -ComObject WScript.Shell
    $shortcut = $shellObject.CreateShortcut($shortcutPath)
    $shortcut.TargetPath = Join-Path $installPath 'ManhwaStudioCandidate.exe'; $shortcut.WorkingDirectory = $installPath; $shortcut.Save()
    New-Item -Path $registryPath -Force | Out-Null
    $uninstall = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $installPath 'manage-install.ps1') + '" -Mode Uninstall'
    if ($TestNativeRegistration) { $uninstall += ' -TestRoot "' + $testBase + '" -TestNativeRegistration' }
    foreach ($entry in @{DisplayName='Manhwa Studio Candidate';DisplayVersion=$manifest.version;InstallLocation=$installPath;UninstallString=$uninstall;Publisher='Local Manhwa Studio project';ManhwaProduct=$installId}.GetEnumerator()) { New-ItemProperty -Path $registryPath -Name $entry.Key -Value $entry.Value -PropertyType String -Force | Out-Null }
    New-ItemProperty -Path $registryPath -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
    New-ItemProperty -Path $registryPath -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null
}
function Remove-NotificationRegistration {
    if (($TestRoot -and -not $TestNativeRegistration) -or -not (Test-Path -LiteralPath $shortcutPath)) { return }
    $shellApplication = New-Object -ComObject Shell.Application
    $item = $shellApplication.Namespace((Split-Path $shortcutPath -Parent)).ParseName((Split-Path $shortcutPath -Leaf))
    if ($item.ExtendedProperty('System.AppUserModel.ID') -ne 'local.ManhwaStudio.Candidate') { return }
    $classId = [string]$item.ExtendedProperty('System.AppUserModel.ToastActivatorCLSID')
    if ($classId -notmatch '^\{[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\}$') { return }
    $classKey = 'HKCU:\Software\Classes\CLSID\' + $classId
    $serverKey = $classKey + '\LocalServer32'
    if (-not (Test-Path -LiteralPath $serverKey)) { return }
    $server = [string](Get-Item -LiteralPath $serverKey).GetValue('')
    if ($server.Trim('"') -ne (Join-Path $installPath 'ManhwaStudioCandidate.exe') -or (Get-Item -LiteralPath $classKey).GetValue('CustomActivator') -ne 1) { return }
    Remove-Item -LiteralPath $classKey -Recurse
}
function Assert-Registration {
    if ($TestRoot -and -not $TestNativeRegistration) { return }
    if (Test-Path -LiteralPath $registryPath) {
        $entry = Get-ItemProperty -LiteralPath $registryPath
        if ($entry.InstallLocation -ne $installPath -or $entry.DisplayName -ne 'Manhwa Studio Candidate' -or ($entry.ManhwaProduct -and $entry.ManhwaProduct -ne $installId)) { throw 'The existing registration belongs to another installation. It was preserved.' }
    }
    if (Test-Path -LiteralPath $shortcutPath) {
        $shellObject = New-Object -ComObject WScript.Shell
        $shortcut = $shellObject.CreateShortcut($shortcutPath)
        if ($shortcut.TargetPath -ne (Join-Path $installPath 'ManhwaStudioCandidate.exe')) { throw 'The existing candidate shortcut points elsewhere. It was preserved.' }
    }
}
foreach ($target in @($installPath,$previousPath,$stagePath,$swapPath)) { Assert-Boundary $target }
if ($Mode -eq 'Verify') {
    $payload = Join-Path $PSScriptRoot 'Payload'
    Assert-Payload $payload | Out-Null
    Write-Host 'All candidate files match their SHA-256 manifest.'; exit 0
}
if ($AcceptInstall -and $Mode -ne 'Install') { throw 'AcceptInstall applies only to installation.' }
if (-not $TestRoot -and -not $AcceptInstall) {
    Add-Type -AssemblyName System.Windows.Forms
    $message = if ($Mode -eq 'Install') { "Install Manhwa Studio Candidate for this user?`n`nLocation: $installPath`nSave projects outside this app folder. The previous candidate is retained for rollback. The Qt editor stays available." } elseif ($Mode -eq 'Rollback') { 'Restore the previous candidate? Close the candidate app first. Your projects and recovery copies stay in their saved folders.' } else { 'Uninstall this candidate and its previous version? Close the app first. Projects and recovery copies outside the app folder are preserved.' }
    if ([Windows.Forms.MessageBox]::Show($message, 'Manhwa Studio Candidate', [Windows.Forms.MessageBoxButtons]::OKCancel) -ne [Windows.Forms.DialogResult]::OK) { exit 0 }
}
if (Get-Process -Name 'ManhwaStudioCandidate' -ErrorAction SilentlyContinue) { throw 'Close Manhwa Studio Candidate before changing its installation.' }
Assert-Registration
if ($Mode -eq 'Install') {
    $payload = Join-Path $PSScriptRoot 'Payload'
    Assert-Payload $payload | Out-Null
    foreach ($target in @($stagePath,$swapPath)) { if (Test-Path -LiteralPath $target) { throw 'A previous installation operation needs review. Do not remove its files without checking them.' } }
    if (Test-Path -LiteralPath $installPath) { Assert-Payload $installPath $true | Out-Null }
    if (Test-Path -LiteralPath $previousPath) { Assert-Payload $previousPath $true | Out-Null }
    New-Item -ItemType Directory -Path $installBase -Force | Out-Null
    Copy-Item -LiteralPath $payload -Destination $stagePath -Recurse
    @{product=$installId;shortcutPath=$shortcutPath} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $stagePath '.manhwa-install.json') -Encoding UTF8
    Assert-Payload $stagePath $true | Out-Null
    if (Test-Path -LiteralPath $previousPath) { Remove-Owned $previousPath }
    if (Test-Path -LiteralPath $installPath) { Move-Item -LiteralPath $installPath -Destination $previousPath }
    try { Move-Item -LiteralPath $stagePath -Destination $installPath; Register-Install }
    catch { if (-not (Test-Path -LiteralPath $installPath) -and (Test-Path -LiteralPath $previousPath)) { Move-Item -LiteralPath $previousPath -Destination $installPath }; throw }
    Write-Host "Installed candidate at $installPath. Projects should be saved in Documents or another folder outside the app."
} elseif ($Mode -eq 'Rollback') {
    Assert-Payload $installPath $true | Out-Null; Assert-Payload $previousPath $true | Out-Null
    if (Test-Path -LiteralPath $swapPath) { throw 'An interrupted rollback needs review.' }
    Move-Item -LiteralPath $installPath -Destination $swapPath
    try { Move-Item -LiteralPath $previousPath -Destination $installPath }
    catch { Move-Item -LiteralPath $swapPath -Destination $installPath; throw }
    Move-Item -LiteralPath $swapPath -Destination $previousPath
    Register-Install; Write-Host 'Previous candidate restored.'
} else {
    # Validate both folders before deleting either. Unknown personal files stop removal.
    foreach ($target in @($installPath,$previousPath)) { if (Test-Path -LiteralPath $target) { Assert-Payload $target $true | Out-Null } }
    Remove-NotificationRegistration
    foreach ($target in @($installPath,$previousPath)) { if (Test-Path -LiteralPath $target) { Remove-Owned $target } }
    if (-not $TestRoot -or $TestNativeRegistration) {
        if (Test-Path -LiteralPath $registryPath) { Remove-Item -LiteralPath $registryPath -Recurse }
        if (Test-Path -LiteralPath $shortcutPath) { Remove-Item -LiteralPath $shortcutPath }
    }
    Write-Host 'Candidate removed. User projects, recovery files, caches, and the Qt editor were preserved.'
}
