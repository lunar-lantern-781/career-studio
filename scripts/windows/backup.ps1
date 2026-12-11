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
    # Where the backups are kept on this machine.
    $dir = (Select-String -Path ".env" -Pattern "^BACKUP_DIR=(.+)$" | ForEach-Object { $_.Matches[0].Groups[1].Value.Trim() } | Select-Object -First 1)
    if (-not $dir) { $dir = Join-Path $home_ "backups" }
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $made = Join-Path $dir $file

    # The database writes the backup onto its own disk and the file is then copied out. It cannot write straight
    # into a Windows folder shared with the container: finishing the file fails there (operating system error 31).
    $inside = "/var/opt/mssql/backups"
    docker compose exec -T sql mkdir -p $inside
    if ($LASTEXITCODE -ne 0) { throw "The database container could not be reached." }
    $sql = "BACKUP DATABASE [CareerStudio] TO DISK = N'$inside/$file' WITH INIT, CHECKSUM"
    # The statement goes in as a small file, and the password is handed over inside the container, so that
    # nothing depends on how this PowerShell passes text to a program: it drops quotation marks nested in a
    # command, and when started by a service it puts a byte-order mark in front of text that is piped.
    $statement = Join-Path (Resolve-Path $dir) "backup-$stamp.sql"
    [System.IO.File]::WriteAllText($statement, "$sql`r`n", (New-Object System.Text.UTF8Encoding $false))
    docker compose cp $statement "sql:$inside/backup-$stamp.sql"
    $ok = $LASTEXITCODE -eq 0
    Remove-Item $statement
    if ($ok) {
        docker compose exec -T sql sh -c "SQLCMDPASSWORD=`$MSSQL_SA_PASSWORD /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -i $inside/backup-$stamp.sql"
        $ok = $LASTEXITCODE -eq 0
    }
    if ($ok) {
        docker compose cp "sql:$inside/$file" $made
        $ok = $LASTEXITCODE -eq 0
    }
    # Whether it worked or not, nothing is left behind on the database's disk.
    docker compose exec -T sql rm -f "$inside/$file" "$inside/backup-$stamp.sql"
    if (-not $ok) { throw "The database could not be backed up." }
    if (-not (Test-Path $made)) { throw "The backup was reported as made, but $made is not there." }
    Write-Host ("Backed up to {0} ({1:N1} MB)" -f $made, ((Get-Item $made).Length / 1MB)) -ForegroundColor Green

    Get-ChildItem -Path $dir -Filter "CareerStudio-*.bak" | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } | ForEach-Object {
        Remove-Item $_.FullName
        Write-Host "Removed old backup $($_.Name)"
    }
} finally { Pop-Location }
