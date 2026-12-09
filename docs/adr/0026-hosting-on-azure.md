# ADR 0026 — Hosting on Azure

Status: accepted · 2026-12-02

## Context
The owner wants other people to use Career Studio over the internet and has an Azure subscription that
already hosts another of their apps the same way. Choices made by the owner: its own resource group, the
free Azure address to begin with, and an empty start (no data moved from the local copy).

The owner chose Central US, but the subscription is a Free Trial, which allows a single Container Apps
environment, and the other app already has it (in Central India). The owner chose to run Career Studio's
two apps inside that environment; the database, registry and vault are Career Studio's own, in
`careerstudio-rg`, in the same region. Moving to its own environment in Central US later is a matter of
upgrading the subscription and running the script with `SHARED_ENV= LOCATION=centralus` into a new group.

## Decision
```
Browser ──HTTPS──► careerstudio-web (Container App, public) ──http──► careerstudio-api (Container App, internal only)
                                                                          │
                          Key Vault (secrets) ◄── managed identity ───────┤
                          Container Registry (images) ◄───────────────────┤
                                                                          ▼
                                                        Azure SQL Database (serverless, free offer, pauses when idle)
```
- Defined in `infra/main.bicep`; created and updated by `scripts/azure/provision.sh`, which is safe to re-run
  and is also how a new version is deployed. Images are built on the owner's machine (linux/amd64).
- **The API has no public address.** Only the web app reaches it, through the same `/api/*` forwarding used
  in development, so the session cookie stays first-party. Next.js fixes that forwarding when it builds, so
  the API's internal address is a build setting of the web image.
- **Nothing is kept on a container's disk.** Uploaded files were already in the database. The keys that seal
  sign-in cookies are now kept there too (`DataProtectionKeys`), so a restart or a new version signs nobody
  out. They are not separately encrypted: whoever can read the database can already read everything in it.
- **Secrets** (SQL connection string, OpenAI key, ZeptoMail token) are in Key Vault and reach the API as
  references read with a managed identity. The script copies the two keys from the owner's user-secrets
  without printing them. No secret is in the repository, an image, or the template.
- **Production settings** (`appsettings.Production.json`): sign-in on, database changes applied at start,
  forwarded headers trusted for two hops (the API is unreachable except through the platform's proxies), and
  https-only told to browsers (HSTS) by the web app.
- **App-wide AI cost figures** are shown only to the owner's confirmed account (`Auth:OwnerEmail`).
- **Cost shape**: both apps and the database sleep when nobody is using them. The first visit after a quiet
  spell waits for them to wake (up to about a minute for the database). Keeping one copy awake is a setting.

## Not yet
- A domain of the app's own (then: update `Email:PublicUrl`; everyone signs in once more).
- Google and Apple sign-in, which need that address.
- Automatic deployment from GitHub, backups beyond Azure SQL's built-in point-in-time restore, and alerts.

## Consequences
The API runs as one copy at most, because rate limits and the temporary AI usage figures are in memory.

## Later change (2026-12-08): a custom address, and a deploy that keeps it
The owner attached `careerstudio.scoutzo.app` to the web app in the Azure portal, with a managed certificate.
A deploy run a few minutes later removed the attachment: the template described the web app's ingress with no
custom domains, and Azure takes that to mean "none". The certificate itself was untouched, and the owner
attached the domain again.
- **The deploy now keeps whatever is attached.** Before deploying the apps, the script reads the custom domains
  from the running web app and passes them to the template, which puts them back as they were. It creates
  nothing: attaching a domain and issuing its certificate stay a deliberate act in the portal, in the
  environment that is shared with another project.
- **The address given to people follows it.** With a custom domain attached, emailed links (sign-up, password
  reset) use it from the next deploy; until then they use the Azure address, which still works.
- Checked without deploying: the template compiles, and the script reads the attached domain as expected. The
  first deploy after this is the real test, and the site should be checked at the custom address straight after it.
