# Running Career Studio on a Windows machine of your own

What this sets up (ADR 0043): three containers on the machine (the database, the API, the web app), reached
from the internet through a Cloudflare Tunnel that already exists on it. Nothing on the machine is opened to
the internet directly.

```
Visitor opens https://careerstudio.scoutzo.app
        ↓
Cloudflare Tunnel (already on this machine)
        ↓
Web app container: http://localhost:4100 on this machine only
        ↓
API container (not reachable from outside Docker)
        ↓
Database container: SQL Server Express (not reachable from outside Docker)
```

## 1. What the machine needs
- Windows 10 or 11, 64-bit, with virtualisation switched on in the BIOS (most machines have it on).
- About 6 GB of memory free for Docker, and 15 GB of free disk.
- **Docker Desktop.** In an administrator PowerShell run `wsl --install`, restart, then install Docker Desktop
  from docker.com and choose the WSL 2 option. Docker Desktop is free for personal use and small businesses.
- **Git**, to fetch the code.
- **cloudflared**, already there for the other site.

In Docker Desktop's settings, switch on "Start Docker Desktop when you sign in to your computer".

Check: `docker --version` and `docker compose version` each print a version.

## 2. Get the code
```powershell
cd C:\
git clone https://github.com/chandu2437-quest/career-studio.git CareerStudio
cd C:\CareerStudio
git checkout main
```
`main` is the branch that is deployed. (Until the work on `tailoring` has been merged into `main`, use
`git checkout tailoring` here.)

## 3. Fill in the settings
```powershell
cd C:\CareerStudio\infra\home
copy .env.example .env
notepad .env
```
Fill in at least `SA_PASSWORD` and `MAIL_TOKEN_KEY` (two new values you make up, as the file describes), and
the keys for the features you want. The keys you already have are on the Mac: there, in a terminal, run
`cd "<project>/src/CareerStudio.Api" && ../../scripts/dotnet user-secrets list`, and carry the values over in a
password manager. Do not email them or paste them into a chat.

To make a random value for `MAIL_TOKEN_KEY`:
```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })
```

`.env` stays on this machine. It is ignored by git.

## 4. Start it
```powershell
powershell -ExecutionPolicy Bypass -File C:\CareerStudio\scripts\windows\start.ps1
```
The first time takes several minutes (it downloads and builds everything). It ends with
"Career Studio is running at http://localhost:4100". Open that address in a browser on the machine.

## 5. Point the address at it
In the Cloudflare dashboard: Zero Trust, Networks, Tunnels, your tunnel, Public hostnames, add:
- Subdomain `careerstudio`, domain `scoutzo.app`
- Service: `HTTP`, `localhost:4100`

Two things to get right:
- **No Access policy on this hostname.** The other site asks for your email first; this one is public and has
  its own sign-in. With an Access policy, visitors could not reach it.
- The name `careerstudio.scoutzo.app` points at Azure today. Adding it to the tunnel replaces that DNS record:
  from that moment visitors reach this machine. Do it only when step 4 works.

## 6. Keep it running
- **Sleep:** Settings, System, Power: never sleep when plugged in; closing the lid does nothing.
- **Restarts:** the containers start again by themselves once Docker Desktop is running, and Docker Desktop
  starts when you sign in. After Windows restarts for an update, the site is down until someone signs in.
- **Backups, every night:** in an administrator PowerShell, once:
  ```powershell
  schtasks /Create /TN "CareerStudio backup" /SC DAILY /ST 02:30 /RL HIGHEST /TR "powershell -ExecutionPolicy Bypass -File C:\CareerStudio\scripts\windows\backup.ps1"
  ```
  Backups go to `C:\CareerStudio\infra\home\backups` (or the folder named in `BACKUP_DIR`), and the last 14
  days are kept. A backup on the same disk does not survive the disk failing: copy them somewhere else too.

## 7. Updating to new code
By hand:
```powershell
powershell -ExecutionPolicy Bypass -File C:\CareerStudio\scripts\windows\update.ps1
```
It backs up, moves the code forward to the newest on `main`, rebuilds and restarts. It refuses to run if files
in `C:\CareerStudio` were changed by hand on this machine, so that nothing unreviewed is built into the site.

## 8. Deploying automatically when main changes
The workflow `.github/workflows/ci-and-deploy.yml` checks every push on GitHub's machines (server tests, web
app types and unit tests). When a push reaches `main` and both checks pass, it runs the update script on this
machine. For that, this machine runs a small GitHub program, a "self-hosted runner", which calls out to GitHub
and waits for work; nothing is opened to the internet.

Set it up once:
1. On GitHub: the repository, Settings, Actions, Runners, "New self-hosted runner", Windows. Follow the
   download and `config.cmd` commands it shows, in a folder such as `C:\actions-runner`. They include a
   one-time token: do not share it.
2. When `config.cmd` asks:
   - for additional labels, enter `careerstudio` (the workflow looks for this label);
   - whether to run as a service, answer yes, and give **your own Windows account**, not the default
     service account. The runner has to be you to use Docker Desktop and your saved GitHub sign-in for
     `git`.
3. Check: the runner shows as "Idle" on that same GitHub page.
4. If Career Studio is not in `C:\CareerStudio`, add a repository variable (Settings, Secrets and variables,
   Actions, Variables) named `CAREERSTUDIO_HOME` with the folder.

How it behaves:
- A push to any other branch is checked and not deployed. A pull request is checked and never deployed.
- If a check fails, nothing is deployed and the site stays as it was.
- If this machine is off, the deploy waits in GitHub's queue and runs when the machine is back.
- Each deploy takes a backup first. The Actions page on GitHub shows what each run did.
- The repository must stay private: on a public one, anyone's pull request could run on this machine.

## Useful commands (from C:\CareerStudio\infra\home)
| To do this | Run |
|---|---|
| See what is running | `docker compose ps` |
| Read the API's recent messages | `docker compose logs --tail 100 api` |
| Stop everything (data is kept) | `docker compose down` |
| Start again | `docker compose up -d` |

Never run `docker compose down -v`: the `-v` deletes the database and the stored files.

## Restoring a backup
Run from `C:\CareerStudio\infra\home`. Stop the application, copy the backup onto the database's own disk,
restore it there, and start the application again. (The statement goes in as a small file: Windows PowerShell
drops quotation marks nested in a command.)
```powershell
docker compose stop api web
docker compose exec -T sql mkdir -p /var/opt/mssql/backups
docker compose cp .\backups\<file>.bak sql:/var/opt/mssql/backups/restore.bak
docker compose exec -T -u root sql chown mssql /var/opt/mssql/backups/restore.bak
[System.IO.File]::WriteAllText("$PWD\restore.sql", "RESTORE DATABASE [CareerStudio] FROM DISK = N'/var/opt/mssql/backups/restore.bak' WITH REPLACE`r`n", (New-Object System.Text.UTF8Encoding $false))
docker compose cp .\restore.sql sql:/var/opt/mssql/backups/restore.sql
docker compose exec -T sql sh -c 'SQLCMDPASSWORD=$MSSQL_SA_PASSWORD /opt/mssql-tools18/bin/sqlcmd -C -b -S localhost -U sa -i /var/opt/mssql/backups/restore.sql'
docker compose exec -T sql rm -f /var/opt/mssql/backups/restore.bak /var/opt/mssql/backups/restore.sql
Remove-Item .\restore.sql
docker compose up -d
```
