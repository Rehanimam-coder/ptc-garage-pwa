param(
  [switch]$Quiet
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$AppRoot = Join-Path $env:LOCALAPPDATA "PTCGarageBackup"
$SecretFile = Join-Path $AppRoot "secrets.json"
$Desktop = [Environment]::GetFolderPath("Desktop")
$BackupRoot = Join-Path $Desktop "PTC Garage Backups"
$LogFile = Join-Path $BackupRoot "backup.log"

function Write-Log([string]$Message) {
  $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $Message"
  Add-Content -LiteralPath $LogFile -Value $line
  if (-not $Quiet) { Write-Host $Message }
}

function Convert-SecureToPlain([Security.SecureString]$Secure) {
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($Secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function Encode-StoragePath([string]$Path) {
  return (($Path -split '/') | ForEach-Object { [Uri]::EscapeDataString($_) }) -join '/'
}

function Save-StorageFolder([string]$Bucket, [string]$Prefix, [string]$BucketRoot, [hashtable]$Headers, [string]$ApiRoot, [System.Collections.Generic.List[object]]$FileManifest) {
  $limit = 1000
  $offset = 0
  do {
    $body = @{ prefix = $Prefix; limit = $limit; offset = $offset; sortBy = @{ column = "name"; order = "asc" } } | ConvertTo-Json -Compress
    $bucketEncoded = [Uri]::EscapeDataString($Bucket)
    $listUri = "$ApiRoot/storage/v1/object/list/$bucketEncoded"
    $items = Invoke-RestMethod -Method Post -Uri $listUri -Headers $Headers -ContentType "application/json" -Body $body

    foreach ($item in @($items)) {
      if ($null -eq $item.name -or $item.name -eq "") { continue }
      $objectPath = if ($Prefix) { "$Prefix$($item.name)" } else { [string]$item.name }

      if ($null -eq $item.id -and $null -eq $item.metadata) {
        $nextPrefix = "$objectPath/"
        Save-StorageFolder -Bucket $Bucket -Prefix $nextPrefix -BucketRoot $BucketRoot -Headers $Headers -ApiRoot $ApiRoot -FileManifest $FileManifest
        continue
      }

      if (($objectPath -split '/') -contains '..' -or ($objectPath -split '/') -contains '.') {
        throw "Unsafe storage object path returned by Supabase: $objectPath"
      }

      $relativePath = $objectPath.Replace('/', [IO.Path]::DirectorySeparatorChar)
      $target = [IO.Path]::GetFullPath((Join-Path $BucketRoot $relativePath))
      $rootFull = [IO.Path]::GetFullPath($BucketRoot).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
      if (-not $target.StartsWith($rootFull, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Storage path escaped backup folder: $objectPath"
      }

      $targetDir = Split-Path -Parent $target
      New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
      $encodedPath = Encode-StoragePath $objectPath
      $downloadUri = "$ApiRoot/storage/v1/object/authenticated/$bucketEncoded/$encodedPath"
      Invoke-WebRequest -Method Get -Uri $downloadUri -Headers $Headers -OutFile $target | Out-Null

      $hash = (Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
      $FileManifest.Add([pscustomobject]@{
        bucket = $Bucket
        path = $objectPath
        bytes = (Get-Item -LiteralPath $target).Length
        sha256 = $hash
      })
      Write-Log "Saved Storage file: $Bucket/$objectPath"
    }

    $count = @($items).Count
    $offset += $count
  } while ($count -eq $limit)
}

try {
  if (-not (Test-Path -LiteralPath $SecretFile)) {
    throw "Backup setup is incomplete. Run Setup-PTCGarageBackup.ps1 first."
  }
  New-Item -ItemType Directory -Force -Path $AppRoot, $BackupRoot | Out-Null

  $secrets = Get-Content -LiteralPath $SecretFile -Raw | ConvertFrom-Json
  $dbSecure = ConvertTo-SecureString $secrets.databaseUrl
  $keySecure = ConvertTo-SecureString $secrets.serviceRoleKey
  $dbUrl = Convert-SecureToPlain $dbSecure
  $serviceRoleKey = Convert-SecureToPlain $keySecure

  $pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
  $pgRestore = (Get-Command pg_restore -ErrorAction SilentlyContinue).Source
  if (-not $pgDump -or -not $pgRestore) {
    throw "PostgreSQL 17 command-line tools are missing. Install PostgreSQL 17 (including Command Line Tools), then reopen PowerShell."
  }

  $pgVersion = (& $pgDump --version 2>&1 | Out-String).Trim()
  if ($pgVersion -notmatch '17\.') {
    throw "This project uses PostgreSQL 17. Found '$pgVersion'. Install PostgreSQL 17 command-line tools before backing up."
  }

  $stamp = Get-Date -Format "yyyy-MM-dd_HH-mm-ss"
  $runFolder = Join-Path $BackupRoot $stamp
  New-Item -ItemType Directory -Force -Path $runFolder | Out-Null
  Write-Log "Backup started: $runFolder"

  $dumpPath = Join-Path $runFolder "ptc-garage-database.dump"
  Write-Log "Exporting PostgreSQL database (read-only export; no source data is changed)."
  & $pgDump $dbUrl --format=custom --no-owner --no-acl --file=$dumpPath
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $dumpPath) -or (Get-Item -LiteralPath $dumpPath).Length -le 0) {
    throw "pg_dump failed. No complete backup was created."
  }

  & $pgRestore --list $dumpPath *> $null
  if ($LASTEXITCODE -ne 0) { throw "Database archive validation failed." }
  $dbHash = (Get-FileHash -LiteralPath $dumpPath -Algorithm SHA256).Hash
  Write-Log "Database export verified."

  $apiRoot = "https://pphixxcazzcydidcrnmi.supabase.co"
  $headers = @{
    apikey = $serviceRoleKey
    Authorization = "Bearer $serviceRoleKey"
  }
  $buckets = Invoke-RestMethod -Method Get -Uri "$apiRoot/storage/v1/bucket" -Headers $headers
  $fileManifest = [System.Collections.Generic.List[object]]::new()
  $storageRoot = Join-Path $runFolder "storage"
  New-Item -ItemType Directory -Force -Path $storageRoot | Out-Null

  foreach ($bucket in @($buckets)) {
    $bucketName = [string]$bucket.name
    if (-not $bucketName) { continue }
    $bucketRoot = Join-Path $storageRoot $bucketName
    New-Item -ItemType Directory -Force -Path $bucketRoot | Out-Null
    Write-Log "Backing up Storage bucket: $bucketName"
    Save-StorageFolder -Bucket $bucketName -Prefix "" -BucketRoot $bucketRoot -Headers $headers -ApiRoot $apiRoot -FileManifest $fileManifest
  }

  $manifest = [ordered]@{
    project = "PTC Garage Management"
    project_ref = "pphixxcazzcydidcrnmi"
    created_at_local = (Get-Date).ToString("o")
    database_file = "ptc-garage-database.dump"
    database_bytes = (Get-Item -LiteralPath $dumpPath).Length
    database_sha256 = $dbHash
    postgres_client = $pgVersion
    storage_file_count = $fileManifest.Count
    storage_files = @($fileManifest)
    verified = $true
    source_database_modified = $false
  }
  $manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $runFolder "manifest.json") -Encoding UTF8
  "PTC Garage backup completed and verified at $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')" | Set-Content -LiteralPath (Join-Path $runFolder "BACKUP-COMPLETE.txt") -Encoding UTF8
  Write-Log "SUCCESS: Backup completed. Database and $($fileManifest.Count) Storage file(s) saved to $runFolder"
  exit 0
}
catch {
  Write-Log "FAILED: $($_.Exception.Message)"
  if (-not $Quiet) { Write-Host $_.Exception.Message -ForegroundColor Red }
  exit 1
}
