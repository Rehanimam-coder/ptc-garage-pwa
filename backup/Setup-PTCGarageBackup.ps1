$ErrorActionPreference = "Stop"

$SourceScript = Join-Path $PSScriptRoot "Backup-PTCGarage.ps1"
if (-not (Test-Path -LiteralPath $SourceScript)) {
  throw "Backup-PTCGarage.ps1 must be in the same folder as this setup script."
}

$AppRoot = Join-Path $env:LOCALAPPDATA "PTCGarageBackup"
$InstalledScript = Join-Path $AppRoot "Backup-PTCGarage.ps1"
$SecretFile = Join-Path $AppRoot "secrets.json"
$BackupRoot = Join-Path ([Environment]::GetFolderPath("MyDocuments")) "PTC Garage Backups"
$TaskName = "PTC Garage Monthly Local Backup"

New-Item -ItemType Directory -Force -Path $AppRoot, $BackupRoot | Out-Null
Copy-Item -LiteralPath $SourceScript -Destination $InstalledScript -Force

Write-Host ""
Write-Host "PTC GARAGE LOCAL BACKUP SETUP" -ForegroundColor Cyan
Write-Host "Credentials are encrypted for this Windows user using Windows DPAPI."
Write-Host "Do NOT send these credentials to anyone or paste them into chat."
Write-Host ""

$dbSecure = Read-Host "Paste the Supabase PostgreSQL connection URI (hidden input)" -AsSecureString
$keySecure = Read-Host "Paste the LEGACY service_role secret key for Storage file backup (hidden input)" -AsSecureString

$dbBstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($dbSecure)
$keyBstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($keySecure)
try {
  $dbPlain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($dbBstr)
  $keyPlain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyBstr)
  if ($dbPlain -notmatch '^postgres(ql)?://') { throw "The database connection URI must start with postgres:// or postgresql://." }
  if ($keyPlain.Length -lt 30) { throw "The service_role key looks too short. Use the legacy service_role key from Supabase API Keys." }
}
finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($dbBstr)
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyBstr)
}

$config = [ordered]@{
  databaseUrl = (ConvertFrom-SecureString $dbSecure)
  serviceRoleKey = (ConvertFrom-SecureString $keySecure)
}
$config | ConvertTo-Json | Set-Content -LiteralPath $SecretFile -Encoding UTF8

$currentUser = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$acl = Get-Acl -LiteralPath $SecretFile
$acl.SetAccessRuleProtection($true, $false)
$acl.Access | ForEach-Object { [void]$acl.RemoveAccessRule($_) }
$rule = New-Object System.Security.AccessControl.FileSystemAccessRule($currentUser, "FullControl", "Allow")
[void]$acl.AddAccessRule($rule)
Set-Acl -LiteralPath $SecretFile -AclObject $acl

$actionArgs = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $InstalledScript + '" -Quiet'
$taskCommand = 'powershell.exe ' + $actionArgs
& schtasks.exe /Create /TN $TaskName /SC MONTHLY /D 1 /ST 09:00 /TR $taskCommand /RU $currentUser /IT /RL LIMITED /F
if ($LASTEXITCODE -ne 0) { throw "Windows could not create the monthly scheduled task. Exit code: $LASTEXITCODE" }

$desktop = [Environment]::GetFolderPath("Desktop")
$shortcutPath = Join-Path $desktop "Run PTC Garage Backup.lnk"
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = "powershell.exe"
$shortcut.Arguments = '-NoProfile -ExecutionPolicy Bypass -File "' + $InstalledScript + '"'
$shortcut.WorkingDirectory = $AppRoot
$shortcut.Description = "Run a manual PTC Garage backup now"
$shortcut.Save()

Write-Host ""
Write-Host "Setup completed." -ForegroundColor Green
Write-Host "Automatic backup: monthly on day 1 at 9:00 AM (UAE local PC time)."
Write-Host "The scheduled task runs monthly when this Windows user is signed in."
Write-Host "Manual backup: double-click 'Run PTC Garage Backup' on your Desktop."
Write-Host "Backup folder: $BackupRoot"
Write-Host ""
Write-Host "Before relying on the schedule, run the Desktop shortcut once and check for BACKUP-COMPLETE.txt."
