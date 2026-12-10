# 0043. Hosting on a machine of one's own, in containers

Date: 2026-12-09
Status: accepted (prepared and tried on the development machine; not yet run on the Windows machine)

## Context
On Azure (ADR 0026) the web app, the API and the database all sleep when idle, to stay within free
allowances. The first visit after a quiet spell waited for each to wake: measured once at about four minutes
from the web app starting to the database being back. Keeping them awake costs money each month, and the
morning run of ADR 0039 would use most of the free database allowance by waking it daily.
The owner already serves another site from a Windows laptop at home through a Cloudflare Tunnel, and decided
to serve Career Studio from it too.

## Decision
- **Three containers with Docker Compose** (`infra/home/docker-compose.yml`): SQL Server, the API and the web
  app, built from the same Dockerfiles as for Azure. The other site on that machine runs directly on Windows;
  running Career Studio the same way was offered and would use less memory, but the owner chose containers, for
  a setup that is sealed off from the other site and can be moved.
- **Only the web app has a port on the machine, bound to the machine itself** (127.0.0.1:4100), for the tunnel
  to point at. The API and the database are not published.
- **SQL Server Express**, the edition that may be used for a live site at no cost (Developer, used for
  development, may not). Its limits (10 GB a database, about 1.4 GB of memory) are far from this use.
- **Settings in one `.env` file beside the compose file**, ignored by git; `.env.example` names every setting.
  Only the settings named in the compose file reach the API. `MAIL_TOKEN_KEY` and `SA_PASSWORD` must be given.
- **Files on a volume** (`Storage__RootPath=/data`). On Azure they were under `/tmp` and were lost at every
  restart; the image now has a `/data` folder owned by the user the application runs as.
- **Backups** by a script run each night by Windows' own scheduler: `BACKUP DATABASE` inside the database
  container to a folder on the machine, fourteen days kept. The password is read inside the container, not
  passed on a command line.
- **The address moves when the tunnel is given the hostname**, with no Access policy: the site is public and
  has its own sign-in.

## Checks and deploys by themselves
The owner asked how changes could reach this server without being put there by hand, and chose a runner on
the server with `main` as the branch that deploys (over a scheduled check, or images built on GitHub).
- **One workflow** (`.github/workflows/ci-and-deploy.yml`). Every push and pull request is checked on
  GitHub's machines: the server's unit and integration tests against a throwaway SQL Server, and the web
  app's types and unit tests. The browser tests are not in it yet: they take longer and need both servers.
- **A push to `main` that passes is deployed** by a self-hosted runner on the server, which calls out to
  GitHub; nothing is opened on the server. It runs the same update script a person would: back up, move the
  server's own copy of the code forward to the exact commit that was checked, rebuild, restart.
- **Only forward, and only clean.** The script refuses if files were changed by hand on the server, and uses a
  fast-forward only, so it never discards commits and never builds something that was not reviewed.
- **The repository must stay private.** A self-hosted runner runs what the workflow says on the owner's own
  machine; on a public repository a stranger's pull request could. The deploy job also never runs for a pull
  request, and the workflow's permissions on the repository are read-only.
- Not tried: the workflow has not run on GitHub yet, nor the runner on Windows. The server-test commands in
  it were run locally and pass.

## Consequences and what is not done
- The site is up only while the machine is on, awake, online and signed in (Docker Desktop starts at sign-in).
  A restart for a Windows update takes it down until someone signs in.
- The application connects to the database as its administrator. The database is reachable only from the
  other two containers; a lesser login would be the next step.
- Backups are on the same machine until they are copied elsewhere.
- Moving the accounts and data from Azure is not covered here: it starts empty unless a copy of the Azure
  database is exported and restored.
- The PowerShell scripts were written on a Mac and have not been run on Windows.
- The Azure resources stay as they are until the owner says to remove them.
