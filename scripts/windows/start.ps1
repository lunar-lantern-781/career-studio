# Starts Career Studio on this machine, building the images first if the code has changed.
# Run from anywhere:   powershell -ExecutionPolicy Bypass -File scripts\windows\start.ps1
$ErrorActionPreference = "Stop"
$home_ = Join-Path $PSScriptRoot "..\..\infra\home" | Resolve-Path
if (-not (Test-Path (Join-Path $home_ ".env"))) {
    Write-Host "There is no .env in $home_ yet. Copy .env.example to .env and fill it in first." -ForegroundColor Yellow
    exit 1
}
Push-Location $home_
try {
    docker compose up -d --build
    if ($LASTEXITCODE -ne 0) { throw "docker compose did not start the application." }
    $port = (Select-String -Path ".env" -Pattern "^WEB_PORT=(\d+)" | ForEach-Object { $_.Matches[0].Groups[1].Value } | Select-Object -First 1)
    if (-not $port) { $port = "4100" }
    Write-Host "Waiting for the application to answer on http://localhost:$port ..."
    $ok = $false
    foreach ($i in 1..60) {
        try {
            $r = Invoke-WebRequest -Uri "http://localhost:$port/api/v1/auth/session" -UseBasicParsing -TimeoutSec 5
            if ($r.StatusCode -eq 200) { $ok = $true; break }
        } catch { }
        Start-Sleep -Seconds 5
    }
    if ($ok) { Write-Host "Career Studio is running at http://localhost:$port" -ForegroundColor Green }
    else {
        Write-Host "It has not answered yet. Look at what the containers say:" -ForegroundColor Yellow
        Write-Host "  docker compose -f `"$home_\docker-compose.yml`" logs --tail 50 api"
        exit 1
    }
} finally { Pop-Location }
