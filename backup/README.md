# PTC Garage local backup (Windows)

This backup runs on the Windows PC and writes backup files only to:

%USERPROFILE%\Documents\PTC Garage Backups

It creates:
- A PostgreSQL 17 custom-format database dump (.dump)
- Copies of every object in every Supabase Storage bucket
- A manifest.json with SHA-256 checksums
- BACKUP-COMPLETE.txt only after database validation and Storage downloads finish

The export uses read operations only. It does not delete or update source database rows or Storage objects.

## Requirements

1. Windows 10/11.
2. PostgreSQL 17 command-line tools (pg_dump and pg_restore) installed and available in PATH.
   - Official Windows installer: https://www.postgresql.org/download/windows/
   - During setup, include Command Line Tools.
3. Internet access while the backup runs.
4. Supabase database connection URI and the legacy service_role key. Do not send either secret to anyone or commit them to GitHub.

## Install

1. Download this repository ZIP and extract it.
2. Open the extracted backup folder.
3. Right-click Setup-PTCGarageBackup.ps1 and choose Run with PowerShell. If Windows blocks it, open PowerShell in that folder and run:
   powershell -NoProfile -ExecutionPolicy Bypass -File .\Setup-PTCGarageBackup.ps1
4. When prompted, paste the Supabase PostgreSQL connection URI (hidden input). In Supabase Dashboard, open Project Settings → Database → Connection string → URI. Use the Session pooler URI if your network cannot connect to the direct database host. Replace its password placeholder with the database password.
5. When prompted, paste the legacy service_role key (hidden input) from Project Settings → API Keys → Legacy API keys. This is needed to copy private and public Storage objects. Never use the publishable/anon key here.
6. The setup encrypts both secrets with Windows DPAPI for the current Windows user, restricts the secret file ACL to that user, creates a monthly scheduled task, and creates a Desktop shortcut named Run PTC Garage Backup.

## Schedule and manual backup

- Automatic: monthly on day 1 at 9:00 AM, using the PC's local time.
- If the PC is off at that time, Windows Task Scheduler uses StartWhenAvailable; the task runs when the PC is next available and that Windows user is signed in.
- Manual: double-click Run PTC Garage Backup on the Desktop.

Backups are never automatically deleted or overwritten. Each run gets a new timestamped folder. Check that it contains BACKUP-COMPLETE.txt; a folder without that file is incomplete and must not be treated as a valid backup.

## Restore warning

Do not run pg_restore against the live production database casually. Restoring can overwrite data. First restore to a separate test database/project and verify it. A restore is not part of this backup script and requires a separate deliberate step.

## Troubleshooting

- If pg_dump or pg_restore is not recognized, install PostgreSQL 17 Command Line Tools and reopen PowerShell.
- If the tool version is not 17.x, install PostgreSQL 17 tools. The live PTC Garage database is PostgreSQL 17.
- If the connection fails, verify the database password/URI and try the Session pooler connection string.
- If Storage backup returns 401/403, verify that the legacy service_role key was entered correctly.
- Log file: %LOCALAPPDATA%\PTCGarageBackup\backup.log
