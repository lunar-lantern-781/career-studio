# Operations: backups, restoring, and deleting data

For the hosted copy on Azure (ADR 0026). Facts here were read from Azure on 2026-12-09; the commands are for
the owner to run with `az login` done. Resource group `careerstudio-rg`; database `careerstudiodb`.

```
SERVER=$(az sql server list -g careerstudio-rg --query "[0].name" -o tsv)
```

## 1. What holds data, and what backs it up

| What | Where | Backed up by |
|---|---|---|
| Accounts, profiles, resumes and their versions, uploaded Word and PDF files, jobs, tailoring, replies, lesson progress, job emails found, sealed Gmail permissions, the keys that seal sessions | Azure SQL database `careerstudiodb` | Azure, automatically (below) |
| Secrets: database password and connection string, the keys for OpenAI, ZeptoMail, job search and the code runner, and (once mail is set up) the key that seals Gmail permissions and the two hook secrets | Key Vault | Soft delete: a deleted secret or vault can be recovered for 7 days. Purge protection is off. |
| The application itself | GitHub (`tailoring` branch) and the container registry | Git. Images are rebuilt by `scripts/azure/provision.sh`. |

Nothing a person saved is kept on a container's disk: containers can be replaced at any time without loss.

**Database backups as they are today**
- Point-in-time restore to any moment in the **last 7 days** (full weekly, differential every 12 hours, log
  backups every few minutes). Azure does this without being asked.
- Stored in the same region only (locally redundant). A loss of the whole region loses the backups too.
- No long-term retention: nothing older than 7 days can be brought back.
- **The backups live with the database server.** If the server or the resource group is deleted, they go with
  it. Nothing currently prevents that deletion (there are no resource locks).

**What this does not cover**
- A mistake noticed after more than 7 days.
- Deleting the server or the resource group.
- A person asking for something back after deleting their own account: after 7 days it is gone everywhere.

## 2. Restoring the database to an earlier moment

Use when data was damaged or deleted by mistake in the last 7 days. The restore makes a **new** database beside
the old one; nothing is overwritten until the names are swapped.

```
# 1. Restore to a new database. The time is UTC, and must be after the earliest restore point:
az sql db show -g careerstudio-rg -s $SERVER -n careerstudiodb --query earliestRestoreDate -o tsv
az sql db restore -g careerstudio-rg -s $SERVER -n careerstudiodb \
  --dest-name careerstudiodb-restored --time "2026-12-09T10:00:00Z"

# 2. Look at it before using it (Azure portal > the restored database > Query editor): are the rows there?

# 3. Stop the application writing, swap the names, start it again.
REV=$(az containerapp revision list -g careerstudio-rg -n careerstudio-api --query "[?properties.active].name | [0]" -o tsv)
az containerapp revision deactivate -g careerstudio-rg -n careerstudio-api --revision $REV
az sql db rename -g careerstudio-rg -s $SERVER -n careerstudiodb --new-name careerstudiodb-before-restore
az sql db rename -g careerstudio-rg -s $SERVER -n careerstudiodb-restored --new-name careerstudiodb
az containerapp revision activate -g careerstudio-rg -n careerstudio-api --revision $REV

# 4. When satisfied, delete the old one: az sql db delete -g careerstudio-rg -s $SERVER -n careerstudiodb-before-restore
```

The connection string names the database, so swapping names needs no change to secrets. Everything saved
after the chosen moment is lost from the live database (it is still in `careerstudiodb-before-restore` until
that is deleted). People stay signed in: the keys that seal sessions are in the database and come back with it.

These commands are written from Azure's documentation and have not been run against this deployment; the first
rehearsal should follow them one at a time.

**Cost warning, not yet checked on this subscription.** `careerstudiodb` is on Azure's free offer. A restored
copy is a second database; whether it also falls under the free offer or is billed has not been tried here.
Check `az sql db show ... --query useFreeLimit` on the restored copy, and delete the spare database promptly.

A database deleted by mistake (the server still existing) can be restored the same way:
`az sql db list-deleted -g careerstudio-rg -s $SERVER`, then `az sql db restore` with `--deleted-time`.

**What has been tried.** On 2026-12-09 the same procedure in miniature was run against the local development
database: a full backup with checksums, verified, restored as a separate database, and compared with the
original (same row counts for users, resumes, versions, jobs, files and migrations, and the same checksum
over every resume version's content). The copy and the backup file were then removed. **The hosted
point-in-time restore above has not been run**: it creates a billable resource and needs the owner's say.

## 3. Recovering a secret
- A secret or the vault deleted in the last 7 days: `az keyvault secret recover` / `az keyvault recover`.
- The database password lost: set a new one on the server in Azure, then run `scripts/azure/provision.sh`,
  which writes the connection string again.
- The OpenAI, ZeptoMail, job search or code runner key lost: make a new key with that provider, set it in this
  machine's user-secrets, and run the provisioning script.
- The key that seals Gmail permissions lost or replaced: nothing can open the stored permissions. Each person
  with Gmail connected connects again. Nothing else is affected.

## 4. Deleting a person's data
- **By the person**: Settings > Account > "Delete my account…", confirmed with their password. It removes the
  account and everything kept for it at once: profile, resumes with their versions and files, jobs with
  analyses, tailoring and replies, lesson progress, job emails found, the Gmail connection (given up at Google
  first), and the day's counts. An automated test checks that no row is left under the account in any table.
- **By the owner, when the person cannot sign in**: there is no screen for this. In the Azure portal, open the
  database's Query editor and run, with the address filled in:
  ```sql
  DECLARE @id uniqueidentifier = (SELECT Id FROM Users WHERE Email = 'person@example.com');
  DELETE FROM ExportJobs WHERE UserId = @id;
  DELETE FROM JobSearchUse WHERE Scope = REPLACE(LOWER(CONVERT(varchar(36), @id)), '-', '');
  DELETE FROM CodeRunUses WHERE Scope = REPLACE(LOWER(CONVERT(varchar(36), @id)), '-', '');
  DELETE FROM Users WHERE Id = @id;   -- everything else kept for the account goes with this row
  ```
  If they had connected Gmail, the permission is not given up at Google this way; they can remove it at
  https://myaccount.google.com/permissions.
- **Removed without anyone asking**: a free try and its work after 24 hours; an account that was started and
  never finished, with the resume uploaded for it, after 4 days; emails that are not job requirements are never kept.
- **Backups**: deleted data stays in the database's backups until they age out, at most 7 days later. It
  cannot be removed from them sooner, and nobody reads them unless a restore is made.
- **Logs** carry account ids, not names, addresses or content.

## 5. Taking the whole thing down
`az group delete -n careerstudio-rg` removes the database with its backups, the vault (recoverable for 7 days),
the registry and both apps. The Container Apps environment is shared with another application and is not in
this group. There is no way back for the data after this.

## 6. Open points
- A lock against deleting the database server and the vault by accident is not in place.
- The hosted restore has not been rehearsed (see the cost warning).
- Backups are in one region and kept 7 days. Longer keeping, or a copy in another region, costs money and is
  not set up.
- The application signs in to the database as its administrator (ADR 0040, second pass).
