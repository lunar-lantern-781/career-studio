# Backs up the Career Studio database to the backups folder on this machine, and removes backups older than
# the number of days kept. The password is never put on a command line: it is read inside the database container.
#   powershell -ExecutionPolicy Bypass -File scripts\windows\backup.ps1
# To run it every night, see docs\hosting-at-home.md.
param([int]$KeepDays = 14)
$ErrorActionPreference = "Stop"
$home_ = Join-Path $PSScriptRoot "..\..\infra\home" | Resolve-Path
Push-Location $home_
try {
    $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
    $file = "CareerStudio-$stamp.bak"
    $sql = "BACKUP DATABASE [CareerStudio] TO DISK = N'/backups/$file' WITH INIT, CHECKSUM"
    # The statement is piped in, and the password handed over inside the container, so that the command has no
    # quotation marks within it: Windows PowerShell drops those on the way to a program, which broke the statement.
    "$sql`r`nGO" | docker compose exec -T sql sh -c 'SQLCMDPASSWORD=$MSSQL_SA_PASSWORD /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa'
    if ($LASTEXITCODE -ne 0) { throw "The database could not be backed up." }

    $dir = (Select-String -Path ".env" -Pattern "^BACKUP_DIR=(.+)$" | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() } | Select-Object -First 1)
    if (-not $dir) { $dir = Join-Path $home_ "backups" }
    $made = Join-Path $dir $file
    if (-not (Test-Path $made)) { throw "The backup was reported as made, but $made is not there." }
    Write-Host ("Backed up to {0} ({1:N1} MB)" -f $made, ((Get-Item $made).Length / 1MB)) -ForegroundColor Green

    Get-ChildItem -Path $dir -Filter "CareerStudio-*.bak" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } | ForEach-Object {
        Remove-Item $_.FullName
        Write-Host "Removed old backup $($_.Name)"
    }
} finally { Pop-Location }
