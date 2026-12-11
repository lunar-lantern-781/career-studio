# Brings this machine up to the latest code and restarts Career Studio with it.
# A backup is taken first, because a new version may change the database.
#   powershell -ExecutionPolicy Bypass -File scripts\windows\update.ps1
# The automatic deploy runs it with the commit that passed its checks:
#   ... update.ps1 -Branch main -Commit <sha>
param(
    [string]$Branch = "main",
    # The exact commit to run. Empty: the newest on the branch.
    [string]$Commit = ""
)
$ErrorActionPreference = "Stop"
$root = Join-Path $PSScriptRoot "..\.." | Resolve-Path
if ($Branch -notmatch '^[A-Za-z0-9._/-]+$') { throw "That is not a branch name." }
if ($Commit -and $Commit -notmatch '^[0-9a-f]{7,40}$') { throw "That is not a commit." }

Push-Location $root
try {
    # Anything changed by hand on this machine would be silently built into the site: refuse, and say what.
    $changed = git status --porcelain
    if ($changed) { throw "Files in $root were changed on this machine. Undo or commit them first:`n$changed" }
    git fetch origin $Branch
    if ($LASTEXITCODE -ne 0) { throw "git could not reach GitHub." }
    git checkout $Branch
    if ($LASTEXITCODE -ne 0) { throw "git could not switch to $Branch." }
    $target = if ($Commit) { $Commit } else { "origin/$Branch" }
    # Forward only: this never throws away commits, and fails if the histories have parted.
    git merge --ff-only $target
    if ($LASTEXITCODE -ne 0) { throw "git could not move $Branch forward to $target." }
    Write-Host "Now at $(git log -1 --format='%h %s')"
} finally { Pop-Location }

# The backup comes after the code is brought up to date and before anything is restarted: the database is
# only changed by the restart, and this way the backup is made by the newest backup script, so a fault in that
# script can be mended by a deploy. If the application has never been started here there is nothing to back up yet.
Push-Location (Join-Path $root "infra\home")
# Its warnings are let through rather than hidden: in Windows PowerShell, hiding them (2>$null) under "Stop"
# turns any warning Docker prints into a failure of the whole update.
try { $running = [bool](docker compose ps -q sql) } finally { Pop-Location }
if ($running) {
    & (Join-Path $PSScriptRoot "backup.ps1")
    if ($LASTEXITCODE -ne 0) { throw "The backup did not succeed, so nothing was updated." }
}

& (Join-Path $PSScriptRoot "start.ps1")
if ($LASTEXITCODE -ne 0) { throw "The application did not start after the update." }
